import { afterEach, describe, expect, it, vi } from 'vitest';

import { main } from './main.js';
import type { BotLogger } from './bot.js';

interface LogLine {
  level: 'info' | 'warn' | 'error';
  message: string;
}

function collectingLog(): { lines: LogLine[]; log: BotLogger } {
  const lines: LogLine[] = [];
  return {
    lines,
    log: {
      info: (message: string) => {
        lines.push({ level: 'info', message });
      },
      warn: (message: string) => {
        lines.push({ level: 'warn', message });
      },
      error: (message: string) => {
        lines.push({ level: 'error', message });
      },
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('main', () => {
  it('без TELEGRAM_BOT_TOKEN и TELEGRAM_BOT_USERNAME завершается кодом 1 и не делает сетевых запросов', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const { lines, log } = collectingLog();

    const exitCode = await main({}, log);

    expect(exitCode).toBe(1);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(lines.some((line) => line.message.includes('TELEGRAM_BOT_TOKEN'))).toBe(true);
    expect(lines.some((line) => line.message.includes('TELEGRAM_BOT_USERNAME'))).toBe(true);
    expect(lines.some((line) => line.message.includes('Бот не запущен'))).toBe(true);
    expect(lines.some((line) => line.level === 'info' && line.message.includes('запущен'))).toBe(false);
  });

  it('сообщает, какой именно переменной не хватает', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const { lines, log } = collectingLog();

    const exitCode = await main({ TELEGRAM_BOT_TOKEN: '123:token' }, log);

    expect(exitCode).toBe(1);
    expect(fetchSpy).not.toHaveBeenCalled();
    const message = lines.map((line) => line.message).join('\n');
    expect(message).toContain('не заданы: TELEGRAM_BOT_USERNAME');
    expect(message).not.toContain('не заданы: TELEGRAM_BOT_TOKEN');
  });

  it('некорректный API_BASE_URL — тоже отказ запускаться, а не молчаливый fallback', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const { lines, log } = collectingLog();

    const exitCode = await main(
      { TELEGRAM_BOT_TOKEN: '123:token', TELEGRAM_BOT_USERNAME: 'nutriweek_bot', API_BASE_URL: 'не url' },
      log,
    );

    expect(exitCode).toBe(1);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(lines.map((line) => line.message).join('\n')).toContain('API_BASE_URL');
  });
});
