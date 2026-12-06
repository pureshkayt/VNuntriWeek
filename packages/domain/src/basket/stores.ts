/**
 * Выбор магазинов и сводка по корзинам: доставка, минимальный заказ,
 * сравнение «одна сеть» против «несколько сетей».
 *
 * Стратегии (перебираются явно и выбираются по итоговой стоимости):
 *  A BEST_ACROSS_STORES — для каждого ингредиента лучшая цена среди всех сетей;
 *  B SINGLE_STORE       — всё покупаем в одной сети (меньше доставки, но дороже);
 *  C PREFERRED_STORES   — только сети, которые предпочёл пользователь.
 *
 * Итоговая стоимость = товары + доставка по используемым сетям + нехватка до
 * минимального заказа (её честно показываем как «нужно докупить», а не
 * «бесплатно получилось»).
 */

import type { StorageClass } from '@nutriweek/shared';
import type { DecisionRecord, ProductCandidate, StoreSummaryDraft, StoreTerms } from '../types.js';
import type { RankedCandidate } from './candidates.js';
import { packDemand, type PackOption } from './packing.js';

export interface IngredientPool {
  ingredientId: string;
  ingredientNameRu: string;
  storageClass: StorageClass;
  requiredGrams: number;
  ranked: RankedCandidate[];
  lowerBoundKopecks: number;
}

export interface ResolvedItem {
  ingredientId: string;
  ingredientNameRu: string;
  storageClass: StorageClass;
  requiredGrams: number;
  option: PackOption;
}

export interface StrategyResult {
  name: 'BEST_ACROSS_STORES' | 'SINGLE_STORE' | 'PREFERRED_STORES' | 'STORE_COMBO';
  labelRu: string;
  retailerCodes: string[];
  items: ResolvedItem[];
  stores: StoreSummaryDraft[];
  productsKopecks: number;
  deliveryKopecks: number;
  minOrderShortfallKopecks: number;
  totalKopecks: number;
  lowerBoundKopecks: number;
  leftoverGrams: number;
  feasible: boolean;
  /** Вариант использует больше сетей, чем разрешено пользователю. */
  storeLimitExceeded: boolean;
  missingIngredients: { ingredientId: string; ingredientNameRu: string; shortfallGrams: number }[];
  decisions: DecisionRecord[];
}

export interface StrategyInput {
  pools: IngredientPool[];
  termsByRetailerCode: ReadonlyMap<string, StoreTerms>;
  preferredRetailerCodes: readonly string[];
  includeDeliveryInBudget: boolean;
  maxStoreCount: number;
  /** Сюда добавляются служебные предупреждения перебора (например, срезанный лимит комбинаций). */
  notes?: string[];
}

/** Русское согласование числительного с существительным (1 сеть / 2 сети / 5 сетей). */
function agreeRu(count: number, one: string, few: string, many: string): string {
  const lastTwo = Math.abs(count) % 100;
  const lastOne = Math.abs(count) % 10;
  if (lastTwo >= 11 && lastTwo <= 14) return many;
  if (lastOne === 1) return one;
  if (lastOne >= 2 && lastOne <= 4) return few;
  return many;
}

/** Идентификатор варианта стратегии: имя + состав сетей (одинаковых имён у разных наборов несколько). */
function strategySubjectId(result: StrategyResult): string {
  return `${result.name}:${result.retailerCodes.join('+')}`;
}

function termsFor(code: string, termsByRetailerCode: ReadonlyMap<string, StoreTerms>): StoreTerms {
  return (
    termsByRetailerCode.get(code) ?? {
      retailerId: code,
      retailerCode: code,
      retailerNameRu: code,
      deliveryAvailable: false,
      deliveryFeeKopecks: null,
      minOrderKopecks: null,
    }
  );
}

function summarizeStores(items: readonly ResolvedItem[], input: StrategyInput): {
  stores: StoreSummaryDraft[];
  productsKopecks: number;
  deliveryKopecks: number;
  minOrderShortfallKopecks: number;
  decisions: DecisionRecord[];
} {
  const byRetailer = new Map<string, { terms: StoreTerms; subtotal: number; lines: number }>();

  for (const item of items) {
    for (const line of item.option.lines) {
      const code = line.candidate.candidate.retailerCode;
      const terms = termsFor(code, input.termsByRetailerCode);
      const current = byRetailer.get(code) ?? { terms, subtotal: 0, lines: 0 };
      current.subtotal += line.lineTotalKopecks;
      current.lines += 1;
      byRetailer.set(code, current);
    }
  }

  const stores: StoreSummaryDraft[] = [];
  const decisions: DecisionRecord[] = [];
  let productsKopecks = 0;
  let deliveryKopecks = 0;
  let minOrderShortfallKopecks = 0;

  const ordered = [...byRetailer.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));

  for (const [code, entry] of ordered) {
    const terms = entry.terms;
    productsKopecks += entry.subtotal;

    let fee = 0;
    if (terms.deliveryAvailable && terms.deliveryFeeKopecks !== null && terms.deliveryFeeKopecks > 0) {
      fee = terms.deliveryFeeKopecks;
      deliveryKopecks += fee;
    }

    const minOrder = terms.minOrderKopecks ?? 0;
    const minOrderMet = entry.subtotal >= minOrder;
    if (!minOrderMet) {
      const shortfall = minOrder - entry.subtotal;
      minOrderShortfallKopecks += shortfall;
      decisions.push({
        subjectType: 'store',
        subjectId: code,
        code: 'MIN_ORDER_ADJUSTMENT',
        messageRu: `«${terms.retailerNameRu}»: до минимального заказа не хватает ${Math.round(shortfall / 100)} ₽ — позицию нужно добрать`,
        meta: { subtotalKopecks: entry.subtotal, minOrderKopecks: minOrder, shortfallKopecks: shortfall },
      });
    }

    if (fee > 0) {
      decisions.push({
        subjectType: 'store',
        subjectId: code,
        code: 'DELIVERY_FEE_INCLUDED',
        messageRu: `«${terms.retailerNameRu}»: доставка ${Math.round(fee / 100)} ₽ учтена в итоговой стоимости`,
        meta: { deliveryFeeKopecks: fee },
      });
    }

    stores.push({
      retailerId: terms.retailerId,
      retailerCode: code,
      retailerNameRu: terms.retailerNameRu,
      itemCount: entry.lines,
      subtotalKopecks: entry.subtotal,
      deliveryKopecks: fee,
      minOrderKopecks: terms.minOrderKopecks,
      minOrderMet,
      note: minOrderMet ? null : `нужно докупить ${Math.round((minOrder - entry.subtotal) / 100)} ₽`,
    });
  }

  return { stores, productsKopecks, deliveryKopecks, minOrderShortfallKopecks, decisions };
}

function evaluateStrategy(
  name: StrategyResult['name'],
  labelRu: string,
  pools: readonly IngredientPool[],
  filter: (candidate: ProductCandidate) => boolean,
  input: StrategyInput,
): StrategyResult {
  const items: ResolvedItem[] = [];
  const missing: StrategyResult['missingIngredients'] = [];
  const decisions: DecisionRecord[] = [];
  let lowerBound = 0;

  for (const pool of pools) {
    const ranked = pool.ranked.filter((entry) => filter(entry.candidate));
    const pack = packDemand({ requiredGrams: pool.requiredGrams, ranked, storageClass: pool.storageClass });
    lowerBound += pool.lowerBoundKopecks;

    if (!pack.best) {
      missing.push({
        ingredientId: pool.ingredientId,
        ingredientNameRu: pool.ingredientNameRu,
        shortfallGrams: pool.requiredGrams,
      });
      decisions.push({
        subjectType: 'ingredient',
        subjectId: pool.ingredientId,
        code: 'NO_CANDIDATES',
        messageRu: `«${pool.ingredientNameRu}»: в этом варианте нет доступных товаров (${pool.requiredGrams} г)`,
      });
      continue;
    }

    items.push({
      ingredientId: pool.ingredientId,
      ingredientNameRu: pool.ingredientNameRu,
      storageClass: pool.storageClass,
      requiredGrams: pool.requiredGrams,
      option: pack.best,
    });
  }

  const summary = summarizeStores(items, input);
  const retailerCodes = summary.stores.map((store) => store.retailerCode);
  const tooManyStores = retailerCodes.length > input.maxStoreCount;

  if (tooManyStores) {
    decisions.push({
      subjectType: 'store',
      subjectId: name,
      code: 'STORE_COUNT_REDUCED',
      messageRu: `Вариант использует ${retailerCodes.length} ${agreeRu(retailerCodes.length, 'сеть', 'сети', 'сетей')} — больше допустимого (${input.maxStoreCount})`,
    });
  }

  const deliveryPart = input.includeDeliveryInBudget ? summary.deliveryKopecks : 0;

  return {
    name,
    labelRu,
    retailerCodes,
    items,
    stores: summary.stores,
    productsKopecks: summary.productsKopecks,
    deliveryKopecks: summary.deliveryKopecks,
    minOrderShortfallKopecks: summary.minOrderShortfallKopecks,
    totalKopecks: summary.productsKopecks + deliveryPart + summary.minOrderShortfallKopecks,
    lowerBoundKopecks: lowerBound,
    leftoverGrams: items.reduce((sum, item) => sum + item.option.leftoverGrams, 0),
    feasible: missing.length === 0 && !tooManyStores,
    storeLimitExceeded: tooManyStores,
    missingIngredients: missing,
    decisions: [...decisions, ...summary.decisions],
  };
}

/**
 * Сколько сетей максимум участвует в переборе комбинаций. Нужно, чтобы число
 * вариантов не росло экспоненциально: при 8 сетях и лимите 3 это 92 варианта.
 */
const MAX_COMBINATION_RETAILERS = 8;

function combinationsOf<T>(items: readonly T[], size: number): T[][] {
  if (size <= 0) return [[]];
  if (items.length < size) return [];
  const [first, ...rest] = items;
  const withFirst = combinationsOf(rest, size - 1).map((combo) => [first as T, ...combo]);
  return [...withFirst, ...combinationsOf(rest, size)];
}

/**
 * Варианты покупки: лучшая цена без ограничения по числу сетей, каждая сеть
 * отдельно, комбинации сетей в пределах лимита и только предпочитаемые сети.
 * Комбинации нужны потому, что «одна сеть» часто не продаёт половину списка,
 * а «все сети» нарушают лимит пользователя.
 */
export function buildStrategies(input: StrategyInput): StrategyResult[] {
  const results: StrategyResult[] = [];

  const allRetailerCodes = [...new Set(input.pools.flatMap((pool) => pool.ranked.map((entry) => entry.candidate.retailerCode)))].sort();

  // Сравниваем целые корзины отдельных точек. Цены сети без адреса —
  // отдельная витрина, а не подтверждение наличия в конкретном филиале.
  if (input.maxStoreCount === 1) {
    const points = new Map<string, Set<string | null>>();
    for (const pool of input.pools) for (const { candidate } of pool.ranked) {
      const ids = points.get(candidate.retailerCode) ?? new Set();
      ids.add(candidate.storeId);
      points.set(candidate.retailerCode, ids);
    }
    for (const code of allRetailerCodes) {
      for (const id of [...(points.get(code) ?? [])].sort()) {
        results.push(evaluateStrategy('SINGLE_STORE', `всё в сети «${termsFor(code, input.termsByRetailerCode).retailerNameRu}»`,
          input.pools, (candidate) => candidate.retailerCode === code && candidate.storeId === id, input));
      }
    }
    return results;
  }

  let retailerCodes = allRetailerCodes;
  if (retailerCodes.length > MAX_COMBINATION_RETAILERS) {
    // Оставляем сети, которые хотя бы по одному разу дают самую дешёвую позицию:
    // остальные заведомо проигрывают в любом варианте комбинации.
    const cheapestHits = new Map<string, number>();
    for (const pool of input.pools) {
      const best = pool.ranked[0];
      if (best) cheapestHits.set(best.candidate.retailerCode, (cheapestHits.get(best.candidate.retailerCode) ?? 0) + 1);
    }
    retailerCodes = [...allRetailerCodes]
      .sort((a, b) => (cheapestHits.get(b) ?? 0) - (cheapestHits.get(a) ?? 0) || a.localeCompare(b))
      .slice(0, MAX_COMBINATION_RETAILERS);
    input.notes?.push(
      `Слишком много доступных сетей (${allRetailerCodes.length}): перебор комбинаций ограничен ${MAX_COMBINATION_RETAILERS} сетями с лучшими ценами.`,
    );
  }

  results.push(
    evaluateStrategy(
      'BEST_ACROSS_STORES',
      'лучшая цена по каждой позиции',
      input.pools,
      () => true,
      input,
    ),
  );

  for (const code of retailerCodes) {
    results.push(
      evaluateStrategy(
        'SINGLE_STORE',
        `всё в сети «${termsFor(code, input.termsByRetailerCode).retailerNameRu}»`,
        input.pools,
        (candidate) => candidate.retailerCode === code,
        input,
      ),
    );
  }

  const comboLimit = Math.min(input.maxStoreCount, retailerCodes.length - 1);
  for (let size = 2; size <= comboLimit; size += 1) {
    for (const combo of combinationsOf(retailerCodes, size)) {
      const names = combo.map((code) => termsFor(code, input.termsByRetailerCode).retailerNameRu);
      results.push(
        evaluateStrategy(
          'STORE_COMBO',
          `сети ${names.join(' + ')}`,
          input.pools,
          (candidate) => combo.includes(candidate.retailerCode),
          input,
        ),
      );
    }
  }

  if (input.preferredRetailerCodes.length > 0) {
    const preferred = new Set(input.preferredRetailerCodes);
    results.push(
      evaluateStrategy(
        'PREFERRED_STORES',
        'только предпочитаемые сети',
        input.pools,
        (candidate) => preferred.has(candidate.retailerCode),
        input,
      ),
    );
  }

  return results;
}

export interface StrategyChoice {
  chosen: StrategyResult;
  alternatives: StrategyResult[];
  decisions: DecisionRecord[];
}

/**
 * Выбор варианта покупки. Приоритеты жёсткие и идут по порядку:
 *  1) полностью покрыть список — отсутствие позиции дороже любой экономии;
 *  2) не превышать лимит числа сетей, который разрешил пользователь;
 *  3) минимальная итоговая стоимость (товары + доставка + недобор до мин. заказа);
 *  4) меньше сетей и меньше лишних остатков.
 * Штрафы в ₽-единицах: стоимость корзины заведомо меньше штрафа за пропуск.
 */
export function chooseStrategy(results: readonly StrategyResult[]): StrategyChoice {
  const scored = results.map((result) => ({ result }));

  scored.sort((a, b) => {
    const order = Number(a.result.storeLimitExceeded) - Number(b.result.storeLimitExceeded)
      || a.result.missingIngredients.length - b.result.missingIngredients.length
      || a.result.totalKopecks - b.result.totalKopecks
      || a.result.stores.length - b.result.stores.length
      || a.result.leftoverGrams - b.result.leftoverGrams;
    if (order) return order;
    const left = `${a.result.name}:${strategySubjectId(a.result)}`;
    const right = `${b.result.name}:${strategySubjectId(b.result)}`;
    return left.localeCompare(right);
  });

  const chosenEntry = scored[0];
  if (!chosenEntry) {
    throw new Error('chooseStrategy: нет ни одного варианта стратегии корзины');
  }
  const decisions: DecisionRecord[] = [
    {
      subjectType: 'store',
      subjectId: strategySubjectId(chosenEntry.result),
      code: 'CHEAPEST_TOTAL_PACKAGE',
      messageRu: `Выбран вариант «${chosenEntry.result.labelRu}»: ${chosenEntry.result.retailerCodes.length} ${agreeRu(chosenEntry.result.retailerCodes.length, 'сеть', 'сети', 'сетей')}, товары ${Math.round(chosenEntry.result.productsKopecks / 100)} ₽, доставка ${Math.round(chosenEntry.result.deliveryKopecks / 100)} ₽`,
      meta: {
        productsKopecks: chosenEntry.result.productsKopecks,
        deliveryKopecks: chosenEntry.result.deliveryKopecks,
        totalKopecks: chosenEntry.result.totalKopecks,
        storeCount: chosenEntry.result.retailerCodes.length,
      },
    },
  ];

  for (const entry of scored.slice(1, 3)) {
    const delta = entry.result.totalKopecks - chosenEntry.result.totalKopecks;
    const alternativeStores = entry.result.retailerCodes.length;
    const moreStores = alternativeStores > chosenEntry.result.retailerCodes.length;
    const storesRu = `${alternativeStores} ${agreeRu(alternativeStores, 'сеть', 'сети', 'сетей')}`;
    const deltaRu =
      delta === 0
        ? 'та же цена'
        : `${delta > 0 ? 'дороже' : 'дешевле'} на ${Math.abs(Math.round(delta / 100))} ₽`;
    const rejectedRu = entry.result.feasible
      ? ''
      : entry.result.missingIngredients.length > 0
        ? ', но не покрывает весь список'
        : ', но использует больше сетей, чем разрешено';
    decisions.push({
      subjectType: 'store',
      subjectId: strategySubjectId(entry.result),
      code: moreStores ? 'STORE_COUNT_REDUCED' : 'CHEAPEST_TOTAL_PACKAGE',
      messageRu: `Вариант «${entry.result.labelRu}»: ${deltaRu}, ${storesRu}${rejectedRu}`,
      meta: { deltaKopecks: delta, totalKopecks: entry.result.totalKopecks, feasible: entry.result.feasible },
    });
  }

  return {
    chosen: chosenEntry.result,
    alternatives: scored.slice(1, 4).map((entry) => entry.result),
    decisions,
  };
}

