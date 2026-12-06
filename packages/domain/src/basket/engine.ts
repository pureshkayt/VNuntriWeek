/**
 * Движок корзины: план → спрос → допустимые товары → упаковки → сети → бюджет.
 *
 * Порядок шагов фиксирован и детерминирован (при одинаковых входных данных и
 * одинаковом `now` результат идентичен по костям и объяснениям).
 *
 * Важные ограничения, которые мы не прячем:
 *  - перебор упаковок и стратегий ограничен → optimalGuaranteed всегда false,
 *    вместе с результатом отдаётся нижняя граница стоимости (lowerBoundKopecks);
 *  - товары без подтверждённого состава не предлагаются пользователю с
 *    аллергиями/ограничениями;
 *  - демо-каталог помечается и в позициях, и в корзине целиком.
 */

import { OPTIMIZER_DEFAULTS } from '@nutriweek/shared';
import { evaluateFreshness } from '../catalog/freshness.js';
import { buildBlockedAllergenCodes } from '../recipes/filtering.js';
import type { Lookups } from '../recipes/scaling.js';
import type {
  BasketAlternative,
  BasketDraft,
  BasketItemDraft,
  DecisionRecord,
  IngredientView,
  IngredientDemand,
  PlanDraft,
  ProductCandidate,
  RecipeView,
  StoreTerms,
  UserContext,
} from '../types.js';
import { filterCandidates, rankCandidates, type RankedCandidate } from './candidates.js';
import { aggregateDemand, applyPantry, snackShare } from './demand.js';
import { packDemand, theoreticalLowerBound, type PackOption } from './packing.js';
import { buildStrategies, chooseStrategy, type IngredientPool } from './stores.js';
import { buildBudgetPlan, type SavingsOption } from './budget.js';

export interface BasketEngineInput {
  plan: PlanDraft;
  recipesById: ReadonlyMap<string, RecipeView>;
  ingredientsById: ReadonlyMap<string, IngredientView>;
  lookups: Lookups;
  user: UserContext;
  /** Товары, предварительно сопоставленные с ингредиентами (через IngredientProductLink). */
  candidatesByIngredient: ReadonlyMap<string, ProductCandidate[]>;
  termsByRetailerCode: ReadonlyMap<string, StoreTerms>;
  now: Date;
  budgetKopecks?: number;
  maxStoreCount?: number;
}

export interface BasketEngineResult {
  basket: BasketDraft;
  warnings: string[];
}

/**
 * Нехватку позиции записываем из двух мест: спрос, у которого вообще нет
 * кандидатов, и спрос, который не закрыл выбранный набор сетей. Один
 * ингредиент не должен появляться в списке «не куплено» дважды —
 * оставляем запись с наибольшей нехваткой.
 */
function dedupeUnmet(entries: BasketDraft['unmetDemands']): BasketDraft['unmetDemands'] {
  const byIngredient = new Map<string, BasketDraft['unmetDemands'][number]>();
  for (const entry of entries) {
    const current = byIngredient.get(entry.ingredientId);
    if (!current || entry.shortfallGrams > current.shortfallGrams) {
      byIngredient.set(entry.ingredientId, entry);
    }
  }
  return [...byIngredient.values()].sort((a, b) => (a.ingredientNameRu < b.ingredientNameRu ? -1 : 1));
}

function packForStrategy(
  pool: IngredientPool,
  allowedRetailerCodes: ReadonlySet<string>,
): ReturnType<typeof packDemand> {
  const ranked = pool.ranked.filter((entry) => allowedRetailerCodes.has(entry.candidate.retailerCode));
  return packDemand({ requiredGrams: pool.requiredGrams, ranked, storageClass: pool.storageClass });
}

function alternativesOf(
  option: PackOption,
  bestTotalKopecks: number,
): BasketAlternative[] {
  return option.lines.slice(0, 1).map((line) => ({
    productId: line.candidate.candidate.productId,
    titleRu: line.candidate.candidate.titleRu,
    retailerNameRu: line.candidate.candidate.retailerNameRu,
    lineTotalKopecks: option.totalKopecks,
    deltaKopecks: option.totalKopecks - bestTotalKopecks,
    unitPriceKopecks: line.candidate.unitPriceKopecks,
    reasonRu:
      option.totalKopecks <= bestTotalKopecks
        ? 'дешевле выбранного варианта'
        : `дороже на ${Math.round((option.totalKopecks - bestTotalKopecks) / 100)} ₽, но упаковка ближе к нужному весу`,
  }));
}

export function buildBasket(input: BasketEngineInput): BasketEngineResult {
  const now = input.now;
  const decisions: DecisionRecord[] = [];
  const warnings: string[] = [];
  const budgetKopecks = input.budgetKopecks ?? input.user.weeklyBudgetKopecks;

  const blockedAllergenCodes = new Set(buildBlockedAllergenCodes(input.user));

  const aggregated = aggregateDemand({
    plan: input.plan,
    recipesById: input.recipesById,
    ingredientsById: input.ingredientsById,
    user: input.user,
    lookups: input.lookups,
    now,
  });
  decisions.push(...aggregated.decisions);
  warnings.push(...aggregated.warnings);

  const pantry = applyPantry(aggregated.demands, input.user, input.plan);
  decisions.push(...pantry.decisions);
  warnings.push(...pantry.warnings);

  const demands: IngredientDemand[] = [];
  const pools: IngredientPool[] = [];
  const unmet: BasketDraft['unmetDemands'] = [];

  for (const entry of aggregated.demands.values()) {
    const coveredGrams = pantry.covered.get(entry.ingredientId) ?? 0;
    const remainingGrams = Math.max(0, entry.requiredGrams - coveredGrams);

    const candidateList = input.candidatesByIngredient.get(entry.ingredientId) ?? [];
    const filtered = filterCandidates({
      ingredientId: entry.ingredientId,
      ingredientNameRu: entry.ingredientNameRu,
      candidates: candidateList,
      user: input.user,
      now,
      blockedAllergenCodes,
    });
    decisions.push(...filtered.decisions);

    const ranked: RankedCandidate[] = rankCandidates(filtered.accepted, input.user, now);
    const lowerBoundKopecks = theoreticalLowerBound(remainingGrams, ranked);

    demands.push({
      ingredientId: entry.ingredientId,
      ingredientNameRu: entry.ingredientNameRu,
      requiredGrams: entry.requiredGrams,
      pantryCoveredGrams: coveredGrams,
      purchaseGrams: 0,
      leftoverGrams: 0,
      shortfallGrams: remainingGrams,
      usedBy: entry.usedBy,
    });

    if (remainingGrams <= 0) continue;

    if (ranked.length === 0) {
      unmet.push({
        ingredientId: entry.ingredientId,
        ingredientNameRu: entry.ingredientNameRu,
        shortfallGrams: remainingGrams,
      });
      continue;
    }

    pools.push({
      ingredientId: entry.ingredientId,
      ingredientNameRu: entry.ingredientNameRu,
      storageClass: entry.storageClass,
      requiredGrams: remainingGrams,
      ranked,
      lowerBoundKopecks,
    });
  }

  if (pools.length === 0) {
    return {
      basket: {
        totalKopecks: 0,
        productsKopecks: 0,
        deliveryKopecks: 0,
        budgetKopecks,
        withinBudget: true,
        lowerBoundKopecks: 0,
        items: [],
        stores: [],
        demands,
        decisions,
        remediations: [],
        usesDemoCatalog: false,
        optimalGuaranteed: false,
        unmetDemands: dedupeUnmet(unmet),
      },
      warnings,
    };
  }

  const maxStoreCount = input.user.allowMultiStore
    ? (input.maxStoreCount ?? OPTIMIZER_DEFAULTS.maxStoreCount)
    : 1;

  const strategies = buildStrategies({
    pools,
    termsByRetailerCode: input.termsByRetailerCode,
    preferredRetailerCodes: input.user.preferredRetailerCodes,
    includeDeliveryInBudget: input.user.includeDeliveryInBudget,
    maxStoreCount,
    notes: warnings,
  });

  const choice = chooseStrategy(strategies);
  // Объяснение выбора стратегии + её внутренние решения (доставка, минимальный заказ).
  decisions.push(...choice.decisions, ...choice.chosen.decisions);
  const chosen = choice.chosen;

  for (const missing of chosen.missingIngredients) {
    unmet.push(missing);
  }

  const allowedRetailers = new Set(chosen.retailerCodes);
  const point = chosen.items[0]?.option.lines[0]?.candidate.candidate.storeId;
  const items: BasketItemDraft[] = [];
  const cheaperAlternatives: SavingsOption[] = [];
  const demandByIngredient = new Map(demands.map((demand) => [demand.ingredientId, demand]));
  const snackKopecksByIngredient = new Map<string, number>();
  let usesDemoCatalog = false;

  for (const pool of pools) {
    const pack = packForStrategy(maxStoreCount === 1 ? {
      ...pool, ranked: pool.ranked.filter(({ candidate }) => candidate.storeId === point),
    } : pool, allowedRetailers);
    if (!pack.best) {
      unmet.push({
        ingredientId: pool.ingredientId,
        ingredientNameRu: pool.ingredientNameRu,
        shortfallGrams: pool.requiredGrams,
      });
      continue;
    }

    const option = pack.best;
    const demand = demandByIngredient.get(pool.ingredientId);
    const snackShareRatio = demand ? snackShare({ usedBy: demand.usedBy, requiredGrams: pool.requiredGrams }) : 0;

    // Остаток относим на самую крупную позицию группы — честнее, чем дробить его по строкам.
    const firstLine = option.lines[0];
    if (!firstLine) {
      unmet.push({ ingredientId: pool.ingredientId, ingredientNameRu: pool.ingredientNameRu, shortfallGrams: pool.requiredGrams });
      continue;
    }
    const biggestLine = option.lines.reduce((max, line) => (line.grams > max.grams ? line : max), firstLine);

    for (const line of option.lines) {
      const candidate = line.candidate.candidate;
      const freshness = evaluateFreshness(candidate.priceFetchedAt, now, candidate.sourceType, candidate.staleAfterHours);
      const itemDecisions: DecisionRecord[] = [
        {
          subjectType: 'product',
          subjectId: candidate.productId,
          code: 'CHEAPEST_TOTAL_PACKAGE',
          messageRu: `${line.packages} × ${candidate.titleRu} покрывает ${pool.requiredGrams} г: ${Math.round(option.totalKopecks / 100)} ₽ — лучший вариант по цене с учётом остатка`,
          meta: { requiredGrams: pool.requiredGrams, purchasedGrams: option.purchasedGrams },
        },
      ];

      if (option.leftoverGrams > 0 && line === biggestLine) {
        itemDecisions.push({
          subjectType: 'product',
          subjectId: candidate.productId,
          code: option.leftoverGrams >= pool.requiredGrams * 0.4 ? 'PACKAGING_OVERBUY' : 'LEFTOVER_REUSE',
          messageRu: `Избыток упаковки ${option.leftoverGrams} г — частично пойдёт на следующие дни`,
          meta: { leftoverGrams: option.leftoverGrams, leftoverCreditKopecks: option.leftoverCreditKopecks },
        });
      }

      if (pack.cheapestUnitPriceOption && pack.cheapestUnitPriceOption.totalKopecks > option.totalKopecks) {
        itemDecisions.push({
          subjectType: 'product',
          subjectId: pack.cheapestUnitPriceOption.lines[0]?.candidate.candidate.productId ?? candidate.productId,
          code: 'SUBSTITUTED_CHEAPER',
          messageRu: 'Самый дешёвый товар по цене за кг даёт больший переплату по упаковке — выбран другой вариант',
        });
      }

      if (candidate.availability === 'LOW_STOCK' || candidate.availability === 'UNKNOWN') {
        itemDecisions.push({
          subjectType: 'product',
          subjectId: candidate.productId,
          code: 'AVAILABILITY_RISK',
          messageRu:
            candidate.availability === 'LOW_STOCK'
              ? `${candidate.titleRu}: мало в наличии — возможны замены в магазине`
              : `${candidate.titleRu}: наличие не подтверждено источником`,
        });
      }

      if (candidate.sourceType === 'DEMO') {
        usesDemoCatalog = true;
        itemDecisions.push({
          subjectType: 'product',
          subjectId: candidate.productId,
          code: 'DEMO_SOURCE',
          messageRu: `${candidate.titleRu}: демонстрационный каталог (${candidate.sourceName})`,
        });
      }

      if (freshness.state === 'STALE') {
        itemDecisions.push({
          subjectType: 'product',
          subjectId: candidate.productId,
          code: 'STALE_PRICE',
          messageRu: `${candidate.titleRu}: ${freshness.labelRu}`,
        });
      }

      items.push({
        productId: candidate.productId,
        retailerId: candidate.retailerId,
        retailerCode: candidate.retailerCode,
        retailerNameRu: candidate.retailerNameRu,
        storeId: candidate.storeId,
        ingredientId: pool.ingredientId,
        ingredientNameRu: pool.ingredientNameRu,
        titleRu: candidate.titleRu,
        brand: candidate.brand,
        packages: line.packages,
        unitPriceKopecks: line.candidate.unitPriceKopecks,
        lineTotalKopecks: line.lineTotalKopecks,
        requiredGrams: pool.requiredGrams,
        purchasedGrams: line.grams,
        leftoverGrams: line === biggestLine ? option.leftoverGrams : 0,
        fromPantry: false,
        priceFetchedAt: candidate.priceFetchedAt,
        priceStale: freshness.state === 'STALE' || freshness.state === 'WARN',
        sourceType: candidate.sourceType,
        availability: candidate.availability,
        availabilityConfirmed: candidate.availabilityConfirmed,
        decisions: itemDecisions,
        alternatives: pack.alternatives.flatMap((alt) => alternativesOf(alt, option.totalKopecks)),
      });
    }

    const targetDemand = demandByIngredient.get(pool.ingredientId);
    if (targetDemand) {
      const purchased = option.purchasedGrams;
      targetDemand.purchaseGrams += purchased;
      targetDemand.leftoverGrams += Math.max(0, purchased - pool.requiredGrams);
      targetDemand.shortfallGrams = Math.max(0, pool.requiredGrams - purchased);
    }

    snackKopecksByIngredient.set(pool.ingredientId, option.totalKopecks * snackShareRatio);

    for (const alternative of pack.alternatives) {
      if (alternative.totalKopecks < option.totalKopecks) {
        const firstLine = alternative.lines[0];
        if (firstLine) {
          cheaperAlternatives.push({
            subjectId: firstLine.candidate.candidate.productId,
            titleRu: `${firstLine.candidate.candidate.titleRu} (${firstLine.candidate.candidate.retailerNameRu})`,
            savingsKopecks: option.totalKopecks - alternative.totalKopecks,
          });
        }
      }
    }
  }

  items.sort((a, b) => {
    if (a.retailerCode !== b.retailerCode) return a.retailerCode < b.retailerCode ? -1 : 1;
    if (a.ingredientNameRu !== b.ingredientNameRu) return a.ingredientNameRu < b.ingredientNameRu ? -1 : 1;
    return a.productId < b.productId ? -1 : 1;
  });

  const snackKopecks = Math.round([...snackKopecksByIngredient.values()].reduce((sum, value) => sum + value, 0));

  const alternativeStore = choice.alternatives.find(
    (strategy) => strategy.name === 'SINGLE_STORE' && strategy.feasible,
  );
  const singleStoreOption: SavingsOption | null = alternativeStore
    ? {
        subjectId: alternativeStore.retailerCodes[0] ?? 'single-store',
        titleRu: alternativeStore.labelRu,
        savingsKopecks: chosen.totalKopecks - alternativeStore.totalKopecks,
      }
    : null;

  const budgetPlan = buildBudgetPlan({
    totalKopecks: chosen.totalKopecks,
    lowerBoundKopecks: chosen.lowerBoundKopecks,
    budgetKopecks,
    snackKopecks,
    cheaperAlternatives: cheaperAlternatives.sort((a, b) => b.savingsKopecks - a.savingsKopecks),
    singleStoreOption,
    simplerRecipesSavingsKopecks: null,
  });

  if (chosen.totalKopecks > chosen.lowerBoundKopecks * 1.15 && chosen.lowerBoundKopecks > 0) {
    decisions.push({
      subjectType: 'budget',
      subjectId: 'packaging',
      code: 'BUDGET_TIGHT',
      messageRu: `Корзина на ${Math.round((chosen.totalKopecks - chosen.lowerBoundKopecks) / 100)} ₽ выше теоретического минимума (${Math.round(chosen.lowerBoundKopecks / 100)} ₽): цены за единицу ограничены размером упаковок`,
      meta: {
        lowerBoundKopecks: chosen.lowerBoundKopecks,
        totalKopecks: chosen.totalKopecks,
      },
    });
  }

  if (usesDemoCatalog) {
    decisions.push({
      subjectType: 'plan',
      subjectId: 'catalog',
      code: 'DEMO_SOURCE',
      messageRu: 'Часть цен получена из демонстрационного каталога: перед покупкой проверьте цены в приложении сети',
    });
  }

  const toleranceKopecks = Math.round(budgetKopecks * OPTIMIZER_DEFAULTS.budgetTolerance);

  return {
    basket: {
      totalKopecks: chosen.totalKopecks,
      productsKopecks: chosen.productsKopecks,
      deliveryKopecks: chosen.deliveryKopecks,
      budgetKopecks,
      withinBudget: chosen.totalKopecks <= budgetKopecks + toleranceKopecks,
      lowerBoundKopecks: chosen.lowerBoundKopecks,
      items,
      stores: chosen.stores,
      demands,
      decisions,
      remediations: budgetPlan.remediations,
      usesDemoCatalog,
      optimalGuaranteed: false,
      unmetDemands: dedupeUnmet(unmet),
    },
    warnings,
  };
}

