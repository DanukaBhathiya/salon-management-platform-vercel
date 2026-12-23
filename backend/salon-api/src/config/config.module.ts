import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './env.js';

export const AppConfigModule = ConfigModule.forRoot({
  isGlobal: true,
  // Local development keeps one .env at the repository root.
  envFilePath: ['../../.env'],
  validate: validateEnv,
});
