import { execFileSync } from 'node:child_process';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { RedisContainer } from '@testcontainers/redis';
import { GenericContainer, Network, Wait } from 'testcontainers';
import type { TestProject } from 'vitest/node';
import { SignJWT } from 'jose';
import { setupBuckets } from '../src/storage/setup.js';

export interface Services {
  postgres: string;
  redis: string;
  smtp: string;
  mailApi: string;
  storage: { url: string; key: string };
}

declare module 'vitest' {
  export interface ProvidedContext {
    services: Services;
  }
}

/** Starts the dependencies once. Each test file then gets its own copy of the migrated database. */
export default async function setup(project: TestProject) {
  const network = await new Network().start();
  const startDatabase = async () => {
    const container = await new PostgreSqlContainer('postgres:17-alpine')
      .withDatabase('template')
      .withNetwork(network)
      .withNetworkAliases('postgres')
      .start();
    await container.exec(['createdb', '-U', container.getUsername(), 'storage']);
    // The storage server's migrations refer to this role by name.
    await container.exec(['createuser', '-U', container.getUsername(), '--superuser', 'postgres']);
    return container;
  };
  const [postgres, redis, mail] = await Promise.all([
    startDatabase(),
    new RedisContainer('redis:8-alpine').start(),
    new GenericContainer('axllent/mailpit:v1.35')
      .withExposedPorts(1025, 8025)
      .withWaitStrategy(Wait.forHttp('/readyz', 8025))
      .start(),
  ]);
  // The real Supabase Storage server, so that the provider is tested against its actual behaviour.
  const storageSecret = 'integration-test-storage-secret-32-chars';
  const key = await new SignJWT({ role: 'service_role' })
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime('1d')
    .sign(new TextEncoder().encode(storageSecret));
  const startStorage = new GenericContainer('supabase/storage-api:v1.112.8')
    .withNetwork(network)
    .withEnvironment({
      DATABASE_URL: `postgresql://${postgres.getUsername()}:${postgres.getPassword()}@postgres:5432/storage`,
      DB_INSTALL_ROLES: 'true',
      AUTH_JWT_SECRET: storageSecret,
      ANON_KEY: key,
      SERVICE_KEY: key,
      STORAGE_BACKEND: 'file',
      FILE_STORAGE_BACKEND_PATH: '/tmp/files',
      STORAGE_FILE_BACKEND_PATH: '/tmp/files',
      TENANT_ID: 'local',
      REGION: 'local',
      GLOBAL_S3_BUCKET: 'local',
      FILE_SIZE_LIMIT: '20971520',
      UPLOAD_SIGNED_URL_EXPIRATION_TIME: '7200',
    })
    .withExposedPorts(5000)
    .withWaitStrategy(Wait.forHttp('/status', 5000))
    .start();
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], {
    stdio: 'pipe',
    env: { ...process.env, DIRECT_URL: postgres.getConnectionUri() },
  });
  const storage = await startStorage;
  const storageUrl = `http://${storage.getHost()}:${storage.getMappedPort(5000)}`;
  await setupBuckets({
    STORAGE_URL: storageUrl,
    STORAGE_SECRET_KEY: key,
    STORAGE_PUBLIC_BUCKET: 'public-media',
    STORAGE_PRIVATE_BUCKET: 'private-uploads',
  });
  project.provide('services', {
    storage: { url: storageUrl, key },
    postgres: postgres.getConnectionUri(),
    redis: redis.getConnectionUrl(),
    smtp: `smtp://${mail.getHost()}:${mail.getMappedPort(1025)}`,
    mailApi: `http://${mail.getHost()}:${mail.getMappedPort(8025)}/api/v1`,
  });
  return async () => {
    await storage.stop();
    await Promise.all([postgres.stop(), redis.stop(), mail.stop()]);
    await network.stop();
  };
}
