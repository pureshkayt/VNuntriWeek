import { Inject, Injectable } from '@nestjs/common';
import { PRIVACY, type LoginInput, type RegisterInput, type ChangePasswordInput } from '@nutriweek/shared';

import { PRISMA_TOKEN } from '../../common/db/prisma.service.js';
import type { PrismaService } from '../../common/db/prisma.service.js';
import { CONFIG_TOKEN, type ConfigService } from '../../common/config/config.service.js';
import { AUDIT_SERVICE_TOKEN, AuditService } from '../../common/audit/audit.service.js';
import { PASSWORD_SERVICE_TOKEN, PasswordService } from '../../common/security/password.service.js';
import { SESSION_SERVICE_TOKEN, SessionService, type RequestMeta } from '../../common/auth/session.service.js';
import { hashIp, hashUserAgent, randomToken } from '../../common/security/crypto.js';
import { conflict, notFound, unauthorized, unprocessable } from '../../common/errors/app-error.js';
import type { IssuedSession } from '../../common/auth/session-cookies.js';
import type { AuthUser } from '../../common/auth/types.js';

export const AUTH_SERVICE_TOKEN = 'AUTH_SERVICE';

export interface AuthUserView {
  id: string;
  email: string;
  displayName: string;
  role: string;
  timezone: string;
  locale: string;
  consentVersion: string | null;
  createdAt: Date;
}

export interface AuthResult {
  user: AuthUserView;
  session: IssuedSession;
}

export const normalizeEmail = (email: string): string => email.trim().toLowerCase();

@Injectable()
export class AuthService {
  constructor(
    @Inject(PRISMA_TOKEN) private readonly db: PrismaService,
    @Inject(CONFIG_TOKEN) private readonly config: ConfigService,
    @Inject(AUDIT_SERVICE_TOKEN) private readonly audit: AuditService,
    @Inject(PASSWORD_SERVICE_TOKEN) private readonly passwords: PasswordService,
    @Inject(SESSION_SERVICE_TOKEN) private readonly sessions: SessionService,
  ) {}

  async register(input: RegisterInput, meta: RequestMeta): Promise<AuthResult> {
    const emailNormalized = normalizeEmail(input.email);
    const existing = await this.db.user.findUnique({ where: { emailNormalized } });
    if (existing && !existing.deletedAt) {
      throw conflict('Пользователь с таким email уже зарегистрирован');
    }

    const passwordHash = await this.passwords.hash(input.password);
    const now = new Date();
    const ipHash = meta.ip ? hashIp(this.config.env.SESSION_SECRET, meta.ip) : null;

    const user = await this.db.user.create({
      data: {
        email: emailNormalized,
        emailNormalized,
        passwordHash,
        displayName: input.displayName.trim(),
        timezone: input.timezone,
        consentVersion: input.consentVersion,
        consentAt: now,
        consentRecords: {
          create: PRIVACY.purposes.map((purpose) => ({
            purpose,
            version: input.consentVersion,
            ipHash,
          })),
        },
      },
    });

    await this.audit.record({
      actorUserId: user.id,
      action: 'auth.register',
      entity: 'user',
      entityId: user.id,
      meta: { consentVersion: input.consentVersion, purposes: PRIVACY.purposes.length },
      ipHash,
    });

    const session = await this.sessions.issue(user.id, meta);
    return { user: toView(user), session };
  }

  /**
   * Гостевой вход: создаёт временный аккаунт без email-подтверждения и пароля,
   * который пользователь знает или может ввести. Данные гостя живут в рамках
   * сессии; явного согласия на обработку ПДн у гостя нет (consent-поля пусты).
   * Регистрация с настоящим email остаётся отдельным сознательным шагом.
   */
  async createGuest(meta: RequestMeta): Promise<AuthResult> {
    const suffix = randomToken(12);
    const emailNormalized = `guest-${suffix}@guest.nutriweek.local`;
    // Пароль генерируется случайным и никому не сообщается: вход гостя — по cookie-сессии.
    const passwordHash = await this.passwords.hash(randomToken(24));

    const user = await this.db.user.create({
      data: {
        email: emailNormalized,
        emailNormalized,
        passwordHash,
        displayName: 'Гость',
        timezone: 'Europe/Moscow',
        // consentVersion/consentAt остаются пустыми: согласия гость не давал.
      },
    });

    await this.audit.record({
      actorUserId: user.id,
      action: 'auth.guest_session',
      entity: 'user',
      entityId: user.id,
      meta: { ephemeral: true },
    });

    const session = await this.sessions.issue(user.id, meta);
    return { user: toView(user), session };
  }

  async login(input: LoginInput, meta: RequestMeta): Promise<AuthResult> {
    const emailNormalized = normalizeEmail(input.email);
    const user = await this.db.user.findUnique({ where: { emailNormalized } });

    if (!user || user.deletedAt) {
      // Проверка «в пустую» сохраняет то же время ответа, чтобы нельзя было перечислять email.
      await this.passwords.verifyDummy(input.password);
      throw unauthorized('Неверный email или пароль');
    }

    const passwordOk = await this.passwords.verify(user.passwordHash, input.password);
    if (!passwordOk) throw unauthorized('Неверный email или пароль');

    if (user.status !== 'ACTIVE') {
      throw unauthorized('Аккаунт заблокирован или помечен к удалению');
    }

    if (await this.passwords.needsRehash(user.passwordHash)) {
      await this.db.user.update({
        where: { id: user.id },
        data: { passwordHash: await this.passwords.hash(input.password) },
      });
    }

    const ipHash = meta.ip ? hashIp(this.config.env.SESSION_SECRET, meta.ip) : null;
    await this.audit.record({
      actorUserId: user.id,
      action: 'auth.login',
      entity: 'user',
      entityId: user.id,
      meta: { userAgentHash: hashUserAgent(meta.userAgent) },
      ipHash,
    });

    const session = await this.sessions.issue(user.id, meta);
    return { user: toView(user), session };
  }

  async logout(user: AuthUser, meta: RequestMeta): Promise<void> {
    await this.sessions.revokeForUser(user.sessionId, user.id);
    await this.audit.record({
      actorUserId: user.id,
      action: 'auth.logout',
      entity: 'session',
      entityId: user.sessionId,
      meta: { userAgentHash: hashUserAgent(meta.userAgent) },
      ipHash: meta.ip ? hashIp(this.config.env.SESSION_SECRET, meta.ip) : null,
    });
  }

  async currentUser(userId: string): Promise<AuthUserView> {
    const user = await this.db.user.findFirst({ where: { id: userId, deletedAt: null } });
    if (!user) throw notFound('Пользователь не найден');
    return toView(user);
  }

  async changePassword(user: AuthUser, input: ChangePasswordInput): Promise<{ revokedSessions: number }> {
    const account = await this.db.user.findFirst({ where: { id: user.id, deletedAt: null } });
    if (!account) throw notFound('Пользователь не найден');

    if (!(await this.passwords.verify(account.passwordHash, input.currentPassword))) {
      throw unprocessable('Текущий пароль указан неверно');
    }
    if (input.currentPassword === input.newPassword) {
      throw unprocessable('Новый пароль не должен совпадать с текущим');
    }

    await this.db.user.update({
      where: { id: account.id },
      data: { passwordHash: await this.passwords.hash(input.newPassword) },
    });
    const revokedSessions = await this.sessions.revokeAllForUser(account.id, user.sessionId);

    await this.audit.record({
      actorUserId: account.id,
      action: 'auth.password_change',
      entity: 'user',
      entityId: account.id,
      meta: { revokedSessions },
    });

    return { revokedSessions };
  }

  async listSessions(user: AuthUser) {
    const sessions = await this.sessions.listForUser(user.id);
    return sessions.map((session) => ({ ...session, current: session.id === user.sessionId }));
  }

  async revokeSession(user: AuthUser, sessionId: string): Promise<void> {
    const revoked = await this.sessions.revokeForUser(sessionId, user.id);
    if (!revoked) throw notFound('Сессия не найдена или уже отозвана');
    await this.audit.record({
      actorUserId: user.id,
      action: 'auth.session_revoke',
      entity: 'session',
      entityId: sessionId,
    });
  }

  async requestPasswordReset(email: string): Promise<void> {
    // Честная позиция: сброс пароля требует почтового канала. Без SMTP-доступа операция
    // недоступна и не имитируется. См. INTEGRATIONS.md (внешние блоке́ры).
    const account = await this.db.user.findUnique({ where: { emailNormalized: normalizeEmail(email) } });
    if (account && !account.deletedAt) {
      await this.audit.record({
        actorUserId: account.id,
        action: 'auth.password_reset_requested',
        entity: 'user',
        entityId: account.id,
        meta: { mailTransport: this.config.env.SMTP_HOST ? 'configured' : 'not_configured' },
      });
    }
    if (!this.config.env.SMTP_HOST || !this.config.env.MAIL_FROM) {
      throw notFound(
        'Сброс пароля недоступен: не настроен почтовый канал (SMTP_HOST/MAIL_FROM). Восстановите пароль через администратора.',
      );
    }
  }
}

function toView(user: {
  id: string;
  email: string;
  displayName: string;
  role: string;
  timezone: string;
  locale: string;
  consentVersion: string | null;
  createdAt: Date;
}): AuthUserView {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    timezone: user.timezone,
    locale: user.locale,
    consentVersion: user.consentVersion,
    createdAt: user.createdAt,
  };
}
