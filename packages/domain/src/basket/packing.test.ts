import { describe, expect, it } from 'vitest';

import { NOW, productCandidate, userContext } from '../testing/fixtures.js';
import type { ProductCandidate } from '../types.js';
import { rankCandidates } from './candidates.js';
import { packDemand, theoreticalLowerBound } from './packing.js';

const user = userContext();

function rank(candidates: readonly ProductCandidate[]) {
  return rankCandidates(candidates, user, NOW);
}

describe('packDemand', () => {
  it('покупает упаковки целиком: 650 г филе — это 2×500 г', () => {
    const result = packDemand({
      requiredGrams: 650,
      ranked: rank([productCandidate({ productId: 'p-fillet', ingredientId: 'chicken', retailerCode: 'magnit', priceKopecks: 30_000, packageGrams: 500 })]),
      storageClass: 'MEAT_FISH',
    });

    const best = result.best;
    expect(best).not.toBeNull();
    expect(best?.lines).toHaveLength(1);
    expect(best?.lines[0]?.packages).toBe(2);
    expect(best?.lines[0]?.grams).toBe(1000);
    expect(best?.lines[0]?.lineTotalKopecks).toBe(60_000);
    expect(best?.totalKopecks).toBe(60_000);
    expect(best?.purchasedGrams).toBe(1000);
    expect(best?.leftoverGrams).toBe(350);
    // Ценность остатка для мяса/рыбы 0.15: 350 × 60 × 0.15 = 3150.
    expect(best?.leftoverCreditKopecks).toBe(3150);
    expect(best?.score).toBe(56_850);
    expect(result.iterations).toBe(1);
    expect(result.limitedByIterations).toBe(false);
    expect(result.alternatives).toEqual([]);
  });

  it('иногда выгоднее комбинация двух товаров, чем одна упаковка', () => {
    const result = packDemand({
      requiredGrams: 650,
      ranked: rank([
        productCandidate({ productId: 'p-a', ingredientId: 'carrot', retailerCode: 'magnit', priceKopecks: 25_000, packageGrams: 500 }),
        productCandidate({ productId: 'p-b', ingredientId: 'carrot', retailerCode: 'yarche', priceKopecks: 11_000, packageGrams: 200 }),
      ]),
      storageClass: 'FRESH_PRODUCE',
    });

    const best = result.best;
    expect(best?.lines.map((line) => [line.candidate.candidate.productId, line.packages])).toEqual([
      ['p-a', 1],
      ['p-b', 1],
    ]);
    expect(best?.totalKopecks).toBe(36_000);
    expect(best?.purchasedGrams).toBe(700);
    expect(best?.leftoverGrams).toBe(50);
    expect(best?.avgUnitPriceKopecks).toBe(52);
    expect(best?.score).toBe(35_350);
    expect(result.alternatives.map((option) => option.totalKopecks)).toEqual([44_000, 50_000]);
    expect(result.iterations).toBe(4);
    // Самый дешёвый товар по цене за кг (p-a) даёт больший избыток — он не лучший по итогу.
    expect(result.cheapestUnitPriceOption?.lines[0]?.candidate.candidate.productId).toBe('p-a');
    expect(result.cheapestUnitPriceOption?.totalKopecks).toBe(50_000);
  });

  it('ценность остатка ограничена 40 % стоимости варианта', () => {
    const result = packDemand({
      requiredGrams: 100,
      ranked: rank([productCandidate({ productId: 'p-big', ingredientId: 'rice', retailerCode: 'magnit', priceKopecks: 50_000, packageGrams: 5000 })]),
      storageClass: 'DRY_GOODS',
    });

    const best = result.best;
    expect(best?.totalKopecks).toBe(50_000);
    expect(best?.leftoverGrams).toBe(4900);
    // 4900 × 10 × 0.9 = 44100, но потолок — 0.4 × 50000 = 20000.
    expect(best?.leftoverCreditKopecks).toBe(20_000);
    expect(best?.score).toBe(30_000);
  });

  it('большая упаковка может быть выбрана сознательно из-за остатка', () => {
    const result = packDemand({
      requiredGrams: 650,
      ranked: rank([
        productCandidate({ productId: 'p-1000', ingredientId: 'rice', retailerCode: 'magnit', priceKopecks: 60_000, packageGrams: 1000 }),
        productCandidate({ productId: 'p-400', ingredientId: 'rice', retailerCode: 'yarche', priceKopecks: 26_000, packageGrams: 400 }),
      ]),
      storageClass: 'DRY_GOODS',
    });

    const best = result.best;
    expect(best?.lines[0]?.candidate.candidate.productId).toBe('p-1000');
    expect(best?.totalKopecks).toBe(60_000);
    expect(best?.leftoverCreditKopecks).toBe(18_900);
    expect(best?.score).toBe(41_100);
    // Более дешёвый по сумме вариант показывается как альтернатива, а не скрывается.
    expect(result.alternatives[0]?.totalKopecks).toBe(52_000);
    expect(result.iterations).toBe(3);
  });

  it('объём товара считается в мл как в базовых единицах', () => {
    const result = packDemand({
      requiredGrams: 1500,
      ranked: rank([
        productCandidate({
          productId: 'p-milk',
          ingredientId: 'milk',
          retailerCode: 'magnit',
          priceKopecks: 12_000,
          packageGrams: null,
          packageMl: 1000,
        }),
      ]),
      storageClass: 'DAIRY',
    });

    const best = result.best;
    expect(best?.lines[0]?.packages).toBe(2);
    expect(best?.purchasedGrams).toBe(2000);
    expect(best?.totalKopecks).toBe(24_000);
    // 500 мл остатка × 12 коп/мл × 0.35 = 2100.
    expect(best?.leftoverCreditKopecks).toBe(2100);
  });

  it('не предлагает товар, требующий слишком много упаковок', () => {
    const result = packDemand({
      requiredGrams: 10_000,
      ranked: rank([productCandidate({ productId: 'p-tiny', ingredientId: 'rice', retailerCode: 'magnit', priceKopecks: 9_000, packageGrams: 300 })]),
      storageClass: 'DRY_GOODS',
    });

    // 34 упаковки при лимите 32 — решение не выдаётся, а не «примерно подходит».
    expect(result.best).toBeNull();
    expect(result.alternatives).toEqual([]);
    expect(result.iterations).toBe(1);
    // Ни один вариант не признан допустимым, поэтому «самый дешёвый по кг» тоже null.
    expect(result.cheapestUnitPriceOption).toBeNull();
  });

  it('возвращает пустой результат при нулевом спросе или отсутствии кандидатов', () => {
    const ranked = rank([productCandidate({ productId: 'p-a', ingredientId: 'rice', retailerCode: 'magnit' })]);

    expect(packDemand({ requiredGrams: 0, ranked, storageClass: 'DRY_GOODS' }).best).toBeNull();
    const empty = packDemand({ requiredGrams: 500, ranked: [], storageClass: 'DRY_GOODS' });
    expect(empty.best).toBeNull();
    expect(empty.iterations).toBe(0);
    expect(empty.limitedByIterations).toBe(false);
  });
});

describe('theoreticalLowerBound', () => {
  it('считает теоретический минимум по минимальной цене за базовую единицу', () => {
    const ranked = rank([
      productCandidate({ productId: 'p-a', ingredientId: 'carrot', retailerCode: 'magnit', priceKopecks: 25_000, packageGrams: 500 }),
      productCandidate({ productId: 'p-b', ingredientId: 'carrot', retailerCode: 'yarche', priceKopecks: 11_000, packageGrams: 200 }),
    ]);

    expect(theoreticalLowerBound(650, ranked)).toBe(32_500);
  });

  it('даёт 0 без кандидатов или без спроса', () => {
    expect(theoreticalLowerBound(650, [])).toBe(0);
    expect(theoreticalLowerBound(0, rank([productCandidate({ productId: 'p-a', ingredientId: 'rice', retailerCode: 'magnit' })]))).toBe(0);
  });
});
