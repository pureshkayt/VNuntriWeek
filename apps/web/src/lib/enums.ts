import {
  ACTIVITY_LEVELS,
  CUISINES,
  DIFFICULTIES,
  DISLIKE_CATEGORIES,
  GOALS,
  JOB_ACTIVITIES,
  RESTRICTION_KINDS,
  SEXES,
  TRAINING_INTENSITIES,
} from '@nutriweek/shared';

export {
  ACTIVITY_LEVELS,
  CUISINES,
  DIFFICULTIES,
  DISLIKE_CATEGORIES,
  GOALS,
  JOB_ACTIVITIES,
  RESTRICTION_KINDS,
  SEXES,
  TRAINING_INTENSITIES,
};

/**
 * Справочник enum-значений, разрешённых контрактом @nutriweek/shared.
 * Форма отправляет только эти значения: сервер примет их без ошибки валидации,
 * а подсказки из API (enums.*) не могут содержать кодов, которых контракт не знает.
 */
export const ENUM_OPTIONS = {
  goals: GOALS,
  cuisines: CUISINES,
  difficulties: DIFFICULTIES,
  activityLevels: ACTIVITY_LEVELS,
  jobActivities: JOB_ACTIVITIES,
  trainingIntensities: TRAINING_INTENSITIES,
  sexes: SEXES,
  dislikeCategories: DISLIKE_CATEGORIES,
  restrictionKinds: RESTRICTION_KINDS,
} as const;

/** Подсказка API плюс коды контракта: показываем всё, что может встретиться. */
export function optionsFor(group: keyof typeof ENUM_OPTIONS, fromApi?: readonly string[]): string[] {
  const known = ENUM_OPTIONS[group] as readonly string[];
  const extra = (fromApi ?? []).filter((code) => !known.includes(code));
  return [...known, ...extra];
}

/** Оставляем только значения из списка контракта: поля формы остаются типизированными. */
export function knownOnly<T extends string>(allowed: readonly T[], values: readonly string[]): T[] {
  const allowedCodes: readonly string[] = allowed;
  return values.filter((value): value is T => allowedCodes.includes(value));
}
