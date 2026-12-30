import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { EmployeeDto, ScheduleDto } from '../src/employees/employee.dto.js';
import type { InvitationDto } from '../src/invitations/invitation.dto.js';
import type { MemberDto } from '../src/members/member.dto.js';
import type { TenantRole } from '../src/generated/prisma/enums.js';
import { dataOf, errorOf, startTestApp, type TestApp, type TestUser } from './harness.js';

type Api = ReturnType<TestApp['as']>;
const id = (response: Parameters<typeof dataOf>[0]) => dataOf<{ id: string }>(response).id;
const work = (branchId: string, weekday = 1, starts = '09:00', ends = '17:00', breaks: object[] = []) => ({
  branchId,
  weekday,
  starts,
  ends,
  breaks,
});
/** Always in the future, so that the tests do not expire. */
const YEAR = new Date().getUTCFullYear() + 1;

describe('staff', () => {
  let t: TestApp;
  let owner: TestUser;
  let tenantId: string;
  let api: Api;
  let colombo: string;
  let kandy: string;
  let haircut: string;

  const makeBranch = async (on: Api, name: string) =>
    id(await on.post('/branches').send({ name, address: '1 Main Street', city: name, openingHours: [] }).expect(201));
  const makeService = async (on: Api, name: string, branchIds: string[]) =>
    id(await on.post('/services').send({ name, durationMinutes: 30, price: '1000', branchIds }).expect(201));
  const staff = (branchIds: string[], change: object = {}) => ({ fullName: 'Nimali', branchIds, serviceIds: [], ...change });
  const hire = async (branchIds: string[], change: object = {}) =>
    dataOf<EmployeeDto>(await api.post('/employees').send(staff(branchIds, change)).expect(201));
  const fieldsOf = (response: Parameters<typeof errorOf>[0]) => errorOf(response).errors.map((e) => e.field);
  const codeOf = (response: Parameters<typeof errorOf>[0]) => errorOf(response).code;

  beforeAll(async () => {
    t = await startTestApp(5);
  });
  beforeEach(async () => {
    await t.resetRateLimits();
    ({ owner, tenantId } = await t.createTenant('Glow'));
    api = t.as(owner, tenantId);
    colombo = await makeBranch(api, 'Colombo');
    kandy = await makeBranch(api, 'Kandy');
    haircut = await makeService(api, 'Haircut', [colombo, kandy]);
  });
  afterAll(() => t?.close());

  describe('isolation', () => {
    it("cannot reach another tenant's staff, schedules or leave", async () => {
      const employee = await hire([colombo]);
      const schedule = dataOf<ScheduleDto>(
        await api
          .post(`/employees/${employee.id}/leave`)
          .send({ startsAt: `${YEAR}-01-01T00:00`, endsAt: `${YEAR}-01-02T00:00` })
          .expect(201),
      );
      const other = await t.createTenant('Rival');
      const rival = t.as(other.owner, other.tenantId);
      const path = `/employees/${employee.id}`;
      await rival.get(path).expect(404);
      await rival.put(path).send(staff([])).expect(404);
      await rival.delete(path).expect(404);
      await rival.get(`${path}/schedule`).expect(404);
      await rival.put(`${path}/schedule`).send({ workingHours: [] }).expect(404);
      await rival.post(`${path}/leave`).send({ startsAt: `${YEAR}-02-01T00:00`, endsAt: `${YEAR}-02-02T00:00` }).expect(404);
      await rival.delete(`${path}/leave/${schedule.leave[0]!.id}`).expect(404);
      await rival.post(`${path}/photo`).send({ contentType: 'image/png', sizeBytes: 5 }).expect(404);
      expect(dataOf(await rival.get('/employees'))).toMatchObject({ items: [], total: 0 });

      expect(fieldsOf(await rival.post('/employees').send(staff([colombo])).expect(400))).toEqual(['branchIds']);
      expect(fieldsOf(await rival.post('/employees').send(staff([], { serviceIds: [haircut] })).expect(400))).toEqual(['serviceIds']);
      const invite = { email: 'x@salon.test', role: 'EMPLOYEE', employeeId: employee.id };
      expect(fieldsOf(await rival.post('/invitations').send(invite).expect(400))).toEqual(['employeeId']);
      const limited = { email: 'x@salon.test', role: 'SALON_MANAGER', branchIds: [colombo] };
      expect(fieldsOf(await rival.post('/invitations').send(limited).expect(400))).toEqual(['branchIds']);
      const self = dataOf<{ items: MemberDto[] }>(await rival.get('/members')).items[0]!;
      const access = { roles: ['SALON_OWNER'], allBranches: false, branchIds: [colombo] };
      expect(fieldsOf(await rival.put(`/members/${self.id}/roles`).send(access).expect(400))).toEqual(['branchIds']);
      expect(dataOf(await api.get(path).expect(200))).toEqual(employee);
    });

    it('is also enforced by the database', async () => {
      const employee = await hire([colombo]);
      const other = await t.createTenant('Rival');
      for (const tenant of [tenantId, other.tenantId]) {
        const theirs = await makeBranch(t.as(other.owner, other.tenantId), 'Galle');
        await expect(
          t.prisma.employeeBranch.create({ data: { tenantId: tenant, employeeId: employee.id, branchId: theirs } }),
        ).rejects.toMatchObject({ code: 'P2003' });
      }
      await expect(
        t.prisma.employeeWorkingHours.create({
          data: { tenantId, employeeId: employee.id, branchId: kandy, weekday: 1, startsAt: 0, endsAt: 60 },
        }),
      ).rejects.toMatchObject({ code: 'P2003' });
    });
  });

  describe('branch limits', () => {
    let manager: Api;
    beforeEach(async () => {
      manager = t.as(await t.addMember(tenantId, ['SALON_MANAGER'], undefined, [colombo]), tenantId);
    });
    const names = async (path: string) =>
      dataOf<{ items: { name?: string; fullName?: string }[] }>(await manager.get(path).expect(200)).items.map((x) => x.name ?? x.fullName);

    it('hides other branches and what belongs only to them', async () => {
      const away = await hire([kandy], { fullName: 'Kandy only' });
      await hire([colombo, kandy], { fullName: 'Both' });
      const kandyService = await makeService(api, 'Kandy special', [kandy]);
      expect(await names('/branches')).toEqual(['Colombo']);
      expect(await names('/employees')).toEqual(['Both']);
      expect(await names('/services')).toEqual(['Haircut']);
      expect(await names('/members')).toHaveLength(1);
      await manager.get(`/branches/${kandy}`).expect(404);
      await manager.get(`/services/${kandyService}`).expect(404);
      await manager.get(`/employees/${away.id}`).expect(404);
      await manager.get(`/employees/${away.id}/schedule`).expect(404);
    });

    it('refuses changes that would affect a branch outside the limit', async () => {
      const both = await hire([colombo, kandy]);
      const service = { name: 'Haircut', durationMinutes: 30, price: '1' };
      const refused = [
        manager.put(`/employees/${both.id}`).send(staff([colombo])),
        manager.put(`/employees/${both.id}/schedule`).send({ workingHours: [] }),
        manager.post(`/employees/${both.id}/leave`).send({ startsAt: `${YEAR}-01-01T00:00`, endsAt: `${YEAR}-01-02T00:00` }),
        manager.post(`/employees/${both.id}/photo`).send({ contentType: 'image/png', sizeBytes: 5 }),
        manager.delete(`/employees/${both.id}`),
        manager.post('/employees').send(staff([colombo, kandy])),
        manager.post('/employees').send(staff([])),
        manager.put(`/services/${haircut}`).send({ ...service, branchIds: [colombo] }),
        manager.delete(`/services/${haircut}`),
        manager.post('/services').send({ ...service, branchIds: [] }),
        manager.post('/service-categories').send({ name: 'Hair' }),
      ];
      for (const request of refused) expect(codeOf(await request.expect(403))).toBe('BRANCH_ACCESS_DENIED');
    });

    it('allows full work inside the limit', async () => {
      const employee = dataOf<EmployeeDto>(await manager.post('/employees').send(staff([colombo])).expect(201));
      await manager.put(`/employees/${employee.id}/schedule`).send({ workingHours: [work(colombo)] }).expect(200);
      await makeService(manager, 'Colombo special', [colombo]);
      expect(codeOf(await manager.put(`/employees/${employee.id}`).send(staff([kandy])).expect(403))).toBe('BRANCH_ACCESS_DENIED');
    });

    it('keeps services the manager cannot see when they save a person', async () => {
      const kandyService = await makeService(api, 'Kandy special', [kandy]);
      const employee = await hire([colombo], { serviceIds: [haircut, kandyService] });
      const save = (serviceIds: string[]) => manager.put(`/employees/${employee.id}`).send(staff([colombo], { serviceIds }));
      expect(dataOf<EmployeeDto>(await save([]).expect(200)).serviceIds).toEqual([kandyService]);
      expect(dataOf<EmployeeDto>(await save([haircut, kandyService]).expect(200)).serviceIds.sort()).toEqual([haircut, kandyService].sort());
      const other = await makeService(api, 'Kandy other', [kandy]);
      expect(fieldsOf(await save([other]).expect(400))).toEqual(['serviceIds']);
    });

    it('gives no branches, not all of them, once every allowed branch is gone', async () => {
      await api.delete(`/branches/${colombo}`).expect(200);
      expect(await names('/branches')).toEqual([]);
      expect(await names('/employees')).toEqual([]);
    });

    it('can be changed by an owner, and never limits an owner', async () => {
      const member = await t.addMember(tenantId, ['SALON_MANAGER']);
      const branchesOf = async () => dataOf<{ total: number }>(await t.as(member, tenantId).get('/branches')).total;
      expect(await branchesOf()).toBe(2);
      const put = (body: object) => api.put(`/members/${member.membershipId}/roles`).send(body).expect(200);
      const limited = dataOf<MemberDto>(await put({ roles: ['SALON_MANAGER'], allBranches: false, branchIds: [kandy] }));
      expect(limited).toMatchObject({ allBranches: false, branchIds: [kandy] });
      expect(await branchesOf()).toBe(1);
      await put({ roles: ['SALON_MANAGER'] });
      expect(await branchesOf()).toBe(1);
      await put({ roles: ['SALON_OWNER'] });
      expect(await branchesOf()).toBe(2);
    });
  });

  describe('schedules', () => {
    it('saves hours and breaks in order, across branches', async () => {
      const employee = await hire([colombo, kandy]);
      const lunch = { starts: '12:00', ends: '13:00' };
      const tea = { starts: '10:00', ends: '10:15' };
      const saved = dataOf<ScheduleDto>(
        await api
          .put(`/employees/${employee.id}/schedule`)
          .send({ workingHours: [work(kandy, 2, '14:00', '24:00'), work(kandy, 1), work(colombo, 2, '09:00', '14:00', [lunch, tea])] })
          .expect(200),
      );
      expect(saved).toMatchObject({ timezone: 'Asia/Colombo', leave: [] });
      expect(saved.workingHours).toEqual([
        work(kandy, 1),
        work(colombo, 2, '09:00', '14:00', [tea, lunch]),
        work(kandy, 2, '14:00', '24:00'),
      ]);
    });

    it('refuses to put a person in two places, or at a branch they do not belong to', async () => {
      const employee = await hire([colombo, kandy]);
      const elsewhere = await makeBranch(api, 'Galle');
      for (const workingHours of [[work(colombo), work(kandy, 1, '16:59', '20:00')], [work(elsewhere)]]) {
        const response = await api.put(`/employees/${employee.id}/schedule`).send({ workingHours }).expect(400);
        expect(fieldsOf(response)).toEqual(['workingHours']);
      }
    });

    it('keeps hours at kept branches, and drops them at a branch the person leaves', async () => {
      const employee = await hire([colombo, kandy]);
      const path = `/employees/${employee.id}`;
      await api.put(`${path}/schedule`).send({ workingHours: [work(colombo, 1), work(kandy, 2)] }).expect(200);
      const branchesWorked = async () =>
        dataOf<ScheduleDto>(await api.get(`${path}/schedule`)).workingHours.map((h) => h.branchId);
      await api.put(path).send(staff([colombo, kandy], { fullName: 'Renamed' })).expect(200);
      expect(await branchesWorked()).toEqual([colombo, kandy]);
      await api.put(path).send(staff([colombo])).expect(200);
      expect(await branchesWorked()).toEqual([colombo]);
      await api.delete(`/branches/${colombo}`).expect(200);
      expect(await branchesWorked()).toEqual([]);
    });
  });

  describe('leave', () => {
    const add = (employeeId: string, startsAt: string, endsAt: string, reason?: string) =>
      api.post(`/employees/${employeeId}/leave`).send({ startsAt, endsAt, reason });

    it("uses the business's time zone", async () => {
      const employee = await hire([colombo]);
      const saved = dataOf<ScheduleDto>(await add(employee.id, `${YEAR}-03-01T00:00`, `${YEAR}-03-02T00:00`, ' Medical ').expect(201));
      expect(saved.leave).toMatchObject([{ startsAt: `${YEAR}-03-01T00:00`, endsAt: `${YEAR}-03-02T00:00`, reason: 'Medical' }]);
      const stored = await t.prisma.employeeLeave.findUniqueOrThrow({ where: { id: saved.leave[0]!.id } });
      expect(stored.endsAt.toISOString()).toBe(`${YEAR}-03-01T18:30:00.000Z`);
      const audit = await t.prisma.auditLog.findMany({ where: { tenantId, action: 'employee.leave_added' } });
      expect(audit).toHaveLength(1);
      expect(JSON.stringify(audit)).not.toContain('Medical');
      const removed = await api.delete(`/employees/${employee.id}/leave/${saved.leave[0]!.id}`).expect(200);
      expect(dataOf<ScheduleDto>(removed).leave).toEqual([]);
    });

    it('rejects impossible, past and overlapping periods, even when sent together', async () => {
      const employee = await hire([colombo]);
      const cases = [
        [`${YEAR}-02-30T00:00`, `${YEAR}-03-02T00:00`, 'startsAt'],
        [`${YEAR}-03-02T00:00`, `${YEAR}-03-02T00:00`, 'endsAt'],
        ['2020-01-01T00:00', '2020-01-02T00:00', 'endsAt'],
        [`${YEAR}-01-01T00:00`, `${YEAR + 2}-01-01T00:00`, 'endsAt'],
      ] as const;
      for (const [from, to, field] of cases) expect(fieldsOf(await add(employee.id, from, to).expect(400))).toEqual([field]);
      const same = () => add(employee.id, `${YEAR}-05-01T09:00`, `${YEAR}-05-01T12:00`);
      expect((await Promise.all([same(), same(), same()])).map((r) => r.status).sort()).toEqual([201, 409, 409]);
      await add(employee.id, `${YEAR}-05-01T12:00`, `${YEAR}-05-01T13:00`).expect(201);
    });
  });

  describe('invitations', () => {
    const invite = async (body: object) => dataOf<InvitationDto>(await api.post('/invitations').send(body).expect(201));
    const accept = (user: TestUser, token: string) => t.as(user).post('/invitations/accept').send({ token });

    it('connects a new login to its staff profile, with access to their own schedule only', async () => {
      const employee = await hire([colombo]);
      const coworker = await hire([colombo], { fullName: 'Coworker' });
      const person = await t.register();
      await invite({ email: person.email.toUpperCase(), role: 'EMPLOYEE', employeeId: employee.id });
      const token = await t.mailedToken(person.email, 'Join Glow');
      const preview = await t.post('/invitations/preview', { token }).expect(200);
      expect(dataOf(preview)).toEqual({ businessName: 'Glow', email: person.email, role: 'EMPLOYEE' });
      expect(dataOf(await accept(person, token).expect(200))).toEqual({ tenantId });
      await accept(person, token).expect(400);

      const mine = t.as(person, tenantId);
      expect(dataOf(await mine.get('/my-schedule').expect(200))).toMatchObject({ fullName: 'Nimali' });
      expect(dataOf(await mine.get('/branches'))).toMatchObject({ total: 1 });
      for (const path of ['/employees', `/employees/${coworker.id}/schedule`, '/members', '/invitations']) {
        await mine.get(path).expect(403);
      }
      expect(dataOf<EmployeeDto>(await api.get(`/employees/${employee.id}`)).account).toEqual({ email: person.email, roles: ['EMPLOYEE'] });
      expect((await t.prisma.user.findUniqueOrThrow({ where: { id: person.id } })).emailVerifiedAt).not.toBeNull();
    });

    it('stops access when the staff member is deactivated or removed', async () => {
      const employee = await hire([colombo]);
      const person = await t.addMember(tenantId, ['EMPLOYEE']);
      await t.prisma.employee.update({ where: { id: employee.id }, data: { membershipId: person.membershipId } });
      const mine = t.as(person, tenantId);
      const path = `/employees/${employee.id}`;
      await api.put(path).send(staff([colombo], { status: 'INACTIVE' })).expect(200);
      expect(codeOf(await mine.get('/tenant').expect(403))).toBe('STAFF_INACTIVE');
      await api.put(path).send(staff([colombo])).expect(200);
      await mine.get('/tenant').expect(200);
      await api.delete(path).expect(200);
      expect(codeOf(await mine.get('/tenant').expect(403))).toBe('TENANT_ACCESS_DENIED');
      await api.get(path).expect(404);
    });

    it('never ends an owner’s access when their staff profile is removed', async () => {
      const employee = await hire([colombo]);
      const { membershipId } = (await t.prisma.tenantMembership.findFirstOrThrow({ where: { tenantId }, select: { id: true } })) && {
        membershipId: (await t.prisma.tenantMembership.findFirstOrThrow({ where: { tenantId } })).id,
      };
      await t.prisma.employee.update({ where: { id: employee.id }, data: { membershipId } });
      await api.get('/my-schedule').expect(200);
      await api.delete(`/employees/${employee.id}`).expect(200);
      await api.get('/tenant').expect(200);
      await api.get('/my-schedule').expect(404);
    });

    it('works only for the invited address, and only once when used twice together', async () => {
      const [person, stranger] = [await t.register(), await t.register()];
      await invite({ email: person.email, role: 'SALON_MANAGER', branchIds: [kandy] });
      const token = await t.mailedToken(person.email, 'Join Glow');
      expect(codeOf(await accept(stranger, token).expect(403))).toBe('WRONG_ACCOUNT');
      const results = await Promise.all([accept(person, token), accept(person, token)]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
      const branches = dataOf<{ items: { id: string }[] }>(await t.as(person, tenantId).get('/branches'));
      expect(branches.items.map((b) => b.id)).toEqual([kandy]);
    });

    it('can be sent again, cancelled and does not work after it expires', async () => {
      const person = await t.register();
      const invitation = await invite({ email: person.email, role: 'SALON_MANAGER', allBranches: true });
      const first = await t.mailedToken(person.email, 'Join Glow');
      expect(codeOf(await api.post('/invitations').send({ email: person.email, role: 'SALON_MANAGER', allBranches: true }).expect(409))).toBe('INVITATION_EXISTS');
      await api.post(`/invitations/${invitation.id}/resend`).expect(200);
      await accept(person, first).expect(400);
      await expect.poll(() => t.mailCount(person.email)).toBe(3);
      const second = await t.mailedToken(person.email, 'Join Glow');
      await t.prisma.invitation.update({ where: { id: invitation.id }, data: { expiresAt: new Date() } });
      await accept(person, second).expect(400);
      await api.delete(`/invitations/${invitation.id}`).expect(200);
      await api.delete(`/invitations/${invitation.id}`).expect(404);
      expect(dataOf(await api.get('/invitations'))).toEqual([]);
    });

    it('gives a returning member only what the new invitation says', async () => {
      const person = await t.addMember(tenantId, ['SALON_MANAGER', 'EMPLOYEE']);
      await api.delete(`/members/${person.membershipId}`).expect(200);
      const employee = await hire([colombo]);
      await invite({ email: person.email, role: 'EMPLOYEE', employeeId: employee.id });
      await accept(person, await t.mailedToken(person.email, 'Join Glow')).expect(200);
      const member = await t.prisma.membershipRole.findMany({ where: { membershipId: person.membershipId } });
      expect(member.map((r) => r.role)).toEqual(['EMPLOYEE']);
    });

    it('needs an owner, and cannot offer the owner role', async () => {
      const body = { email: 'new@salon.test', role: 'SALON_MANAGER', allBranches: true };
      for (const role of ['SALON_MANAGER', 'EMPLOYEE'] satisfies TenantRole[]) {
        await t.as(await t.addMember(tenantId, [role]), tenantId).post('/invitations').send(body).expect(403);
      }
      expect(fieldsOf(await api.post('/invitations').send({ ...body, role: 'SALON_OWNER' }).expect(400))).toEqual(['role']);
      expect(fieldsOf(await api.post('/invitations').send({ ...body, role: 'EMPLOYEE' }).expect(400))).toEqual(['employeeId']);
      expect(fieldsOf(await api.post('/invitations').send({ ...body, allBranches: false }).expect(400))).toEqual(['branchIds']);
      expect(codeOf(await api.post('/invitations').send({ ...body, email: owner.email }).expect(409))).toBe('ALREADY_MEMBER');
    });
  });
});
