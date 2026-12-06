/**
 * Приведение числовых значений Prisma (Decimal из decimal.js, string, number)
 * к обычному числу. Делает преобразование явным в одном месте, чтобы нигде
 * не «складывать» Decimal с numberimplicitly.
 */

interface HasToNumber {
  toNumber(): number;
}

function looksDecimal(value: unknown): value is HasToNumber {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as HasToNumber).toNumber === 'function'
  );
}

export function toNumber(value: unknown, fallback: number | null = null): number | null {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  if (typeof value === 'string') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  if (looksDecimal(value)) {
    const parsed = value.toNumber();
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

export function toInt(value: unknown, fallback = 0): number {
  return Math.round(toNumber(value, fallback) ?? fallback);
}

/** То же, что toNumber, но с обязательным числом по умолчанию (для map-функций). */
export function num(value: unknown, fallback: number): number {
  return toNumber(value, fallback) ?? fallback;
}

export function toFixed(value: unknown, digits = 2, fallback = 0): number {
  const parsed = toNumber(value, fallback) ?? fallback;
  const factor = 10 ** digits;
  return Math.round(parsed * factor) / factor;
}

export const isoDate = (value: Date | null | undefined): string | null =>
  value ? value.toISOString().slice(0, 10) : null;

export const isoDateTime = (value: Date | null | undefined): string | null =>
  value ? value.toISOString() : null;

/** Календарная дата в UTC из строки ГГГГ-ММ-ДД (согласуется с ageYearsAt). */
export const dateFromIso = (value: string): Date => new Date(`${value}T00:00:00.000Z`);

export const startOfUtcDay = (value: Date): Date =>
  new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
