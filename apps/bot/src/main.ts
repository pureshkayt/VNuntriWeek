import { pathToFileURL } from 'node:url';

import { createTelegramApi } from './api.js';
import { createBot } from './bot.js';
import type { BotLogger } from './bot.js';
import { ConfigurationError, loadConfig, loadEnvFile } from './config.js';
import type { BotConfig } from './config.js';

const consoleLogger: BotLogger = {
  info: (message: string) => {
    console.info(message);
  },
  warn: (message: string) => {
    console.warn(message);
  },
  error: (message: string) => {
    console.error(message);
  },
};

/**
 * Точка входа. Возвращает код выхода вместо «фейкового запуска»:
 * без TELEGRAM_BOT_TOKEN / TELEGRAM_BOT_USERNAME бот не стартует и
 * никаких обращений к Telegram или API не происходит.
 */
export async function main(source?: NodeJS.ProcessEnv, log: BotLogger = consoleLogger): Promise<number> {
  let env: NodeJS.ProcessEnv;

  if (source === undefined) {
    const file = loadEnvFile();
    if (file.fileError !== null) {
      log.warn(`Файл окружения: ${file.fileError}. Используются переменные окружения процесса.`);
    } else {
      log.info(`Загружено из .env: ${file.loaded} переменных.`);
    }
    env = process.env;
  } else {
    env = source;
  }

  let config: BotConfig;
  try {
    config = loadConfig(env);
  } catch (error: unknown) {
    if (error instanceof ConfigurationError) {
      log.error(error.message);
      log.error('Бот не запущен: без обязательных переменных обращение к Telegram API невозможно.');
      return 1;
    }
    throw error;
  }

  for (const warning of config.warnings) log.warn(warning);

  const api = createTelegramApi({
    baseUrl: config.apiBaseUrl,
    internalApiToken: config.internalApiToken,
    timeoutMs: config.requestTimeoutMs,
  });
  const bot = createBot(config, {
    api,
    botUsername: config.botUsername,
    apiBaseUrl: config.apiBaseUrl,
    log,
  });

  const stop = (signal: string): void => {
    log.info(`Остановка бота (${signal}).`);
    bot.stop(signal);
  };
  process.once('SIGINT', () => stop('SIGINT'));
  process.once('SIGTERM', () => stop('SIGTERM'));

  try {
    // launch() выполняет сетевой getMe к Telegram — только здесь, только при валидном токене.
    await bot.launch(() => {
      log.info(`Бот @${config.botUsername} запущен (long polling). API: ${config.apiBaseUrl}`);
      if (config.internalApiToken === null) {
        log.warn(
          'INTERNAL_API_TOKEN не задан: команды привязки будут получать 503 INTEGRATION_UNAVAILABLE, ' +
            'пока значение не совпадёт с INTERNAL_API_TOKEN в apps/api/.env.',
        );
      }
    });
  } catch (error: unknown) {
    log.error(
      `Не удалось запустить бота: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`,
    );
    log.error('Проверьте TELEGRAM_BOT_TOKEN (Telegram отклоняет неверный токен) и доступность NutriWeek API.');
    return 1;
  }

  return 0;
}

const entry = process.argv[1];
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) {
  process.exitCode = await main();
}
