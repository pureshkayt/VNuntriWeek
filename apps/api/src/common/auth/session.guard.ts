import { Inject, Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SESSION } from '@nutriweek/shared';

import { unauthorized } from '../errors/app-error.js';
import { IS_PUBLIC_KEY, type AuthenticatedRequest } from './types.js';
import { SESSION_SERVICE_TOKEN, SessionService } from './session.service.js';

/** Проверка сессии по HttpOnly cookie и загрузка пользователя в запрос. */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(SESSION_SERVICE_TOKEN) private readonly sessions: SessionService,
    @Inject(Reflector) private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const sessionToken = request.cookies?.[SESSION.cookieName];
    if (sessionToken) {
      const resolved = await this.sessions.resolve(sessionToken);
      if (resolved) {
        request.user = resolved.user;
        request.csrfToken = resolved.csrfToken;
        return true;
      }
      if (!isPublic) throw unauthorized('Сессия истекла или отозвана — войдите заново');
    }

    if (!isPublic) throw unauthorized();
    return true;
  }
}
