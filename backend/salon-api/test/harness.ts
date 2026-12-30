import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import pg from 'pg';
import request, { type Response } from 'supertest';
import { inject } from 'vitest';
import type { TenantRole } from '../src/generated/prisma/enums.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import type { RedisService } from '../src/redis/redis.service.js';

export const ORIGIN = 'http://localhost:5173';
export const PASSWORD = 'correct horse battery';

export interface TestUser {
  id: string;
  email: string;
  token: string;
  cookie: string;
}

export interface ErrorBody {
  code: string;
  message: string;
  errors: { field: string; message: string }[];
}

export const errorOf = (response: Response) => response.body as ErrorBody;
export const dataOf = <T>(response: Response) => (response.body as { data: T }).data;

/** The cookie as a browser would send it back. */
export function cookieOf(response: Response): string {
  const header = (response.headers['set-cookie'] as unknown as string[] | undefined)?.find((c) =>
    c.startsWith('refresh_token='),
  );
  if (!header) throw new Error('No refresh cookie was set');
  return header.split(';')[0]!;
}

/** Starts the API and worker on a private database and Redis database index. */
export async function startTestApp(redisIndex: number) {
  const services = inject('services');
  const database = `test_${redisIndex}`;
  const admin = new pg.Client({ connectionString: services.postgres.replace(/\/template$/, '/postgres') });
  await admin.connect();
  // Files run in parallel, and PostgreSQL allows one copy of a template at a time.
  await admin.query('SELECT pg_advisory_lock(1)');
  await admin.query(`CREATE DATABASE ${database} TEMPLATE template`);
  await admin.end();

  Object.assign(process.env, {
    DATABASE_URL: services.postgres.replace(/\/template$/, `/${database}`),
    REDIS_URL: `${services.redis}/${redisIndex}`,
    FRONTEND_ORIGIN: ORIGIN,
    WEB_APP_URL: ORIGIN,
    SWAGGER_ENABLED: 'true',
    BOOKING_LINK_SECRET: 'integration-test-booking-link-secret',
    JWT_ACCESS_SECRET: 'integration-test-secret-integration-test',
    SMTP_URL: services.smtp,
    MAIL_FROM: 'test@salon.test',
    TRUST_PROXY_HOPS: '1',
    STORAGE_URL: services.storage.url,
    STORAGE_SECRET_KEY: services.storage.key,
  });

  // Imported here because configuration is read when the modules load.
  const { AppModule } = await import('../src/app.module.js');
  const { WorkerModule } = await import('../src/worker.module.js');
  const { configureApp } = await import('../src/app.setup.js');
  const { PrismaService } = await import('../src/prisma/prisma.service.js');
  const { RedisService } = await import('../src/redis/redis.service.js');

  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: false });
  configureApp(app);
  await app.init();
  const worker: INestApplicationContext = await NestFactory.createApplicationContext(WorkerModule, { logger: false });
  const prisma: PrismaService = app.get(PrismaService);
  const redis: RedisService = app.get(RedisService);

  const http = () => request(app.getHttpServer());
  const as = (user: Pick<TestUser, 'token'>, tenantId?: string) => {
    const send = (method: 'get' | 'post' | 'put' | 'patch' | 'delete') => (path: string) => {
      const pending = http()[method](`/api/v1${path}`).set('Authorization', `Bearer ${user.token}`);
      return tenantId ? pending.set('X-Tenant-Id', tenantId) : pending;
    };
    return { get: send('get'), post: send('post'), put: send('put'), patch: send('patch'), delete: send('delete') };
  };
  const post = (path: string, body: object = {}, cookie?: string) => {
    const pending = http().post(`/api/v1${path}`).set('Origin', ORIGIN);
    return (cookie ? pending.set('Cookie', cookie) : pending).send(body);
  };

  const register = async (options: { verified?: boolean } = {}): Promise<TestUser> => {
    const email = `${randomUUID()}@salon.test`;
    const response = await post('/auth/register', { email, password: PASSWORD, fullName: 'Test User' }).expect(201);
    const { accessToken, user } = dataOf<{ accessToken: string; user: { id: string } }>(response);
    if (options.verified) await prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } });
    return { id: user.id, email, token: accessToken, cookie: cookieOf(response) };
  };

  const createTenant = async (name: string) => {
    const owner = await register({ verified: true });
    const response = await as(owner).post('/tenants').send({ name }).expect(201);
    const tenantId = dataOf<{ id: string }>(response).id;
    // Without limits. Plans have their own tests.
    const { id: planId } = await prisma.plan.findUniqueOrThrow({ where: { name: 'Business' } });
    await prisma.subscription.update({ where: { tenantId }, data: { planId } });
    return { owner, tenantId };
  };

  /** Skips the invitation, which has its own tests. Limited to some branches when they are given. */
  const addMember = async (tenantId: string, roles: TenantRole[], user?: TestUser, branchIds?: string[]) => {
    const member = user ?? (await register());
    const membership = await prisma.tenantMembership.create({
      data: {
        tenantId,
        userId: member.id,
        roles: { create: roles.map((role) => ({ role })) },
        allBranches: !branchIds,
        branches: { create: branchIds?.map((branchId) => ({ branch: { connect: { tenantId_id: { tenantId, id: branchId } } } })) },
      },
    });
    return { ...member, membershipId: membership.id };
  };

  /** Waits for the worker to deliver an email, then returns the token in its link. */
  const mailedToken = async (email: string, subject: string): Promise<string> => {
    const query = encodeURIComponent(`to:${email} subject:"${subject}"`);
    for (let attempt = 0; attempt < 50; attempt++) {
      const found = (await (await fetch(`${services.mailApi}/search?query=${query}`)).json()) as { messages: { ID: string }[] };
      if (found.messages[0]) {
        const mail = (await (await fetch(`${services.mailApi}/message/${found.messages[0].ID}`)).json()) as { Text: string };
        const token = /#token=([\w-]+)/.exec(mail.Text)?.[1];
        if (token) return token;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`No "${subject}" email arrived`);
  };
  const mailCount = async (email: string): Promise<number> => {
    const response = await fetch(`${services.mailApi}/search?query=${encodeURIComponent(`to:${email}`)}`);
    return ((await response.json()) as { messages: unknown[] }).messages.length;
  };

  const resetRateLimits = async () => {
    const keys = await redis.client.keys('rl:*');
    if (keys.length > 0) await redis.client.del(keys);
  };
  const close = async () => {
    await Promise.all([app.close(), worker.close()]);
  };

  return { app, worker, prisma, redisUrl: process.env.REDIS_URL!, http, as, post, register, createTenant, addMember, mailedToken, mailCount, resetRateLimits, close };
}

export type TestApp = Awaited<ReturnType<typeof startTestApp>>;
