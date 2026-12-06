import { Inject, Injectable } from '@nestjs/common';
import { SESSION } from '@nutriweek/shared';

import { PRISMA_TOKEN } from '../db/prisma.service.js';
import type { PrismaService } from '../db/prisma.service.js';
import { CONFIG_TOKEN, type ConfigService } from '../config/config.service.js';
import { hashIp, hashUserAgent, randomToken, sha256 } from '../security/crypto.js';
import type { AuthUser } from './types.js';
import type { IssuedSession } from './session-cookies.js';

export const SESSION_SERVICE_TOKEN = 'SESSION_SERVICE';

export interface RequestMeta {
  userAgent?: string;
  ip?: string;
}

export interface PublicSession {
  id: string;
  createdAt: Date;
  expiresAt: Date;
  userAgent: string | null;
  current: boolean;
}

@Injectable()
export class SessionService {
  constructor(
    @Inject(PRISMA_TOKEN) private readonly db: PrismaService,
    @Inject(CONFIG_TOKEN) private readonly config: ConfigService,
  ) {}

  async issue(userId: string, meta: RequestMeta): Promise<IssuedSession> {
    const sessionToken = randomToken(32);
    const csrfToken = randomToken(24);
    const expiresAt = new Date(Date.now() + SESSION.ttlMs);

    const record = await this.db.session.create({
      data: {
        userId,
        tokenHash: sha256(sessionToken),
        csrfToken,
        userAgent: hashUserAgent(meta.userAgent),
        ipHash: meta.ip ? hashIp(this.config.env.SESSION_SECRET, meta.ip) : null,
        expiresAt,
      },
    });

    return { sessionId: record.id, sessionToken, csrfToken, expiresAt: record.expiresAt };
  }

  /** Возвращает пользователя только для живой, не отозванной и не просроченной сессии. */
  async resolve(sessionToken: string): Promise<{ user: AuthUser; csrfToken: string } | null> {
    const session = await this.db.session.findUnique({
      where: { tokenHash: sha256(sessionToken) },
      include: { user: true },
    });
    if (!session) return null;
    if (session.revokedAt) return null;
    if (session.expiresAt.getTime() <= Date.now()) return null;
    if (session.user.deletedAt) return null;
    if (session.user.status !== 'ACTIVE') return null;

    return {
      user: {
        id: session.user.id,
        email: session.user.email,
        displayName: session.user.displayName,
        role: session.user.role,
        sessionId: session.id,
      },
      csrfToken: session.csrfToken,
    };
  }

  async listForUser(userId: string): Promise<PublicSession[]> {
    const sessions = await this.db.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return sessions.map((session) => ({
      id: session.id,
      createdAt: session.createdAt,
      expiresAt: session.expiresAt,
      userAgent: session.userAgent,
      current: false,
    }));
  }

  async revokeForUser(sessionId: string, userId: string): Promise<boolean> {
    const result = await this.db.session.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return result.count > 0;
  }

  async revokeAllForUser(userId: string, exceptSessionId?: string): Promise<number> {
    const result = await this.db.session.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
      },
      data: { revokedAt: new Date() },
    });
    return result.count;
  }

  async revokeByTokenHash(sessionToken: string): Promise<void> {
    await this.db.session.updateMany({
      where: { tokenHash: sha256(sessionToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
