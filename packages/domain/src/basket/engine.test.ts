import { describe, expect, it } from 'vitest';

import {
  NOW,
  ingredientView,
  mapById,
  productCandidate,
  recipeIngredient,
  recipeView,
  storeTerms,
  unitView,
  userContext,
} from '../testing/fixtures.js';
import type { BasketItemDraft, DecisionRecord, PlanDraft, ProductCandidate, StoreTerms } from '../types.js';
import { buildBasket, type BasketEngineInput } from './engine.js';

const units = mapById([unitView('g', { nameRu: 'грамм', kind: 'MASS', gramsEquivalent: 1 })]);

const chicken = ingredientView('chicken', 'Курица', { storageClass: 'MEAT_FISH' });
const rice = ingredientView('rice', 'Рис', { storageClass: 'DRY_GOODS' });
const bread = ingredientView('bread', 'Хлеб', { storageClass: 'DRY_GOODS' });
const ingredientsById = mapById([chicken, rice, bread]);
const lookups = { unitsById: units, ingredientsById };

const rChicken = recipeView('r-chicken', {
  titleRu: 'Курица с рисом',
  servingsDefault: 4,
  ingredients: [
    recipeIngredient('r-chicken', 'chicken', 'g', 800, { isMain: true }),
    recipeIngredient('r-chicken', 'rice', 'g', 400),
  ],
});
const rFillet = recipeView('r-fillet', {
  titleRu: 'Филе с овощами',
  servingsDefault: 4,
  ingredients: [recipeIngredient('r-fillet', 'chicken', 'g', 650, { isMain: true })],
});
const rRice = recipeView('r-rice', {
  titleRu: 'Рисовая каша',
  servingsDefault: 4,
  ingredients: [recipeIngredient('r-rice', 'rice', 'g', 650, { isMain: true })],
});
const rBread = recipeView('r-bread', {
  titleRu: 'Сухари',
  servingsDefault: 4,
  ingredients: [recipeIngredient('r-bread', 'bread', 'g', 300, { isMain: true })],
});
const recipesById = mapById([rChicken, rFillet, rRice, rBread]);

const termsMagnitOnly = new Map<string, StoreTerms>([['magnit', storeTerms('magnit')]]);
const termsMagnitSamokat = new Map<string, StoreTerms>([
  ['magnit', storeTerms('magnit')],
  ['samokat', storeTerms('samokat', { deliveryAvailable: true, deliveryFeeKopecks: 20_000, minOrderKopecks: null })],
]);

function plan(recipeIds: readonly string[], over: Partial<PlanDraft> = {}): PlanDraft {
  return {
    daysCount: 7,
    householdSize: 2,
    startDate: NOW,
    meals: recipeIds.map((recipeId, index) => ({
      dayIndex: index,
      mealType: 'LUNCH',
      recipeId,
      servings: 4,
      manual: false,
    })),
    nutrition: null,
    totalCookMinutesPerDay: [],
    decisionLog: [],
    warnings: [],
    inputChecksum: 'basket-test',
    ...over,
  };
}

function input(over: Partial<BasketEngineInput> = {}): BasketEngineInput {
  return {
    plan: plan(['r-chicken']),
    recipesById,
    ingredientsById,
    lookups,
    user: userContext(),
    candidatesByIngredient: new Map<string, ProductCandidate[]>(),
    termsByRetailerCode: termsMagnitOnly,
    now: NOW,
    ...over,
  };
}

function itemCodes(item: Pick<BasketItemDraft, 'decisions'>): string[] {
  return item.decisions.map((decision) => decision.code);
}

function basketDecisions(basket: { decisions: DecisionRecord[] }, code: string): DecisionRecord[] {
  return basket.decisions.filter((decision) => decision.code === code);
}

describe('buildBasket', () => {
  it('собирает корзину из плана: позиции, сети и итоги', () => {
    const { basket, warnings } = buildBasket(
      input({
        candidatesByIngredient: new Map<string, ProductCandidate[]>([
          ['chicken', [productCandidate({ productId: 'p-chicken', ingredientId: 'chicken', retailerCode: 'magnit', packageGrams: 400, priceKopecks: 16_000 })]],
          ['rice', [productCandidate({ productId: 'p-rice', ingredientId: 'rice', retailerCode: 'magnit', packageGrams: 400, priceKopecks: 8_000 })]],
        ]),
      }),
    );

    expect(warnings).toEqual([]);
    expect(basket.items.map((item) => [item.productId, item.packages, item.lineTotalKopecks])).toEqual([
      ['p-chicken', 2, 32_000],
      ['p-rice', 1, 8_000],
    ]);
    expect(basket.totalKopecks).toBe(40_000);
    expect(basket.productsKopecks).toBe(40_000);
    expect(basket.deliveryKopecks).toBe(0);
    // Упаковки здесь подобраны вплотную к спросу: нижняя граница совпадает с итогом.
    expect(basket.lowerBoundKopecks).toBe(40_000);
    expect(basket.budgetKopecks).toBe(600_000);
    expect(basket.withinBudget).toBe(true);
    expect(basket.remediations).toEqual([]);
    expect(basket.stores).toEqual([
      expect.objectContaining({ retailerCode: 'magnit', itemCount: 2, subtotalKopecks: 40_000, minOrderMet: true }),
    ]);
    expect(basket.demands.map((demand) => [demand.ingredientId, demand.requiredGrams, demand.purchaseGrams, demand.shortfallGrams])).toEqual([
      ['chicken', 800, 800, 0],
      ['rice', 400, 400, 0],
    ]);
    // Перебор ограничен, поэтому оптимальность не гарантируется — это честно указано всегда.
    expect(basket.optimalGuaranteed).toBe(false);
    expect(basket.usesDemoCatalog).toBe(true);
    // Пометка «демо-каталог» стоит и на каждой позиции, и отдельным плановым решением.
    expect(basket.items.map((item) => itemCodes(item).includes('DEMO_SOURCE'))).toEqual([true, true]);
    expect(basketDecisions(basket, 'DEMO_SOURCE').map((decision) => decision.subjectId)).toEqual(['catalog']);
    expect(basketDecisions(basket, 'DEMO_SOURCE')[0]?.messageRu).toContain('демонстрационного каталога');
    expect(basket.decisions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          subjectType: 'store',
          subjectId: 'BEST_ACROSS_STORES:magnit',
          code: 'CHEAPEST_TOTAL_PACKAGE',
          messageRu: 'Выбран вариант «лучшая цена по каждой позиции»: 1 сеть, товары 400 ₽, доставка 0 ₽',
        }),
        // Одиночная сеть здесь стоит столько же — движок это честно показывает.
        expect.objectContaining({
          subjectId: 'SINGLE_STORE:magnit',
          code: 'CHEAPEST_TOTAL_PACKAGE',
          messageRu: 'Вариант «всё в сети «Магнит»»: та же цена, 1 сеть',
        }),
      ]),
    );
  });

  it('показывает комбинацию упаковок и объясняет, почему не взят самый дешёвый по кг товар', () => {
    const { basket } = buildBasket(
      input({
        plan: plan(['r-fillet']),
        candidatesByIngredient: new Map<string, ProductCandidate[]>([
          [
            'chicken',
            [
              productCandidate({ productId: 'p-fillet', ingredientId: 'chicken', retailerCode: 'magnit', packageGrams: 500, priceKopecks: 30_000 }),
              productCandidate({ productId: 'p-mini', ingredientId: 'chicken', retailerCode: 'magnit', packageGrams: 200, priceKopecks: 11_000 }),
            ],
          ],
        ]),
      }),
    );

    expect(basket.items.map((item) => [item.productId, item.packages, item.purchasedGrams, item.leftoverGrams])).toEqual([
      ['p-fillet', 1, 500, 50],
      ['p-mini', 1, 200, 0],
    ]);
    expect(basket.totalKopecks).toBe(41_000);
    expect(basket.lowerBoundKopecks).toBe(35_750);
    // Остаток 50 г < 40 % спроса — это «повторное использование», а не перепкупка.
    expect(itemCodes(basket.items[0] ?? { decisions: [] })).toEqual([
      'CHEAPEST_TOTAL_PACKAGE',
      'LEFTOVER_REUSE',
      'SUBSTITUTED_CHEAPER',
      'DEMO_SOURCE',
    ]);
    expect(basket.items[0]?.decisions[1]?.messageRu).toBe('Избыток упаковки 50 г — частично пойдёт на следующие дни');
    expect(basket.items[1]?.decisions.map((decision) => decision.code)).toEqual([
      'CHEAPEST_TOTAL_PACKAGE',
      'SUBSTITUTED_CHEAPER',
      'DEMO_SOURCE',
    ]);
    expect(basket.items[0]?.alternatives.map((alternative) => alternative.deltaKopecks)).toEqual([3_000, 11_000, 19_000]);
    expect(basket.items[0]?.alternatives[0]?.reasonRu).toBe('дороже на 30 ₽, но упаковка ближе к нужному весу');
    expect(basket.unmetDemands).toEqual([]);
  });

  it('честно сообщает о перепкупке из-за размера упаковки и о выходе за бюджет', () => {
    const { basket } = buildBasket(
      input({
        plan: plan(['r-rice']),
        budgetKopecks: 49_000,
        candidatesByIngredient: new Map<string, ProductCandidate[]>([
          [
            'rice',
            [
              productCandidate({ productId: 'p-1000', ingredientId: 'rice', retailerCode: 'magnit', packageGrams: 1000, priceKopecks: 60_000 }),
              productCandidate({ productId: 'p-400', ingredientId: 'rice', retailerCode: 'magnit', packageGrams: 400, priceKopecks: 26_000 }),
            ],
          ],
        ]),
      }),
    );

    const item = basket.items[0];
    expect(item?.productId).toBe('p-1000');
    expect(item?.purchasedGrams).toBe(1000);
    expect(item?.leftoverGrams).toBe(350);
    // 350 г остатка при спросе 650 г — это уже заметная перепкупка.
    expect(itemCodes(item ?? { decisions: [] })).toContain('PACKAGING_OVERBUY');

    expect(basket.totalKopecks).toBe(60_000);
    expect(basket.lowerBoundKopecks).toBe(39_000);
    expect(basket.withinBudget).toBe(false);
    expect(basketDecisions(basket, 'BUDGET_TIGHT')[0]?.messageRu).toBe(
      'Корзина на 210 ₽ выше теоретического минимума (390 ₽): цены за единицу ограничены размером упаковок',
    );
    expect(basket.remediations.map((remediation) => [remediation.kind, remediation.savingKopecks])).toEqual([
      ['CHEAPER_ALTERNATIVE', 8_000],
      ['REDUCE_SERVINGS', 11_000],
      ['INCREASE_BUDGET', 0],
    ]);
    expect(basket.remediations[0]?.messageRu).toBe('Товар p-400 (Магнит): дешевле на 80 ₽');
    expect(basket.remediations[1]?.messageRu).toBe('Уменьшить порции примерно на 19% — корзина впишется в бюджет');
    expect(basket.remediations[2]?.messageRu).toBe('Поднять недельный бюджет минимум на 110 ₽ (текущий 490 ₽)');
  });

  it('учитывает кладовую и не выдумывает товар, которого нет в каталоге', () => {
    const user = userContext({ pantry: [{ ingredientId: 'chicken', quantityGrams: 500, expiryDate: null }] });
    const { basket } = buildBasket(
      input({
        user,
        candidatesByIngredient: new Map<string, ProductCandidate[]>([
          ['chicken', [productCandidate({ productId: 'p-chicken', ingredientId: 'chicken', retailerCode: 'magnit', packageGrams: 400, priceKopecks: 16_000 })]],
        ]),
      }),
    );

    expect(basket.items.map((item) => [item.productId, item.packages, item.lineTotalKopecks])).toEqual([['p-chicken', 1, 16_000]]);
    expect(basket.totalKopecks).toBe(16_000);
    expect(basket.demands).toEqual([
      expect.objectContaining({ ingredientId: 'chicken', requiredGrams: 800, pantryCoveredGrams: 500, purchaseGrams: 400, leftoverGrams: 100, shortfallGrams: 0 }),
      expect.objectContaining({ ingredientId: 'rice', requiredGrams: 400, pantryCoveredGrams: 0, purchaseGrams: 0, shortfallGrams: 400 }),
    ]);
    expect(basket.unmetDemands).toEqual([{ ingredientId: 'rice', ingredientNameRu: 'Рис', shortfallGrams: 400 }]);
    expect(basketDecisions(basket, 'PANTRY_COVERED')).toHaveLength(1);
  });

  it('не предлагает товар с аллергеном и говорит, что спрос остался закрытым', () => {
    const user = userContext({
      allergens: [{ allergenId: 'al-nuts', code: 'nuts', nameRu: 'Орехи', severity: 'SEVERE' }],
    });
    const { basket } = buildBasket(
      input({
        plan: plan(['r-bread']),
        user,
        candidatesByIngredient: new Map<string, ProductCandidate[]>([
          [
            'bread',
            [
              productCandidate({ productId: 'p-bread-nuts', ingredientId: 'bread', retailerCode: 'magnit', packageGrams: 300, priceKopecks: 8_000, allergenCodes: ['nuts'] }),
              productCandidate({ productId: 'p-bread-unknown', ingredientId: 'bread', retailerCode: 'magnit', packageGrams: 300, priceKopecks: 7_000, allergensKnown: false }),
            ],
          ],
        ]),
      }),
    );

    expect(basket.items).toEqual([]);
    expect(basket.totalKopecks).toBe(0);
    expect(basket.unmetDemands).toEqual([{ ingredientId: 'bread', ingredientNameRu: 'Хлеб', shortfallGrams: 300 }]);
    expect(basketDecisions(basket, 'ALLERGEN_EXCLUDED').map((decision) => decision.subjectId)).toEqual(['p-bread-nuts']);
    expect(basketDecisions(basket, 'COMPOSITION_UNKNOWN').map((decision) => decision.subjectId)).toEqual(['p-bread-unknown']);
    // Пустая корзина из-за ограничений — не «успех», а отдельный честный результат.
    expect(basket.withinBudget).toBe(true);
    expect(basket.stores).toEqual([]);
  });

  it('ограничение «одна сеть» отменяет вариант с двумя магазинами', () => {
    const user = userContext({ allowMultiStore: false });
    const { basket } = buildBasket(
      input({
        user,
        termsByRetailerCode: termsMagnitSamokat,
        candidatesByIngredient: new Map<string, ProductCandidate[]>([
          [
            'chicken',
            [
              productCandidate({ productId: 'p-ch-magnit', ingredientId: 'chicken', retailerCode: 'magnit', packageGrams: 400, priceKopecks: 19_000 }),
              productCandidate({ productId: 'p-ch-samokat', ingredientId: 'chicken', retailerCode: 'samokat', packageGrams: 400, priceKopecks: 14_000 }),
            ],
          ],
          ['rice', [productCandidate({ productId: 'p-rice', ingredientId: 'rice', retailerCode: 'magnit', packageGrams: 500, priceKopecks: 9_000 })]],
        ]),
      }),
    );

    expect(basket.items.map((item) => item.retailerCode)).toEqual(['magnit', 'magnit']);
    expect(basket.totalKopecks).toBe(47_000);
    expect(basket.deliveryKopecks).toBe(0);
    expect(basket.stores.map((store) => [store.retailerCode, store.subtotalKopecks])).toEqual([['magnit', 47_000]]);
    // Отказ от двух сетей объясняется сравнением со всеми прочими вариантами.
    expect(basketDecisions(basket, 'STORE_COUNT_REDUCED').map((decision) => decision.messageRu)).toEqual([
      'Вариант «лучшая цена по каждой позиции»: дороже на 100 ₽, 2 сети, но использует больше сетей, чем разрешено',
    ]);
    expect(basketDecisions(basket, 'CHEAPEST_TOTAL_PACKAGE').map((decision) => decision.messageRu)).toEqual([
      'Выбран вариант «всё в сети «Магнит»»: 1 сеть, товары 470 ₽, доставка 0 ₽',
      'Вариант «всё в сети «Самокат»»: дороже на 10 ₽, 1 сеть, но не покрывает весь список',
    ]);
  });

  it('помечает устаревшую цену и не считает демо-каталогом реальный источник', () => {
    const stale = new Date(NOW.getTime() - 60 * 3_600_000);
    const { basket } = buildBasket(
      input({
        plan: plan(['r-rice']),
        candidatesByIngredient: new Map<string, ProductCandidate[]>([
          [
            'rice',
            [
              productCandidate({
                productId: 'p-rice-official',
                ingredientId: 'rice',
                retailerCode: 'magnit',
                packageGrams: 1000,
                priceKopecks: 30_000,
                sourceType: 'OFFICIAL_API',
                sourceName: 'magnit-catalog',
                priceFetchedAt: stale,
                staleAfterHours: 48,
              }),
            ],
          ],
        ]),
      }),
    );

    const item = basket.items[0];
    expect(item?.priceStale).toBe(true);
    expect(item?.sourceType).toBe('OFFICIAL_API');
    expect(basket.usesDemoCatalog).toBe(false);
    expect(itemCodes(item ?? { decisions: [] })).toContain('STALE_PRICE');
    expect(basketDecisions(basket, 'STALE_PRICE')).toEqual([]);
  });

  it('детерминирован: тот же вход даёт ту же корзину', () => {
    const buildInput = (): BasketEngineInput =>
      input({
        plan: plan(['r-chicken', 'r-rice']),
        candidatesByIngredient: new Map<string, ProductCandidate[]>([
          [
            'chicken',
            [
              productCandidate({ productId: 'p-chicken', ingredientId: 'chicken', retailerCode: 'magnit', packageGrams: 400, priceKopecks: 16_000 }),
              productCandidate({ productId: 'p-chicken-2', ingredientId: 'chicken', retailerCode: 'samokat', packageGrams: 500, priceKopecks: 18_000 }),
            ],
          ],
          ['rice', [productCandidate({ productId: 'p-rice', ingredientId: 'rice', retailerCode: 'magnit', packageGrams: 500, priceKopecks: 9_000 })]],
        ]),
        termsByRetailerCode: termsMagnitSamokat,
      });

    const first = JSON.stringify(buildBasket(buildInput()).basket);
    const second = JSON.stringify(buildBasket(buildInput()).basket);

    expect(first).toBe(second);
  });

  it('не падает на пустом плане', () => {
    const { basket, warnings } = buildBasket(input({ plan: plan([]) }));

    expect(basket.items).toEqual([]);
    expect(basket.totalKopecks).toBe(0);
    expect(basket.withinBudget).toBe(true);
    expect(basket.usesDemoCatalog).toBe(false);
    expect(basket.demands).toEqual([]);
    expect(warnings).toEqual([]);
  });
});
