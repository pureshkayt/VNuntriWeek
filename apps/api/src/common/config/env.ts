import { z } from 'zod';

const booleanFlag = (defaultValue: boolean) =>
  z
    .enum(['true', 'false', '1', '0', 'yes', 'no'])
    .optional()
    .transform((value) => (value === undefined ? defaultValue : value === 'true' || value === '1' || value === 'yes'));

// Пустая строка (типичный случай docker compose / k8s: переменная объявлена, но не задана)
// трактуется как «значение не задано», а не как ошибка валидации.
const optionalText = z.preprocess(
  (value) => (typeof value === 'string' && value.trim().length === 0 ? undefined : value),
  z
    .string()
    .min(1)
    .max(500)
    .optional()
    .transform((value) => (value && value.trim().length > 0 ? value.trim() : undefined)),
);

/**
 * Серверное окружение. Обязательные значения проверяются до старта приложения:
 *лучше упасть на старте, чем работать с наполовину настроенным API.
 */
export const envSchema = z.object({
  APP_NAME: z.string().min(1).max(80).default('NutriWeek API'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),

  API_HOST: z.string().min(1).max(120).default('127.0.0.1'),
  API_PORT: z.coerce.number().int().min(1).max(65_535).default(3001),
  API_PUBLIC_URL: z.string().min(1).max(300).default('http://localhost:3001'),
  CORS_ORIGINS: z.string().min(1).max(2000).default('http://localhost:3000'),
  WEB_ORIGIN: z.string().min(1).max(300).default('http://localhost:3000'),

  DATABASE_URL: z.string().min(10).max(600),
  TEST_DATABASE_URL: optionalText,
  DATABASE_CONNECTION_LIMIT: z.coerce.number().int().min(1).max(100).default(10),
  DATABASE_SSL: booleanFlag(false),

  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET должен быть не короче 32 символов'),
  COOKIE_SECURE: booleanFlag(true),
  TRUST_PROXY: booleanFlag(false),

  RATE_LIMIT_ENABLED: booleanFlag(true),
  // «info» принят как синоним «log»: так привычнее писать LOG_LEVEL в .env.
  LOG_LEVEL: z
    .enum(['debug', 'info', 'log', 'warn', 'error'])
    .default('log')
    .transform((level) => (level === 'info' ? 'log' : level)),
  REQUEST_ID_HEADER: z.string().min(2).max(40).default('x-request-id'),

  RETAILER_SYNC_ENABLED: booleanFlag(false),
  MAGNIT_API_KEY: optionalText,
  YARCHE_API_KEY: optionalText,
  PYATEROCHEKKA_API_KEY: optionalText,
  SAMOKAT_API_KEY: optionalText,
  // Ключ Яндекс.Геокодера для подсказок городов в UI (см. GET /reference/geo/suggest).
  GEOCODER_API_KEY: optionalText,
  ALLOW_DEMO_CATALOG: booleanFlag(true),

  TELEGRAM_BOT_TOKEN: optionalText,
  TELEGRAM_BOT_USERNAME: optionalText,
  // Токен для обращений бота к API (заголовок x-internal-token). Обязателен,
  // если включён Telegram-бот: без него внутренний маршрут-link недоступен.
  INTERNAL_API_TOKEN: optionalText,

  BACKGROUND_WORKER_ENABLED: booleanFlag(false),

  SMTP_HOST: optionalText,
  SMTP_PORT: z.coerce.number().int().min(1).max(65_535).optional(),
  SMTP_USER: optionalText,
  SMTP_PASSWORD: optionalText,
  MAIL_FROM: optionalText,
});

export type AppConfig = z.infer<typeof envSchema>;

export class ConfigurationError extends Error {
  constructor(issues: string) {
    super(`Окружение настроено неверно: ${issues}`);
    this.name = 'ConfigurationError';
  }
}

export function parseEnv(source: NodeJS.ProcessEnv): AppConfig {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    throw new ConfigurationError(
      parsed.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`).join('; '),
    );
  }
  return parsed.data;
}

export function loadConfig(): AppConfig {
  return parseEnv(process.env);
}

export function corsOriginsOf(config: AppConfig): string[] {
  const origins = config.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
  return Array.from(new Set([...origins, config.WEB_ORIGIN]));
}
