import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { EmployeeDto } from '../src/employees/employee.dto.js';
import { cleanUpFiles } from '../src/media/file-cleanup.js';
import type { ImageDto, UploadDto } from '../src/media/media.dto.js';
import type { SalonProfileDto } from '../src/salon/salon.dto.js';
import { StorageProvider } from '../src/storage/storage-provider.js';
import { dataOf, errorOf, startTestApp, type TestApp } from './harness.js';

describe('images', () => {
  let t: TestApp;
  let api: ReturnType<TestApp['as']>;
  let tenantId: string;
  let storage: StorageProvider;
  let photo: Buffer;

  const start = async (kind = 'LOGO', path = '/salon/images') =>
    dataOf<UploadDto>(
      await api.post(path).send({ ...(path === '/salon/images' ? { kind } : {}), contentType: 'image/jpeg', sizeBytes: photo.length }).expect(201),
    );
  /** What the browser does. */
  const send = (url: string, content: Buffer = photo, contentType = 'image/jpeg') =>
    fetch(url, { method: 'PUT', headers: { 'Content-Type': contentType }, body: new Uint8Array(content) });
  const publish = async (kind = 'LOGO', path = '/salon/images') => {
    const upload = await start(kind, path);
    expect((await send(upload.uploadUrl)).status).toBe(200);
    return dataOf<ImageDto>(await api.post(`${path}/${upload.id}/complete`).expect(200));
  };
  const keyOf = (id: string) => `${tenantId}/${id}.webp`;
  const statusOf = async (url: string) => (await fetch(url)).status;
  const profile = async () => dataOf<SalonProfileDto>(await api.get('/salon/profile').expect(200));

  beforeAll(async () => {
    t = await startTestApp(6);
    storage = t.app.get(StorageProvider);
    photo = await sharp({ create: { width: 60, height: 40, channels: 3, background: '#c33' } })
      .withExif({ IFD0: { Artist: 'SECRET-ARTIST' } })
      .jpeg()
      .toBuffer();
  });
  beforeEach(async () => {
    await t.resetRateLimits();
    const tenant = await t.createTenant('Glow');
    tenantId = tenant.tenantId;
    api = t.as(tenant.owner, tenantId);
  });
  afterAll(() => t?.close());

  it('publishes a clean copy, and replaces the previous logo', async () => {
    const upload = await start();
    expect(errorOf(await api.post(`/salon/images/${upload.id}/complete`).expect(409)).code).toBe('UPLOAD_MISSING');
    expect((await send(upload.uploadUrl)).status).toBe(200);
    expect(await statusOf(storage.publicUrl(keyOf(upload.id)))).not.toBe(200);
    expect((await profile()).logo).toBeNull();

    const logo = dataOf<ImageDto>(await api.post(`/salon/images/${upload.id}/complete`).expect(200));
    const published = await fetch(logo.url);
    const content = Buffer.from(await published.arrayBuffer());
    expect(published.headers.get('content-type')).toBe('image/webp');
    expect(await sharp(content).metadata()).toMatchObject({ format: 'webp', width: 60, height: 40 });
    expect(content.includes('SECRET-ARTIST')).toBe(false);
    expect(await storage.readUpload(keyOf(upload.id))).toBeNull();

    const next = await publish();
    expect((await profile()).logo).toEqual(next);
    expect(await statusOf(logo.url)).not.toBe(200);
    await api.delete(`/salon/images/${next.id}`).expect(200);
    expect((await profile()).logo).toBeNull();
    expect(await statusOf(next.url)).not.toBe(200);
  });

  it('refuses files that are not images, whatever they claim to be', async () => {
    for (const body of [{ contentType: 'image/svg+xml' }, { sizeBytes: 11 * 1024 * 1024 }, { kind: 'EMPLOYEE_PHOTO' }]) {
      await api.post('/salon/images').send({ kind: 'LOGO', contentType: 'image/png', sizeBytes: 5, ...body }).expect(400);
    }
    const upload = await start();
    const refused = (await (await send(upload.uploadUrl, photo, 'text/html')).json()) as { code: string };
    expect(refused.code).toBe('InvalidMimeType');
    expect((await send(upload.uploadUrl, Buffer.from('<script>alert(1)</script>'))).status).toBe(200);
    expect(errorOf(await api.post(`/salon/images/${upload.id}/complete`).expect(400)).code).toBe('INVALID_IMAGE');
    expect(await storage.readUpload(keyOf(upload.id))).toBeNull();
    await api.post(`/salon/images/${upload.id}/complete`).expect(404);
  });

  it('does not store a file larger than it was allowed to be', async () => {
    const upload = await start();
    // The server answers before reading everything, and Node may then wait for the rest, so the reply is not checked.
    const response = await fetch(upload.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/jpeg' },
      body: new Uint8Array(11 * 1024 * 1024),
      signal: AbortSignal.timeout(5000),
    }).catch(() => null);
    expect(response?.ok ?? false).toBe(false);
    expect(await storage.readUpload(keyOf(upload.id))).toBeNull();
    expect(errorOf(await api.post(`/salon/images/${upload.id}/complete`).expect(409)).code).toBe('UPLOAD_MISSING');
  });

  it('cannot change a file through its upload address after it was checked', async () => {
    const upload = await start();
    await send(upload.uploadUrl);
    expect((await send(upload.uploadUrl, Buffer.from('other'))).status).not.toBe(200);
    const { url } = dataOf<ImageDto>(await api.post(`/salon/images/${upload.id}/complete`).expect(200));
    await send(upload.uploadUrl, Buffer.from('later'));
    expect(await sharp(Buffer.from(await (await fetch(url)).arrayBuffer())).metadata()).toMatchObject({ format: 'webp' });
  });

  it("cannot finish or delete another tenant's or another person's file", async () => {
    const pending = await start('GALLERY');
    await send(pending.uploadUrl);
    const logo = await publish();
    const other = await t.createTenant('Rival');
    const rival = t.as(other.owner, other.tenantId);
    await rival.post(`/salon/images/${pending.id}/complete`).expect(404);
    await rival.delete(`/salon/images/${logo.id}`).expect(404);

    const hire = async (fullName: string) =>
      dataOf<EmployeeDto>(await api.post('/employees').send({ fullName, branchIds: [], serviceIds: [] }).expect(201)).id;
    const [first, second] = [await hire('One'), await hire('Two')];
    const portrait = await publish('', `/employees/${first}/photo`);
    await api.delete(`/employees/${second}/photo/${portrait.id}`).expect(404);
    await api.delete(`/salon/images/${portrait.id}`).expect(404);
    await api.delete(`/employees/${first}/photo/${logo.id}`).expect(404);
    expect(dataOf<EmployeeDto>(await api.get(`/employees/${first}`)).photo).toEqual(portrait);
    expect(await statusOf(logo.url)).toBe(200);

    const manager = t.as(await t.addMember(tenantId, ['SALON_MANAGER']), tenantId);
    await manager.post('/salon/images').send({ kind: 'LOGO', contentType: 'image/png', sizeBytes: 5 }).expect(403);
  });

  it('limits the gallery', async () => {
    await t.prisma.fileObject.createMany({
      data: Array.from({ length: 19 }, (_, i) => ({
        tenantId,
        purpose: 'SALON_GALLERY' as const,
        objectKey: `${tenantId}/fake-${i}`,
        contentType: 'image/webp',
        sizeBytes: 1,
        status: 'READY' as const,
      })),
    });
    const uploads = [await start('GALLERY'), await start('GALLERY')];
    await Promise.all(uploads.map((u) => send(u.uploadUrl)));
    const results = await Promise.all(uploads.map((u) => api.post(`/salon/images/${u.id}/complete`)));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await profile()).gallery).toHaveLength(20);
  });

  it('cleans up abandoned and deleted files, and keeps the rest', async () => {
    const [abandoned, removed, kept] = [await start('GALLERY'), await publish('GALLERY'), await publish('GALLERY')];
    await send(abandoned.uploadUrl);
    await api.delete(`/salon/images/${removed.id}`).expect(200);
    const idsLeft = async () => (await t.prisma.fileObject.findMany({ where: { tenantId } })).map((f) => f.id).sort();
    await cleanUpFiles(t.prisma, storage);
    expect(await idsLeft()).toEqual([abandoned.id, removed.id, kept.id].sort());

    const later = new Date(Date.now() + 4 * 3_600_000);
    await cleanUpFiles(t.prisma, storage, later);
    expect(await idsLeft()).toEqual([kept.id]);
    expect(await storage.readUpload(keyOf(abandoned.id))).toBeNull();
    expect(await statusOf(kept.url)).toBe(200);
    expect(await cleanUpFiles(t.prisma, storage, later)).toBe(0);
  });
});
