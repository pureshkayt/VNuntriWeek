import { Inject, Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { forbidden, unauthorized } from '../errors/app-error.js';
import { ROLES_KEY, type AppRole, type AuthenticatedRequest } from './types.js';

/** Ограничение доступа по роли (USER/ADMIN). Работает вместе с SessionGuard. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<AppRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user) throw unauthorized();
    if (!required.includes(request.user.role)) throw forbidden('Нужны права администратора');
    return true;
  }
}
