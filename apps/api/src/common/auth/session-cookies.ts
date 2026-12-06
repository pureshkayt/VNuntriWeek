import { SESSION } from '@nutriweek/shared';
import type { Response } from 'express';

import type { ConfigService } from '../config/config.service.js';

export interface IssuedSession {
  sessionId: string;
  /** Одноразовый токен, который клиент получает только один раз — в cookie HttpOnly. */
  sessionToken: string;
  /** CSRF-токен для double-submit: читается клиентом, поэтому не HttpOnly. */
  csrfToken: string;
  expiresAt: Date;
}

const BASE_COOKIE = { path: '/', sameSite: 'lax' as const };

export function setSessionCookies(response: Response, session: IssuedSession, config: ConfigService): void {
  const maxAge = session.expiresAt.getTime() - Date.now();
  response.cookie(SESSION.cookieName, session.sessionToken, {
    ...BASE_COOKIE,
    httpOnly: true,
    secure: config.cookieSecure,
    maxAge: maxAge > 0 ? maxAge : SESSION.ttlMs,
  });
  response.cookie(SESSION.csrfCookieName, session.csrfToken, {
    ...BASE_COOKIE,
    httpOnly: false,
    secure: config.cookieSecure,
    maxAge: maxAge > 0 ? maxAge : SESSION.ttlMs,
  });
}

export function clearSessionCookies(response: Response, config: ConfigService): void {
  const options = { ...BASE_COOKIE, secure: config.cookieSecure };
  response.clearCookie(SESSION.cookieName, options);
  response.clearCookie(SESSION.csrfCookieName, options);
}
