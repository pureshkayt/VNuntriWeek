/**
 * Агрегация спроса на ингредиенты из недельного рациона.
 *
 * Спрос считается по всем блюдам плана: граммы ингредиента на блюдо × число
 * порций. Затем спрос уменьшается на то, что уже есть у пользователя (pantry),
 * с учётом срока годности.
 *
 * Приближение по сроку годности (осознанное и задокументированное): если
 * продукт испортится в середине недели, из него разрешается использовать только
 * долю, пропорциональную числу дней до истечения срока. Точное планирование по
 * дням здесь не делается, чтобы не выдавать ложную точность.
 */

import { scaleRecipeToGrams, type Lookups } from '../recipes/scaling.js';
import type {
  DecisionRecord,
  IngredientView,
  MealType,
  PlanDraft,
  RecipeView,
  StorageClass,
  UserContext,
} from '../types.js';

/**
 * Бытовая поваренка: соль и сахар подразумеваются у каждого на кухне, рецепты
 * указывают их «по вкусу». В спрос на корзину и список покупок они не попадают;
 * КБЖУ блюд считается по полному составу рецепта.
 */
export const STAPLE_INGREDIENT_CODES = ['salt_table', 'sugar_white'];

export interface DemandAggregate {
  demands: Map<string, IngredientDemandAccumulator>;
  decisions: DecisionRecord[];
  warnings: string[];
}

export interface IngredientDemandAccumulator {
  ingredientId: string;
  ingredientNameRu: string;
  storageClass: StorageClass;
  requiredGrams: number;
  usedBy: { recipeId: string; recipeTitleRu: string; mealType: MealType; grams: number }[];
}

export interface DemandInput {
  plan: PlanDraft;
  recipesById: ReadonlyMap<string, RecipeView>;
  ingredientsById: ReadonlyMap<string, IngredientView>;
  user: UserContext;
  lookups: Lookups;
  now: Date;
}

function planEndDate(plan: PlanDraft): Date {
  const end = new Date(plan.startDate.getTime());
  end.setUTCDate(end.getUTCDate() + plan.daysCount);
  return end;
}

export function aggregateDemand(input: DemandInput): DemandAggregate {
  const demands = new Map<string, IngredientDemandAccumulator>();
  const decisions: DecisionRecord[] = [];
  const warnings: string[] = [];
  /** Ингредиенты, количество которых посчитано через приблизительную меру (1 мл ≈ 1 г или справочная масса). */
  const approximated = new Set<string>();

  for (const meal of input.plan.meals) {
    const recipe = input.recipesById.get(meal.recipeId);
    if (!recipe) {
      warnings.push(`Рецепт ${meal.recipeId} не найден в каталоге — блюдо пропущено в расчёте корзины.`);
      continue;
    }
    const scaled = scaleRecipeToGrams(recipe, meal.servings, input.lookups);

    for (const line of scaled.lines) {
      const ingredient = input.ingredientsById.get(line.ingredientId);
      // Соль и сахар — бытовая поваренка: в рецептах они «по вкусу», список покупок
      // не засоряем. КБЖУ блюд при этом их учитывают по-прежнему.
      if (ingredient && STAPLE_INGREDIENT_CODES.includes(ingredient.code)) {
        continue;
      }

      if (line.massUnknown) {
        warnings.push(
          `Ингредиент «${line.ingredientNameRu}» из рецепта «${recipe.titleRu}» нельзя перевести в граммы: позиция не будет в списке покупок.`,
        );
        decisions.push({
          subjectType: 'ingredient',
          subjectId: line.ingredientId,
          code: 'NO_CANDIDATES',
          messageRu: `Неизвестная мера «${line.ingredientNameRu}»: нужна масса единицы измерения`,
        });
        continue;
      }

      if (line.approximateUnit && !approximated.has(line.ingredientId)) {
        approximated.add(line.ingredientId);
        decisions.push({
          subjectType: 'ingredient',
          subjectId: line.ingredientId,
          code: 'APPROXIMATE_UNIT',
          messageRu: `«${line.ingredientNameRu}»: мера переведена в граммы приблизительно (по справочному весу единицы или 1 мл ≈ 1 г)`,
          meta: { approximateGrams: line.grams },
        });
      }

      const existing = demands.get(line.ingredientId);
      if (existing) {
        existing.requiredGrams += line.grams;
        existing.usedBy.push({
          recipeId: recipe.id,
          recipeTitleRu: recipe.titleRu,
          mealType: meal.mealType,
          grams: line.grams,
        });
      } else {
        demands.set(line.ingredientId, {
          ingredientId: line.ingredientId,
          ingredientNameRu: ingredient?.nameRu ?? line.ingredientId,
          storageClass: ingredient?.storageClass ?? 'OTHER',
          requiredGrams: line.grams,
          usedBy: [
            { recipeId: recipe.id, recipeTitleRu: recipe.titleRu, mealType: meal.mealType, grams: line.grams },
          ],
        });
      }
    }
  }

  return { demands, decisions, warnings };
}

export interface PantryApplication {
  /** Граммы, покрытые кладовой пользователя, по ингредиентам. */
  covered: Map<string, number>;
  decisions: DecisionRecord[];
  warnings: string[];
}

/**
 * Применяет кладовую пользователя к агрегированному спросу.
 * Возвращает только покрытие — остатки спроса считает вызывающий код.
 */
export function applyPantry(
  demands: ReadonlyMap<string, IngredientDemandAccumulator>,
  user: UserContext,
  plan: PlanDraft,
): PantryApplication {
  const covered = new Map<string, number>();
  const decisions: DecisionRecord[] = [];
  const warnings: string[] = [];
  const endDate = planEndDate(plan);

  const pantryByIngredient = new Map<string, { quantityGrams: number; expiryDate: Date | null }>();
  for (const item of user.pantry) {
    const current = pantryByIngredient.get(item.ingredientId);
    pantryByIngredient.set(item.ingredientId, {
      quantityGrams: (current?.quantityGrams ?? 0) + item.quantityGrams,
      expiryDate:
        current?.expiryDate && item.expiryDate
          ? new Date(Math.max(current.expiryDate.getTime(), item.expiryDate.getTime()))
          : (item.expiryDate ?? current?.expiryDate ?? null),
    });
  }

  for (const [ingredientId, stock] of pantryByIngredient) {
    const demand = demands.get(ingredientId);
    if (!demand) continue;

    let usableGrams = stock.quantityGrams;

    if (stock.expiryDate) {
      if (stock.expiryDate.getTime() < plan.startDate.getTime()) {
        warnings.push(`«${demand.ingredientNameRu}» из кладовой просрочен — не учтён.`);
        continue;
      }
      if (stock.expiryDate.getTime() < endDate.getTime()) {
        const usableDays = Math.max(
          1,
          Math.ceil((stock.expiryDate.getTime() - plan.startDate.getTime()) / 86_400_000),
        );
        usableGrams = Math.floor((stock.quantityGrams * usableDays) / Math.max(1, plan.daysCount));
        warnings.push(
          `«${demand.ingredientNameRu}» годен до ${stock.expiryDate.toISOString().slice(0, 10)}: учтено ${usableGrams} г из ${stock.quantityGrams} г (доля дней).`,
        );
      }
    }

    const applied = Math.min(usableGrams, demand.requiredGrams);
    if (applied <= 0) continue;

    covered.set(ingredientId, (covered.get(ingredientId) ?? 0) + applied);
    decisions.push({
      subjectType: 'ingredient',
      subjectId: ingredientId,
      code: 'PANTRY_COVERED',
      messageRu: `Из кладовой: ${applied} г — не нужно покупать`,
      meta: { grams: applied, remainingGrams: demand.requiredGrams - applied },
    });
  }

  return { covered, decisions, warnings };
}

/** Доля спроса ингредиента, приходящаяся на перекусы (для «убрать перекусы»). */
export function snackShare(demand: { usedBy: { mealType: MealType; grams: number }[]; requiredGrams: number }): number {
  if (demand.requiredGrams <= 0) return 0;
  const snackGrams = demand.usedBy.filter((entry) => entry.mealType === 'SNACK').reduce((sum, entry) => sum + entry.grams, 0);
  return snackGrams / demand.requiredGrams;
}
