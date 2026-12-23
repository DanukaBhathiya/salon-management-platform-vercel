import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { jwtVerify, SignJWT } from 'jose';
import type { ApiEnv } from '../config/env.js';

export const ACCESS_TOKEN_SECONDS = 15 * 60;
const ISSUER = 'salon-api';
const AUDIENCE = 'salon-web';

export interface AccessClaims {
  userId: string;
  sessionId: string;
}

@Injectable()
export class AccessTokenService {
  private readonly key: Uint8Array;

  constructor(config: ConfigService<ApiEnv, true>) {
    this.key = new TextEncoder().encode(config.get<string>('JWT_ACCESS_SECRET'));
  }

  sign({ userId, sessionId }: AccessClaims): Promise<string> {
    return new SignJWT({ sid: sessionId })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(`${ACCESS_TOKEN_SECONDS}s`)
      .sign(this.key);
  }

  async verify(token: string): Promise<AccessClaims | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, { algorithms: ['HS256'], issuer: ISSUER, audience: AUDIENCE });
      return typeof payload.sub === 'string' && typeof payload.sid === 'string'
        ? { userId: payload.sub, sessionId: payload.sid }
        : null;
    } catch {
      return null;
    }
  }
}
