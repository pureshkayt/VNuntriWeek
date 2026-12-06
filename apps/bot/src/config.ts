import { fileURLToPath } from 'node:url';
import { config as dotenvConfig } from 'dotenv';

/**
 * Окружение бота. Переменные читаются из apps/bot/.env (dotenv) и из реального
 * окружения процесса; реальное окружение имеет приоритет над файлом.
 */

export const DEFAULT_API_BASE_URL = 'http://127.0.0.1:3001/api/v1';
export const DEFAULT_REQUEST_TIMEOUT_MS = 10_000;
export const REQUEST_TIMEOUT_LIMITS = { min: 1_000, max: 120_000 } as const;

/** .env пакета: одинаково корректен из src/config.ts и из dist/config.js. */
export const ENV_FILE_PATH = fileURLToPath(new URL('../.env', import.meta.url));

const BOT_USERNAME_PATTERN = /^[A-Za-z0-9_]{3,64}$/;

export type EnvSource = Record<string, string | undefined>;

/** Ошибка конфигурации: процесс должен остановиться с понятным русским текстом. */
export class ConfigurationError extends Error {
  readonly missingEnv: readonly string[];
  readonly invalidEnv: readonly string[];

  constructor(message: string, missingEnv: readonly string[] = [], invalidEnv: readonly string[] = []) {
    super(message);
    this.name = 'ConfigurationError';
    this.missingEnv = missingEnv;
    this.invalidEnv = invalidEnv;
  }
}

export interface BotConfig {
  /** Токен от @BotFather. */
  readonly botToken: string;
  /** Имя бота без «@». */
  readonly botUsername: string;
  /** Базовый путь NutriWeek API, например http://127.0.0.1:3001/api/v1 */
  readonly apiBaseUrl: string;
  /** Значение заголовка x-internal-token. null — переменная не задана (API тогда отвечает 503). */
  readonly internalApiToken: string | null;
  readonly requestTimeoutMs: number;
  /** Честные предупреждения: что работает не полностью, но не блокирует запуск. */
  readonly warnings: readonly string[];
}

function read(env: EnvSource, name: string): string | undefined {
  const raw = env[name];
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Загружает apps/bot/.env в process.env. Отсутствие файла — не ошибка: переменные
 * могут приходить из окружения процесса (Docker, CI). Возвращает честный факт о файле.
 */
export function loadEnvFile(path: string = ENV_FILE_PATH): { loaded: number; fileError: string | null } {
  const result = dotenvConfig({ path, quiet: true });
  if (result.error !== undefined) {
    const code = typeof result.error.code === 'string' ? result.error.code : 'unknown';
    return {
      loaded: 0,
      fileError: code === 'ENOENT' ? `файл ${path} не найден` : `файл ${path}: ${result.error.message}`,
    };
  }
  return { loaded: result.parsed === undefined ? 0 : Object.keys(result.parsed).length, fileError: null };
}

/**
 * Валидация окружения. TELEGRAM_BOT_TOKEN и TELEGRAM_BOT_USERNAME обязательны:
 * без них бот не может обратиться к Telegram API, поэтому процесс не запускается.
 */
export function loadConfig(source: EnvSource = process.env): BotConfig {
  const missing: string[] = [];
  const invalid: string[] = [];
  const warnings: string[] = [];

  const botToken = read(source, 'TELEGRAM_BOT_TOKEN');
  if (botToken === undefined) missing.push('TELEGRAM_BOT_TOKEN');

  const rawUsername = read(source, 'TELEGRAM_BOT_USERNAME');
  let botUsername: string | undefined;
  if (rawUsername === undefined) {
    missing.push('TELEGRAM_BOT_USERNAME');
  } else {
    const candidate = rawUsername.startsWith('@') ? rawUsername.slice(1) : rawUsername;
    if (BOT_USERNAME_PATTERN.test(candidate)) {
      botUsername = candidate;
    } else {
      invalid.push('TELEGRAM_BOT_USERNAME');
    }
  }

  const rawBaseUrl = read(source, 'API_BASE_URL');
  let apiBaseUrl = DEFAULT_API_BASE_URL;
  if (rawBaseUrl !== undefined) {
    let parsed: URL | null = null;
    try {
      parsed = new URL(rawBaseUrl);
    } catch {
      parsed = null;
    }
    if (parsed === null || (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')) {
      invalid.push('API_BASE_URL');
    } else {
      apiBaseUrl = parsed.toString();
    }
  }

  const rawTimeout = read(source, 'BOT_API_TIMEOUT_MS');
  let requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS;
  if (rawTimeout !== undefined) {
    const parsedTimeout = Number(rawTimeout);
    if (
      !Number.isInteger(parsedTimeout) ||
      parsedTimeout < REQUEST_TIMEOUT_LIMITS.min ||
      parsedTimeout > REQUEST_TIMEOUT_LIMITS.max
    ) {
      invalid.push('BOT_API_TIMEOUT_MS');
    } else {
      requestTimeoutMs = parsedTimeout;
    }
  }

  const internalApiToken = read(source, 'INTERNAL_API_TOKEN') ?? null;
  if (internalApiToken === null) {
    warnings.push(
      'INTERNAL_API_TOKEN не задан: внутренние эндпоинты API (telegram/internal/*) будут отвечать ' +
        '503 INTEGRATION_UNAVAILABLE, привязка Telegram работать не будет.',
    );
  }

  if (missing.length > 0 || invalid.length > 0) {
    const parts: string[] = [];
    if (missing.length > 0) parts.push(`не заданы: ${missing.join(', ')}`);
    if (invalid.length > 0) parts.push(`некорректные значения: ${invalid.join(', ')}`);
    throw new ConfigurationError(
      `Конфигурация бота неполна — ${parts.join('; ')}. ` +
        'Укажите переменные в apps/bot/.env (образец: apps/bot/.env.example) или в окружении процесса.',
      missing,
      invalid,
    );
  }

  if (botToken === undefined || botUsername === undefined) {
    // Defensive: обязательные переменные уже собраны в missing/invalid выше.
    throw new ConfigurationError('Конфигурация бота неполна — не заданы: TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_USERNAME.', [
      'TELEGRAM_BOT_TOKEN',
      'TELEGRAM_BOT_USERNAME',
    ]);
  }

  return {
    botToken,
    botUsername,
    apiBaseUrl,
    internalApiToken,
    requestTimeoutMs,
    warnings,
  };
}
