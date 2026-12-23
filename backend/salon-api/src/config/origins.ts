import type { ConfigService } from '@nestjs/config';
import type { ApiEnv } from './env.js';

export const allowedOrigins = (config: ConfigService<ApiEnv, true>): string[] =>
  config
    .get<string>('FRONTEND_ORIGIN')
    .split(',')
    .map((origin) => origin.trim());
