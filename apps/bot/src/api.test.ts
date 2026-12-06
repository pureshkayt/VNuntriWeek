import { describe, expect, it } from 'vitest';

import { createTelegramApi } from './api.js';
import type { ApiCallResult, LinkResponse, LookupResponse } from './api.js';

interface CapturedCall {
  url: string;
  method: string | undefined;
  headers: Record<string, string>;
  body: string | undefined;
}

function toHeaderRecord(init: RequestInit['headers']): Record<string, string> {
  const record: Record<string, string> = {};
  if (init === undefined) return record;
  if (Array.isArray(init)) {
    for (const [key, value] of init) record[key] = value;
    return record;
  }
  if (init instanceof Headers) {
    for (const [key, value] of init.entries()) record[key] = value;
    return record;
  }
  for (const [key, value] of Object.entries(init)) record[key] = String(value);
  return record;
}

/** Подменный transport: реальный Response, но без сети. Записывает каждый вызов. */
function stubTransport(reply: () => Response): { calls: CapturedCall[]; fetch: typeof globalThis.fetch } {
  const calls: CapturedCall[] = [];
  const fetchImpl: typeof globalThis.fetch = async (input, init) => {
    calls.push({
      url: String(input),
      method: init?.method,
      headers: toHeaderRecord(init?.headers),
      body: typeof init?.body === 'string' ? init.body : undefined,
    });
    return reply();
  };
  return { calls, fetch: fetchImpl };
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const BASE_URL = 'http://127.0.0.1:3001/api/v1';
const LINK_PATH = 'telegram/internal/link';
const LOOKUP_PATH = 'telegram/internal/by-telegram';

function apiWith(reply: () => Response, internalApiToken: string | null = 'internal-secret') {
  const transport = stubTransport(reply);
  const api = createTelegramApi({ baseUrl: BASE_URL, internalApiToken, timeoutMs: 5_000, fetch: transport.fetch });
  return { api, calls: transport.calls };
}

describe('createTelegramApi.link', () => {
  it('POST /telegram/internal/link с x-internal-token и телом из контракта контроллера', async () => {
    const { api, calls } = apiWith(() =>
      jsonResponse(200, { linked: true, userId: 'c1f0a2a2-1111-4bbb-8c1d-2a2b3c4d5e6f', telegramUserId: '420000001' }),
    );

    const result = await api.link({
      telegramUserId: '420000001',
      code: 'eyJ1c2VySWQuMTIzLm5vbmNl.dGVzdA',
      botUsername: 'nutriweek_bot',
    });

    expect(result.ok).toBe(true);
    const call = calls[0];
    expect(call?.url).toBe(`${BASE_URL}/${LINK_PATH}`);
    expect(call?.method).toBe('POST');
    expect(call?.headers['x-internal-token']).toBe('internal-secret');
    expect(call?.headers['content-type']).toBe('application/json');
    expect(call?.body).toBe('{"telegramUserId":"420000001","code":"eyJ1c2VySWQuMTIzLm5vbmNl.dGVzdA","botUsername":"nutriweek_bot"}');
  });

  it('успех: возвращает userId и telegramUserId из ответа API', async () => {
    const { api } = apiWith(() =>
      jsonResponse(200, { linked: true, userId: 'user-uuid', telegramUserId: '420000001' }),
    );
    const result: ApiCallResult<LinkResponse> = await api.link({
      telegramUserId: '420000001',
      code: 'code-value-long-enough',
      botUsername: 'nutriweek_bot',
    });
    expect(result).toMatchObject({ ok: true, status: 200, data: { linked: true, userId: 'user-uuid' } });
  });

  it('401 UNAUTHORIZED — неверный INTERNAL_API_TOKEN', async () => {
    const { api } = apiWith(() =>
      jsonResponse(401, { error: { code: 'UNAUTHORIZED', message: 'Внутренний вызов не авторизован: проверьте заголовок x-internal-token' } }),
    );
    const result = await api.link({ telegramUserId: '1', code: 'code-value-long-enough', botUsername: 'nutriweek_bot' });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('unreachable');
    expect(result.status).toBe(401);
    expect(result.code).toBe('UNAUTHORIZED');
    expect(result.message).toContain('x-internal-token');
  });

  it('409 CONFLICT — уже привязан другой Telegram-аккаунт', async () => {
    const { api } = apiWith(() =>
      jsonResponse(409, { error: { code: 'CONFLICT', message: 'К аккаунту уже привязан другой Telegram-профиль' } }),
    );
    const result = await api.link({ telegramUserId: '1', code: 'code-value-long-enough', botUsername: 'nutriweek_bot' });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('unreachable');
    expect(result.code).toBe('CONFLICT');
    expect(result.message).toContain('другой Telegram-профиль');
  });

  it('503 INTEGRATION_UNAVAILABLE — INTERNAL_API_TOKEN не настроен на стороне API', async () => {
    const { api } = apiWith(
      () =>
        jsonResponse(503, {
          error: {
            code: 'INTEGRATION_UNAVAILABLE',
            message: 'Привязка Telegram недоступна: не настроен INTERNAL_API_TOKEN',
            details: { requiredEnv: ['INTERNAL_API_TOKEN'] },
          },
        }),
      'internal-secret',
    );
    const result = await api.link({ telegramUserId: '1', code: 'code-value-long-enough', botUsername: 'nutriweek_bot' });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('unreachable');
    expect(result.status).toBe(503);
    expect(result.code).toBe('INTEGRATION_UNAVAILABLE');
    expect(result.details).toEqual({ requiredEnv: ['INTERNAL_API_TOKEN'] });
  });

  it('400 VALIDATION_ERROR с текстом про истёкший код сохраняется как есть', async () => {
    const { api } = apiWith(() =>
      jsonResponse(400, { error: { code: 'VALIDATION_ERROR', message: 'Код привязки истёк: запросите новый' } }),
    );
    const result = await api.link({ telegramUserId: '1', code: 'expired-code', botUsername: 'nutriweek_bot' });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('unreachable');
    expect(result.code).toBe('VALIDATION_ERROR');
    expect(result.message).toBe('Код привязки истёк: запросите новый');
  });

  it('клиент сам не отправляет заведомо невалидный telegramUserId', async () => {
    const { api, calls } = apiWith(() => jsonResponse(200, { linked: true, userId: 'u', telegramUserId: '1' }));
    const result = await api.link({ telegramUserId: 'not-a-number', code: 'code-value-long-enough', botUsername: 'botname' });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('unreachable');
    expect(result.code).toBe('VALIDATION_ERROR');
    expect(calls).toHaveLength(0);
  });

  it('без INTERNAL_API_TOKEN заголовок x-internal-token не отправляется', async () => {
    const { api, calls } = apiWith(
      () => jsonResponse(503, { error: { code: 'INTEGRATION_UNAVAILABLE', message: 'не настроен INTERNAL_API_TOKEN' } }),
      null,
    );
    await api.link({ telegramUserId: '1', code: 'code-value-long-enough', botUsername: 'nutriweek_bot' });
    expect(calls[0]?.headers['x-internal-token']).toBeUndefined();
  });
});

describe('createTelegramApi.lookupByTelegram', () => {
  it('GET /telegram/internal/by-telegram/:id с x-internal-token', async () => {
    const { api, calls } = apiWith(() => jsonResponse(200, { linked: true, userId: 'user-uuid' }));
    const result: ApiCallResult<LookupResponse> = await api.lookupByTelegram('420000001');

    expect(result.ok).toBe(true);
    expect(calls[0]?.url).toBe(`${BASE_URL}/${LOOKUP_PATH}/420000001`);
    expect(calls[0]?.method).toBe('GET');
    expect(calls[0]?.headers['x-internal-token']).toBe('internal-secret');
    expect(calls[0]?.body).toBeUndefined();
  });

  it('не привязан: API отвечает linked=false — это успешный ответ, а не ошибка', async () => {
    const { api } = apiWith(() => jsonResponse(200, { linked: false, userId: null }));
    const result = await api.lookupByTelegram('420000001');
    expect(result).toMatchObject({ ok: true, data: { linked: false, userId: null } });
  });
});

describe('сбой транспорта и неожиданные ответы', () => {
  it('таймаут запроса нормализуется в NETWORK_TIMEOUT', async () => {
    const hangingFetch: typeof globalThis.fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted by timeout')));
      });

    const api = createTelegramApi({
      baseUrl: BASE_URL,
      internalApiToken: 'internal-secret',
      timeoutMs: 150,
      fetch: hangingFetch,
    });

    const result = await api.lookupByTelegram('1');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('unreachable');
    expect(result.code).toBe('NETWORK_TIMEOUT');
    expect(result.status).toBeNull();
  });

  it('сетевая ошибка (API не запущен) нормализуется в NETWORK_ERROR', async () => {
    const failingFetch = (): Promise<Response> => Promise.reject(new TypeError('fetch failed'));
    const api = createTelegramApi({ baseUrl: BASE_URL, internalApiToken: 'token', timeoutMs: 1_000, fetch: failingFetch });

    const result = await api.lookupByTelegram('1');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('unreachable');
    expect(result.code).toBe('NETWORK_ERROR');
    expect(result.message).toContain('fetch failed');
  });

  it('ошибка без корректного JSON получает код по HTTP-статусу', async () => {
    const { api } = apiWith(() => jsonResponse(500, 'внутренняя ошибка без JSON'));
    const result = await api.lookupByTelegram('1');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('unreachable');
    expect(result.code).toBe('INTERNAL_ERROR');
    expect(result.message).toContain('HTTP 500');
  });

  it('успешный ответ с неожиданной структурой — UNEXPECTED_RESPONSE, а не выдуманная привязка', async () => {
    const { api } = apiWith(() => jsonResponse(200, { status: 'ok' }));
    const result = await api.lookupByTelegram('1');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('unreachable');
    expect(result.code).toBe('UNEXPECTED_RESPONSE');
  });
});
