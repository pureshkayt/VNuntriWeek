import { describe, expect, it } from 'vitest';

import type { RemediationDraft } from '../types.js';
import { buildBudgetPlan, type BudgetSignals } from './budget.js';

function signals(over: Partial<BudgetSignals> = {}): BudgetSignals {
  return {
    totalKopecks: 590_000,
    lowerBoundKopecks: 550_000,
    budgetKopecks: 600_000,
    snackKopecks: 0,
    cheaperAlternatives: [],
    singleStoreOption: null,
    simplerRecipesSavingsKopecks: null,
    ...over,
  };
}

function kinds(remediations: readonly RemediationDraft[]): string[] {
  return remediations.map((remediation) => remediation.kind);
}

describe('buildBudgetPlan', () => {
  it('в пределах бюджета не выдаёт советов', () => {
    const plan = buildBudgetPlan(signals());

    expect(plan.overBudget).toBe(false);
    expect(plan.withinTolerance).toBe(true);
    expect(plan.deltaKopecks).toBe(-10_000);
    expect(plan.shortfallKopecks).toBe(0);
    expect(plan.toleranceKopecks).toBe(12_000);
    expect(plan.remediations).toEqual([]);
  });

  it('превышение в пределах допуска (2 %) помечается как совпадение, но честный план даётся', () => {
    const plan = buildBudgetPlan(signals({ totalKopecks: 610_000 }));

    expect(plan.overBudget).toBe(true);
    expect(plan.withinTolerance).toBe(true);
    expect(plan.deltaKopecks).toBe(10_000);
    expect(plan.remediations.length).toBeGreaterThan(0);
    expect(kinds(plan.remediations)).toContain('INCREASE_BUDGET');
    expect(plan.remediations[0]?.messageRu).toBe('Уменьшить порции примерно на 2% — корзина впишется в бюджет');
  });

  it('показывает только реально посчитанные более дешёвые позиции (не более пяти)', () => {
    const plan = buildBudgetPlan(
      signals({
        totalKopecks: 900_000,
        cheaperAlternatives: Array.from({ length: 7 }, (_unused, index) => ({
          subjectId: `p-${index + 1}`,
          titleRu: `Товар p-${index + 1} (Магнит)`,
          savingsKopecks: 5_000,
        })),
      }),
    );

    const alternatives = plan.remediations.filter((remediation) => remediation.kind === 'CHEAPER_ALTERNATIVE');
    expect(alternatives).toHaveLength(5);
    expect(alternatives[0]).toMatchObject({
      subjectType: 'product',
      subjectId: 'p-1',
      savingKopecks: 5_000,
      messageRu: 'Товар p-1 (Магнит): дешевле на 50 ₽',
    });
  });

  it('отказ от перекусов оценивается по стоимости этих позиций', () => {
    const plan = buildBudgetPlan(signals({ totalKopecks: 900_000, snackKopecks: 400_000 }));

    const snacks = plan.remediations.find((remediation) => remediation.kind === 'REMOVE_SNACKS');
    expect(snacks).toMatchObject({
      subjectType: 'plan',
      subjectId: 'snacks',
      savingKopecks: 400_000,
      messageRu: 'Отказ от перекусов экономит до 4000 ₽',
    });
  });

  it('вариант «одна сеть» предлагается только когда он реально дешевле', () => {
    const cheaper = buildBudgetPlan(
      signals({ totalKopecks: 900_000, singleStoreOption: { subjectId: 'magnit', titleRu: 'всё в сети «Магнит»', savingsKopecks: 30_000 } }),
    );
    expect(cheaper.remediations.find((remediation) => remediation.kind === 'REDUCE_STORES')).toMatchObject({
      subjectId: 'magnit',
      savingKopecks: 30_000,
      messageRu: 'Вариант «всё в сети «Магнит»»: экономия 300 ₽',
    });

    // Более дорогая одиночная сеть не помогает уложиться в бюджет — её нельзя подавать
    // как способ сэкономить (она остаётся видимой в альтернативах стратегий).
    const dearer = buildBudgetPlan(
      signals({ totalKopecks: 900_000, singleStoreOption: { subjectId: 'magnit', titleRu: 'всё в сети «Магнит»', savingsKopecks: -20_000 } }),
    );
    expect(kinds(dearer.remediations)).not.toContain('REDUCE_STORES');
    expect(kinds(dearer.remediations)).toEqual(['REDUCE_SERVINGS', 'INCREASE_BUDGET']);
  });

  it('более простые рецепты предлагаются только если экономия посчитана', () => {
    const counted = buildBudgetPlan(signals({ totalKopecks: 900_000, simplerRecipesSavingsKopecks: 15_000 }));
    expect(counted.remediations.find((remediation) => remediation.kind === 'ALLOW_SIMPLER_RECIPES')).toMatchObject({
      subjectType: 'recipe',
      savingKopecks: 15_000,
      messageRu: 'Более простые рецепты вместо сложных: до 150 ₽',
    });

    const notCounted = buildBudgetPlan(signals({ totalKopecks: 900_000 }));
    expect(kinds(notCounted.remediations)).not.toContain('ALLOW_SIMPLER_RECIPES');
  });

  it('не предлагает урезать порции, когда превышение слишком велико', () => {
    const plan = buildBudgetPlan(signals({ totalKopecks: 1_000_000 }));

    expect(plan.shortfallKopecks).toBe(400_000);
    expect(kinds(plan.remediations)).toEqual(['INCREASE_BUDGET']);
    expect(plan.remediations[0]).toMatchObject({
      savingKopecks: 0,
      subjectId: 'budget',
      messageRu: 'Поднять недельный бюджет минимум на 4000 ₽ (текущий 6000 ₽)',
    });
  });

  it('доля урезания порций округляется вверх', () => {
    const plan = buildBudgetPlan(signals({ totalKopecks: 900_000 }));
    const servings = plan.remediations.find((remediation) => remediation.kind === 'REDUCE_SERVINGS');

    // 300000 / 900000 = 33.33 % → ceil = 34 %.
    expect(servings).toMatchObject({ savingKopecks: 300_000, subjectId: 'servings' });
    expect(servings?.messageRu).toBe('Уменьшить порции примерно на 34% — корзина впишется в бюджет');
  });
});
