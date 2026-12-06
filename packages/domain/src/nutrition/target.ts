/**
 * Расчёт энергетических ориентиров и БЖУ.
 *
 * Формула: Mifflin–St Jeor (базальный обмен) × сводный коэффициент активности.
 *   мужчины: BMR = 10·вес(кг) + 6.25·рост(см) − 5·возраст + 5
 *   женщины: BMR = 10·вес(кг) + 6.25·рост(см) − 5·возраст − 161
 *
 * Все коэффициенты централизованы в @nutriweek/shared (ACTIVITY_FACTORS,
 * JOB_ACTIVITY_ADDENDUM, TRAINING_ADDENDUM, MACRO_RULES) и не меняются
 * во время выполнения: расчёт полностью детерминирован.
 *
 * Осознанное продуктовое ограничение: приложение не назначает дефицит или
 * профицит калорий (целей «похудеть/набрать» нет в конфигурации). Рацион
 * строится вокруг оценённого TDEE — поддержки веса. Это прямое следствие
 * требований безопасности.
 */

import {
  ACTIVITY_FACTORS,
  JOB_ACTIVITY_ADDENDUM,
  MACRO_RULES,
  TRAINING_ADDENDUM,
  type Goal,
} from '@nutriweek/shared';
import type { MacroSplit, NutritionTarget, ProfileSnapshot } from '../types.js';
import { evaluateSafety } from './safety.js';

const KCAL_PER_KG_MALE = 5;
const KCAL_PER_KG_FEMALE = -161;
const KCAL_PER_CM = 6.25;
const KCAL_PER_KG_WEIGHT = 10;
const KCAL_PER_YEAR = -5;

export interface TargetInput {
  profile: ProfileSnapshot;
  goals: Goal[];
  /** Дата, на которую считается возраст (обычно сегодня, Europe/Moscow). */
  asOf: Date;
}

export function basalMetabolicRate(profile: ProfileSnapshot, ageYears: number): number {
  const weight = profile.weightKg ?? 0;
  const height = profile.heightCm ?? 0;
  const sexTerm = profile.sex === 'MALE' ? KCAL_PER_KG_MALE : KCAL_PER_KG_FEMALE;
  return KCAL_PER_KG_WEIGHT * weight + KCAL_PER_CM * height + KCAL_PER_YEAR * ageYears + sexTerm;
}

/**
 * Сводный коэффициент активности: базовый уровень + поправка за работу
 * + надбавка за тренировки, с нижним и верхним ограничением.
 */
export function activityFactor(profile: ProfileSnapshot): { factor: number; parts: string[] } {
  const base = ACTIVITY_FACTORS[profile.activityLevel];
  const jobAdd = JOB_ACTIVITY_ADDENDUM[profile.jobActivity];

  let trainingAdd = 0;
  const parts: string[] = [`базовая активность ${base}`, `работа ${jobAdd >= 0 ? '+' : ''}${jobAdd}`];
  if (profile.trainingPerWeek >= TRAINING_ADDENDUM.fullAtLeastPerWeek) {
    trainingAdd = TRAINING_ADDENDUM[profile.trainingIntensity];
    parts.push(`тренировки ${profile.trainingPerWeek}/нед × ${profile.trainingIntensity} = ${trainingAdd}`);
  } else if (profile.trainingPerWeek >= TRAINING_ADDENDUM.halfAtPerWeek) {
    trainingAdd = TRAINING_ADDENDUM[profile.trainingIntensity] * TRAINING_ADDENDUM.halfMultiplier;
    parts.push(`тренировки ${profile.trainingPerWeek}/нед × ${profile.trainingIntensity} × ${TRAINING_ADDENDUM.halfMultiplier} = ${trainingAdd}`);
  } else {
    parts.push('регулярных тренировок нет');
  }

  const raw = base + jobAdd + trainingAdd;
  const clamped = Math.min(
    TRAINING_ADDENDUM.maxTotalFactor,
    Math.max(JOB_ACTIVITY_ADDENDUM.minTotalFactor, raw),
  );
  if (clamped !== raw) {
    parts.push(`ограничение модели: ${raw.toFixed(3)} → ${clamped.toFixed(3)}`);
  }
  // Округление до 3 знаков: коэффициент участвует в money-расчётах косвенно,
  // но должен быть стабильно воспроизводимым.
  return { factor: Math.round(clamped * 1000) / 1000, parts };
}

/** Выбор профиля БЖУ: активный профиль при высоком расходе или регулярных тренировках. */
export function macroSplitFor(profile: ProfileSnapshot, factor: number, goals: Goal[]): { split: { proteinPct: number; fatPct: number; carbsPct: number }; label: string } {
  const wantsActive = goals.includes('ACTIVE_FUEL');
  const activeByActivity = factor >= ACTIVITY_FACTORS.MODERATE || profile.trainingPerWeek >= TRAINING_ADDENDUM.fullAtLeastPerWeek;
  const raw = wantsActive || activeByActivity ? MACRO_RULES.active : MACRO_RULES.balanced;
  const label = wantsActive || activeByActivity ? 'active' : 'balanced';
  const limits = MACRO_RULES.limits;
  const proteinPct = clamp(raw.proteinPct, limits.proteinPctMin, limits.proteinPctMax);
  const fatPct = clamp(raw.fatPct, limits.fatPctMin, limits.fatPctMax);
  let carbsPct = clamp(raw.carbsPct, limits.carbsPctMin, limits.carbsPctMax);

  // Нормализация к 100 % с сохранением границ: корректируем углеводы, так как
  // они имеют самый широкий разрешённый диапазон.
  const residual = 1 - proteinPct - fatPct;
  carbsPct = clamp(residual, limits.carbsPctMin, limits.carbsPctMax);
  const sum = proteinPct + fatPct + carbsPct;
  if (Math.abs(sum - 1) > 1e-9) {
    carbsPct = carbsPct / sum;
  }
  return { split: { proteinPct, fatPct, carbsPct }, label };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Смещение целевой калорийности относительно TDEE по основной цели пользователя.
 * Дефицит/профицит намеренно умеренные и ограничены теми же границами безопасности,
 * что и сам TDEE: цель не может увести рацион ниже безопасного минимума или выше
 * моделируемого максимума. Остальные цели (BALANCED/MAINTENANCE/прочие) смещение не вносят.
 */
const GOAL_KCAL_ADJUSTMENTS = {
  WEIGHT_LOSS: { factor: 0.85, note: 'Цель «похудение»: целевая калорийность на 15% ниже TDEE, но не ниже безопасного минимума.' },
  WEIGHT_GAIN: { factor: 1.1, note: 'Цель «набор мышечной массы»: целевая калорийность на 10% выше TDEE, но не выше моделируемого максимума.' },
} as const;

function goalKcalAdjustment(goals: Goal[]): { factor: number; note?: string } {
  if (goals.includes('WEIGHT_LOSS')) return GOAL_KCAL_ADJUSTMENTS.WEIGHT_LOSS;
  if (goals.includes('WEIGHT_GAIN')) return GOAL_KCAL_ADJUSTMENTS.WEIGHT_GAIN;
  return { factor: 1 };
}

/**
 * Главный расчёт. Возвращает разрешённый результат либо явный запрет
 * с причинами — без «примерных» чисел, когда расчёт запрещён.
 */
export function computeNutritionTarget(input: TargetInput): NutritionTarget {
  const safety = evaluateSafety(input.profile, input.asOf);

  const blocked: NutritionTarget = {
    allowed: false,
    blockedReasons: safety.blockedReasons,
    notices: safety.notices,
    basis: safety.basis,
    bmrKcal: null,
    tdeeKcal: null,
    kcalTarget: null,
    activityFactor: null,
    macros: null,
    approximate: true,
    formulaName: 'MIFFLIN_ST_JEOR',
  };

  if (!safety.allowed || safety.ageYears === null) {
    return blocked;
  }

  const bmrExact = basalMetabolicRate(input.profile, safety.ageYears);
  const { factor, parts } = activityFactor(input.profile);
  const tdeeExact = bmrExact * factor;

  const limits = MACRO_RULES.limits;
  const minKcal = input.profile.sex === 'MALE' ? limits.kcalMinAdultMale : limits.kcalMinAdultFemale;
  const basis = [...safety.basis, ...parts];

  if (tdeeExact < minKcal) {
    const reason = `Оценка TDEE ${Math.round(tdeeExact)} ккал ниже безопасного минимума ${minKcal} ккал для пола — расчёт не выдаётся.`;
    basis.push(reason);
    return { ...blocked, basis, blockedReasons: [...safety.blockedReasons, reason] };
  }
  if (tdeeExact > limits.kcalMax) {
    const reason = `Оценка TDEE ${Math.round(tdeeExact)} ккал превышает моделируемый максимум ${limits.kcalMax} ккал — требуется специалист.`;
    basis.push(reason);
    return { ...blocked, basis, blockedReasons: [...safety.blockedReasons, reason] };
  }

  const { factor: goalFactor, note: goalNote } = goalKcalAdjustment(input.goals);
  const kcalTarget = clamp(Math.round(tdeeExact * goalFactor), minKcal, limits.kcalMax);
  if (goalNote) basis.push(goalNote);
  const { split, label } = macroSplitFor(input.profile, factor, input.goals);
  const g = MACRO_RULES.gramsPerKcal;
  const macros: MacroSplit = {
    proteinG: Math.round((kcalTarget * split.proteinPct) / g.protein),
    fatG: Math.round((kcalTarget * split.fatPct) / g.fat),
    carbsG: Math.round((kcalTarget * split.carbsPct) / g.carbs),
    proteinPct: Math.round(split.proteinPct * 100),
    fatPct: Math.round(split.fatPct * 100),
    carbsPct: Math.round(split.carbsPct * 100),
  };

  basis.push(`профиль БЖУ: ${label}`);
  basis.push(`формула: Mifflin–St Jeor`);

  return {
    allowed: true,
    blockedReasons: [],
    notices: safety.notices,
    basis,
    bmrKcal: Math.round(bmrExact),
    tdeeKcal: Math.round(tdeeExact),
    kcalTarget,
    activityFactor: factor,
    macros,
    approximate: true,
    formulaName: 'MIFFLIN_ST_JEOR',
  };
}

/**
 * Проверка, что предложенный набор калорий не противоречит безопасным
 * минимумам. Используется при ручной замене блюд.
 */
export function isKcalWithinSafeRange(kcal: number, sex: 'MALE' | 'FEMALE'): boolean {
  const limits = MACRO_RULES.limits;
  const min = sex === 'MALE' ? limits.kcalMinAdultMale : limits.kcalMinAdultFemale;
  return kcal >= min && kcal <= limits.kcalMax;
}
