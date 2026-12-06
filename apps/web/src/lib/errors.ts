import { isApiError } from '@nutriweek/api-client';

export interface FieldIssue {
  path: string;
  message: string;
}

/** Сообщения об ошибках: берём ровно то, что вернул API. */
export function messageFromError(error: unknown): string {
  if (isApiError(error)) return error.message;
  if (error instanceof Error) return error.message;
  return 'Неизвестная ошибка';
}

/** VALIDATION_ERROR приходит как `details: [{ path, message }]` (ZodValidationPipe). */
export function issuesFromError(error: unknown): FieldIssue[] {
  if (!isApiError(error)) return [];
  const details: unknown = error.details;
  if (!Array.isArray(details)) return [];

  const issues: FieldIssue[] = [];
  for (const item of details) {
    if (typeof item !== 'object' || item === null) continue;
    const record = item as Record<string, unknown>;
    if (typeof record.message !== 'string') continue;
    issues.push({ path: typeof record.path === 'string' ? record.path : '(поле)', message: record.message });
  }
  return issues;
}

/** 429: API присылает `details.retryAfterSeconds`. */
export function retryAfterText(error: unknown): string | null {
  if (!isApiError(error) || error.code !== 'RATE_LIMITED') return null;
  const details = error.details;
  if (typeof details === 'object' && details !== null) {
    const seconds = (details as Record<string, unknown>).retryAfterSeconds;
    if (typeof seconds === 'number') return `Слишком много попыток: попробуйте через ${seconds} с.`;
  }
  return 'Слишком много попыток: попробуйте позже.';
}
