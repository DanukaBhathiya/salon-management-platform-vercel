import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import type { INestApplication, INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { RedisContainer, type StartedRedisContainer } from '@testcontainers/redis';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaService as PrismaServiceType } from '../src/prisma/prisma.service.js';
import { pingWorker } from '../src/queue/ping.js';

describe('API and worker against real PostgreSQL and Redis', () => {
  let postgres: StartedPostgreSqlContainer;
  let redis: StartedRedisContainer;
  let app: INestApplication<App>;
  let worker: INestApplicationContext;
  let prisma: PrismaServiceType;

  beforeAll(async () => {
    [postgres, redis] = await Promise.all([
      new PostgreSqlContainer('postgres:17-alpine').start(),
      new RedisContainer('redis:8-alpine').start(),
    ]);
    // Real environment variables take precedence over any local .env file.
    process.env.DATABASE_URL = process.env.DIRECT_URL = postgres.getConnectionUri();
    process.env.REDIS_URL = redis.getConnectionUrl();
    process.env.FRONTEND_ORIGIN = 'http://localhost:5173';
    process.env.SWAGGER_ENABLED = 'true';
    execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], { stdio: 'pipe' });

    // Imported here because configuration is read when the modules load.
    const { AppModule } = await import('../src/app.module.js');
    const { WorkerModule } = await import('../src/worker.module.js');
    const { configureApp } = await import('../src/app.setup.js');
    const { PrismaService } = await import('../src/prisma/prisma.service.js');
    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app);
    await app.init();
    worker = await NestFactory.createApplicationContext(WorkerModule, { logger: false });
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await Promise.all([app?.close(), worker?.close()]);
    await Promise.all([postgres?.stop(), redis?.stop()]);
  });

  it('serves liveness', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(response.body).toMatchObject({ status: 'ok' });
  });

  it('reports both dependencies ready', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);
    expect(response.body).toMatchObject({ status: 'ok', database: 'up', redis: 'up' });
  });

  it('allows only the configured browser origin', async () => {
    const from = (origin: string) => request(app.getHttpServer()).get('/api/v1/health').set('Origin', origin);
    expect((await from('http://localhost:5173')).headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect((await from('https://evil.example')).headers['access-control-allow-origin']).not.toBe('https://evil.example');
  });

  it('documents the health endpoint in OpenAPI', async () => {
    const response = await request(app.getHttpServer()).get('/api/docs-json').expect(200);
    expect((response.body as { paths: object }).paths).toHaveProperty(['/api/v1/health']);
  });

  it('applies the initial migration', async () => {
    const saved = await prisma.systemSetting.create({ data: { key: 'test', value: { enabled: true } } });
    expect(saved.id).toMatch(/^[0-9a-f-]{36}$/);
    await expect(prisma.systemSetting.create({ data: { key: 'test', value: 1 } })).rejects.toMatchObject({
      code: 'P2002',
    });
  });

  it('processes a queued job in the worker', async () => {
    expect(await pingWorker(redis.getConnectionUrl())).toMatchObject({ database: 'up' });
  });

  // Keep last: it shuts the worker down.
  it('finishes an active job, including its database work, before shutting down', async () => {
    const { PrismaService } = await import('../src/prisma/prisma.service.js');
    const workerPrisma = worker.get(PrismaService);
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

    const result = pingWorker(redis.getConnectionUrl());
    await started;
    await worker.close();

    expect(await result).toMatchObject({ database: 'up' });
    expect(events).toEqual(['job finished', 'database disconnected']);
  });
});
