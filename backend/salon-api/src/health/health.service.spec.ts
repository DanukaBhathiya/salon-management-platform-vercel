import { Logger } from '@nestjs/common';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { RedisService } from '../redis/redis.service.js';
import { HealthService } from './health.service.js';

const build = (db: () => Promise<unknown>, redis: () => Promise<unknown>) =>
  new HealthService(
    { $queryRaw: db } as unknown as PrismaService,
    { client: { ping: redis } } as unknown as RedisService,
  );
const up = () => Promise.resolve(1);
const down = () => Promise.reject(new Error('secret-host refused'));

describe('HealthService', () => {
  beforeAll(() => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  it('is ok when both dependencies respond', async () => {
    expect(await build(up, up).check()).toMatchObject({ status: 'ok', database: 'up', redis: 'up' });
  });

  it.each([
    ['database', down, up, { database: 'down', redis: 'up' }],
    ['redis', up, down, { database: 'up', redis: 'down' }],
  ])('is unavailable when %s fails, without exposing the cause', async (_name, db, redis, expected) => {
    const result = await build(db, redis).check();
    expect(result).toMatchObject({ status: 'unavailable', ...expected });
    expect(JSON.stringify(result)).not.toContain('secret-host');
  });
});
