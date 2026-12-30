import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { ApiEnv, validateEnv, WorkerEnv } from './env.js';

const base = { DATABASE_URL: 'postgresql://u:p@localhost/db', REDIS_URL: 'redis://localhost', STORAGE_URL: 'http://localhost/storage/v1', STORAGE_SECRET_KEY: 'key', BOOKING_LINK_SECRET: 'b'.repeat(32) };
const api = { ...base, JWT_ACCESS_SECRET: 'x'.repeat(32) };

describe('validateEnv', () => {
  it('applies defaults and converts types', () => {
    const env = validateEnv(ApiEnv, { ...api, PORT: '8080', SWAGGER_ENABLED: 'true' });
    expect(env).toMatchObject({ PORT: 8080, SWAGGER_ENABLED: true, NODE_ENV: 'development', TRUST_PROXY_HOPS: 0 });
  });

  it('keeps Swagger off unless explicitly enabled', () => {
    expect(validateEnv(ApiEnv, api).SWAGGER_ENABLED).toBe(false);
    expect(validateEnv(ApiEnv, { ...api, SWAGGER_ENABLED: 'false' }).SWAGGER_ENABLED).toBe(false);
  });

  it('rejects missing connection settings', () => {
    expect(() => validateEnv(ApiEnv, {})).toThrow(/JWT_ACCESS_SECRET/);
    expect(() => validateEnv(ApiEnv, {})).toThrow(/DATABASE_URL/);
  });

  it('rejects a weak signing secret without revealing it', () => {
    const attempt = () => validateEnv(ApiEnv, { ...api, JWT_ACCESS_SECRET: 'hunter2' });
    expect(attempt).toThrow(/at least 32/);
    expect(attempt).not.toThrow(/hunter2/);
  });

  it('requires mail settings only in the worker', () => {
    expect(() => validateEnv(WorkerEnv, base)).toThrow(/SMTP_URL/);
    expect(() => validateEnv(WorkerEnv, { ...base, SMTP_URL: 'smtp://localhost', MAIL_FROM: 'a@b.test' })).not.toThrow();
  });
});
