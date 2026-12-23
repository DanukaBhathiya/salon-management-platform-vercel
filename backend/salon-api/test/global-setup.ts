import { execFileSync } from 'node:child_process';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { RedisContainer } from '@testcontainers/redis';
import { GenericContainer, Wait } from 'testcontainers';
import type { TestProject } from 'vitest/node';

export interface Services {
  postgres: string;
  redis: string;
  smtp: string;
  mailApi: string;
}

declare module 'vitest' {
  export interface ProvidedContext {
    services: Services;
  }
}

/** Starts the dependencies once. Each test file then gets its own copy of the migrated database. */
export default async function setup(project: TestProject) {
  const [postgres, redis, mail] = await Promise.all([
    new PostgreSqlContainer('postgres:17-alpine').withDatabase('template').start(),
    new RedisContainer('redis:8-alpine').start(),
    new GenericContainer('axllent/mailpit:v1.35')
      .withExposedPorts(1025, 8025)
      .withWaitStrategy(Wait.forHttp('/readyz', 8025))
      .start(),
  ]);
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], {
    stdio: 'pipe',
    env: { ...process.env, DIRECT_URL: postgres.getConnectionUri() },
  });
  project.provide('services', {
    postgres: postgres.getConnectionUri(),
    redis: redis.getConnectionUrl(),
    smtp: `smtp://${mail.getHost()}:${mail.getMappedPort(1025)}`,
    mailApi: `http://${mail.getHost()}:${mail.getMappedPort(8025)}/api/v1`,
  });
  return async () => {
    await Promise.all([postgres.stop(), redis.stop(), mail.stop()]);
  };
}
