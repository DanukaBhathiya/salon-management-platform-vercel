import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { pingWorker } from '../src/queue/ping.js';
import { errorOf, startTestApp, type TestApp } from './harness.js';

describe('platform', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await startTestApp(1);
  });
  afterAll(() => t?.close());

  it('serves liveness and readiness without the response envelope', async () => {
    expect((await t.http().get('/api/v1/health').expect(200)).body).toMatchObject({ status: 'ok' });
    expect((await t.http().get('/api/v1/health/ready').expect(200)).body).toMatchObject({ database: 'up', redis: 'up' });
  });

  it('allows only the configured browser origin', async () => {
    const from = (origin: string) => t.http().get('/api/v1/health').set('Origin', origin);
    expect((await from('http://localhost:5173')).headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect((await from('https://evil.example')).headers['access-control-allow-origin']).toBeUndefined();
  });

  it('uses one error shape for unknown routes, malformed JSON and invalid fields', async () => {
    const missing = await t.http().get('/api/v1/nope').expect(404);
    expect(missing.body).toMatchObject({ success: false, code: 'NOT_FOUND', errors: [] });

    const malformed = await t
      .http()
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":')
      .expect(400);
    expect(malformed.body).toMatchObject({ success: false, code: 'INVALID_REQUEST' });
    expect(JSON.stringify(malformed.body)).not.toMatch(/JSON|position/);

    const invalid = await t.post('/auth/register', { email: 'nope', password: 'short', fullName: ' ' }).expect(400);
    expect(errorOf(invalid).code).toBe('VALIDATION_FAILED');
    expect(new Set(errorOf(invalid).errors.map((e) => e.field))).toEqual(new Set(['email', 'password', 'fullName']));
  });

  it('hides the cause of unexpected errors', async () => {
    const prisma = t.app.get(PrismaService);
    const original = Object.getOwnPropertyDescriptor(prisma, '$transaction');
    Object.defineProperty(prisma, '$transaction', {
      configurable: true,
      value: () => Promise.reject(new Error('relation "secret_table" does not exist')),
    });
    try {
      const response = await t
        .post('/auth/register', { email: 'boom@salon.test', password: 'long enough password', fullName: 'Boom' })
        .expect(500);
      expect(errorOf(response).code).toBe('INTERNAL_ERROR');
      expect(response.text).not.toContain('secret_table');
    } finally {
      if (original) Object.defineProperty(prisma, '$transaction', original);
      else delete (prisma as { $transaction?: unknown }).$transaction;
    }
  });

  it('returns a request ID, keeping a safe one and replacing an unsafe one', async () => {
    const send = (id: string) => t.http().get('/api/v1/health').set('X-Request-Id', id);
    expect((await send('trace-12345678')).headers['x-request-id']).toBe('trace-12345678');
    expect((await send('bad id {injected}')).headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('processes a queued job in the worker', async () => {
    expect(await pingWorker(t.redisUrl)).toMatchObject({ database: 'up' });
  });

  // Keep last: it shuts the worker down.
  it('finishes an active job, including its database work, before shutting down', async () => {
    const workerPrisma = t.worker.get(PrismaService);
    const events: string[] = [];
    const disconnect = workerPrisma.$disconnect.bind(workerPrisma);
    let jobStarted!: () => void;
    const started = new Promise<void>((resolve) => (jobStarted = resolve));
    Object.assign(workerPrisma, {
      $queryRaw: async () => {
        jobStarted();
        await workerPrisma.$queryRawUnsafe('SELECT pg_sleep(1)::text');
        events.push('job finished');
      },
      $disconnect: async () => {
        events.push('database disconnected');
        await disconnect();
      },
    });

    const result = pingWorker(t.redisUrl);
    await started;
    await t.worker.close();

    expect(await result).toMatchObject({ database: 'up' });
    expect(events).toEqual(['job finished', 'database disconnected']);
  });
});
