import { Inject, Injectable, Logger } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RATE_LIMIT } from '@nutriweek/shared';

import { CONFIG_TOKEN, type ConfigService } from '../config/config.service.js';
import { rateLimited } from '../errors/app-error.js';
import { RATE_LIMIT_KEY, type RateLimitRule, type AuthenticatedRequest } from './types.js';

/**
 * Ограничение частоты запросов в памяти процесса.
 * Этого достаточно для одного экземпляра API; при горизонтальном масштабировании
 * нужен Redis (в проекте он опционален и не подключён — см. DEPLOYMENT.md).
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly logger = new Logger(RateLimitGuard.name);
  private readonly hits = new Map<string, { count: number; resetAt: number }>();

  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(CONFIG_TOKEN) private readonly config: ConfigService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    if (!this.config.env.RATE_LIMIT_ENABLED) return true;

    const rule =
      this.reflector.getAllAndOverride<RateLimitRule>(RATE_LIMIT_KEY, [context.getHandler(), context.getClass()]) ??
      { windowMs: RATE_LIMIT.defaultWindowMs, max: RATE_LIMIT.defaultMax };

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const identity = request.user?.id ?? request.ip ?? 'anon';
    const key = `${context.getClass().name}.${context.getHandler().name}:${identity}`;

    const now = Date.now();
    if (this.hits.size > 10_000) this.pruneExpired(now);

    const entry = this.hits.get(key);
    if (!entry || entry.resetAt <= now) {
      this.hits.set(key, { count: 1, resetAt: now + rule.windowMs });
      return true;
    }

    entry.count += 1;
    if (entry.count > rule.max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      this.logger.warn(`Превышен лимит ${rule.max} за ${rule.windowMs / 1000} с: ${key}`);
      throw rateLimited('Слишком много запросов, попробуйте позже', retryAfterSeconds);
    }
    return true;
  }

  private pruneExpired(now: number): void {
    for (const [key, entry] of this.hits) {
      if (entry.resetAt <= now) this.hits.delete(key);
    }
  }
}
