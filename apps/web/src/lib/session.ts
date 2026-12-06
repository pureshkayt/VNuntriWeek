import { ApiError, isApiError, type ApiClient, type SessionUserDto } from '@nutriweek/api-client';

import { API_INTERNAL_BASE } from './api-base';
import { createServerApi } from './server-api';

export interface ServerSession {
  /** Пользователь из `GET /auth/session`; null — сессии нет (или API не ответил). */
  user: SessionUserDto | null;
  /** Техническая проблема (API недоступен, 5xx). Отличается от «не залогинен». */
  error: ApiError | null;
}

/** Единственный источник правды о входе: серверный запрос `GET /auth/session`. */
export async function getServerSession(): Promise<ServerSession> {
  try {
    const api: ApiClient = await createServerApi();
    const { user } = await api.auth.session();
    return { user, error: null };
  } catch (error) {
    if (isApiError(error) && (error.isUnauthorized || error.isNotFound)) {
      return { user: null, error: null };
    }
    if (isApiError(error)) return { user: null, error: error };
    return {
      user: null,
      error: new ApiError({
        code: 'NETWORK_ERROR',
        message: `Не удалось связаться с API: проверьте, что apps/api запущен и доступен как ${API_INTERNAL_BASE}`,
        status: 0,
        details: error instanceof Error ? error.message : String(error),
      }),
    };
  }
}
