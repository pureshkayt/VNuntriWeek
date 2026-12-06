import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { DEFAULT_API_BASE_URL, DEFAULT_REQUEST_TIMEOUT_MS, ConfigurationError, loadConfig, loadEnvFile } from './config.js';

const REQUIRED: Record<string, string> = {
  TELEGRAM_BOT_TOKEN: '123456:AA-test-token',
  TELEGRAM_BOT_USERNAME: 'nutriweek_bot',
};

function expectConfigurationError(action: () => unknown): ConfigurationError {
  try {
    action();
  } catch (error: unknown) {
    if (error instanceof ConfigurationError) return error;
    throw error;
  }
  throw new Error('Ожидалась ConfigurationError, но конфигурация оказалась валидной');
}

describe('loadConfig', () => {
  it('не запускает бот без TELEGRAM_BOT_TOKEN и TELEGRAM_BOT_USERNAME', () => {
    const failure = expectConfigurationError(() => loadConfig({ API_BASE_URL: 'http://127.0.0.1:3001/api/v1' }));

    expect(failure.missingEnv).toEqual(['TELEGRAM_BOT_TOKEN', 'TELEGRAM_BOT_USERNAME']);
    expect(failure.message).toContain('не заданы: TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_USERNAME');
    expect(failure.message).toContain('apps/bot/.env');
  });

  it('перечисляет только реально отсутствующие переменные (пустая строка = отсутствует)', () => {
    const failure = expectConfigurationError(() => loadConfig({ ...REQUIRED, TELEGRAM_BOT_TOKEN: '   ' }));
    expect(failure.missingEnv).toEqual(['TELEGRAM_BOT_TOKEN']);
    expect(failure.invalidEnv).toEqual([]);
  });

  it('принимает обязательные переменные и подставляет значения по умолчанию', () => {
    const config = loadConfig(REQUIRED);
    expect(config.botToken).toBe('123456:AA-test-token');
    expect(config.botUsername).toBe('nutriweek_bot');
    expect(config.apiBaseUrl).toBe(DEFAULT_API_BASE_URL);
    expect(config.requestTimeoutMs).toBe(DEFAULT_REQUEST_TIMEOUT_MS);
    expect(config.internalApiToken).toBeNull();
  });

  it('честно предупреждает об отсутствующем INTERNAL_API_TOKEN: API ответит 503', () => {
    const warnings = loadConfig(REQUIRED).warnings.join(' ');
    expect(warnings).toContain('INTERNAL_API_TOKEN');
    expect(warnings).toContain('INTEGRATION_UNAVAILABLE');
  });

  it('не предупреждает, когда внутренний токен задан', () => {
    const config = loadConfig({ ...REQUIRED, INTERNAL_API_TOKEN: 'internal-secret' });
    expect(config.internalApiToken).toBe('internal-secret');
    expect(config.warnings).toHaveLength(0);
  });

  it('снимает ведущий «@» с имени бота', () => {
    expect(loadConfig({ ...REQUIRED, TELEGRAM_BOT_USERNAME: '@NutriWeek_bot' }).botUsername).toBe('NutriWeek_bot');
  });

  it('отклоняет некорректное имя бота', () => {
    const failure = expectConfigurationError(() => loadConfig({ ...REQUIRED, TELEGRAM_BOT_USERNAME: 'bad name' }));
    expect(failure.missingEnv).toEqual([]);
    expect(failure.invalidEnv).toEqual(['TELEGRAM_BOT_USERNAME']);
    expect(failure.message).toContain('некорректные значения: TELEGRAM_BOT_USERNAME');
  });

  it('отклоняет не-URL и схему, отличную от http/https', () => {
    for (const value of ['не url', 'ftp://127.0.0.1:3001/api/v1']) {
      const failure = expectConfigurationError(() => loadConfig({ ...REQUIRED, API_BASE_URL: value }));
      expect(failure.invalidEnv).toContain('API_BASE_URL');
    }
  });

  it('отклоняет нечисловой таймаут', () => {
    const failure = expectConfigurationError(() => loadConfig({ ...REQUIRED, BOT_API_TIMEOUT_MS: 'abc' }));
    expect(failure.invalidEnv).toContain('BOT_API_TIMEOUT_MS');
  });

  it('принимает корректный таймаут', () => {
    expect(loadConfig({ ...REQUIRED, BOT_API_TIMEOUT_MS: '2500' }).requestTimeoutMs).toBe(2500);
  });
});

describe('loadEnvFile', () => {
  it('сообщает об отсутствии .env вместо тихого падения', () => {
    const missingPath = fileURLToPath(new URL('../.env.test-missing.env', import.meta.url));
    const result = loadEnvFile(missingPath);

    expect(result.loaded).toBe(0);
    expect(result.fileError).toContain('.env.test-missing.env');
  });

  it('читает переменные из файла окружения (dotenv, без подмены значениями по умолчанию)', () => {
    const directory = mkdtempSync(join(tmpdir(), 'nutriweek-bot-env-'));
    const filePath = join(directory, '.env');
    const marker = `NUTRIWEEK_BOT_TEST_MARKER_${process.pid}`;
    writeFileSync(filePath, `${marker}=42\n`, 'utf8');

    try {
      const result = loadEnvFile(filePath);
      expect(result.fileError).toBeNull();
      expect(result.loaded).toBe(1);
      expect(process.env[marker]).toBe('42');
    } finally {
      delete process.env[marker];
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
