import { Telegraf } from 'telegraf';

import type { ApiFailure, LinkResponse, TelegramApi } from './api.js';
import type { BotConfig } from './config.js';

export interface BotLogger {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

/**
 * Минимальный «взгляд» на обновление Telegram, достаточный обработчикам.
 * Нужен, чтобы логику команд можно было тестировать без Telegram-обновлений.
 */
export interface CommandView {
  readonly telegramUserId: string | null;
  /** Всё, что пользователь передал после команды (например `startapp=<код>`). */
  readonly payload: string | null;
  reply(text: string): Promise<unknown>;
}

export interface CommandDeps {
  readonly api: TelegramApi;
  readonly botUsername: string;
  readonly apiBaseUrl: string;
  readonly log: BotLogger;
}

/** Форма, которую реально использует адаптер (Telegraf Context ей удовлетворяет). */
export interface TelegramCommandContext {
  payload?: string;
  from?: { id?: number } | undefined;
  reply(text: string): Promise<unknown>;
}

const STARTAPP_PREFIX = /^startapp=/i;

export function toCommandView(ctx: TelegramCommandContext): CommandView {
  const fromId = ctx.from?.id;
  const telegramUserId =
    typeof fromId === 'number' && Number.isSafeInteger(fromId) && fromId > 0 ? String(fromId) : null;
  const payload = typeof ctx.payload === 'string' ? ctx.payload.trim() : '';
  return {
    telegramUserId,
    payload: payload.length > 0 ? payload : null,
    reply: (text: string) => ctx.reply(text),
  };
}

/**
 * Deep-link API строит `https://t.me/<bot>?startapp=<код>`, Telegram доставляет
 * его сообщением `/start startapp=<код>` (payload = `startapp=<код>`).
 */
export function extractLinkCode(payload: string | null): string | null {
  if (payload === null) return null;
  const code = payload.replace(STARTAPP_PREFIX, '').trim();
  return code.length > 0 ? code : null;
}

function requiredEnvFromDetails(details: unknown): string | null {
  if (typeof details !== 'object' || details === null) return null;
  const raw = (details as { requiredEnv?: unknown }).requiredEnv;
  if (!Array.isArray(raw)) return null;
  const names = raw.filter((item): item is string => typeof item === 'string');
  return names.length > 0 ? names.join(', ') : null;
}

/** Текст ответа по реальной ошибке API: никаких «демо-ответов». */
export function failureText(failure: ApiFailure, deps: Pick<CommandDeps, 'apiBaseUrl'>): string {
  switch (failure.code) {
    case 'NETWORK_TIMEOUT':
      return `NutriWeek API не ответил вовремя (${failure.message}). Попробуйте позже.`;
    case 'NETWORK_ERROR':
      return (
        `NutriWeek API недоступен: ${failure.message}\n` +
        `Проверьте, что API запущен и доступен по адресу ${deps.apiBaseUrl}.`
      );
    case 'UNAUTHORIZED':
      return (
        'Сервис отклонил запрос бота (UNAUTHORIZED). ' +
        'Проверьте INTERNAL_API_TOKEN: значения в apps/bot/.env и apps/api/.env должны совпадать.'
      );
    case 'INTEGRATION_UNAVAILABLE': {
      const requiredEnv = requiredEnvFromDetails(failure.details);
      return (
        'Сервис недоступен: привязка Telegram сейчас невозможна. ' +
        `Ответ API: ${failure.message}` +
        (requiredEnv === null ? '' : ` Не настроено на стороне API: ${requiredEnv}.`)
      );
    }
    case 'CONFLICT':
      return (
        `К аккаунту NutriWeek уже привязан другой Telegram-профиль (${failure.message}). ` +
        'Отвяжите прежний профиль в веб-версии (DELETE /api/v1/telegram/link) и повторите попытку.'
      );
    case 'VALIDATION_ERROR': {
      if (/ист[ёе]к/i.test(failure.message)) {
        return (
          'Код привязки истёк — запросите новый в веб-версии NutriWeek. ' +
          'Код одноразовый и действует 15 минут.'
        );
      }
      return `Код привязки не принят: ${failure.message} Запросите новый код в веб-версии NutriWeek.`;
    }
    case 'NOT_FOUND':
      return `Не найдено: ${failure.message}`;
    default:
      return `Сервис ответил ошибкой ${failure.code}${failure.status === null ? '' : ` (HTTP ${failure.status})`}: ${failure.message}`;
  }
}

const NO_USER_ID_TEXT =
  'Не удалось определить ваш Telegram-идентификатор, поэтому привязку выполнить нельзя. ' +
  'Напишите боту прямо в Telegram (не через пересылку сообщений).';

function linkedText(data: LinkResponse, botUsername: string): string {
  return [
    'Привязка выполнена ✅',
    `Telegram-аккаунт связан с аккаунтом NutriWeek ${data.userId}.`,
    `Telegram ID: ${data.telegramUserId}.`,
    `Бот: @${botUsername}. Проверка: /status`,
  ].join('\n');
}

function notLinkedText(botUsername: string): string {
  return [
    'Привязка Telegram не найдена.',
    'Как привязать аккаунт:',
    '1. Откройте веб-версию NutriWeek и запросите одноразовый код привязки',
    '   (эндпоинт API POST /api/v1/telegram/link-code — он возвращает готовую ссылку).',
    `2. Перейдите по ссылке https://t.me/${botUsername}?startapp=<код> — бот получит /start startapp=<код>.`,
    'Код действует 15 минут и используется один раз. Проверка: /status',
  ].join('\n');
}

export async function handleStart(view: CommandView, deps: CommandDeps): Promise<void> {
  if (view.telegramUserId === null) {
    await view.reply(NO_USER_ID_TEXT);
    return;
  }

  const code = extractLinkCode(view.payload);

  if (code !== null) {
    const result = await deps.api.link({ telegramUserId: view.telegramUserId, code, botUsername: deps.botUsername });
    if (result.ok) {
      await view.reply(linkedText(result.data, deps.botUsername));
      return;
    }
    deps.log.warn(`Привязка не выполнена: ${result.code} ${result.status ?? 'no-http'} ${result.message}`);
    await view.reply(failureText(result, deps));
    return;
  }

  const lookup = await deps.api.lookupByTelegram(view.telegramUserId);
  if (!lookup.ok) {
    deps.log.warn(`Поиск по Telegram не выполнен: ${lookup.code} ${lookup.status ?? 'no-http'} ${lookup.message}`);
    await view.reply(failureText(lookup, deps));
    return;
  }

  if (lookup.data.linked && lookup.data.userId !== null) {
    await view.reply(
      [
        `Аккаунт уже привязан к NutriWeek: ${lookup.data.userId}.`,
        `Telegram ID: ${view.telegramUserId}. Проверка: /status`,
        'Если нужна другая привязка — отвяжите текущую в веб-версии и откройте новую ссылку.',
      ].join('\n'),
    );
    return;
  }

  await view.reply(notLinkedText(deps.botUsername));
}

/**
 * /status опирается на единственный доступный боту эндпоинт —
 * GET /telegram/internal/by-telegram/:telegramUserId.
 * GET /telegram/status требует пользовательской сессии и боту недоступен.
 */
export async function handleStatus(view: CommandView, deps: CommandDeps): Promise<void> {
  if (view.telegramUserId === null) {
    await view.reply(NO_USER_ID_TEXT);
    return;
  }

  const lookup = await deps.api.lookupByTelegram(view.telegramUserId);
  if (!lookup.ok) {
    deps.log.warn(`Статус получить не удалось: ${lookup.code} ${lookup.status ?? 'no-http'} ${lookup.message}`);
    await view.reply(failureText(lookup, deps));
    return;
  }

  if (lookup.data.linked && lookup.data.userId !== null) {
    await view.reply(
      [
        'Статус привязки: привязан ✅',
        `Аккаунт NutriWeek: ${lookup.data.userId}`,
        `Telegram ID: ${view.telegramUserId}`,
        `Бот: @${deps.botUsername}`,
      ].join('\n'),
    );
    return;
  }

  await view.reply(['Статус привязки: не привязан.', notLinkedText(deps.botUsername)].join('\n'));
}

export function helpText(deps: Pick<CommandDeps, 'apiBaseUrl'>): string {
  return [
    'NutriWeek Bot — привязка Telegram-аккаунта к аккаунту платформы.',
    '',
    '/start startapp=<код> — привязать аккаунт по одноразовому коду из веб-версии.',
    '/start (без кода) или /status — проверить текущую привязку.',
    '/help — эта справка.',
    '',
    `API: ${deps.apiBaseUrl}`,
    'Бот отвечает только за привязку аккаунта: меню и расчёты доступны в веб-версии NutriWeek.',
  ].join('\n');
}

export async function handleHelp(view: CommandView, deps: CommandDeps): Promise<void> {
  await view.reply(helpText(deps));
}

/**
 * Собирает Telegraf-бота (v4) и регистрирует команды.
 * Реальные обращения к Telegram начинаются только в bot.launch() — здесь сети нет.
 */
export function createBot(config: BotConfig, deps: CommandDeps): Telegraf {
  const bot = new Telegraf(config.botToken);

  bot.command('start', (ctx) => handleStart(toCommandView(ctx), deps));
  bot.command('status', (ctx) => handleStatus(toCommandView(ctx), deps));
  bot.command('help', (ctx) => handleHelp(toCommandView(ctx), deps));

  bot.catch((error: unknown) => {
    deps.log.error(`Ошибка обработки обновления Telegram: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`);
  });

  return bot;
}
