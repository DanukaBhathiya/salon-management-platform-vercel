import { createHash } from 'node:crypto';
import { type CanActivate, type ExecutionContext, HttpStatus, Injectable, Logger, SetMetadata, UseGuards, applyDecorators } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { RedisService } from '../../redis/redis.service.js';
import { ApiException } from '../exceptions/api.exception.js';
import { normalizeEmail } from '../validation/email.js';

export interface RateLimitRule {
  by: 'ip' | 'email' | 'email-ip' | 'user';
  limit: number;
  windowSeconds: number;
}

const RULES = 'rate-limit-rules';

// Atomic, so a crash cannot leave a counter without an expiry.
const HIT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return {count, redis.call('TTL', KEYS[1])}`;

/** Counts requests in Redis, so limits hold across all API instances. */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly logger = new Logger(RateLimitGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly redis: RedisService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const rules = this.reflector.get<RateLimitRule[]>(RULES, context.getHandler());
    const request = context.switchToHttp().getRequest<Request>();
    const route = `${context.getClass().name}.${context.getHandler().name}`;

    for (const rule of rules) {
      const subject = this.subjectOf(rule, request);
      if (!subject) continue;
      const [count, ttl] = await this.hit(`rl:${route}:${rule.by}:${subject}`, rule.windowSeconds);
      if (count > rule.limit) {
        context.switchToHttp().getResponse<Response>().setHeader('Retry-After', Math.max(ttl, 1));
        throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, 'RATE_LIMITED', 'Too many attempts. Please try again later.');
      }
    }
    return true;
  }

  private async hit(key: string, windowSeconds: number): Promise<[number, number]> {
    try {
      return (await this.redis.client.eval(HIT, 1, key, windowSeconds)) as [number, number];
    } catch (error) {
      // Fail closed: these endpoints must not become open to brute force.
      this.logger.error('Rate limiter unavailable', error instanceof Error ? error.stack : undefined);
      throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, 'SERVICE_UNAVAILABLE', 'Please try again in a moment.');
    }
  }

  private subjectOf(rule: RateLimitRule, request: Request): string | undefined {
    if (rule.by === 'user') return request.auth?.userId;
    if (rule.by === 'ip') return request.ip;
    // Runs before validation, so the body can be anything.
    const email = (request.body as { email?: unknown } | undefined)?.email;
    if (typeof email !== 'string') return undefined;
    // Hashed so Redis holds no email addresses.
    const hash = createHash('sha256').update(normalizeEmail(email)).digest('hex');
    return rule.by === 'email' ? hash : `${hash}:${request.ip}`;
  }
}

export const RateLimit = (...rules: RateLimitRule[]) =>
  applyDecorators(SetMetadata(RULES, rules), UseGuards(RateLimitGuard));
