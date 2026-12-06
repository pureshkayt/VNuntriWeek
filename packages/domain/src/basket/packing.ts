/**
 * Подбор упаковок под спрос ингредиента.
 *
 * Модель: упаковки покупаются только целиком (650 г филе → 2×500 г), стоимость
 * строки = упаковки × цена за упаковку. Дополнительно перебираются комбинации из
 * двух разных товаров одного ингредиента, потому что «большая упаковка дешевле
 * за килограмм» не всегда выгоднее конкретного спроса.
 *
 * Перебор ограничен (top-K товаров, максимум упаковок на товар, общий лимит
 * итераций) — это эвристика, а не доказанный оптимум; поле optimalGuaranteed
 * в результате корзины всегда false.
 */

import { LEFTOVER_REUSE_VALUE, OPTIMIZER_DEFAULTS, type StorageClass } from '@nutriweek/shared';
import { packagesNeeded } from '../units/conversion.js';
import type { RankedCandidate } from './candidates.js';

export interface PackLine {
  candidate: RankedCandidate;
  packages: number;
  baseUnitsPerPackage: number;
  grams: number;
  lineTotalKopecks: number;
}

export interface PackOption {
  lines: PackLine[];
  totalKopecks: number;
  purchasedGrams: number;
  leftoverGrams: number;
  /** Средняя цена за базовую единицу (копейки за грамм/мл). */
  avgUnitPriceKopecks: number;
  /** Ценность остатка в копейках (не более 40 % стоимости варианта). */
  leftoverCreditKopecks: number;
  /** Cost − ценность остатка: чем меньше, тем лучше. */
  score: number;
}

export interface PackResult {
  best: PackOption | null;
  /** Следующие лучшие варианты — показываются как «другие варианты». */
  alternatives: PackOption[];
  /** Вариант с минимальной ценой за базовую единицу (для объяснений). */
  cheapestUnitPriceOption: PackOption | null;
  iterations: number;
  limitedByIterations: boolean;
}

export interface PackInput {
  requiredGrams: number;
  ranked: RankedCandidate[];
  storageClass: StorageClass;
}

const TOP_CANDIDATES = 6;
const MAX_PACKAGES_PER_PRODUCT = 8;

function reuseValue(storageClass: StorageClass): number {
  return LEFTOVER_REUSE_VALUE[storageClass] ?? LEFTOVER_REUSE_VALUE.OTHER;
}

function baseUnits(candidate: RankedCandidate): number {
  return candidate.candidate.packageGrams ?? candidate.candidate.packageMl ?? 0;
}

interface RawOption {
  lines: PackLine[];
  totalKopecks: number;
  purchasedGrams: number;
  avgUnitPriceKopecks: number;
}

function rawOption(lines: PackLine[]): RawOption {
  const totalKopecks = lines.reduce((sum, line) => sum + line.lineTotalKopecks, 0);
  const purchasedGrams = lines.reduce((sum, line) => sum + line.grams, 0);
  const weighted = lines.reduce(
    (sum, line) => sum + line.baseUnitsPerPackage * line.packages * line.candidate.unitPriceKopecks,
    0,
  );
  const totalBase = lines.reduce((sum, line) => sum + line.baseUnitsPerPackage * line.packages, 0);
  return { lines, totalKopecks, purchasedGrams, avgUnitPriceKopecks: totalBase > 0 ? Math.ceil(weighted / totalBase) : 0 };
}

/**
 * Остаток упаковки получает скидку к «цене» варианта: он не выбрасывается, а
 * используется в следующие дни. Ценность зависит от класса хранения и
 * ограничена 40 % стоимости варианта — дорогая огромная упаковка не должна
 * выигрывать только за счёт «повторного использования».
 */
function finalizeOption(raw: RawOption, requiredGrams: number, storageClass: StorageClass): PackOption {
  const leftoverGrams = Math.max(0, raw.purchasedGrams - requiredGrams);
  const rawCredit = leftoverGrams * raw.avgUnitPriceKopecks * reuseValue(storageClass);
  const leftoverCreditKopecks = Math.min(Math.floor(raw.totalKopecks * 0.4), Math.floor(rawCredit));
  return {
    ...raw,
    leftoverGrams,
    leftoverCreditKopecks,
    score: raw.totalKopecks - leftoverCreditKopecks,
  };
}

export function packDemand(input: PackInput): PackResult {
  const { requiredGrams, storageClass } = input;
  if (requiredGrams <= 0 || input.ranked.length === 0) {
    return { best: null, alternatives: [], cheapestUnitPriceOption: null, iterations: 0, limitedByIterations: false };
  }

  const pool = input.ranked.slice(0, TOP_CANDIDATES);
  const options: PackOption[] = [];
  const seen = new Set<string>();
  let iterations = 0;
  let limited = false;

  const push = (lines: PackLine[]): void => {
    const key = lines
      .map((line) => `${line.candidate.candidate.productId}x${line.packages}`)
      .sort()
      .join('|');
    if (seen.has(key)) return;
    seen.add(key);
    options.push(finalizeOption(rawOption(lines), requiredGrams, storageClass));
  };

  // Шаг 1. Одиночные товары: ровно столько упаковок, чтобы покрыть спрос.
  for (const candidate of pool) {
    if (iterations >= OPTIMIZER_DEFAULTS.maxIterations) {
      limited = true;
      break;
    }
    const base = baseUnits(candidate);
    if (base <= 0) continue;
    iterations += 1;
    const packages = packagesNeeded(requiredGrams, base);
    if (packages > MAX_PACKAGES_PER_PRODUCT * 4) continue;
    push([
      {
        candidate,
        packages,
        baseUnitsPerPackage: base,
        grams: packages * base,
        lineTotalKopecks: packages * candidate.candidate.priceKopecks,
      },
    ]);
  }

  // Шаг 2. Комбинации двух товаров (ограниченно).
  for (let i = 0; i < pool.length && !limited; i++) {
    for (let j = i + 1; j < pool.length && !limited; j++) {
      const first = pool[i];
      const second = pool[j];
      if (!first || !second) continue;
      const baseFirst = baseUnits(first);
      const baseSecond = baseUnits(second);
      if (baseFirst <= 0 || baseSecond <= 0) continue;

      const maxFirst = Math.min(MAX_PACKAGES_PER_PRODUCT, packagesNeeded(requiredGrams, baseFirst));
      for (let p1 = 1; p1 <= maxFirst; p1++) {
        if (iterations >= OPTIMIZER_DEFAULTS.maxIterations) {
          limited = true;
          break;
        }
        iterations += 1;
        const gramsFirst = p1 * baseFirst;
        if (gramsFirst >= requiredGrams + baseSecond) continue;
        const remaining = requiredGrams - gramsFirst;
        const p2 = remaining > 0 ? packagesNeeded(remaining, baseSecond) : 0;
        const lines: PackLine[] = [
          {
            candidate: first,
            packages: p1,
            baseUnitsPerPackage: baseFirst,
            grams: gramsFirst,
            lineTotalKopecks: p1 * first.candidate.priceKopecks,
          },
        ];
        if (p2 > 0) {
          lines.push({
            candidate: second,
            packages: p2,
            baseUnitsPerPackage: baseSecond,
            grams: p2 * baseSecond,
            lineTotalKopecks: p2 * second.candidate.priceKopecks,
          });
        }
        push(lines);
      }
    }
  }

  if (options.length === 0) {
    return { best: null, alternatives: [], cheapestUnitPriceOption: null, iterations, limitedByIterations: limited };
  }

  options.sort((a, b) => {
    if (a.totalKopecks !== b.totalKopecks) return a.totalKopecks - b.totalKopecks;
    if (a.leftoverGrams !== b.leftoverGrams) return a.leftoverGrams - b.leftoverGrams;
    const idA = a.lines.map((line) => line.candidate.candidate.productId).join(',');
    const idB = b.lines.map((line) => line.candidate.candidate.productId).join(',');
    if (idA !== idB) return idA < idB ? -1 : 1;
    return a.totalKopecks - b.totalKopecks;
  });

  let cheapest: RankedCandidate | undefined;
  for (const item of pool) {
    if (!cheapest || item.unitPriceKopecks < cheapest.unitPriceKopecks) cheapest = item;
  }
  if (!cheapest) {
    return { best: null, alternatives: [], cheapestUnitPriceOption: null, iterations, limitedByIterations: limited };
  }
  const cheapestBase = baseUnits(cheapest);
  const cheapestPackages = cheapestBase > 0 ? packagesNeeded(requiredGrams, cheapestBase) : 0;
  const cheapestUnitPriceOption: PackOption | null =
    cheapestBase > 0 && cheapestPackages > 0
      ? finalizeOption(
          rawOption([
            {
              candidate: cheapest,
              packages: cheapestPackages,
              baseUnitsPerPackage: cheapestBase,
              grams: cheapestPackages * cheapestBase,
              lineTotalKopecks: cheapestPackages * cheapest.candidate.priceKopecks,
            },
          ]),
          requiredGrams,
          storageClass,
        )
      : null;

  const best = options[0];
  if (!best) {
    return { best: null, alternatives: [], cheapestUnitPriceOption: null, iterations, limitedByIterations: limited };
  }

  return {
    best,
    alternatives: options.slice(1, 4),
    cheapestUnitPriceOption,
    iterations,
    limitedByIterations: limited,
  };
}

/** Нижняя граница стоимости спроса: теоретический минимум без учёта упаковок. */
export function theoreticalLowerBound(requiredGrams: number, ranked: readonly RankedCandidate[]): number {
  if (ranked.length === 0 || requiredGrams <= 0) return 0;
  const minUnit = Math.min(...ranked.map((item) => item.unitPriceKopecks));
  return Math.ceil(requiredGrams * minUnit);
}
