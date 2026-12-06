import { Injectable } from '@nestjs/common';
import type { ArgumentMetadata, PipeTransform } from '@nestjs/common';

import { unprocessable } from '../errors/app-error.js';

/** Минимальная структурная схема: любой Zod-схемный объект подходит без проблем с дженериками. */
export interface Parseable<T> {
  safeParse(data: unknown):
    | { success: true; data: T }
    | { success: false; error: { issues: readonly { path: readonly unknown[]; message: string }[] } };
}

export interface ValidationIssue {
  path: string;
  message: string;
}

/**
 * Валидация входных данных пользователя на сервере Zod-схемой из packages/shared.
 * Клиентская валидация form не считается: сервер проверяет всё сам.
 */
@Injectable()
export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: Parseable<T>) {}

  transform(value: unknown, _metadata: ArgumentMetadata): T {
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;

    const issues: ValidationIssue[] = result.error.issues.map((issue) => ({
      path: issue.path.map(String).join('.') || '(корень)',
      message: issue.message,
    }));
    throw unprocessable(
      'Данные не прошли проверку',
      issues.length > 0 ? issues : [{ path: '(корень)', message: 'Неизвестная ошибка схемы' }],
    );
  }
}

/** Быстрая проверка без Nest-конвейера (например, для телеграм-команд и импорта файлов). */
export function parseOrThrow<T>(schema: Parseable<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw unprocessable(
    'Данные не прошли проверку',
    result.error.issues.map((issue) => ({
      path: issue.path.map(String).join('.') || '(корень)',
      message: issue.message,
    })),
  );
}
