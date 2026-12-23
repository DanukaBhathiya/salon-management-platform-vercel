import { ConfigModule } from '@nestjs/config';
import type { ClassConstructor } from 'class-transformer';
import { type BaseEnv, validateEnv } from './env.js';

export const appConfig = <T extends BaseEnv>(schema: ClassConstructor<T>) =>
  ConfigModule.forRoot({
    isGlobal: true,
    // Local development keeps one .env at the repository root.
    envFilePath: ['../../.env'],
    validate: (raw) => validateEnv(schema, raw),
  });
