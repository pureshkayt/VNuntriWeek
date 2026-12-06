import { headers } from 'next/headers';
import { createApiClient, type ApiClient, type FetchLike, type HttpResponseLike } from '@nutriweek/api-client';
import { SESSION } from '@nutriweek/shared';

import { API_INTERNAL_BASE } from './api-base';

/** Разбор заголовка `cookie: a=1; b=2` (в серверном компоненте document.cookie недоступен). */
export function cookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${name}=`)) return trimmed.slice(name.length + 1);
  }
  return null;
}

/**
 * Клиент для серверных компонентов: абсолютный внутренний адрес API + пересылка cookie браузера.
 * CSRF-токен берётся из пришедшего cookie `nw_csrf`, чтобы серверные правки проходили CsrfGuard.
 */
export async function createServerApi(): Promise<ApiClient> {
  const headerMap = await headers();
  const cookieHeader = headerMap.get('cookie');

  const fetchImpl: FetchLike = (url, init) =>
    fetch(url, {
      method: init.method,
      headers: { ...init.headers, ...(cookieHeader ? { cookie: cookieHeader } : {}) },
      cache: 'no-store',
      ...(init.body === undefined ? {} : { body: init.body }),
    }) as unknown as Promise<HttpResponseLike>;

  return createApiClient({
    baseUrl: API_INTERNAL_BASE,
    fetch: fetchImpl,
    credentials: 'include',
    getCsrfToken: () => cookieValue(cookieHeader, SESSION.csrfCookieName),
  });
}
