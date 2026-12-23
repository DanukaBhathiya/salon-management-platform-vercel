import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { runWithRequestContext } from './request-context.js';

const logger = new Logger('Http');
const SAFE_ID = /^[\w-]{8,64}$/;

/** Assigns a correlation ID and logs each request, without its query string, headers or body. */
export function requestLogging(request: Request, response: Response, next: NextFunction): void {
  const supplied = request.get('x-request-id');
  const requestId = supplied && SAFE_ID.test(supplied) ? supplied : randomUUID();
  response.setHeader('X-Request-Id', requestId);

  runWithRequestContext({ requestId }, () => {
    const start = performance.now();
    const { method, path } = request;
    response.on('finish', () => {
      logger.log({ method, path, status: response.statusCode, durationMs: Math.round(performance.now() - start) });
    });
    next();
  });
}
