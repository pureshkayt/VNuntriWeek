import { describe, expect, it } from 'vitest';

import { NOW, productCandidate, storeTerms, userContext } from '../testing/fixtures.js';
import type { ProductCandidate, StorageClass, StoreTerms } from '../types.js';
import { rankCandidates } from './candidates.js';
import { theoreticalLowerBound } from './packing.js';
import { buildStrategies, chooseStrategy, type IngredientPool } from './stores.js';

const user = userContext();

function pool(
  ingredientId: string,
  ingredientNameRu: string,
  storageClass: StorageClass,
  requiredGrams: number,
  candidates: readonly ProductCandidate[],
): IngredientPool {
  const ranked = rankCandidates(candidates, user, NOW);
  return {
    ingredientId,
    ingredientNameRu,
    storageClass,
    requiredGrams,
    ranked,
    lowerBoundKopecks: theoreticalLowerBound(requiredGrams, ranked),
  };
}

/** Курица есть в двух сетях (Самокат дешевле), рис — только в Магните. */
function pools(magnitChickenKopecks = 16_000, samokatChickenKopecks = 15_000): IngredientPool[] {
  return [
    pool('chicken', 'Курица', 'MEAT_FISH', 800, [
      productCandidate({ productId: 'p-ch-magnit', ingredientId: 'chicken', retailerCode: 'magnit', priceKopecks: magnitChickenKopecks, packageGrams: 400 }),
      productCandidate({ productId: 'p-ch-samokat', ingredientId: 'chicken', retailerCode: 'samokat', priceKopecks: samokatChickenKopecks, packageGrams: 400 }),
    ]),
    pool('rice', 'Рис', 'DRY_GOODS', 500, [
      productCandidate({ productId: 'p-rice-magnit', ingredientId: 'rice', retailerCode: 'magnit', priceKopecks: 9_000, packageGrams: 500 }),
    ]),
  ];
}

const TERMS_MIN_ORDER: Record<string, StoreTerms> = {
  magnit: storeTerms('magnit'),
  samokat: storeTerms('samokat', { deliveryAvailable: true, deliveryFeeKopecks: 9_900, minOrderKopecks: 150_000 }),
};

const TERMS_DELIVERY_ONLY: Record<string, StoreTerms> = {
  magnit: storeTerms('magnit'),
  samokat: storeTerms('samokat', { deliveryAvailable: true, deliveryFeeKopecks: 20_000, minOrderKopecks: null }),
};

const TERMS_THREE: Record<string, StoreTerms> = {
  magnit: storeTerms('magnit'),
  pyaterochka: storeTerms('pyaterochka'),
  samokat: storeTerms('samokat'),
};

/**
 * Позиции, которые ни одна одиночная сеть не закрывает: масло есть только в
 * «Пятёрочке», а курица в Самокате дешевле, чем в Магните.
 */
function splitPools(): IngredientPool[] {
  return [
    pool('chicken', 'Курица', 'MEAT_FISH', 800, [
      productCandidate({ productId: 'p-ch-magnit', ingredientId: 'chicken', retailerCode: 'magnit', priceKopecks: 16_000, packageGrams: 800 }),
      productCandidate({ productId: 'p-ch-samokat', ingredientId: 'chicken', retailerCode: 'samokat', priceKopecks: 14_000, packageGrams: 800 }),
    ]),
    pool('rice', 'Рис', 'DRY_GOODS', 500, [
      productCandidate({ productId: 'p-rice-magnit', ingredientId: 'rice', retailerCode: 'magnit', priceKopecks: 9_000, packageGrams: 500 }),
    ]),
    pool('milk', 'Молоко 2.5 %', 'DAIRY', 900, [
      productCandidate({ productId: 'p-milk-magnit', ingredientId: 'milk', retailerCode: 'magnit', priceKopecks: 12_000, packageGrams: 900 }),
    ]),
    pool('oil', 'Масло подсолнечное', 'CONDIMENTS', 500, [
      productCandidate({ productId: 'p-oil-pyat', ingredientId: 'oil', retailerCode: 'pyaterochka', priceKopecks: 8_000, packageGrams: 500 }),
    ]),
  ];
}

function input(over: Partial<Parameters<typeof buildStrategies>[0]> = {}) {
  return {
    pools: pools(),
    termsByRetailerCode: new Map(Object.entries(TERMS_MIN_ORDER)),
    preferredRetailerCodes: [],
    includeDeliveryInBudget: true,
    maxStoreCount: 3,
    ...over,
  };
}

function strategyByName(results: ReturnType<typeof buildStrategies>, name: string) {
  const found = results.find((result) => result.name === name);
  if (!found) throw new Error(`Нет стратегии ${name}`);
  return found;
}

describe('buildStrategies', () => {
  it('перебирает «лучшая цена по позициям» и каждую одиночную сеть', () => {
    const results = buildStrategies(input());

    expect(results.map((result) => result.name)).toEqual([
      'BEST_ACROSS_STORES',
      'SINGLE_STORE',
      'SINGLE_STORE',
    ]);
    expect(results.map((result) => result.retailerCodes)).toEqual([
      ['magnit', 'samokat'],
      ['magnit'],
      ['samokat'],
    ]);
  });

  it('честно показывает доставку и нехватку до минимального заказа', () => {
    const crossStore = strategyByName(buildStrategies(input()), 'BEST_ACROSS_STORES');

    expect(crossStore.productsKopecks).toBe(39_000);
    expect(crossStore.deliveryKopecks).toBe(9_900);
    expect(crossStore.minOrderShortfallKopecks).toBe(120_000);
    expect(crossStore.totalKopecks).toBe(168_900);
    expect(crossStore.lowerBoundKopecks).toBe(39_400);
    expect(crossStore.feasible).toBe(true);
    expect(crossStore.stores.map((store) => [store.retailerCode, store.subtotalKopecks, store.minOrderMet])).toEqual([
      ['magnit', 9_000, true],
      ['samokat', 30_000, false],
    ]);
    expect(crossStore.stores[1]?.note).toBe('нужно докупить 1200 ₽');
    expect(crossStore.decisions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ subjectId: 'samokat', code: 'MIN_ORDER_ADJUSTMENT', messageRu: expect.stringContaining('не хватает 1200 ₽') }),
        expect.objectContaining({ subjectId: 'samokat', code: 'DELIVERY_FEE_INCLUDED' }),
      ]),
    );
  });

  it('в одиночной сети без доставки нет ни доставки, ни доборы', () => {
    const single = strategyByName(buildStrategies(input()), 'SINGLE_STORE');

    expect(single.labelRu).toBe('всё в сети «Магнит»');
    expect(single.productsKopecks).toBe(41_000);
    expect(single.deliveryKopecks).toBe(0);
    expect(single.minOrderShortfallKopecks).toBe(0);
    expect(single.totalKopecks).toBe(41_000);
    expect(single.feasible).toBe(true);
  });

  it('отмечает стратегию невыполнимой, если в сети нет нужного ингредиента', () => {
    const results = buildStrategies(input());
    const samokatOnly = results[2];

    expect(samokatOnly?.feasible).toBe(false);
    expect(samokatOnly?.missingIngredients).toEqual([
      { ingredientId: 'rice', ingredientNameRu: 'Рис', shortfallGrams: 500 },
    ]);
    expect(samokatOnly?.decisions[0]).toMatchObject({ subjectId: 'rice', code: 'NO_CANDIDATES' });
  });

  it('учитывает доставку в бюджете только когда это разрешено настройкой', () => {
    // Самокат заметно дешевле по товарам (280 ₽ против 380 ₽), но доставка 200 ₽ меняет смысл.
    const deliveryPools = pools(19_000, 14_000);
    const withDelivery = strategyByName(
      buildStrategies(input({ pools: deliveryPools, termsByRetailerCode: new Map(Object.entries(TERMS_DELIVERY_ONLY)), includeDeliveryInBudget: true })),
      'BEST_ACROSS_STORES',
    );
    const withoutDelivery = strategyByName(
      buildStrategies(input({ pools: deliveryPools, termsByRetailerCode: new Map(Object.entries(TERMS_DELIVERY_ONLY)), includeDeliveryInBudget: false })),
      'BEST_ACROSS_STORES',
    );

    expect(withDelivery.productsKopecks).toBe(37_000);
    expect(withDelivery.deliveryKopecks).toBe(20_000);
    expect(withDelivery.totalKopecks).toBe(57_000);
    expect(withoutDelivery.totalKopecks).toBe(37_000);
    expect(withoutDelivery.deliveryKopecks).toBe(20_000);
  });

  it('добавляет стратегию предпочитаемых сетей и ограничивает их число', () => {
    const withPreferred = buildStrategies(input({ preferredRetailerCodes: ['magnit'] }));
    expect(withPreferred.map((result) => result.name)).toEqual([
      'BEST_ACROSS_STORES',
      'SINGLE_STORE',
      'SINGLE_STORE',
      'PREFERRED_STORES',
    ]);

    const tooMany = strategyByName(
      buildStrategies(input({ termsByRetailerCode: new Map(Object.entries(TERMS_DELIVERY_ONLY)), maxStoreCount: 1 })),
      'BEST_ACROSS_STORES',
    );
    expect(tooMany.feasible).toBe(false);
    expect(tooMany.decisions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ subjectId: 'BEST_ACROSS_STORES', code: 'STORE_COUNT_REDUCED', messageRu: expect.stringContaining('2 сети — больше допустимого (1)') }),
      ]),
    );
  });

  it('перебирает комбинации сетей, когда ни одна сеть не закрывает список', () => {
    const results = buildStrategies(
      input({ pools: splitPools(), termsByRetailerCode: new Map(Object.entries(TERMS_THREE)), maxStoreCount: 2 }),
    );

    // 3 сети → комбинации только из двух: C(3, 2) = 3.
    expect(results.map((result) => result.name)).toEqual([
      'BEST_ACROSS_STORES',
      'SINGLE_STORE',
      'SINGLE_STORE',
      'SINGLE_STORE',
      'STORE_COMBO',
      'STORE_COMBO',
      'STORE_COMBO',
    ]);

    const magnitAndPyaterochka = results.find(
      (result) =>
        result.name === 'STORE_COMBO' &&
        result.retailerCodes.includes('magnit') &&
        result.retailerCodes.includes('pyaterochka'),
    );
    expect(magnitAndPyaterochka?.feasible).toBe(true);
    expect(magnitAndPyaterochka?.storeLimitExceeded).toBe(false);
    expect(magnitAndPyaterochka?.missingIngredients).toEqual([]);
    expect(magnitAndPyaterochka?.totalKopecks).toBe(45_000);

    // «Лучшая цена по позициям» в этих данных требует 3 сети при лимите 2.
    const crossStore = strategyByName(results, 'BEST_ACROSS_STORES');
    expect(crossStore.retailerCodes).toEqual(['magnit', 'pyaterochka', 'samokat']);
    expect(crossStore.totalKopecks).toBe(43_000);
    expect(crossStore.storeLimitExceeded).toBe(true);
    expect(crossStore.feasible).toBe(false);
  });

  it('при девяти сетях ограничивает перебор восемью и честно сообщает об этом', () => {
    const notes: string[] = [];
    const manyRetailers = ['lenta', 'magnit', 'metro', 'okey', 'pyaterochka', 'samokat', 'vkusvill', 'yarche', 'azbuka'];
    const results = buildStrategies(
      input({
        pools: [
          pool('rice', 'Рис', 'DRY_GOODS', 500, manyRetailers.map((code, index) => productCandidate({
            productId: `p-rice-${code}`,
            ingredientId: 'rice',
            retailerCode: code,
            priceKopecks: 9_000 + index * 1_000,
            packageGrams: 500,
          }))),
        ],
        termsByRetailerCode: new Map(manyRetailers.map((code) => [code, storeTerms(code)])),
        maxStoreCount: 1,
        notes,
      }),
    );

    // 1 «по позициям» + 8 одиночных (девятая сеть отброшена), лимит 1 → комбинаций нет.
    expect(results).toHaveLength(9);
    const singles = results.filter((result) => result.name === 'SINGLE_STORE').map((result) => result.retailerCodes[0]);
    expect(singles).toHaveLength(8);
    expect(manyRetailers.filter((code) => !singles.includes(code))).toHaveLength(1);
    expect(notes.join('\n')).toContain('перебор комбинаций ограничен 8 сетями');
  });
});

describe('chooseStrategy', () => {
  it('выбирает один Магнит, потому что Самокат не проходит по минимальному заказу', () => {
    const choice = chooseStrategy(buildStrategies(input()));

    expect(choice.chosen.name).toBe('SINGLE_STORE');
    expect(choice.chosen.retailerCodes).toEqual(['magnit']);
    expect(choice.chosen.totalKopecks).toBe(41_000);
    expect(choice.chosen.items.map((item) => item.ingredientId)).toEqual(['chicken', 'rice']);
    expect(choice.alternatives[0]?.name).toBe('BEST_ACROSS_STORES');
    expect(choice.alternatives[0]?.totalKopecks).toBe(168_900);
    expect(choice.decisions[0]).toMatchObject({ code: 'CHEAPEST_TOTAL_PACKAGE', subjectId: 'SINGLE_STORE:magnit' });
    expect(choice.decisions[0]?.messageRu).toContain('товары 410 ₽, доставка 0 ₽');
    expect(choice.decisions[1]?.code).toBe('STORE_COUNT_REDUCED');
    expect(choice.decisions[1]?.messageRu).toContain('дороже на 1279 ₽');
  });

  it('учитывает доставку при выборе и без неё меняет решение', () => {
    const deliveryPools = pools(19_000, 14_000);
    const withDelivery = chooseStrategy(
      buildStrategies(input({ pools: deliveryPools, termsByRetailerCode: new Map(Object.entries(TERMS_DELIVERY_ONLY)), includeDeliveryInBudget: true })),
    );
    expect(withDelivery.chosen.name).toBe('SINGLE_STORE');
    expect(withDelivery.chosen.totalKopecks).toBe(47_000);

    const withoutDelivery = chooseStrategy(
      buildStrategies(input({ pools: deliveryPools, termsByRetailerCode: new Map(Object.entries(TERMS_DELIVERY_ONLY)), includeDeliveryInBudget: false })),
    );
    expect(withoutDelivery.chosen.name).toBe('BEST_ACROSS_STORES');
    expect(withoutDelivery.chosen.totalKopecks).toBe(37_000);
    expect(withoutDelivery.chosen.deliveryKopecks).toBe(20_000);
  });

  it('предпочтение сети пользователя становится выбранным вариантом при равной цене', () => {
    const choice = chooseStrategy(buildStrategies(input({ preferredRetailerCodes: ['magnit'] })));

    expect(choice.chosen.name).toBe('PREFERRED_STORES');
    expect(choice.chosen.labelRu).toBe('только предпочитаемые сети');
    expect(choice.chosen.totalKopecks).toBe(41_000);
    expect(choice.chosen.feasible).toBe(true);
  });

  it('никогда не выбирает невыполнимый вариант, даже если он дешевле', () => {
    const choice = chooseStrategy(buildStrategies(input({ termsByRetailerCode: new Map(Object.entries(TERMS_DELIVERY_ONLY)) })));

    const samokatOnly = choice.alternatives.find(
      (result) => result.name === 'SINGLE_STORE' && result.retailerCodes[0] === 'samokat',
    );
    expect(samokatOnly?.feasible).toBe(false);
    expect(choice.chosen.feasible).toBe(true);
  });

  it('покрытие всего списка важнее дешёвой корзины с пропусками (регрессия 840 ₽ вместо 450 ₽)', () => {
    const choice = chooseStrategy(
      buildStrategies(
        input({ pools: splitPools(), termsByRetailerCode: new Map(Object.entries(TERMS_THREE)), maxStoreCount: 2 }),
      ),
    );

    // Дешевле всех — «только Магнит» (370 ₽), но там нет масла: 370 ₽ против 450 ₽
    // за полностью закрытый список. Раньше выбирались пропуски — теперь нет.
    expect(choice.chosen.name).toBe('STORE_COMBO');
    expect(choice.chosen.retailerCodes).toEqual(['magnit', 'pyaterochka']);
    expect(choice.chosen.totalKopecks).toBe(45_000);
    expect(choice.chosen.missingIngredients).toEqual([]);
    expect(choice.chosen.feasible).toBe(true);

    const magnitOnly = choice.alternatives.find(
      (result) => result.name === 'SINGLE_STORE' && result.retailerCodes[0] === 'magnit',
    );
    expect(magnitOnly?.totalKopecks).toBe(37_000);
    expect(magnitOnly?.missingIngredients.map((item) => item.ingredientId)).toEqual(['oil']);
    // Вторым идёт «лучшая цена по позициям»: он тоже полный, но требует 3 сети при лимите 2.
    expect(choice.alternatives[0]?.name).toBe('BEST_ACROSS_STORES');
    expect(choice.alternatives[0]?.storeLimitExceeded).toBe(true);
  });
});
