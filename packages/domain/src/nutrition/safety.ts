/**
 * Проверки безопасности персональных расчётов.
 *
 * Жёсткие правила продукта:
 *  1. Возраст младше SAFETY_LIMITS.adultMinAgeYears — персональные калории и нормы
 *     для изменения веса не рассчитываются вообще.
 *  2. Беременность/лактация, хронические заболевания, анамнез РПП — приложение
 *     не выдаёт лечебный рацион и не рассчитывает персональные ориентиры.
 *  3. Нет данных (ни роста, ни веса) — расчёт невозможен.
 *
 * Эти правила не обходятся настройками пользователя.
 */

import { SAFETY_LIMITS } from '@nutriweek/shared';
import type { ProfileSnapshot } from '../types.js';

export interface SafetyDecision {
  allowed: boolean;
  ageYears: number | null;
  blockedReasons: string[];
  notices: string[];
  basis: string[];
}

/** Фиксированные предупреждения, которые показываются всегда рядом с результатом. */
export const STANDING_NOTICES: readonly string[] = [
  'Расчёт носит информационный характер и не является медицинской рекомендацией.',
  'Ориентиры приблизительны: формула Mifflin–St Jeor оценивает энергетический обмен, а не измеряет его.',
  'При заболеваниях, беременности и лактации необходима консультация врача или диетолога.',
];

/**
 * Возраст в полных годах на дату `asOf`.
 * Детерминирован: не зависит от времени суток и таймерзоны входных данных
 * (используется календарная дата UTC-компонент).
 */
export function ageYearsAt(birthDate: Date, asOf: Date): number {
  let years = asOf.getUTCFullYear() - birthDate.getUTCFullYear();
  const birthMonth = birthDate.getUTCMonth();
  const birthDay = birthDate.getUTCDate();
  const asMonth = asOf.getUTCMonth();
  const asDay = asOf.getUTCDate();
  if (asMonth < birthMonth || (asMonth === birthMonth && asDay < birthDay)) {
    years -= 1;
  }
  return years;
}

export function evaluateSafety(profile: ProfileSnapshot, asOf: Date): SafetyDecision {
  const basis: string[] = [];
  const blockedReasons: string[] = [];
  const notices: string[] = [...STANDING_NOTICES];

  if (!(profile.birthDate instanceof Date) || Number.isNaN(profile.birthDate.getTime())) {
    return {
      allowed: false,
      ageYears: null,
      blockedReasons: ['Не указана дата рождения.'],
      notices,
      basis,
    };
  }

  const age = ageYearsAt(profile.birthDate, asOf);
  basis.push(`Возраст на ${asOf.toISOString().slice(0, 10)}: ${age} лет`);

  if (age < 0) {
    return {
      allowed: false,
      ageYears: age,
      blockedReasons: ['Дата рождения лежит в будущем.'],
      notices,
      basis,
    };
  }

  if (age > SAFETY_LIMITS.profileAgeMaxYears) {
    blockedReasons.push(
      `Возраст ${age} лет вне диапазона модели (до ${SAFETY_LIMITS.profileAgeMaxYears} лет): персональные ориентиры не рассчитываются.`,
    );
  }

  if (age < SAFETY_LIMITS.adultMinAgeYears) {
    blockedReasons.push(
      `Пользователю ${age} лет — младше ${SAFETY_LIMITS.adultMinAgeYears}. Персональные калории и нормы для изменения веса не рассчитываются: рацион подростков требует сопровошения специалиста.`,
    );
    notices.push('Доступен только общий подбор рецептов без персональных числовых норм.');
  }

  if (profile.isPregnantOrLactating) {
    blockedReasons.push('Беременность или лактация: приложение не формирует лечебные рационы и персональные нормы.');
  }
  if (profile.hasChronicDisease) {
    blockedReasons.push('Указано хроническое заболевание: персональные числовые ориентиры недоступны.');
  }
  if (profile.hasEatingDisorderHistory) {
    blockedReasons.push('Указан анамнез расстройства пищевого поведения: числовые ориентиры по калориям и БЖУ не отображаются.');
  }

  const hasHeight = profile.heightCm !== null && profile.heightCm > 0;
  const hasWeight = profile.weightKg !== null && profile.weightKg > 0;
  if (!hasHeight && !hasWeight) {
    blockedReasons.push('Не указаны ни рост, ни вес: расчёт энергетического обмена невозможен.');
  }

  if (hasHeight && (profile.heightCm! < SAFETY_LIMITS.profileHeightMinCm || profile.heightCm! > SAFETY_LIMITS.profileHeightMaxCm)) {
    blockedReasons.push(
      `Рост ${profile.heightCm} см вне допустимого диапазона ${SAFETY_LIMITS.profileHeightMinCm}–${SAFETY_LIMITS.profileHeightMaxCm} см.`,
    );
  }
  if (hasWeight && (profile.weightKg! < SAFETY_LIMITS.profileWeightMinKg || profile.weightKg! > SAFETY_LIMITS.profileWeightMaxKg)) {
    blockedReasons.push(
      `Вес ${profile.weightKg} кг вне допустимого диапазона ${SAFETY_LIMITS.profileWeightMinKg}–${SAFETY_LIMITS.profileWeightMaxKg} кг.`,
    );
  }

  return {
    allowed: blockedReasons.length === 0,
    ageYears: age,
    blockedReasons,
    notices,
    basis,
  };
}
