/**
 * Отбор и ранжирование товарных предложений для ингредиента.
 *
 * Жёсткие отказы (без исключений):
 *  - товар вне наличия (OUT_OF_STOCK);
 *  - цена старше maxUsefulAgeHours;
 *  - товар содержит запрещённый аллерген;
 *  - у пользователя есть аллергии/ограничения, а состав товара не подтверждён —
 *    такой товар не предлагается никогда;
 *  - сеть не разрешена пользователем.
 *
 * Ранжирование мягкое: цена за базовую единицу, свежесть, подтверждённость
 * наличия, предпочтение сети, качество соответствия ингредиенту.
 */

import { OPTIMIZER_DEFAULTS } from '@nutriweek/shared';
import { evaluateFreshness } from '../catalog/freshness.js';
import { unitPriceKopecks } from '@nutriweek/shared';
import type { DecisionRecord, ProductCandidate, ReasonCode, UserContext } from '../types.js';

export interface CandidateRejection {
  candidate: ProductCandidate;
  code: ReasonCode;
  messageRu: string;
}

export interface CandidateFilterOutput {
  accepted: ProductCandidate[];
  rejected: CandidateRejection[];
  decisions: DecisionRecord[];
}

export interface CandidateFilterInput {
  ingredientId: string;
  ingredientNameRu: string;
  candidates: readonly ProductCandidate[];
  user: UserContext;
  now: Date;
  blockedAllergenCodes: ReadonlySet<string>;
}

export function filterCandidates(input: CandidateFilterInput): CandidateFilterOutput {
  const accepted: ProductCandidate[] = [];
  const rejected: CandidateRejection[] = [];
  const decisions: DecisionRecord[] = [];
  const allowedRetailers = new Set(input.user.retailerCodes);
  const hasSafetyRestrictions = input.blockedAllergenCodes.size > 0;

  for (const candidate of input.candidates) {
    if (!allowedRetailers.has(candidate.retailerCode)) {
      rejected.push({
        candidate,
        code: 'NO_CANDIDATES',
        messageRu: `Сеть «${candidate.retailerNameRu}» не выбрана в настройках`,
      });
      continue;
    }

    if (candidate.availability === 'OUT_OF_STOCK') {
      rejected.push({
        candidate,
        code: 'OUT_OF_STOCK_EXCLUDED',
        messageRu: `${candidate.titleRu}: нет в наличии (${candidate.retailerNameRu})`,
      });
      continue;
    }

    const freshness = evaluateFreshness(candidate.priceFetchedAt, input.now, candidate.sourceType, candidate.staleAfterHours);
    if (!freshness.usable) {
      rejected.push({ candidate, code: 'STALE_PRICE', messageRu: `${candidate.titleRu}: ${freshness.labelRu}` });
      continue;
    }

    const baseUnits = candidate.packageGrams ?? candidate.packageMl;
    if (!baseUnits || baseUnits <= 0) {
      rejected.push({
        candidate,
        code: 'NO_CANDIDATES',
        messageRu: `${candidate.titleRu}: упаковка без массы/объёма — нельзя посчитать цену за 100 г`,
      });
      continue;
    }

    if (hasSafetyRestrictions) {
      const hit = candidate.allergenCodes.find((code) => input.blockedAllergenCodes.has(code));
      if (hit) {
        rejected.push({
          candidate,
          code: 'ALLERGEN_EXCLUDED',
          messageRu: `${candidate.titleRu}: содержит ${hit}`,
        });
        decisions.push({
          subjectType: 'product',
          subjectId: candidate.productId,
          code: 'ALLERGEN_EXCLUDED',
          messageRu: `Не предложен из-за ограничения: ${hit}`,
        });
        continue;
      }
      if (!candidate.allergensKnown) {
        rejected.push({
          candidate,
          code: 'COMPOSITION_UNKNOWN',
          messageRu: `${candidate.titleRu}: состав не подтверждён источником — при ваших ограничениях не предлагается`,
        });
        decisions.push({
          subjectType: 'product',
          subjectId: candidate.productId,
          code: 'COMPOSITION_UNKNOWN',
          messageRu: 'Состав не подтверждён: безопаснее не предлагать',
        });
        continue;
      }
    }

    accepted.push(candidate);
  }

  if (accepted.length === 0 && input.candidates.length > 0) {
    decisions.push({
      subjectType: 'ingredient',
      subjectId: input.ingredientId,
      code: 'NO_CANDIDATES',
      messageRu: `Для «${input.ingredientNameRu}» нет допустимых товаров: проверьте настройки сетей и ограничений`,
    });
  }

  return { accepted, rejected, decisions };
}

export interface RankedCandidate {
  candidate: ProductCandidate;
  unitPriceKopecks: number;
  score: number;
  parts: { price: number; freshness: number; availability: number; preference: number; match: number };
}

export function rankCandidates(
  accepted: readonly ProductCandidate[],
  user: UserContext,
  now: Date,
): RankedCandidate[] {
  const weights = OPTIMIZER_DEFAULTS.weights;
  const preferred = new Set(user.preferredRetailerCodes);

  const priced = accepted.map((candidate) => {
    const baseUnits = candidate.packageGrams ?? candidate.packageMl ?? 1;
    return { candidate, unitPrice: unitPriceKopecks(candidate.priceKopecks, baseUnits) };
  });

  const minUnit = Math.min(...priced.map((entry) => entry.unitPrice));

  const ranked = priced.map(({ candidate, unitPrice }) => {
    const priceScore = minUnit > 0 ? minUnit / unitPrice : 0;
    const freshness = evaluateFreshness(candidate.priceFetchedAt, now, candidate.sourceType, candidate.staleAfterHours);
    const freshnessScore = candidate.sourceType === 'DEMO' ? 0.5 : 1 - Math.min(1, freshness.ageHours / 168);

    const availabilityScore =
      candidate.availability === 'IN_STOCK' ? 1 : candidate.availability === 'LOW_STOCK' ? 0.6 : 0.35;
    const confirmedBonus = candidate.availabilityConfirmed ? 1 : 0.7;
    const preferenceScore = preferred.size === 0 ? 0.7 : preferred.has(candidate.retailerCode) ? 1 : 0.5;
    const matchScore = Math.max(0, Math.min(1, candidate.matchScore));

    const score =
      weights.cost * priceScore +
      weights.availabilityRisk * availabilityScore * confirmedBonus +
      weights.preferenceMatch * preferenceScore +
      0.4 * freshnessScore +
      0.3 * matchScore;

    return {
      candidate,
      unitPriceKopecks: unitPrice,
      score: Math.round(score * 10000) / 10000,
      parts: {
        price: Math.round(priceScore * 1000) / 1000,
        freshness: Math.round(freshnessScore * 1000) / 1000,
        availability: Math.round(availabilityScore * confirmedBonus * 1000) / 1000,
        preference: Math.round(preferenceScore * 1000) / 1000,
        match: Math.round(matchScore * 1000) / 1000,
      },
    };
  });

  return ranked.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.candidate.productId < b.candidate.productId ? -1 : 1;
  });
}
