import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';

import { CONFIG_TOKEN, ConfigService } from '../../common/config/config.service.js';
import { PRISMA_TOKEN } from '../../common/db/prisma.service.js';
import type { PrismaService } from '../../common/db/prisma.service.js';
import { badRequest, conflict, integrationUnavailable, notFound, unauthorized } from '../../common/errors/app-error.js';

export const TELEGRAM_SERVICE_TOKEN = 'TELEGRAM_SERVICE';

const LINK_TTL_MS = 15 * 60 * 1000;

export interface TelegramLinkCode {
  code: string;
  expiresAt: string;
  botUsername: string | null;
  deepLink: string | null;
}

@Injectable()
export class TelegramService {
  constructor(
    @Inject(PRISMA_TOKEN) private readonly db: PrismaService,
    @Inject(CONFIG_TOKEN) private readonly config: ConfigService,
  ) {}

  /**
   * Код привязки: подпись HMAC по SESSION_SECRET, без хранения в БД.
   * Если бот не настроен, deep link построить невозможно — честно возвращаем
   * 503 INTEGRATION_UNAVAILABLE вместо ответа с deepLink: null.
   */
  async createLinkCode(userId: string): Promise<TelegramLinkCode> {
    const botToken = this.config.env.TELEGRAM_BOT_TOKEN;
    const botUsername = this.config.env.TELEGRAM_BOT_USERNAME;
    if (!botToken || !botUsername) {
      throw integrationUnavailable(
        'Привязка Telegram недоступна: бот не настроен',
        { requiredEnv: ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_BOT_USERNAME'] },
      );
    }

    const expiresAt = Date.now() + LINK_TTL_MS;
    const nonce = randomBytes(8).toString('hex');
    const payload = `${userId}.${expiresAt}.${nonce}`;
    const signature = this.sign(payload);
    const code = `${Buffer.from(payload, 'utf8').toString('base64url')}.${signature}`;
    return {
      code,
      expiresAt: new Date(expiresAt).toISOString(),
      botUsername,
      deepLink: `https://t.me/${botUsername}?startapp=${encodeURIComponent(code)}`,
    };
  }

  /** Внутренний вызов от бота: проверяем код и привязываем аккаунт Telegram. */
  async link(input: { telegramUserId: string; code: string; botUsername?: string }, internalToken: string | undefined) {
    this.assertInternalToken(internalToken);

    const userId = this.verifyCode(input.code);
    const telegramUserId = BigInt(input.telegramUserId);

    const existing = await this.db.telegramAccount.findUnique({ where: { userId }, include: { user: { select: { id: true } } } });
    if (existing && existing.telegramUserId !== telegramUserId) {
      throw conflict('К аккаунту уже привязан другой Telegram-профиль');
    }

    const row = await this.db.telegramAccount.upsert({
      where: { userId },
      create: {
        userId,
        telegramUserId,
        botUsername: input.botUsername ?? this.config.env.TELEGRAM_BOT_USERNAME ?? 'nutriweek_bot',
      },
      update: {
        telegramUserId,
        botUsername: input.botUsername ?? this.config.env.TELEGRAM_BOT_USERNAME ?? 'nutriweek_bot',
        lastSeenAt: new Date(),
      },
    });

    return { linked: true as const, userId: row.userId, telegramUserId: row.telegramUserId.toString() };
  }

  async status(userId: string) {
    const account = await this.db.telegramAccount.findUnique({ where: { userId } });
    return {
      linked: Boolean(account),
      botUsername: account?.botUsername ?? null,
      linkedAt: account ? account.linkedAt.toISOString() : null,
      lastSeenAt: account?.lastSeenAt ? account.lastSeenAt.toISOString() : null,
      botConfigured: Boolean(this.config.env.TELEGRAM_BOT_TOKEN && this.config.env.TELEGRAM_BOT_USERNAME),
    };
  }

  async unlink(userId: string) {
    const account = await this.db.telegramAccount.findUnique({ where: { userId } });
    if (!account) throw notFound('Привязка Telegram не найдена');
    await this.db.telegramAccount.delete({ where: { userId } });
    return { unlinked: true as const };
  }

  /** Ищет пользователя по telegram id (нужно боту для /start без кода). */
  async lookupByTelegram(telegramUserId: string, internalToken: string | undefined) {
    this.assertInternalToken(internalToken);
    if (!/^\d{1,20}$/.test(telegramUserId)) throw badRequest('telegramUserId должен быть числом');
    const account = await this.db.telegramAccount.findUnique({ where: { telegramUserId: BigInt(telegramUserId) } });
    if (!account) return { linked: false as const, userId: null };
    await this.db.telegramAccount.update({ where: { id: account.id }, data: { lastSeenAt: new Date() } });
    return { linked: true as const, userId: account.userId };
  }

  private assertInternalToken(internalToken: string | undefined): void {
    const expected = this.config.env.INTERNAL_API_TOKEN;
    if (!expected) {
      throw integrationUnavailable(
        'Привязка Telegram недоступна: не настроен INTERNAL_API_TOKEN',
        { requiredEnv: ['INTERNAL_API_TOKEN'] },
      );
    }
    if (!internalToken || !constantTimeEquals(internalToken, expected)) {
      throw unauthorized('Внутренний вызов не авторизован: проверьте заголовок x-internal-token');
    }
  }

  private verifyCode(code: string): string {
    const parts = String(code ?? '').split('.');
    if (parts.length !== 2) throw badRequest('Код привязки неверен');
    let payload: string;
    try {
      payload = Buffer.from(parts[0]!, 'base64url').toString('utf8');
    } catch {
      throw badRequest('Код привязки неверен');
    }
    const [userId, expiresAtRaw, nonce] = payload.split('.');
    if (!userId || !expiresAtRaw || !nonce) throw badRequest('Код привязки неверен');
    const expiresAt = Number(expiresAtRaw);
    if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) throw badRequest('Код привязки истёк: запросите новый');
    if (!constantTimeEquals(this.sign(payload), parts[1] ?? '')) throw badRequest('Код привязки неверен');
    return userId;
  }

  private sign(payload: string): string {
    return createHmac('sha256', this.config.env.SESSION_SECRET).update(payload).digest('hex');
  }
}

function constantTimeEquals(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}
