import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { AppLogger } from './common/logging/app-logger.js';
import type { ApiEnv } from './config/env.js';

const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: new AppLogger() });
configureApp(app);
await app.listen(app.get<ConfigService<ApiEnv, true>>(ConfigService).get<number>('PORT'), '0.0.0.0');
