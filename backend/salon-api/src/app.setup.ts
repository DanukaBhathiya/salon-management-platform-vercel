import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { ResponseInterceptor } from './common/api/response.js';
import { AllExceptionsFilter } from './common/exceptions/exception.filter.js';
import { requestLogging } from './common/logging/request-logging.middleware.js';
import { createValidationPipe } from './common/validation/validation.pipe.js';
import type { ApiEnv } from './config/env.js';
import { allowedOrigins } from './config/origins.js';

/** HTTP configuration shared by the real server and the integration tests. */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get<ConfigService<ApiEnv, true>>(ConfigService);

  app.set('trust proxy', config.get<number>('TRUST_PROXY_HOPS'));
  app.setGlobalPrefix('api/v1');
  app.use(requestLogging);
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({
    origin: allowedOrigins(config),
    credentials: true,
    exposedHeaders: ['X-Request-Id', 'Retry-After'],
  });
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(new ResponseInterceptor(app.get(Reflector)));
  app.enableShutdownHooks();

  if (config.get<boolean>('SWAGGER_ENABLED')) {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('Salon Management API')
        .setVersion('1')
        .addBearerAuth()
        .addCookieAuth('refresh_token')
        .build(),
    );
    SwaggerModule.setup('api/docs', app, document);
  }
}
