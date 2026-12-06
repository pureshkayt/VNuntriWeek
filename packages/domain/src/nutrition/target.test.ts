import { describe, expect, it } from 'vitest';

import type { ProfileSnapshot } from '../types.js';
import {
  activityFactor,
  basalMetabolicRate,
  computeNutritionTarget,
  isKcalWithinSafeRange,
  macroSplitFor,
  type TargetInput,
} from './target.js';

const AS_OF = new Date('2026-03-10T00:00:00.000Z');

function profile(overrides: Partial<ProfileSnapshot> = {}): ProfileSnapshot {
  return {
    birthDate: new Date('1991-03-10T00:00:00.000Z'),
    ageYears: 35,
    sex: 'MALE',
    heightCm: 180,
    weightKg: 80,
    activityLevel: 'LIGHT',
    jobActivity: 'SEDENTARY',
    trainingPerWeek: 0,
    trainingIntensity: 'LOW',
    isPregnantOrLactating: false,
    hasChronicDisease: false,
    hasEatingDisorderHistory: false,
    ...overrides,
  };
}

function input(overrides: Partial<TargetInput> = {}): TargetInput {
  return { profile: profile(), goals: ['BALANCED'], asOf: AS_OF, ...overrides };
}

describe('базовый обмен по Mifflin–St Jeor', () => {
  it('мужчина 35 лет, 180 см, 80 кг → 1755 ккал', () => {
    // 10×80 + 6.25×180 − 5×35 + 5
    expect(basalMetabolicRate(profile(), 35)).toBeCloseTo(1755, 6);
  });

  it('женщина 30 лет, 165 см, 60 кг → 1320.25 ккал', () => {
    // 10×60 + 6.25×165 − 5×30 − 161
    const female = profile({ sex: 'FEMALE', heightCm: 165, weightKg: 60 });
    expect(basalMetabolicRate(female, 30)).toBeCloseTo(1320.25, 6);
  });

  it('расчёт линейный: +1 кг веса добавляет 10 ккал', () => {
    expect(basalMetabolicRate(profile({ weightKg: 81 }), 35) - basalMetabolicRate(profile(), 35)).toBeCloseTo(10, 6);
  });
});

describe('коэффициент активности', () => {
  it('базовый уровень минус поправка за сидячую работу', () => {
    const result = activityFactor(profile());
    expect(result.factor).toBe(1.325);
    expect(result.parts.join(' ')).toContain('базовая активность 1.375');
  });

  it('регулярные тренировки добавляют надбавку целиком', () => {
    const result = activityFactor(profile({ trainingPerWeek: 3, trainingIntensity: 'MODERATE' }));
    expect(result.factor).toBe(1.425);
    expect(result.parts.join(' ')).toContain('3/нед');
  });

  it('одна тренировка в неделю даёт половину надбавки', () => {
    const result = activityFactor(profile({ trainingPerWeek: 1, trainingIntensity: 'HIGH' }));
    expect(result.factor).toBe(1.4); // 1.375 − 0.05 + 0.15 × 0.5
  });

  it('сумма коэффициентов ограничена сверху 1.9 и объясняется в basis', () => {
    const result = activityFactor(
      profile({ activityLevel: 'ATHLETE', jobActivity: 'PHYSICAL', trainingPerWeek: 5, trainingIntensity: 'HIGH' }),
    );
    expect(result.factor).toBe(1.9);
    expect(result.parts.join(' ')).toContain('ограничение модели');
  });

  it('коэффициент не опускается ниже 1.1', () => {
    const result = activityFactor(profile({ activityLevel: 'SEDENTARY', jobActivity: 'SEDENTARY' }));
    expect(result.factor).toBe(1.15);
    expect(result.factor).toBeGreaterThanOrEqual(1.1);
  });
});

describe('профиль БЖУ', () => {
  it('сбалансированный профиль 25/30/45', () => {
    const { split, label } = macroSplitFor(profile(), 1.325, ['BALANCED']);
    expect(label).toBe('balanced');
    expect(split.proteinPct).toBeCloseTo(0.25, 6);
    expect(split.fatPct).toBeCloseTo(0.3, 6);
    expect(split.carbsPct).toBeCloseTo(0.45, 6);
  });

  it('активный профиль выбирается по цели ACTIVE_FUEL', () => {
    const { split, label } = macroSplitFor(profile(), 1.325, ['ACTIVE_FUEL']);
    expect(label).toBe('active');
    expect(split.proteinPct).toBeCloseTo(0.3, 6);
    expect(split.carbsPct).toBeCloseTo(0.4, 6);
  });

  it('доли всегда дают 100 % и остаются в безопасных границах', () => {
    for (const goals of [['BALANCED'], ['ACTIVE_FUEL'], ['VARIETY', 'EASY_BUDGET_COOKING']] as const) {
      const { split } = macroSplitFor(profile(), 1.9, [...goals]);
      const sum = split.proteinPct + split.fatPct + split.carbsPct;
      expect(sum).toBeCloseTo(1, 9);
      expect(split.proteinPct).toBeGreaterThanOrEqual(0.15);
      expect(split.proteinPct).toBeLessThanOrEqual(0.35);
      expect(split.fatPct).toBeGreaterThanOrEqual(0.2);
      expect(split.fatPct).toBeLessThanOrEqual(0.4);
      expect(split.carbsPct).toBeGreaterThanOrEqual(0.35);
      expect(split.carbsPct).toBeLessThanOrEqual(0.6);
    }
  });
});

describe('итоговая цель по калориям и БЖУ', () => {
  it('взрослый без тренировок: BMR 1755, TDEE 2325, БЖУ 145/78/262 г', () => {
    const target = computeNutritionTarget(input());
    expect(target.allowed).toBe(true);
    expect(target.formulaName).toBe('MIFFLIN_ST_JEOR');
    expect(target.approximate).toBe(true);
    expect(target.bmrKcal).toBe(1755);
    expect(target.tdeeKcal).toBe(2325);
    expect(target.kcalTarget).toBe(2325);
    expect(target.activityFactor).toBe(1.325);
    expect(target.macros).toEqual({
      proteinG: 145,
      fatG: 78,
      carbsG: 262,
      proteinPct: 25,
      fatPct: 30,
      carbsPct: 45,
    });
    expect(target.blockedReasons).toEqual([]);
    expect(target.basis.join(' ')).toContain('Mifflin');
  });

  it('приложение не назначает дефицит или профицит: цель равна TDEE', () => {
    const target = computeNutritionTarget(input({ goals: ['MAINTENANCE'] }));
    expect(target.kcalTarget).toBe(target.tdeeKcal);
  });

  it('активный профиль: TDEE 2501 и БЖУ 188/83/250 г', () => {
    const target = computeNutritionTarget(
      input({ profile: profile({ trainingPerWeek: 3, trainingIntensity: 'MODERATE' }), goals: ['ACTIVE_FUEL'] }),
    );
    expect(target.allowed).toBe(true);
    expect(target.tdeeKcal).toBe(2501);
    expect(target.macros?.proteinG).toBe(188);
    expect(target.macros?.fatG).toBe(83);
    expect(target.macros?.carbsG).toBe(250);
    expect(target.macros?.proteinPct).toBe(30);
  });

  it('TDEE ниже безопасного минимума для пола — числа не выдаются', () => {
    const target = computeNutritionTarget(
      input({
        profile: profile({
          sex: 'FEMALE',
          birthDate: new Date('1961-03-10T00:00:00.000Z'),
          heightCm: 150,
          weightKg: 40,
          activityLevel: 'SEDENTARY',
          jobActivity: 'SEDENTARY',
        }),
      }),
    );
    expect(target.allowed).toBe(false);
    expect(target.kcalTarget).toBeNull();
    expect(target.macros).toBeNull();
    expect(target.blockedReasons.join(' ')).toContain('ниже безопасного минимума');
  });

  it('TDEE выше моделируемого максимума — направление к специалисту', () => {
    const target = computeNutritionTarget(
      input({
        profile: profile({
          birthDate: new Date('1996-03-10T00:00:00.000Z'),
          heightCm: 200,
          weightKg: 130,
          activityLevel: 'ATHLETE',
          jobActivity: 'PHYSICAL',
          trainingPerWeek: 5,
          trainingIntensity: 'HIGH',
        }),
      }),
    );
    expect(target.allowed).toBe(false);
    expect(target.tdeeKcal).toBeNull();
    expect(target.blockedReasons.join(' ')).toContain('превышает моделируемый максимум');
  });

  it('расчёт детерминирован: одинаковый вход даёт идентичный результат', () => {
    const first = computeNutritionTarget(input());
    const second = computeNutritionTarget(input());
    expect(second).toEqual(first);
  });
});

describe('границы безопасного диапазона калорий', () => {
  it('минимумы и максимум по полу', () => {
    expect(isKcalWithinSafeRange(1650, 'FEMALE')).toBe(true);
    expect(isKcalWithinSafeRange(1599, 'FEMALE')).toBe(false);
    expect(isKcalWithinSafeRange(1800, 'MALE')).toBe(true);
    expect(isKcalWithinSafeRange(1799, 'MALE')).toBe(false);
    expect(isKcalWithinSafeRange(4200, 'MALE')).toBe(true);
    expect(isKcalWithinSafeRange(4201, 'MALE')).toBe(false);
  });
});

describe('цель пользователя смещает целевую калорийность', () => {
  // Фикстура: мужчина 35 лет, 180 см, 80 кг, LIGHT + SEDENTARY → factor 1.325,
  // BMR 1755, TDEE 2325.375 → округлённо 2325.
  it('поддержание веса: цель равна TDEE', () => {
    const target = computeNutritionTarget(input({ goals: ['MAINTENANCE'] }));
    expect(target.kcalTarget).toBe(2325);
  });

  it('похудение: минус 15% от TDEE в пределах безопасного минимума', () => {
    const target = computeNutritionTarget(input({ goals: ['WEIGHT_LOSS'] }));
    expect(target.kcalTarget).toBe(1977); // round(2325.375 × 0.85)
    expect(target.basis.join(' ')).toContain('похудение');
  });

  it('набор массы: плюс 10% от TDEE в пределах максимума', () => {
    const target = computeNutritionTarget(input({ goals: ['WEIGHT_GAIN'] }));
    expect(target.kcalTarget).toBe(2558); // round(2325.375 × 1.1)
  });

  it('похудение не опускается ниже безопасного минимума для пола', () => {
    // Женщина 30 лет, 165 см, 60 кг → TDEE 1749.3; 0.85 × TDEE = 1487 < 1600 → зажим по минимуму.
    const target = computeNutritionTarget(
      input({ profile: profile({ sex: 'FEMALE', heightCm: 165, weightKg: 60 }), goals: ['WEIGHT_LOSS'] }),
    );
    expect(target.kcalTarget).toBe(1600);
  });

  it('старые коды целей не смещают калорийность (обратная совместимость)', () => {
    const balanced = computeNutritionTarget(input({ goals: ['BALANCED'] }));
    const maintenance = computeNutritionTarget(input({ goals: ['MAINTENANCE'] }));
    expect(balanced.kcalTarget).toBe(maintenance.kcalTarget);
  });
});
