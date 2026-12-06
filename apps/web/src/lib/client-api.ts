import { createApiClient, type ApiClient } from '@nutriweek/api-client';

import { API_PATH } from './api-base';

let singleton: ApiClient | null = null;

/** Браузерный клиент: относительный baseUrl, запросы идут через rewrite Next на API. */
export function getApi(): ApiClient {
  if (!singleton) {
    singleton = createApiClient({ baseUrl: API_PATH, credentials: 'include' });
  }
  return singleton;
}
