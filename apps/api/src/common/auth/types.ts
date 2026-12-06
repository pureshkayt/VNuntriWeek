import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

export type AppRole = 'USER' | 'ADMIN';

/** Пользователь, которого SessionGuard кладёт в запрос. */
export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: AppRole;
  sessionId: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  csrfToken?: string;
  requestId?: string;
}

export interface RateLimitRule {
  windowMs: number;
  max: number;
}

export const IS_PUBLIC_KEY = 'nw:isPublic';
export const ROLES_KEY = 'nw:roles';
export const RATE_LIMIT_KEY = 'nw:rateLimit';

/** Маркер публичного маршрута (регистрация, вход, health). */
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC_KEY, true);

export const Roles = (...roles: AppRole[]): MethodDecorator & ClassDecorator => SetMetadata(ROLES_KEY, roles);

export const RateLimit = (rule: RateLimitRule): MethodDecorator & ClassDecorator => SetMetadata(RATE_LIMIT_KEY, rule);

/** Инжект пользователя из запроса: @CurrentUser() user: AuthUser. */
export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext): AuthUser => {
  const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
  return request.user as AuthUser;
});
