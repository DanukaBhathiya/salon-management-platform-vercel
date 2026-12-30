import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { BranchDto } from '../src/branches/branch.dto.js';
import type { PublicSalonDto, SalonProfileDto } from '../src/salon/salon.dto.js';
import type { ServiceCategoryDto, ServiceDto } from '../src/services/service.dto.js';
import { dataOf, errorOf, startTestApp, type TestApp } from './harness.js';

const HOURS = [{ weekday: 1, opens: '09:00', closes: '18:00' }];
const BRANCH = { name: 'Colombo 3', address: '10 Galle Road', city: 'Colombo', phone: '0112345678', openingHours: HOURS };
const SERVICE = { name: 'Haircut', durationMinutes: 45, price: '2500', branchIds: [] as string[] };
const PROFILE = { name: 'Glow', description: 'A friendly salon.', phone: '0771234567', categories: ['hair-salon'] };

describe('salon setup', () => {
  let t: TestApp;
  let a: Awaited<ReturnType<typeof openSalon>>;
  let b: Awaited<ReturnType<typeof openSalon>>;

  const openSalon = async (name: string) => {
    const { owner, tenantId } = await t.createTenant(name);
    const api = t.as(owner, tenantId);
    return {
      owner,
      tenantId,
      api,
      branch: async (body: object = {}) =>
        dataOf<BranchDto>(await api.post('/branches').send({ ...BRANCH, ...body }).expect(201)),
      service: async (body: object = {}) =>
        dataOf<ServiceDto>(await api.post('/services').send({ ...SERVICE, ...body }).expect(201)),
      category: async (categoryName: string) =>
        dataOf<ServiceCategoryDto>(await api.post('/service-categories').send({ name: categoryName }).expect(201)),
      profile: async () => dataOf<SalonProfileDto>(await api.get('/salon/profile').expect(200)),
      preview: async () => dataOf<PublicSalonDto>(await api.get('/salon/preview').expect(200)),
    };
  };
  const fieldsOf = (response: Parameters<typeof errorOf>[0]) => errorOf(response).errors.map((e) => e.field);

  beforeAll(async () => {
    t = await startTestApp(4);
  });
  beforeEach(async () => {
    await t.resetRateLimits();
    [a, b] = await Promise.all([openSalon('Salon A'), openSalon('Salon B')]);
  });
  afterAll(() => t?.close());

  describe('isolation', () => {
    it("cannot read, change or delete another tenant's records by ID", async () => {
      const [branch, service, category] = [await a.branch(), await a.service(), await a.category('Hair')];
      const attempts = [
        ['/branches', branch.id, BRANCH],
        ['/services', service.id, SERVICE],
        ['/service-categories', category.id, { name: 'Stolen' }],
      ] as const;
      for (const [path, id, body] of attempts) {
        if (path !== '/service-categories') await b.api.get(`${path}/${id}`).expect(404);
        await b.api.put(`${path}/${id}`).send({ ...body, name: 'Stolen' }).expect(404);
        await b.api.delete(`${path}/${id}`).expect(404);
      }
      expect(dataOf(await a.api.get(`/branches/${branch.id}`).expect(200))).toEqual(branch);
      expect(dataOf(await a.api.get(`/services/${service.id}`).expect(200))).toEqual(service);
      expect(dataOf(await a.api.get('/service-categories'))).toEqual([category]);
      for (const path of ['/branches', '/services']) {
        expect(dataOf(await b.api.get(path))).toMatchObject({ items: [], total: 0 });
      }
    });

    it("cannot link a service to another tenant's branch or category", async () => {
      const [branch, category] = [await a.branch(), await a.category('Hair')];
      const linked = await b.api.post('/services').send({ ...SERVICE, branchIds: [branch.id] }).expect(400);
      expect(fieldsOf(linked)).toEqual(['branchIds']);
      const categorized = await b.api.post('/services').send({ ...SERVICE, categoryId: category.id }).expect(400);
      expect(fieldsOf(categorized)).toEqual(['categoryId']);
      expect(await t.prisma.service.count({ where: { tenantId: b.tenantId } })).toBe(0);
    });

    it('is also enforced by the database', async () => {
      const [branch, service, category] = [await a.branch(), await b.service(), await a.category('Hair')];
      for (const tenantId of [a.tenantId, b.tenantId]) {
        await expect(
          t.prisma.serviceBranch.create({ data: { tenantId, serviceId: service.id, branchId: branch.id } }),
        ).rejects.toMatchObject({ code: 'P2003' });
      }
      await expect(
        t.prisma.service.update({ where: { id: service.id }, data: { categoryId: category.id } }),
      ).rejects.toMatchObject({ code: 'P2003' });
    });
  });

  it.each([
    ['SALON_MANAGER', { branch: 403, service: 201, profile: 403, publish: 403 }],
    ['EMPLOYEE', { branch: 403, service: 403, profile: 403, publish: 403 }],
  ] as const)('limits what a %s can change, while letting them read', async (role, expected) => {
    const api = t.as(await t.addMember(a.tenantId, [role]), a.tenantId);
    for (const path of ['/branches', '/services', '/service-categories', '/salon/profile', '/salon/preview']) {
      await api.get(path).expect(200);
    }
    expect({
      branch: (await api.post('/branches').send(BRANCH)).status,
      service: (await api.post('/services').send(SERVICE)).status,
      profile: (await api.put('/salon/profile').send({ ...PROFILE, slug: 'taken-over' })).status,
      publish: (await api.post('/salon/publish')).status,
    }).toEqual(expected);
  });

  describe('branches', () => {
    it('saves split opening hours in order, and replaces them on update', async () => {
      const branch = await a.branch({
        openingHours: [
          { weekday: 6, opens: '10:00', closes: '24:00' },
          { weekday: 1, opens: '14:00', closes: '18:00' },
          { weekday: 1, opens: '09:00', closes: '13:00' },
        ],
      });
      expect(branch.openingHours.map((h) => `${h.weekday} ${h.opens}-${h.closes}`)).toEqual([
        '1 09:00-13:00',
        '1 14:00-18:00',
        '6 10:00-24:00',
      ]);
      const updated = await a.api.put(`/branches/${branch.id}`).send({ ...BRANCH, phone: ' ', openingHours: [] }).expect(200);
      expect(dataOf(updated)).toMatchObject({ phone: null, openingHours: [] });
    });

    it('rejects invalid details', async () => {
      const cases = [
        [{ openingHours: [HOURS[0], { weekday: 1, opens: '17:00', closes: '20:00' }] }, 'openingHours'],
        [{ openingHours: [{ weekday: 8, opens: '09:00', closes: '18:00' }] }, 'openingHours.0.weekday'],
        [{ openingHours: [{ weekday: 1, opens: '9am', closes: '18:00' }] }, 'openingHours.0.opens'],
        [{ phone: '123' }, 'phone'],
        [{ status: 'ARCHIVED' }, 'status'],
        [{ tenantId: b.tenantId }, 'tenantId'],
        [{ name: '\0 ' }, 'name'],
      ] as const;
      for (const [change, field] of cases) {
        expect(fieldsOf(await a.api.post('/branches').send({ ...BRANCH, ...change }).expect(400))).toContain(field);
      }
    });

    it('archives instead of deleting, and takes the branch off its services', async () => {
      const branch = await a.branch();
      const service = await a.service({ branchIds: [branch.id] });
      await a.api.delete(`/branches/${branch.id}`).expect(200);
      await a.api.get(`/branches/${branch.id}`).expect(404);
      await a.api.put(`/branches/${branch.id}`).send(BRANCH).expect(404);
      expect(dataOf(await a.api.get(`/services/${service.id}`))).toMatchObject({ branchIds: [] });
      await a.api.put(`/services/${service.id}`).send({ ...SERVICE, branchIds: [branch.id] }).expect(400);
      expect(await t.prisma.branch.findUnique({ where: { id: branch.id } })).toMatchObject({ status: 'ARCHIVED' });
    });

    it('returns pages', async () => {
      for (const name of ['One', 'Two', 'Three']) await a.branch({ name });
      const page = dataOf<{ items: BranchDto[]; total: number }>(await a.api.get('/branches?page=2&pageSize=2').expect(200));
      expect(page.total).toBe(3);
      expect(page.items.map((x) => x.name)).toEqual(['Three']);
      await a.api.get('/branches?pageSize=1000').expect(400);
    });
  });

  describe('services', () => {
    it('keeps exact prices and uses the currency of the business', async () => {
      expect(await a.service({ price: '9999999999.99' })).toMatchObject({ price: '9999999999.99', currency: 'LKR' });
      expect(await a.service({ price: '0.1' })).toMatchObject({ price: '0.10' });
      for (const price of ['-1', '1.234', '1e3', '', 'NaN', 25, '10000000000']) {
        expect(fieldsOf(await a.api.post('/services').send({ ...SERVICE, price }).expect(400))).toContain('price');
      }
    });

    it('fixes the currency once a service has a price', async () => {
      await a.api.patch('/tenant').send({ currency: 'USD' }).expect(200);
      await a.service();
      expect(errorOf(await a.api.patch('/tenant').send({ currency: 'LKR' }).expect(409)).code).toBe('CURRENCY_LOCKED');
      await a.api.patch('/tenant').send({ currency: 'USD', name: 'Renamed' }).expect(200);
    });

    it('keeps services when their category is deleted, and refuses duplicate categories', async () => {
      const category = await a.category('Hair');
      const service = await a.service({ categoryId: category.id });
      expect(service.category).toEqual(category);
      expect(errorOf(await a.api.post('/service-categories').send({ name: 'Hair' }).expect(409)).code).toBe('CATEGORY_EXISTS');
      await b.category('Hair');
      await a.api.delete(`/service-categories/${category.id}`).expect(200);
      expect(dataOf(await a.api.get(`/services/${service.id}`))).toMatchObject({ category: null });
    });

    it('never links a service to a branch that is being archived', async () => {
      const [branch, service] = [await a.branch(), await a.service()];
      await Promise.all([
        a.api.put(`/services/${service.id}`).send({ ...SERVICE, branchIds: [branch.id] }),
        a.api.delete(`/branches/${branch.id}`),
      ]);
      expect(dataOf(await a.api.get(`/services/${service.id}`))).toMatchObject({ branchIds: [] });
    });
  });

  describe('profile and publishing', () => {
    const complete = async () => {
      const branch = await a.branch();
      const service = await a.service({ branchIds: [branch.id] });
      const employee = dataOf<{ id: string }>(
        await a.api
          .post('/employees')
          .send({ fullName: 'Nimali', phone: '0779999999', branchIds: [branch.id], serviceIds: [service.id] })
          .expect(201),
      );
      await a.api
        .put(`/employees/${employee.id}/schedule`)
        .send({ workingHours: [{ branchId: branch.id, weekday: 1, starts: '09:00', ends: '17:00', breaks: [] }] })
        .expect(200);
      await a.api.put('/salon/profile').send({ ...PROFILE, slug: `glow-${randomUUID()}` }).expect(200);
      return { branch, service, employee };
    };

    it('gives salons with the same name different addresses', async () => {
      const [first, second] = [await openSalon('Same Name'), await openSalon('Same Name')];
      expect((await first.profile()).slug).toBe('same-name');
      expect((await second.profile()).slug).toMatch(/^same-name-[0-9a-f]{6}$/);
    });

    it('refuses an address that is taken, malformed or a category that does not exist', async () => {
      const { slug } = await b.profile();
      const taken = await a.api.put('/salon/profile').send({ ...PROFILE, slug }).expect(409);
      expect(errorOf(taken)).toMatchObject({ code: 'SLUG_TAKEN', errors: [{ field: 'slug' }] });
      for (const bad of ['Has Space', '-x-', 'a--b', 'ab', '../admin']) {
        expect(fieldsOf(await a.api.put('/salon/profile').send({ ...PROFILE, slug: bad }).expect(400))).toContain('slug');
      }
      const unknown = await a.api.put('/salon/profile').send({ ...PROFILE, slug: 'fine-slug', categories: ['nope'] }).expect(400);
      expect(fieldsOf(unknown)).toEqual(['categories']);
      expect((await a.profile()).name).toBe('Salon A');
    });

    it('can be published only when every setup step is done', async () => {
      const pending = async () => (await a.profile()).onboarding.filter((s) => !s.done).map((s) => s.step);
      expect(await pending()).toEqual(['PROFILE', 'CATEGORY', 'BRANCH', 'SERVICE', 'STAFF']);
      expect(errorOf(await a.api.post('/salon/publish').expect(409)).code).toBe('ONBOARDING_INCOMPLETE');

      const closed = await a.branch({ openingHours: [] });
      await a.service({ branchIds: [closed.id] });
      expect(await pending()).toContain('BRANCH');
      expect(await pending()).toContain('SERVICE');

      await complete();
      expect(await pending()).toEqual([]);
      const published = dataOf<SalonProfileDto>(await a.api.post('/salon/publish').expect(200));
      expect(published.publishedAt).not.toBeNull();
      expect(dataOf(await a.api.post('/salon/publish').expect(200))).toEqual(published);
      expect(dataOf(await a.api.post('/salon/unpublish').expect(200))).toMatchObject({ publishedAt: null });
      const actions = await t.prisma.auditLog.findMany({ where: { tenantId: a.tenantId, action: { contains: 'publish' } } });
      expect(actions.map((x) => x.action).sort()).toEqual(['salon.published', 'salon.unpublished']);
    });

    it('previews only what customers may see', async () => {
      const { branch, service, employee } = await complete();
      const hiddenStaff = { branchIds: [branch.id], serviceIds: [] };
      await a.api.post('/employees').send({ fullName: 'Private person', isPublic: false, ...hiddenStaff }).expect(201);
      await a.api.post('/employees').send({ fullName: 'Away person', status: 'INACTIVE', ...hiddenStaff }).expect(201);
      const hidden = await a.branch({ name: 'Closed branch', status: 'INACTIVE' });
      await a.service({ name: 'Private', isPublic: false, branchIds: [branch.id] });
      await a.service({ name: 'Inactive', status: 'INACTIVE', branchIds: [branch.id] });
      await a.service({ name: 'Nowhere', branchIds: [hidden.id] });
      await a.api.put(`/services/${service.id}`).send({ ...SERVICE, branchIds: [branch.id, hidden.id] }).expect(200);

      const preview = await a.preview();
      expect(preview.categories).toEqual(['Hair salon']);
      expect(preview.branches.map((x) => x.name)).toEqual(['Colombo 3']);
      expect(preview.services).toEqual([
        {
          id: service.id,
          name: 'Haircut',
          description: null,
          category: null,
          durationMinutes: 45,
          price: '2500.00',
          branchIds: [branch.id],
        },
      ]);
      expect(preview.staff).toEqual([
        { id: employee.id, name: 'Nimali', jobTitle: null, photoUrl: null, branchIds: [branch.id], serviceIds: [service.id] },
      ]);
      expect(JSON.stringify(preview)).not.toMatch(new RegExp(`tenantId|status|buffer|0779999999|createdAt|${a.tenantId}|${a.owner.email}`));
    });
  });
});
