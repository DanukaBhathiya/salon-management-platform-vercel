import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { validateEnv } from './env.js';

const valid = { DATABASE_URL: 'postgresql://u:p@localhost/db', REDIS_URL: 'redis://localhost' };

describe('validateEnv', () => {
  it('applies defaults and converts types', () => {
    const env = validateEnv({ ...valid, PORT: '8080', SWAGGER_ENABLED: 'true' });
    expect(env).toMatchObject({ PORT: 8080, SWAGGER_ENABLED: true, NODE_ENV: 'development' });
  });

  it('keeps Swagger off unless explicitly enabled', () => {
    expect(validateEnv(valid).SWAGGER_ENABLED).toBe(false);
    expect(validateEnv({ ...valid, SWAGGER_ENABLED: 'false' }).SWAGGER_ENABLED).toBe(false);
  });

  it('rejects missing connection settings', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL.*REDIS_URL/);
  });

  it('does not leak a bad value in the error', () => {
    expect(() => validateEnv({ ...valid, DATABASE_URL: 'mysql://u:hunter2@h/db' })).toThrow(
      expect.not.objectContaining({ message: expect.stringContaining('hunter2') as string }) as Error,
    );
  });
});
