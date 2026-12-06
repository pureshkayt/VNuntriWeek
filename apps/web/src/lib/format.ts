import { formatGrams, formatMinutes, formatPercent, formatRubles, LABELS_RU } from '@nutriweek/shared';

import { APP_LOCALE } from './api-base';

export { formatGrams, formatMinutes, formatPercent, formatRubles };

/** Даты из API: `date`/`startDate` — календарные (UTC), timestamps — локальные. */
export function formatDateRu(value: string | null): string {
  if (!value) return 'дата не указана';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'дата не указана';
  return new Intl.DateTimeFormat(APP_LOCALE, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    date,
  );
}

export function formatDateTimeRu(value: string | null): string {
  if (!value) return 'время не указано';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'время не указано';
  return new Intl.DateTimeFormat(APP_LOCALE, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/** Подпись enum-значения по справочнику LABELS_RU; неизвестное кодовое значение показываем как есть. */
export type LabelGroup = keyof typeof LABELS_RU;

export function labelOf(group: LabelGroup, code: string | null | undefined): string {
  if (!code) return 'нет данных';
  const table = LABELS_RU[group] as unknown as Readonly<Record<string, string>>;
  return table[code] ?? code;
}

/** Числа показываем только если они реально пришли от API. */
export function numberOrDash(value: number | null | undefined, suffix = ''): string {
  return typeof value === 'number' && Number.isFinite(value) ? `${new Intl.NumberFormat(APP_LOCALE).format(value)}${suffix}` : '—';
}

export function formatKcal(value: number | null | undefined): string {
  return numberOrDash(value, ' ккал');
}

export function formatAge(value: number | null | undefined): string {
  return numberOrDash(value, ' лет');
}

/** Доля неизвестных КБЖУ: exact:false означает, что часть рациона посчитана приблизительно. */
export function fidelityText(known: boolean, unknownShare: number | null | undefined): string {
  if (known) return 'КБЖУ посчитаны точно по составу блюд';
  if (typeof unknownShare === 'number') {
    return unknownShare>0 ? `Для ${formatPercent(unknownShare, 1)} массы ингредиентов нет пищевой ценности. Итог неполный.` : 'Оценка по справочным значениям продуктов и массе порций.';
  }
  return 'Точность КБЖУ API не вернул';
}
