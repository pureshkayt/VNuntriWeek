import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';

/** Криптографически стойная строка для токенов сессий и CSRF. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function newRequestId(): string {
  return randomUUID();
}

/** Токены в базе храним хэшированными: утечка таблицы не даёт готовых сессий. */
export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function hmacSha256(secret: string, value: string): string {
  return createHmac('sha256', secret).update(value).digest('hex');
}

/** Сравнение без временной утечки (в т. ч. для CSRF-токенов). */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/** IP храним только как хэш (требование минимизации персональных данных). */
export function hashIp(secret: string, ip: string): string {
  return hmacSha256(secret, ip ?? '').slice(0, 40);
}

export function hashUserAgent(userAgent: string | undefined): string | null {
  if (!userAgent) return null;
  return sha256(userAgent.slice(0, 400)).slice(0, 40);
}
