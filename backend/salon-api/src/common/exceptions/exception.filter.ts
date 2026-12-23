import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { getRequestContext } from '../logging/request-context.js';
import { ApiException } from './api.exception.js';

const GENERIC: Record<number, [code: string, message: string]> = {
  400: ['INVALID_REQUEST', 'The request is not valid.'],
  401: ['UNAUTHENTICATED', 'Sign in to continue.'],
  403: ['FORBIDDEN', 'You do not have permission to do this.'],
  404: ['NOT_FOUND', 'The requested resource was not found.'],
  413: ['PAYLOAD_TOO_LARGE', 'The request is too large.'],
};

/** Turns every failure into one response shape and hides unexpected causes. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exception');

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    if (response.headersSent) {
      response.end();
      return;
    }

    let status = this.statusOf(exception);
    let code: string;
    let message: string;
    if (exception instanceof ApiException) {
      ({ code, message } = exception);
    } else {
      if (status >= 500) {
        status = HttpStatus.INTERNAL_SERVER_ERROR;
        this.logger.error('Unhandled exception', exception instanceof Error ? exception.stack : undefined);
      }
      [code, message] =
        GENERIC[status] ??
        (status >= 500 ? ['INTERNAL_ERROR', 'Something went wrong. Please try again.'] : GENERIC[400]!);
    }

    response.status(status).json({
      success: false,
      code,
      message,
      errors: exception instanceof ApiException ? exception.errors : [],
      requestId: getRequestContext()?.requestId,
      timestamp: new Date().toISOString(),
    });
  }

  private statusOf(exception: unknown): number {
    if (exception instanceof HttpException) return exception.getStatus();
    // Express body-parser errors, such as malformed JSON, carry a 4xx status.
    const status = (exception as { status?: unknown } | null)?.status;
    return typeof status === 'number' && status >= 400 && status < 500 ? status : 500;
  }
}
