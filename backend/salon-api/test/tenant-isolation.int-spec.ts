import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dataOf, errorOf, startTestApp, type TestApp, type TestUser } from './harness.js';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
interface OpenApi {
  paths: Record<string, Partial<Record<Method, { parameters?: { name: string }[] }>>>;
}
interface MemberPage {
  items: { id: string; email: string; roles: string[] }[];
  total: number;
}

/** Routes that need no sign-in. A new public route must be added here deliberately. */
const PUBLIC_ROUTES = [
  'post /invitations/preview',
  'get /salon-categories',
  'get /public/salons',
  'get /public/salons/:id',
  'get /public/salons/:id/availability',
  'post /public/appointments',
  'get /public/appointments/:id',
  'get /public/appointments/:id/availability',
  'post /public/appointments/:id/cancel',
  'post /public/appointments/:id/reschedule',
  'get /health',
  'get /health/ready',
  'get /health/operations',
  'post /auth/register',
  'post /auth/login',
  'post /auth/refresh',
  'post /auth/logout',
  'post /auth/verify',
  'post /auth/forgot-password',
  'post /auth/reset-password',
];

const ID = /[0-9a-f]{8}-[0-9a-f-]{27}/g;

describe('tenant isolation and roles', () => {
  let t: TestApp;
  let routes: { method: Method; path: string; tenantScoped: boolean }[];
  let ownerA: TestUser;
  let ownerB: TestUser;
  let tenantA: string;
  let tenantB: string;

  const members = async (user: TestUser, tenantId: string) =>
    dataOf<MemberPage>(await t.as(user, tenantId).get('/members').expect(200));

  beforeAll(async () => {
    t = await startTestApp(3);
    const document = (await t.http().get('/api/docs-json').expect(200)).body as OpenApi;
    routes = Object.entries(document.paths).flatMap(([path, operations]) =>
      Object.entries(operations).map(([method, operation]) => ({
        method: method as Method,
        path: path.replace('/api/v1', '').replace(/\{\w+\}/g, randomUUID()),
        tenantScoped: operation.parameters?.some((p) => p.name === 'X-Tenant-Id') ?? false,
      })),
    );
  });
  beforeEach(async () => {
    await t.resetRateLimits();
    [{ owner: ownerA, tenantId: tenantA }, { owner: ownerB, tenantId: tenantB }] = await Promise.all([
      t.createTenant('Salon A'),
      t.createTenant('Salon B'),
    ]);
  });
  afterAll(() => t?.close());

  // These two read the OpenAPI document, so they also cover endpoints added later.
  it('requires sign-in on every route that is not listed as public', async () => {
    const isPublic = (r: { method: string; path: string }) => PUBLIC_ROUTES.includes(`${r.method} ${r.path.replace(ID, ':id')}`);
    expect(routes.filter(isPublic)).toHaveLength(PUBLIC_ROUTES.length);
    for (const { method, path } of routes.filter((r) => !isPublic(r))) {
      const response = await t.http()[method](`/api/v1${path}`);
      expect(response.status, `${method} ${path}`).toBe(401);
    }
  });

  it('refuses another tenant on every tenant route, exactly as for a tenant that does not exist', async () => {
    const scoped = routes.filter((r) => r.tenantScoped);
    expect(scoped.length).toBeGreaterThanOrEqual(5);
    for (const { method, path } of scoped) {
      for (const target of [tenantA, randomUUID(), 'not-a-uuid']) {
        const response = await t.as(ownerB, target)[method](path);
        expect(response.status, `${method} ${path}`).toBe(403);
        expect(errorOf(response)).toMatchObject({ code: 'TENANT_ACCESS_DENIED', errors: [] });
      }
      expect(errorOf(await t.as(ownerB)[method](path).expect(400)).code).toBe('TENANT_REQUIRED');
    }
  });

  it("cannot reach another tenant's records by ID", async () => {
    const victim = await t.addMember(tenantA, ['EMPLOYEE']);
    const attacker = t.as(ownerB, tenantB);
    await attacker.put(`/members/${victim.membershipId}/roles`).send({ roles: ['SALON_OWNER'] }).expect(404);
    await attacker.delete(`/members/${victim.membershipId}`).expect(404);

    const found = (await members(ownerA, tenantA)).items.find((m) => m.id === victim.membershipId);
    expect(found?.roles).toEqual(['EMPLOYEE']);
  });

  it('lists only the members of the selected tenant', async () => {
    await t.addMember(tenantA, ['EMPLOYEE']);
    expect((await members(ownerA, tenantA)).total).toBe(2);
    const b = await members(ownerB, tenantB);
    expect(b.items.map((m) => m.email)).toEqual([ownerB.email]);
  });

  it('refuses a tenant ID in the request body', async () => {
    await t.as(ownerB, tenantB).patch('/tenant').send({ id: tenantA, name: 'Hijacked' }).expect(400);
    await t.as(ownerB, tenantB).patch('/tenant').send({ tenantId: tenantA, name: 'Hijacked' }).expect(400);
    expect(dataOf(await t.as(ownerA, tenantA).get('/tenant'))).toMatchObject({ name: 'Salon A' });
  });

  it('applies the roles of the selected tenant only', async () => {
    await t.addMember(tenantB, ['EMPLOYEE'], ownerA);
    await t.as(ownerA, tenantA).patch('/tenant').send({ name: 'Renamed' }).expect(200);
    await t.as(ownerA, tenantB).get('/tenant').expect(200);
    await t.as(ownerA, tenantB).patch('/tenant').send({ name: 'Nope' }).expect(403);
  });

  it.each([
    ['SALON_OWNER', { read: 200, update: 200, list: 200, manage: 200 }],
    ['SALON_MANAGER', { read: 200, update: 403, list: 200, manage: 403 }],
    ['EMPLOYEE', { read: 200, update: 403, list: 403, manage: 403 }],
  ] as const)('enforces the %s permissions', async (role, expected) => {
    const [user, target] = [await t.addMember(tenantA, [role]), await t.addMember(tenantA, ['EMPLOYEE'])];
    const client = t.as(user, tenantA);
    expect({
      read: (await client.get('/tenant')).status,
      update: (await client.patch('/tenant').send({ name: 'New name' })).status,
      list: (await client.get('/members')).status,
      manage: (await client.delete(`/members/${target.membershipId}`)).status,
    }).toEqual(expected);
  });

  it('gives a Super Admin no implicit access to a tenant', async () => {
    const admin = await t.register({ verified: true });
    await t.prisma.user.update({ where: { id: admin.id }, data: { platformRole: 'SUPER_ADMIN' } });
    await t.as(admin, tenantA).get('/tenant').expect(403);
  });

  it('ends access at once when a member is removed or the tenant is suspended', async () => {
    const employee = await t.addMember(tenantA, ['EMPLOYEE']);
    await t.as(employee, tenantA).get('/tenant').expect(200);
    await t.as(ownerA, tenantA).delete(`/members/${employee.membershipId}`).expect(200);
    await t.as(employee, tenantA).get('/tenant').expect(403);

    await t.prisma.tenant.update({ where: { id: tenantA }, data: { status: 'SUSPENDED' } });
    expect(errorOf(await t.as(ownerA, tenantA).get('/tenant').expect(403)).code).toBe('TENANT_SUSPENDED');
    expect(errorOf(await t.as(ownerB, tenantA).get('/tenant').expect(403)).code).toBe('TENANT_ACCESS_DENIED');
  });

  it('always keeps an owner, even when two owners remove each other at the same time', async () => {
    const [first] = (await members(ownerA, tenantA)).items;
    expect(errorOf(await t.as(ownerA, tenantA).delete(`/members/${first!.id}`).expect(409)).code).toBe('LAST_OWNER');
    await t.as(ownerA, tenantA).put(`/members/${first!.id}/roles`).send({ roles: ['EMPLOYEE'] }).expect(409);

    const second = await t.addMember(tenantA, ['SALON_OWNER']);
    await Promise.all([
      t.as(ownerA, tenantA).delete(`/members/${second.membershipId}`),
      t.as(second, tenantA).delete(`/members/${first!.id}`),
    ]);
    const owners = await t.prisma.tenantMembership.count({
      where: { tenantId: tenantA, status: 'ACTIVE', roles: { some: { role: 'SALON_OWNER' } } },
    });
    expect(owners).toBe(1);
  });

  it('requires a verified email to create a business, and validates its settings', async () => {
    const user = await t.register();
    expect(errorOf(await t.as(user).post('/tenants').send({ name: 'Early' }).expect(403)).code).toBe('EMAIL_NOT_VERIFIED');
    expect(dataOf(await t.as(ownerA, tenantA).get('/tenant'))).toMatchObject({ timezone: 'Asia/Colombo', currency: 'LKR' });
    for (const body of [{ name: null }, { timezone: 'Mars/Base' }, { currency: 'ABC' }, { status: 'DEACTIVATED' }]) {
      await t.as(ownerA, tenantA).patch('/tenant').send(body).expect(400);
    }
  });

  it('records changes in an audit log that cannot be altered', async () => {
    const employee = await t.addMember(tenantA, ['EMPLOYEE']);
    await t
      .as(ownerA, tenantA)
      .put(`/members/${employee.membershipId}/roles`)
      .set('X-Request-Id', 'audit-request-1')
      .send({ roles: ['SALON_MANAGER'] })
      .expect(200);
    const entry = await t.prisma.auditLog.findFirstOrThrow({ where: { tenantId: tenantA, action: 'member.roles_changed' } });
    expect(entry).toMatchObject({
      actorUserId: ownerA.id,
      targetId: employee.membershipId,
      requestId: 'audit-request-1',
      metadata: { from: ['EMPLOYEE'], to: ['SALON_MANAGER'] },
    });
    await expect(t.prisma.auditLog.delete({ where: { id: entry.id } })).rejects.toThrow(/append only/);
    await expect(t.prisma.auditLog.update({ where: { id: entry.id }, data: { action: 'x' } })).rejects.toThrow(/append only/);
  });
});
