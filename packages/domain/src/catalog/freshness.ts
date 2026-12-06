/**
 * Актуальность цен и наличия.
 *
 * Честность данных — часть продукта: цена «четырёхдневной давности» показывается
 * как устаревшая, цена старше maxUsefulAgeHours не участвует в расчёте корзины.
 * Демонстрационные данные помечаются всегда, независимо от даты.
 */

import { PRICE_FRESHNESS, type SourceType } from '@nutriweek/shared';

export type FreshnessState = 'FRESH' | 'WARN' | 'STALE' | 'UNUSABLE';

export interface FreshnessInfo {
  ageHours: number;
  state: FreshnessState;
  /** true, если источник — демонстрационный каталог. */
  demo: boolean;
  /** Можно ли использовать запись в расчёте корзины. */
  usable: boolean;
  labelRu: string;
}

export function ageInHours(fetchedAt: Date, now: Date): number {
  const ms = now.getTime() - fetchedAt.getTime();
  return Math.round((ms / 3_600_000) * 10) / 10;
}

export function evaluateFreshness(
  fetchedAt: Date,
  now: Date,
  sourceType: SourceType,
  staleAfterHours: number | null = null,
): FreshnessInfo {
  const demo = sourceType === 'DEMO';
  const staleHours = staleAfterHours ?? PRICE_FRESHNESS.defaultStaleAfterHours;
  const age = ageInHours(fetchedAt, now);

  if (Number.isNaN(age)) {
    return { ageHours: 0, state: 'UNUSABLE', demo, usable: false, labelRu: 'Нет данных о времени получения цены' };
  }

  if (age < 0) {
    return {
      ageHours: age,
      state: 'UNUSABLE',
      demo,
      usable: false,
      labelRu: `Дата получения цены из будущего (${Math.abs(age)} ч) — источник данных неисправен`,
    };
  }

  if (age > PRICE_FRESHNESS.maxUsefulAgeHours) {
    return {
      ageHours: age,
      state: 'UNUSABLE',
      demo,
      usable: false,
      labelRu: `Цена получена ${Math.round(age)} ч назад — старше ${PRICE_FRESHNESS.maxUsefulAgeHours} ч и не используется`,
    };
  }

  if (age > staleHours) {
    return {
      ageHours: age,
      state: 'STALE',
      demo,
      usable: true,
      labelRu: `Цена получена ${Math.round(age)} ч назад и может быть неактуальной`,
    };
  }

  if (age > PRICE_FRESHNESS.warnAfterHours) {
    return {
      ageHours: age,
      state: 'WARN',
      demo,
      usable: true,
      labelRu: `Цене ${Math.round(age)} ч — проверьте перед покупкой`,
    };
  }

  return {
    ageHours: age,
    state: 'FRESH',
    demo,
    usable: true,
    labelRu: demo ? 'Демо-цена (не реальный каталог сети)' : `Цена актуальна (${Math.round(age)} ч)`,
  };
}
