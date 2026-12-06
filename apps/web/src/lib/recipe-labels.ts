/**
 * Подписи категорий блюд.
 * В `LABELS_RU` (packages/shared/src/i18n.ts) группы «категория рецепта» нет, а API отдаёт
 * category кодовым значением (MAIN, SALAD, …). Держим подпись здесь, чтобы не печатать код
 * в интерфейсе; сами значения приходят из API.
 */
export const RECIPE_CATEGORIES = [
  'BREAKFAST',
  'SOUP',
  'SALAD',
  'MAIN',
  'SIDE',
  'SNACK',
  'DESSERT',
  'SAUCE',
  'DRINK',
] as const;

export type RecipeCategoryValue = (typeof RECIPE_CATEGORIES)[number];

const RECIPE_CATEGORY_LABELS: Record<RecipeCategoryValue, string> = {
  BREAKFAST: 'Завтрак',
  SOUP: 'Суп',
  SALAD: 'Салат',
  MAIN: 'Основное',
  SIDE: 'Гарнир',
  SNACK: 'Перекус',
  DESSERT: 'Десерт',
  SAUCE: 'Соус',
  DRINK: 'Напиток',
};

export function recipeCategoryLabel(value: string | null | undefined): string {
  if (!value) return 'нет данных';
  if ((RECIPE_CATEGORIES as readonly string[]).includes(value)) {
    return RECIPE_CATEGORY_LABELS[value as RecipeCategoryValue];
  }
  return value;
}

export function asRecipeCategory(value: string): RecipeCategoryValue | undefined {
  return (RECIPE_CATEGORIES as readonly string[]).includes(value) ? (value as RecipeCategoryValue) : undefined;
}
