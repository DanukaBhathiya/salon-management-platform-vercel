import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppLogger } from './common/logging/app-logger.js';
import { WorkerModule } from './worker.module.js';

const app = await NestFactory.createApplicationContext(WorkerModule, {
  logger: new AppLogger(),
});
// On SIGTERM, Nest closes BullMQ workers, which finish active jobs first.
app.enableShutdownHooks();
new Logger('Worker').log('Worker started');
