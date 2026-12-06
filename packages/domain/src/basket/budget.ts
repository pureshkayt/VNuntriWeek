/**
 * Проверка бюджета и честный план действий при превышении.
 *
 * Правила:
 *  - превышение в пределах допуска (budgetTolerance) считается совпадением;
 *  - всегда даётся нижняя граница стоимости (теоретический минимум по цене за
 *    базовую единицу) — видно, насколько вплотную подобрана корзина;
 *  - ремедиации показываются только те, которые реально посчитаны для этого
 *    рациона, а не общий список советов.
 */

import { OPTIMIZER_DEFAULTS } from '@nutriweek/shared';
import type { RemediationDraft } from '../types.js';

export interface SavingsOption {
  subjectId: string;
  titleRu: string;
  savingsKopecks: number;
}

export interface BudgetSignals {
  totalKopecks: number;
  lowerBoundKopecks: number;
  budgetKopecks: number;
  /** Стоимость позиций, используемых только в перекусах. */
  snackKopecks: number;
  /** Экономия от более дешёвых альтернатив по конкретным позициям. */
  cheaperAlternatives: SavingsOption[];
  /** Экономия (обычно отрицательная) от перехода в одну сеть. */
  singleStoreOption: SavingsOption | null;
  /** Стоимость более простых рецептов (null — не оценивалась). */
  simplerRecipesSavingsKopecks: number | null;
}

export interface BudgetPlan {
  overBudget: boolean;
  withinTolerance: boolean;
  deltaKopecks: number;
  toleranceKopecks: number;
  shortfallKopecks: number;
  remediations: RemediationDraft[];
}

export function buildBudgetPlan(signals: BudgetSignals): BudgetPlan {
  const toleranceKopecks = Math.round(signals.budgetKopecks * OPTIMIZER_DEFAULTS.budgetTolerance);
  const deltaKopecks = signals.totalKopecks - signals.budgetKopecks;
  const overBudget = deltaKopecks > 0;
  const withinTolerance = overBudget && deltaKopecks <= toleranceKopecks;
  const shortfallKopecks = overBudget ? deltaKopecks : 0;

  const remediations: RemediationDraft[] = [];

  const addIfUseful = (remediation: RemediationDraft): void => {
    if (remediation.savingKopecks <= 0 && remediation.kind !== 'INCREASE_BUDGET') return;
    remediations.push(remediation);
  };

  if (!overBudget) {
    return {
      overBudget: false,
      withinTolerance: true,
      deltaKopecks,
      toleranceKopecks,
      shortfallKopecks: 0,
      remediations: [],
    };
  }

  for (const option of signals.cheaperAlternatives.slice(0, 5)) {
    addIfUseful({
      kind: 'CHEAPER_ALTERNATIVE',
      subjectType: 'product',
      subjectId: option.subjectId,
      savingKopecks: option.savingsKopecks,
      messageRu: `${option.titleRu}: дешевле на ${Math.round(option.savingsKopecks / 100)} ₽`,
    });
  }

  if (signals.snackKopecks > 0) {
    addIfUseful({
      kind: 'REMOVE_SNACKS',
      subjectType: 'plan',
      subjectId: 'snacks',
      savingKopecks: signals.snackKopecks,
      messageRu: `Отказ от перекусов экономит до ${Math.round(signals.snackKopecks / 100)} ₽`,
    });
  }

  // Вариант «одна сеть» — ремедиация только если он действительно дешевле.
  // Более дорогая одиночная сеть не помогает уложиться в бюджет; она видна
  // отдельно в альтернативах стратегий (decision STORE_COUNT_REDUCED).
  if (signals.singleStoreOption !== null && signals.singleStoreOption.savingsKopecks > 0) {
    remediations.push({
      kind: 'REDUCE_STORES',
      subjectType: 'store',
      subjectId: signals.singleStoreOption.subjectId,
      savingKopecks: signals.singleStoreOption.savingsKopecks,
      messageRu: `Вариант «${signals.singleStoreOption.titleRu}»: экономия ${Math.round(signals.singleStoreOption.savingsKopecks / 100)} ₽`,
    });
  }

  if (signals.simplerRecipesSavingsKopecks !== null && signals.simplerRecipesSavingsKopecks > 0) {
    addIfUseful({
      kind: 'ALLOW_SIMPLER_RECIPES',
      subjectType: 'recipe',
      subjectId: 'simpler-recipes',
      savingKopecks: signals.simplerRecipesSavingsKopecks,
      messageRu: `Более простые рецепты вместо сложных: до ${Math.round(signals.simplerRecipesSavingsKopecks / 100)} ₽`,
    });
  }

  // Доля порций, которую нужно убрать, чтобы вписаться в бюджет.
  if (signals.totalKopecks > 0) {
    const share = shortfallKopecks / signals.totalKopecks;
    if (share < 0.35) {
      addIfUseful({
        kind: 'REDUCE_SERVINGS',
        subjectType: 'plan',
        subjectId: 'servings',
        savingKopecks: shortfallKopecks,
        messageRu: `Уменьшить порции примерно на ${Math.ceil(share * 100)}% — корзина впишется в бюджет`,
      });
    }
  }

  addIfUseful({
    kind: 'INCREASE_BUDGET',
    subjectType: 'plan',
    subjectId: 'budget',
    savingKopecks: 0,
    messageRu: `Поднять недельный бюджет минимум на ${Math.round(shortfallKopecks / 100)} ₽ (текущий ${Math.round(signals.budgetKopecks / 100)} ₽)`,
  });

  return { overBudget, withinTolerance, deltaKopecks, toleranceKopecks, shortfallKopecks, remediations };
}
