import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CookieOptions, Request, Response } from 'express';
import { ApiException } from '../common/exceptions/api.exception.js';
import type { ApiEnv } from '../config/env.js';
import { allowedOrigins } from '../config/origins.js';
import type { IssuedSession } from './session.service.js';

const NAME = 'refresh_token';

/** SameSite=Strict, so the web app and API must share a parent domain in production. */
const options = (): CookieOptions => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict',
  path: '/api/v1/auth',
});

export const setRefreshCookie = (response: Response, session: IssuedSession): void => {
  response.cookie(NAME, session.refreshToken, { ...options(), expires: session.expiresAt });
};
export const clearRefreshCookie = (response: Response): void => {
  response.clearCookie(NAME, options());
};
export const readRefreshCookie = (request: Request): string | undefined => {
  const value = (request.cookies as Record<string, unknown> | undefined)?.[NAME];
  return typeof value === 'string' ? value : undefined;
};

/** CSRF defence for the routes authenticated by cookie. Browsers always send Origin on POST. */
@Injectable()
export class TrustedOriginGuard implements CanActivate {
  private readonly origins: string[];

  constructor(config: ConfigService<ApiEnv, true>) {
    this.origins = allowedOrigins(config);
  }

  canActivate(context: ExecutionContext): boolean {
    const origin = context.switchToHttp().getRequest<Request>().get('origin');
    if (origin && !this.origins.includes(origin)) {
      throw new ApiException(HttpStatus.FORBIDDEN, 'UNTRUSTED_ORIGIN', 'This request came from an untrusted site.');
    }
    return true;
  }
}
