import { describe, expect, it, vi } from 'vitest';
import { Telegraf } from 'telegraf';

import type {
  ApiCallResult,
  ApiFailure,
  BotApiErrorCode,
  LinkRequest,
  LinkResponse,
  LookupResponse,
  TelegramApi,
} from './api.js';
import {
  createBot,
  extractLinkCode,
  failureText,
  handleHelp,
  handleStart,
  handleStatus,
  toCommandView,
} from './bot.js';
import type { BotLogger, CommandDeps, CommandView } from './bot.js';

const BOT_USERNAME = 'nutriweek_bot';
const API_BASE_URL = 'http://127.0.0.1:3001/api/v1';

interface FakeView extends CommandView {
  readonly replies: string[];
}

function fakeView(options: { telegramUserId?: string | null; payload?: string | null } = {}): FakeView {
  const replies: string[] = [];
  return {
    telegramUserId: options.telegramUserId === undefined ? '420000001' : options.telegramUserId,
    payload: options.payload === undefined ? null : options.payload,
    replies,
    reply: async (text: string) => {
      replies.push(text);
    },
  };
}

interface RecordedApi extends TelegramApi {
  readonly linkRequests: LinkRequest[];
  readonly lookupRequests: string[];
}

function fakeApi(behavior: {
  link?: ApiCallResult<LinkResponse>;
  lookup?: ApiCallResult<LookupResponse>;
}): RecordedApi {
  const linkRequests: LinkRequest[] = [];
  const lookupRequests: string[] = [];

  return {
    linkRequests,
    lookupRequests,
    link(request: LinkRequest): Promise<ApiCallResult<LinkResponse>> {
      linkRequests.push(request);
      return Promise.resolve(
        behavior.link ?? {
          ok: false,
          status: null,
          code: 'NETWORK_ERROR',
          message: 'Поведение не настроено в тесте',
        },
      );
    },
    lookupByTelegram(telegramUserId: string): Promise<ApiCallResult<LookupResponse>> {
      lookupRequests.push(telegramUserId);
      return Promise.resolve(
        behavior.lookup ?? {
          ok: false,
          status: null,
          code: 'NETWORK_ERROR',
          message: 'Поведение не настроено в тесте',
        },
      );
    },
  };
}

function depsWith(api: TelegramApi, log: BotLogger = silentLog): CommandDeps {
  return { api, botUsername: BOT_USERNAME, apiBaseUrl: API_BASE_URL, log };
}

const silentLog: BotLogger = { info: () => undefined, warn: () => undefined, error: () => undefined };

const LINK_SUCCESS: ApiCallResult<LinkResponse> = {
  ok: true,
  status: 200,
  data: { linked: true, userId: 'user-uuid', telegramUserId: '420000001' },
};

function apiFailure(code: BotApiErrorCode, status: number | null, message: string, details?: unknown): ApiFailure {
  return details === undefined
    ? { ok: false, status, code, message }
    : { ok: false, status, code, message, details };
}

describe('extractLinkCode / toCommandView', () => {
  it('извлекает код из deep-link payload startapp=<код>', () => {
    expect(extractLinkCode('startapp=YXV0aA.sigm')).toBe('YXV0aA.sigm');
    expect(extractLinkCode('STARTAPP=YXV0aA.sigm')).toBe('YXV0aA.sigm');
    expect(extractLinkCode('YXV0aA.sigm')).toBe('YXV0aA.sigm');
    expect(extractLinkCode('   ')).toBeNull();
    expect(extractLinkCode(null)).toBeNull();
  });

  it('берёт telegram id из ctx.from и payload команды', () => {
    const view = toCommandView({ payload: ' startapp=abc ', from: { id: 42 }, reply: async () => undefined });
    expect(view.telegramUserId).toBe('42');
    expect(view.payload).toBe('startapp=abc');
  });

  it('без ctx.from идентификатор определить нельзя', () => {
    expect(toCommandView({ reply: async () => undefined }).telegramUserId).toBeNull();
  });
});

describe('/start с кодом привязки', () => {
  it('успех: вызывает POST internal/link и отвечает о привязке', async () => {
    const api = fakeApi({ link: LINK_SUCCESS });
    const view = fakeView({ payload: 'startapp=YXV0aA.abc' });

    await handleStart(view, depsWith(api));

    expect(api.linkRequests).toEqual([
      { telegramUserId: '420000001', code: 'YXV0aA.abc', botUsername: BOT_USERNAME },
    ]);
    expect(view.replies).toHaveLength(1);
    expect(view.replies[0]).toContain('Привязка выполнена');
    expect(view.replies[0]).toContain('user-uuid');
  });

  it('истёкший код (VALIDATION_ERROR «истёк») → «запросите новый в веб-версии»', async () => {
    const api = fakeApi({
      link: apiFailure('VALIDATION_ERROR', 400, 'Код привязки истёк: запросите новый'),
    });
    const view = fakeView({ payload: 'startapp=expired' });

    await handleStart(view, depsWith(api));

    expect(view.replies[0]).toContain('Код привязки истёк');
    expect(view.replies[0]).toContain('запросите новый в веб-версии');
    expect(view.replies[0]).toContain('15 минут');
  });

  it('некорректный код (VALIDATION_ERROR без слова «истёк») передаётся как есть', async () => {
    const api = fakeApi({ link: apiFailure('VALIDATION_ERROR', 400, 'Код привязки неверен') });
    const view = fakeView({ payload: 'startapp=broken' });

    await handleStart(view, depsWith(api));

    expect(view.replies[0]).toContain('Код привязки не принят');
    expect(view.replies[0]).toContain('Код привязки неверен');
  });

  it('409 CONFLICT → «уже привязан другой аккаунт»', async () => {
    const api = fakeApi({ link: apiFailure('CONFLICT', 409, 'К аккаунту уже привязан другой Telegram-профиль') });
    const view = fakeView({ payload: 'startapp=code' });

    await handleStart(view, depsWith(api));

    expect(view.replies[0]).toContain('уже привязан другой Telegram-профиль');
    expect(view.replies[0]).toContain('DELETE /api/v1/telegram/link');
  });

  it('401 UNAUTHORIZED → подсказка про INTERNAL_API_TOKEN', async () => {
    const api = fakeApi({ link: apiFailure('UNAUTHORIZED', 401, 'Внутренний вызов не авторизован') });
    const view = fakeView({ payload: 'startapp=code' });

    await handleStart(view, depsWith(api));

    expect(view.replies[0]).toContain('UNAUTHORIZED');
    expect(view.replies[0]).toContain('INTERNAL_API_TOKEN');
  });

  it('503 INTEGRATION_UNAVAILABLE → «сервис недоступен» с перечнем недостающих переменных API', async () => {
    const api = fakeApi({
      link: apiFailure('INTEGRATION_UNAVAILABLE', 503, 'Привязка Telegram недоступна: не настроен INTERNAL_API_TOKEN', {
        requiredEnv: ['INTERNAL_API_TOKEN'],
      }),
    });
    const view = fakeView({ payload: 'startapp=code' });

    await handleStart(view, depsWith(api));

    expect(view.replies[0]).toContain('Сервис недоступен');
    expect(view.replies[0]).toContain('INTERNAL_API_TOKEN');
  });

  it('API не отвечает (NETWORK_TIMEOUT/NETWORK_ERROR) → честный текст, без «демо-привязки»', async () => {
    const timeoutView = fakeView({ payload: 'startapp=code' });
    await handleStart(timeoutView, depsWith(fakeApi({ link: apiFailure('NETWORK_TIMEOUT', null, 'Запрос не завершился') })));
    expect(timeoutView.replies[0]).toContain('не ответил вовремя');

    const networkView = fakeView({ payload: 'startapp=code' });
    await handleStart(networkView, depsWith(fakeApi({ link: apiFailure('NETWORK_ERROR', null, 'fetch failed') })));
    expect(networkView.replies[0]).toContain('NutriWeek API недоступен');
    expect(networkView.replies[0]).toContain(API_BASE_URL);
  });

  it('без ctx.from привязка не attempted и API не вызывается', async () => {
    const api = fakeApi({ link: LINK_SUCCESS });
    const view = fakeView({ telegramUserId: null, payload: 'startapp=code' });

    await handleStart(view, depsWith(api));

    expect(api.linkRequests).toHaveLength(0);
    expect(api.lookupRequests).toHaveLength(0);
    expect(view.replies[0]).toContain('Не удалось определить ваш Telegram-идентификатор');
  });
});

describe('/start без кода и /status', () => {
  it('/start без кода, привязка есть → сообщает о существующей привязке', async () => {
    const api = fakeApi({ lookup: { ok: true, status: 200, data: { linked: true, userId: 'user-uuid' } } });
    const view = fakeView();

    await handleStart(view, depsWith(api));

    expect(api.lookupRequests).toEqual(['420000001']);
    expect(api.linkRequests).toHaveLength(0);
    expect(view.replies[0]).toContain('уже привязан');
  });

  it('/start без кода, привязки нет → подсказка, где получить код', async () => {
    const api = fakeApi({ lookup: { ok: true, status: 200, data: { linked: false, userId: null } } });
    const view = fakeView();

    await handleStart(view, depsWith(api));

    expect(view.replies[0]).toContain('Привязка Telegram не найдена');
    expect(view.replies[0]).toContain(`https://t.me/${BOT_USERNAME}?startapp=`);
    expect(view.replies[0]).toContain('POST /api/v1/telegram/link-code');
  });

  it('/status привязан', async () => {
    const api = fakeApi({ lookup: { ok: true, status: 200, data: { linked: true, userId: 'user-uuid' } } });
    const view = fakeView();

    await handleStatus(view, depsWith(api));

    expect(view.replies[0]).toContain('привязан');
    expect(view.replies[0]).toContain('user-uuid');
  });

  it('/status не привязан', async () => {
    const api = fakeApi({ lookup: { ok: true, status: 200, data: { linked: false, userId: null } } });
    const view = fakeView();

    await handleStatus(view, depsWith(api));

    expect(view.replies[0]).toContain('не привязан');
  });

  it('/status при 503 API сообщает о недоступности сервиса', async () => {
    const api = fakeApi({
      lookup: apiFailure('INTEGRATION_UNAVAILABLE', 503, 'Привязка Telegram недоступна: не настроен INTERNAL_API_TOKEN'),
    });
    const view = fakeView();

    await handleStatus(view, depsWith(api));

    expect(view.replies[0]).toContain('Сервис недоступен');
  });
});

describe('/help', () => {
  it('отвечает списком команд', async () => {
    const view = fakeView();
    await handleHelp(view, depsWith(fakeApi({})));

    expect(view.replies[0]).toContain('/start');
    expect(view.replies[0]).toContain('/status');
    expect(view.replies[0]).toContain('/help');
  });
});

describe('failureText', () => {
  it('ошибку API нельзя превратить в успешный ответ', () => {
    const text = failureText(apiFailure('INTERNAL_ERROR', 500, 'Что-то сломалось'), { apiBaseUrl: API_BASE_URL });
    expect(text).toContain('INTERNAL_ERROR');
    expect(text).toContain('HTTP 500');
  });
});

describe('createBot', () => {
  it('создаёт Telegraf-бота и не обращается к сети до launch', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const bot = createBot(
      {
        botToken: 'token-из-теста',
        botUsername: BOT_USERNAME,
        apiBaseUrl: API_BASE_URL,
        internalApiToken: null,
        requestTimeoutMs: 1_000,
        warnings: [],
      },
      depsWith(fakeApi({})),
    );

    expect(bot).toBeInstanceOf(Telegraf);
    expect(bot.telegram.token).toBe('token-из-теста');
    expect(fetchSpy).not.toHaveBeenCalled();

    fetchSpy.mockRestore();
  });
});
