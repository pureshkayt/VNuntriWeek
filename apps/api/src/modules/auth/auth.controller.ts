import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Param, Post, Req, Res } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { RATE_LIMIT, registerSchema, loginSchema, changePasswordSchema, requestPasswordResetSchema, idSchema } from '@nutriweek/shared';
import type {
  ChangePasswordInput,
  LoginInput,
  RegisterInput,
  RequestPasswordResetInput,
} from '@nutriweek/shared';
import type { Response } from 'express';

import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { AUTH_SERVICE_TOKEN, AuthService } from './auth.service.js';
import { CONFIG_TOKEN, type ConfigService } from '../../common/config/config.service.js';
import { clearSessionCookies, setSessionCookies } from '../../common/auth/session-cookies.js';
import { CurrentUser, Public, RateLimit, type AuthUser, type AuthenticatedRequest } from '../../common/auth/types.js';
import { randomToken } from '../../common/security/crypto.js';
import { SESSION } from '@nutriweek/shared';

const metaOf = (request: AuthenticatedRequest) => ({
  userAgent: request.headers['user-agent'],
  ip: request.ip,
});

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AUTH_SERVICE_TOKEN) private readonly auth: AuthService,
    @Inject(CONFIG_TOKEN) private readonly config: ConfigService,
  ) {}

  @Public()
  @Get('csrf')
  @ApiOperation({ summary: 'Получить CSRF-токен для double-submit (нужен перед входом)' })
  csrf(@Req() request: AuthenticatedRequest, @Res({ passthrough: true }) response: Response): { csrfToken: string } {
    const existing = request.cookies?.[SESSION.csrfCookieName];
    const token = existing ?? randomToken(24);
    const maxAge = request.cookies?.[SESSION.cookieName] ? SESSION.ttlMs : 15 * 60_000;
    response.cookie(SESSION.csrfCookieName, token, {
      httpOnly: false,
      sameSite: 'lax',
      secure: this.config.cookieSecure,
      maxAge,
      path: '/',
    });
    return { csrfToken: token };
  }

  @Public()
  @RateLimit({ windowMs: RATE_LIMIT.authWindowMs, max: RATE_LIMIT.authMax })
  @Post('register')
  @ApiOperation({ summary: 'Регистрация пользователя (Argon2id, согласие обязательно)' })
  @ApiCreatedResponse({ description: 'Пользователь создан, сессия установлена cookie' })
  @ApiBadRequestResponse({ description: 'Данные не прошли Zod-проверку' })
  async register(
    @Body(new ZodValidationPipe(registerSchema)) input: RegisterInput,
    @Req() request: AuthenticatedRequest,
    @Res() response: Response,
  ): Promise<void> {
    const result = await this.auth.register(input, metaOf(request));
    setSessionCookies(response, result.session, this.config);
    response.status(201).json({ user: result.user });
  }

  @Public()
  @RateLimit({ windowMs: RATE_LIMIT.authWindowMs, max: RATE_LIMIT.authMax })
  @Post('guest')
  @ApiOperation({ summary: 'Гостевой вход: временный аккаунт без регистрации (сессия cookie)' })
  @ApiCreatedResponse({ description: 'Гостевой аккаунт создан, сессия установлена cookie' })
  async guest(@Req() request: AuthenticatedRequest, @Res() response: Response): Promise<void> {
    const result = await this.auth.createGuest(metaOf(request));
    setSessionCookies(response, result.session, this.config);
    response.status(201).json({ user: result.user });
  }

  @Public()
  @RateLimit({ windowMs: RATE_LIMIT.authWindowMs, max: RATE_LIMIT.authMax })
  @Post('login')
  @ApiOperation({ summary: 'Вход: устанавливает HttpOnly сессионную cookie и CSRF-cookie' })
  @ApiUnauthorizedResponse({ description: 'Неверные данные или неактивный аккаунт' })
  async login(
    @Body(new ZodValidationPipe(loginSchema)) input: LoginInput,
    @Req() request: AuthenticatedRequest,
    @Res() response: Response,
  ): Promise<void> {
    const result = await this.auth.login(input, metaOf(request));
    setSessionCookies(response, result.session, this.config);
    response.status(200).json({ user: result.user });
  }

  @Post('logout')
  @ApiOperation({ summary: 'Выход: отзывает текущую сессию и очищает cookies' })
  async logout(@CurrentUser() user: AuthUser, @Req() request: AuthenticatedRequest, @Res() response: Response): Promise<void> {
    await this.auth.logout(user, metaOf(request));
    clearSessionCookies(response, this.config);
    response.status(204).end();
  }

  @Get('session')
  @ApiOperation({ summary: 'Текущий пользователь по сессии' })
  @ApiUnauthorizedResponse({ description: 'Сессия отсутствует или истекла' })
  session(@CurrentUser() user: AuthUser): { user: AuthUser } {
    return { user };
  }

  @Post('password/change')
  // Смена пароля не создаёт ресурс: Nest по умолчанию отвечает 201 на POST, здесь нужен 200.
  @HttpCode(HttpStatus.OK)
  @RateLimit({ windowMs: RATE_LIMIT.defaultWindowMs, max: 10 })
  @ApiOperation({ summary: 'Смена пароля (остальные сессии отзываются)' })
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(changePasswordSchema)) input: ChangePasswordInput,
  ): Promise<{ revokedSessions: number }> {
    return this.auth.changePassword(user, input);
  }

  @Get('sessions')
  @ApiOperation({ summary: 'Список активных сессий пользователя' })
  listSessions(@CurrentUser() user: AuthUser): Promise<unknown> {
    return this.auth.listSessions(user);
  }

  @Delete('sessions/:id')
  @ApiOperation({ summary: 'Отозвать конкретную сессию' })
  async revokeSession(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) sessionId: string,
  ): Promise<{ revoked: true }> {
    await this.auth.revokeSession(user, sessionId);
    return { revoked: true };
  }

  @Public()
  @RateLimit({ windowMs: RATE_LIMIT.authWindowMs, max: 5 })
  @Post('password/reset')
  @ApiOperation({
    summary: 'Запрос сброса пароля',
    description: 'Требует почтовый канал. Без SMTP возвращает 404 с объяснением — операция не имитируется.',
  })
  async requestReset(
    @Body(new ZodValidationPipe(requestPasswordResetSchema)) input: RequestPasswordResetInput,
  ): Promise<{ accepted: boolean }> {
    await this.auth.requestPasswordReset(input.email);
    return { accepted: true };
  }
}
