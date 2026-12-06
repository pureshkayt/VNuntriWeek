import { describe, expect, it } from 'vitest';
import type { RegisterInput } from '@nutriweek/shared';

import { describeError, isApiError } from './api-error.js';
import type { ApiError } from './api-error.js';
import { createApiClient } from './client.js';
import { buildQuery, readCookie, type HttpRequestInit, type HttpResponseLike } from './http.js';

interface RecordedCall {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
  credentials: string;
}

function response(status: number, body: unknown, headers: Record<string, string> = {}): HttpResponseLike {
  const text = body === null || body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body);
  const lower: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) lower[key.toLowerCase()] = value;
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (name: string) => lower[name.toLowerCase()] ?? null },
    text: async () => text,
  };
}

/** Клиент с мок-транспортом: возвращает ответы по очереди и записывает каждый вызов. */
function testClient(
  replies: Array<HttpResponseLike | ((call: RecordedCall) => HttpResponseLike)>,
  options: { getCsrfToken?: () => string | null } = {},
) {
  const calls: RecordedCall[] = [];
  let index = 0;

  const api = createApiClient({
    baseUrl: '/api/v1',
    credentials: 'include',
    ...(options.getCsrfToken ? { getCsrfToken: options.getCsrfToken } : {}),
    fetch: (url: string, init: HttpRequestInit) => {
      const call: RecordedCall = {
        url,
        method: init.method,
        headers: init.headers,
        credentials: init.credentials,
        ...(init.body === undefined ? {} : { body: init.body }),
      };
      calls.push(call);
      const reply = replies[index] ?? response(500, 'no stub for call ' + index);
      index += 1;
      return Promise.resolve(typeof reply === 'function' ? reply(call) : reply);
    },
  });

  return { api, calls };
}

const REGISTER_BODY: RegisterInput = {
  email: 'anna@example.com',
  password: 'secret-password-1',
  displayName: 'Анна',
  timezone: 'Europe/Moscow',
  consentAccepted: true,
  consentVersion: '2026-12',
};

describe('транспорт и CSRF', () => {
  it('POST получает content-type, CSRF-заголовок и относительный URL /api/v1', async () => {
    const { api, calls } = testClient(
      [response(201, { user: { id: 'u1', email: 'anna@example.com', displayName: 'Анна', role: 'USER' } })],
      { getCsrfToken: () => 'csrf-token-1' },
    );

    const result = await api.auth.register(REGISTER_BODY);

    expect(calls).toHaveLength(1);
    const call = calls[0];
    expect(call?.url).toBe('/api/v1/auth/register');
    expect(call?.method).toBe('POST');
    expect(call?.credentials).toBe('include');
    expect(call?.headers['content-type']).toBe('application/json');
    expect(call?.headers['x-csrf-token']).toBe('csrf-token-1');
    expect(JSON.parse(call?.body ?? '{}')).toMatchObject({ email: 'anna@example.com', consentAccepted: true });
    expect(result.user.displayName).toBe('Анна');
  });

  it('GET не требует CSRF-токена и не запрашивает /auth/csrf', async () => {
    const { api, calls } = testClient([response(200, { user: { id: 'u1', email: 'a@b.c' } })]);

    const session = await api.auth.session();

    expect(session.user.id).toBe('u1');
    expect(calls).toHaveLength(1);
    expect(calls[0]?.method).toBe('GET');
    expect(calls[0]?.headers['x-csrf-token']).toBeUndefined();
    expect(calls.some((call) => call.url.includes('/auth/csrf'))).toBe(false);
  });

  it('без инъекции токена клиент сначала вызывает GET /auth/csrf и кэширует токен', async () => {
    const { api, calls } = testClient([
      response(200, { csrfToken: 'from-endpoint' }),
      response(204, null),
      response(200, { csrfToken: 'from-endpoint' }),
      response(204, null),
    ]);

    await api.users.removePantry('9b2f9a2f-1111-4fff-8a11-111111111111');
    await api.auth.logout();

    expect(calls[0]?.url).toBe('/api/v1/auth/csrf');
    expect(calls[1]?.headers['x-csrf-token']).toBe('from-endpoint');
    // logout принудительно сбрасывает кэш: токен запрашивается заново.
    expect(calls[2]?.url).toBe('/api/v1/auth/csrf');
    expect(calls[3]?.headers['x-csrf-token']).toBe('from-endpoint');
  });

  it('CSRF-отказ (403) повторяется один раз со свежим токеном', async () => {
    const calls: RecordedCall[] = [];
    let csrfFetches = 0;

    const api = createApiClient({
      baseUrl: '/api/v1',
      fetch: (url: string, init: HttpRequestInit) => {
        const call: RecordedCall = {
          url,
          method: init.method,
          headers: init.headers,
          credentials: init.credentials,
          ...(init.body === undefined ? {} : { body: init.body }),
        };
        calls.push(call);

        if (url.endsWith('/auth/csrf')) {
          csrfFetches += 1;
          return Promise.resolve(response(200, { csrfToken: csrfFetches === 1 ? 'stale' : 'fresh' }));
        }

        // Первая попытка использует токен, который сервер перевыпустил после входа.
        if (csrfFetches === 1) {
          return Promise.resolve(
            response(403, { error: { code: 'FORBIDDEN', message: 'Требуется CSRF-токен в заголовке x-csrf-token' } }),
          );
        }

        return Promise.resolve(response(200, { weightKg: 71.5, kcalTarget: 2400 }));
      },
    });

    const result = await api.users.updateWeight({ weightKg: 71.5 });

    expect(result.kcalTarget).toBe(2400);
    expect(csrfFetches).toBe(2);
    const attempts = calls.filter((call) => call.method === 'PATCH');
    expect(attempts).toHaveLength(2);
    expect(attempts[0]?.headers['x-csrf-token']).toBe('stale');
    expect(attempts[1]?.headers['x-csrf-token']).toBe('fresh');
  });

  it('токен читается из cookie nw_csrf, когда инъекции нет', async () => {
    const previous = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = { cookie: 'nw_session=abc; nw_csrf=cookie-token; other=1' };

    try {
      expect(readCookie('nw_csrf')).toBe('cookie-token');
      const { api, calls } = testClient([response(200, { weightKg: 80, kcalTarget: null })]);
      await api.users.updateWeight({ weightKg: 80 });
      expect(calls[0]?.headers['x-csrf-token']).toBe('cookie-token');
      expect(calls.some((call) => call.url.includes('/auth/csrf'))).toBe(false);
    } finally {
      if (previous === undefined) delete (globalThis as { document?: unknown }).document;
      else (globalThis as { document?: unknown }).document = previous;
    }
  });
});

describe('нормализация ошибок', () => {
  it('401 превращается в ApiError с русским сообщением сервера и requestId', async () => {
    const { api } = testClient([
      response(
        401,
        { error: { code: 'UNAUTHORIZED', message: 'Сессия истекла или отозвана — войдите заново' } },
        { 'x-request-id': 'req-401' },
      ),
    ]);

    await expect(api.users.me()).rejects.toSatisfy((error: unknown) => {
      expect(isApiError(error)).toBe(true);
      const apiError = error as ApiError;
      expect(apiError.status).toBe(401);
      expect(apiError.code).toBe('UNAUTHORIZED');
      expect(apiError.message).toBe('Сессия истекла или отозвана — войдите заново');
      expect(apiError.isUnauthorized).toBe(true);
      expect(apiError.requestId).toBe('req-401');
      expect(apiError.fromServer).toBe(true);
      return true;
    });
  });

  it('SAFETY_BLOCKED (409) отдаёт blockedReasons и не выдаёт числа', async () => {
    const { api } = testClient([
      response(409, {
        error: {
          code: 'SAFETY_BLOCKED',
          message: 'Приложение не рассчитывает нормы для беременности и лактации',
          details: {
            blockedReasons: ['Возраст меньше 18 лет', 'Беременность или лактация'],
            notices: ['Расчёт норм недоступен'],
          },
          requestId: 'req-409',
        },
      }),
    ]);

    const error = await api.nutrition.targets().catch((caught: unknown) => caught);
    expect(isApiError(error)).toBe(true);
    const apiError = error as ApiError;
    expect(apiError.isSafetyBlocked).toBe(true);
    expect(apiError.blockedReasons).toEqual(['Возраст меньше 18 лет', 'Беременность или лактация']);
    expect(apiError.status).toBe(409);
  });

  it('429 сохраняет details.retryAfterSeconds', async () => {
    const { api } = testClient([
      response(429, {
        error: { code: 'RATE_LIMITED', message: 'Слишком много запросов', details: { retryAfterSeconds: 42 } },
      }),
    ]);

    const error = (await api.plans.generate({ daysCount: 7, allowDemoCatalogFallback: true }).catch((caught: unknown) => caught)) as ApiError;
    expect(error.code).toBe('RATE_LIMITED');
    expect(error.details).toEqual({ retryAfterSeconds: 42 });
  });

  it('нестандартный ответ (HTML 500) не ломает клиент: код по статусу, текст в details', async () => {
    const { api } = testClient([response(500, '<html><body>Internal Server Error</body></html>')]);

    const error = (await api.reference.enums().catch((caught: unknown) => caught)) as ApiError;
    expect(error.code).toBe('INTERNAL_ERROR');
    expect(error.status).toBe(500);
    expect(error.fromServer).toBe(false);
    expect(error.message).toBe('На сервере произошла ошибка. Попробуйте позже.');
    expect(String(error.details)).toContain('Internal Server Error');
  });

  it('сетевая ошибка — ApiError NETWORK_ERROR со status 0', async () => {
    const api = createApiClient({
      baseUrl: '/api/v1',
      fetch: () => Promise.reject(new Error('ECONNREFUSED 127.0.0.1:4000')),
    });

    const error = (await api.health.ping().catch((caught: unknown) => caught)) as ApiError;
    expect(isApiError(error)).toBe(true);
    expect(error.code).toBe('NETWORK_ERROR');
    expect(error.status).toBe(0);
    expect(describeError(error)).toContain('API запущен');
  });

  it('204 без тела возвращает null, 404 — NOT_FOUND', async () => {
    const { api } = testClient([
      response(200, { csrfToken: 't' }),
      response(204, null),
      response(404, { error: { message: 'Активного рациона нет' } }),
    ]);

    expect(await api.auth.logout()).toBeNull();

    const error = (await api.plans.current().catch((caught: unknown) => caught)) as ApiError;
    expect(error.code).toBe('NOT_FOUND');
    expect(error.isNotFound).toBe(true);
    expect(error.message).toBe('Активного рациона нет');
  });
});

describe('методы клиента по группам маршрутов', () => {
  it('POST /plans/generate отправляет тело и возвращает PlanView', async () => {
    const { api, calls } = testClient(
      [response(201, { id: 'p1', status: 'ACTIVE', optimalGuaranteed: false, usesDemoCatalog: true, days: [] })],
      { getCsrfToken: () => 't' },
    );

    const plan = await api.plans.generate({
      daysCount: 7,
      householdSize: 2,
      weeklyBudgetKopecks: 700_000,
      allowDemoCatalogFallback: true,
    });

    expect(calls[0]?.url).toBe('/api/v1/plans/generate');
    expect(JSON.parse(calls[0]?.body ?? '{}')).toMatchObject({ daysCount: 7, householdSize: 2 });
    expect(plan.optimalGuaranteed).toBe(false);
    expect(plan.usesDemoCatalog).toBe(true);
  });

  it('POST /baskets/recalc передаёт mealPlanId, GET /baskets/latest/:planId собирает URL', async () => {
    const { api, calls } = testClient(
      [response(201, { id: 'b1', totalKopecks: 123400 }), response(200, { id: 'b1', totalKopecks: 123400 })],
      { getCsrfToken: () => 't' },
    );

    const recalc = await api.baskets.recalc({ mealPlanId: 'p1' });
    const latest = await api.baskets.latest('p1');

    expect(JSON.parse(calls[0]?.body ?? '{}')).toEqual({ mealPlanId: 'p1' });
    expect(calls[1]?.url).toBe('/api/v1/baskets/latest/p1');
    expect(recalc.totalKopecks).toBe(123400);
    expect(latest.totalKopecks).toBe(123400);
  });

  it('PATCH /shopping-lists/items/:itemId: id в URL, остальное в теле', async () => {
    const { api, calls } = testClient(
      [response(200, { id: 'i1', isChecked: true, isExcluded: false, quantityText: '2 шт × 500 г' })],
      { getCsrfToken: () => 't' },
    );

    const updated = await api.shopping.updateItem({ itemId: 'i1', isChecked: true, quantityPackages: 2 });

    expect(calls[0]?.method).toBe('PATCH');
    expect(calls[0]?.url).toBe('/api/v1/shopping-lists/items/i1');
    const body = JSON.parse(calls[0]?.body ?? '{}') as Record<string, unknown>;
    expect(body).toEqual({ isChecked: true, quantityPackages: 2 });
    expect(updated.quantityText).toBe('2 шт × 500 г');
  });

  it('GET /reference/ingredients сериализует query; списки кодируются через key[]', async () => {
    const { api, calls } = testClient([response(200, [])]);

    await api.reference.ingredients({ q: 'греча', limit: 10 });

    expect(calls[0]?.url).toBe('/api/v1/reference/ingredients?q=%D0%B3%D1%80%D0%B5%D1%87%D0%B0&limit=10');
    expect(buildQuery({ tags: ['cheap', 'fast'], page: 2, q: undefined, empty: '' })).toBe(
      'tags%5B%5D=cheap&tags%5B%5D=fast&page=2',
    );
  });

  it('POST /users/me/onboarding/complete и PUT /users/me/restrictions используют правильные пути', async () => {
    const { api, calls } = testClient(
      [
        response(200, { user: { id: 'u1' }, preferences: { onboardingCompletedAt: '2026-12-01T10:00:00.000Z' } }),
        response(200, { allergens: [{ allergenId: 'a1', code: 'NUTS', nameRu: 'Орехи', severity: 'SEVERE', note: null }], restrictions: [] }),
      ],
      { getCsrfToken: () => 't' },
    );

    const snapshot = await api.users.completeOnboarding();
    const restrictions = await api.users.saveRestrictions({
      allergenIds: ['a1'],
      allergenSeverities: [],
      restrictionCodes: ['INTOLERANCE'],
      personalExclusions: ['устрицы'],
    });

    expect(calls[0]?.url).toBe('/api/v1/users/me/onboarding/complete');
    expect(calls[1]?.url).toBe('/api/v1/users/me/restrictions');
    expect(snapshot.preferences?.onboardingCompletedAt).toBe('2026-12-01T10:00:00.000Z');
    expect(restrictions.allergens[0]?.nameRu).toBe('Орехи');
  });
});
