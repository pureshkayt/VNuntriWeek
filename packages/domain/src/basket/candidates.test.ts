import { describe, expect, it } from 'vitest';

import { NOW, productCandidate, userContext } from '../testing/fixtures.js';
import type { ProductCandidate } from '../types.js';
import { filterCandidates, rankCandidates } from './candidates.js';

const hoursAfter = (hours: number): Date => new Date(NOW.getTime() + hours * 3_600_000);

function filter(
  candidates: readonly ProductCandidate[],
  over: { user?: ReturnType<typeof userContext>; blocked?: ReadonlySet<string> } = {},
) {
  return filterCandidates({
    ingredientId: 'chicken',
    ingredientNameRu: 'Курица',
    candidates,
    user: over.user ?? userContext(),
    now: NOW,
    blockedAllergenCodes: over.blocked ?? new Set<string>(),
  });
}

describe('filterCandidates', () => {
  it('отсекает недоступные товары по каждой из жёстких причин', () => {
    const result = filter([
      productCandidate({ productId: 'p-ok', ingredientId: 'chicken', retailerCode: 'magnit' }),
      productCandidate({ productId: 'p-oos', ingredientId: 'chicken', retailerCode: 'yarche', availability: 'OUT_OF_STOCK' }),
      productCandidate({
        productId: 'p-stale',
        ingredientId: 'chicken',
        retailerCode: 'pyaterochka',
        priceFetchedAt: hoursAfter(-200),
      }),
      productCandidate({
        productId: 'p-nomass',
        ingredientId: 'chicken',
        retailerCode: 'pyaterochka',
        packageGrams: null,
        packageMl: null,
      }),
      productCandidate({ productId: 'p-banned-store', ingredientId: 'chicken', retailerCode: 'samokat' }),
    ], { user: userContext({ retailerCodes: ['magnit', 'yarche', 'pyaterochka'] }) });

    expect(result.accepted.map((candidate) => candidate.productId)).toEqual(['p-ok']);
    expect(result.rejected.map((entry) => [entry.candidate.productId, entry.code])).toEqual([
      ['p-oos', 'OUT_OF_STOCK_EXCLUDED'],
      ['p-stale', 'STALE_PRICE'],
      ['p-nomass', 'NO_CANDIDATES'],
      ['p-banned-store', 'NO_CANDIDATES'],
    ]);
    expect(result.rejected[1]?.messageRu).toContain('200 ч назад');
    expect(result.rejected[2]?.messageRu).toContain('нельзя посчитать цену за 100 г');
    expect(result.rejected[3]?.messageRu).toContain('Сеть «Самокат» не выбрана');
  });

  it('при ограничениях не предлагает товар с запрещённым аллергеном', () => {
    const result = filter(
      [
        productCandidate({ productId: 'p-nuts', ingredientId: 'chicken', retailerCode: 'magnit', allergenCodes: ['nuts'] }),
        productCandidate({ productId: 'p-safe', ingredientId: 'chicken', retailerCode: 'magnit' }),
      ],
      { blocked: new Set(['nuts', 'gluten']) },
    );

    expect(result.accepted.map((candidate) => candidate.productId)).toEqual(['p-safe']);
    const rejection = result.rejected.find((entry) => entry.candidate.productId === 'p-nuts');
    expect(rejection?.code).toBe('ALLERGEN_EXCLUDED');
    expect(rejection?.messageRu).toContain('содержит nuts');
    expect(result.decisions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ subjectType: 'product', subjectId: 'p-nuts', code: 'ALLERGEN_EXCLUDED' }),
      ]),
    );
  });

  it('при ограничениях никогда не предлагает товар с неподтверждённым составом', () => {
    const blocked = filter(
      [productCandidate({ productId: 'p-unknown', ingredientId: 'chicken', retailerCode: 'magnit', allergensKnown: false })],
      { blocked: new Set(['lactose']) },
    );

    expect(blocked.accepted).toEqual([]);
    expect(blocked.rejected[0]?.code).toBe('COMPOSITION_UNKNOWN');
    expect(blocked.rejected[0]?.messageRu).toContain('состав не подтверждён источником');

    const noRestrictions = filter(
      [productCandidate({ productId: 'p-unknown', ingredientId: 'chicken', retailerCode: 'magnit', allergensKnown: false })],
    );
    expect(noRestrictions.accepted.map((candidate) => candidate.productId)).toEqual(['p-unknown']);
  });

  it('объясняет отсутствие допустимых товаров по ингредиенту', () => {
    const result = filter([
      productCandidate({ productId: 'p-oos', ingredientId: 'chicken', retailerCode: 'magnit', availability: 'OUT_OF_STOCK' }),
    ]);

    expect(result.accepted).toEqual([]);
    expect(result.decisions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          subjectType: 'ingredient',
          subjectId: 'chicken',
          code: 'NO_CANDIDATES',
          messageRu: expect.stringContaining('нет допустимых товаров'),
        }),
      ]),
    );
  });

  it('не добавляет жалобу, когда кандидатов не было вовсе', () => {
    const result = filter([]);
    expect(result.accepted).toEqual([]);
    expect(result.decisions).toEqual([]);
  });

  it('принимает объёмную упаковку без массы (мл как базовая единица)', () => {
    const result = filter([
      productCandidate({
        productId: 'p-milk',
        ingredientId: 'chicken',
        retailerCode: 'magnit',
        packageGrams: null,
        packageMl: 1000,
      }),
    ]);
    expect(result.accepted.map((candidate) => candidate.productId)).toEqual(['p-milk']);
  });
});

describe('rankCandidates', () => {
  it('ранжирует по цене за базовую единицу и объясняет составляющие', () => {
    const ranked = rankCandidates(
      [
        productCandidate({ productId: 'p-300', ingredientId: 'chicken', retailerCode: 'magnit', priceKopecks: 5_000, packageGrams: 300 }),
        productCandidate({ productId: 'p-500', ingredientId: 'chicken', retailerCode: 'yarche', priceKopecks: 10_000, packageGrams: 500 }),
      ],
      userContext(),
      NOW,
    );

    expect(ranked.map((entry) => entry.candidate.productId)).toEqual(['p-300', 'p-500']);
    expect(ranked[0]?.unitPriceKopecks).toBe(17);
    expect(ranked[1]?.unitPriceKopecks).toBe(20);
    expect(ranked[1]?.parts).toEqual({ price: 0.85, freshness: 0.5, availability: 1, preference: 0.7, match: 1 });
    // cost 1.0×0.85 + availabilityRisk 0.7×1 + preferenceMatch 0.6×0.7 + 0.4×0.5 + 0.3×1
    expect(ranked[1]?.score).toBe(2.47);
  });

  it('предпочитаемая сеть выигрывает даже при более дорогой упаковке', () => {
    const ranked = rankCandidates(
      [
        productCandidate({ productId: 'p-magnit', ingredientId: 'chicken', retailerCode: 'magnit', priceKopecks: 10_000, packageGrams: 500 }),
        productCandidate({ productId: 'p-yarche', ingredientId: 'chicken', retailerCode: 'yarche', priceKopecks: 12_500, packageGrams: 500 }),
      ],
      userContext({ preferredRetailerCodes: ['yarche'] }),
      NOW,
    );

    expect(ranked[0]?.candidate.productId).toBe('p-yarche');
    expect(ranked[0]?.unitPriceKopecks).toBe(25);
    expect(ranked[0]?.parts.preference).toBe(1);
    expect(ranked[1]?.parts.preference).toBe(0.5);
  });

  it('учитывает свежесть реального источника и помечает демо-каталог', () => {
    const ranked = rankCandidates(
      [
        productCandidate({
          productId: 'p-official',
          ingredientId: 'chicken',
          retailerCode: 'magnit',
          sourceType: 'OFFICIAL_API',
          sourceName: 'official',
          priceFetchedAt: hoursAfter(-24),
        }),
        productCandidate({ productId: 'p-demo', ingredientId: 'chicken', retailerCode: 'magnit', sourceType: 'DEMO' }),
      ],
      userContext(),
      NOW,
    );

    // 1 − 24/168 = 0.857 для реального источника; демо всегда 0.5.
    expect(ranked.find((entry) => entry.candidate.productId === 'p-official')?.parts.freshness).toBe(0.857);
    expect(ranked.find((entry) => entry.candidate.productId === 'p-demo')?.parts.freshness).toBe(0.5);
  });

  it('снижает оценку при риске наличия и неподтверждённом наличии', () => {
    const ranked = rankCandidates(
      [
        productCandidate({ productId: 'p-low', ingredientId: 'chicken', retailerCode: 'magnit', availability: 'LOW_STOCK' }),
        productCandidate({
          productId: 'p-unconfirmed',
          ingredientId: 'chicken',
          retailerCode: 'magnit',
          availability: 'IN_STOCK',
          availabilityConfirmed: false,
        }),
      ],
      userContext(),
      NOW,
    );

    expect(ranked.find((entry) => entry.candidate.productId === 'p-low')?.parts.availability).toBe(0.6);
    expect(ranked.find((entry) => entry.candidate.productId === 'p-unconfirmed')?.parts.availability).toBe(0.7);
  });

  it('сравнивает качество соответствия ингредиенту', () => {
    const ranked = rankCandidates(
      [
        productCandidate({ productId: 'p-similar', ingredientId: 'chicken', retailerCode: 'magnit', matchScore: 0.4 }),
        productCandidate({ productId: 'p-exact', ingredientId: 'chicken', retailerCode: 'magnit', matchScore: 1 }),
      ],
      userContext(),
      NOW,
    );

    expect(ranked[0]?.candidate.productId).toBe('p-exact');
    expect(ranked[1]?.parts.match).toBe(0.4);
  });

  it('детерминирован при одинаковой оценке: порядок по productId', () => {
    const ranked = rankCandidates(
      [
        productCandidate({ productId: 'p-b', ingredientId: 'chicken', retailerCode: 'magnit' }),
        productCandidate({ productId: 'p-a', ingredientId: 'chicken', retailerCode: 'magnit' }),
      ],
      userContext(),
      NOW,
    );

    expect(ranked.map((entry) => entry.candidate.productId)).toEqual(['p-a', 'p-b']);
  });
});
