import { Inject, Injectable } from '@nestjs/common';
import {
  ACTIVITY_FACTORS,
  GOALS,
  JOB_ACTIVITY_ADDENDUM,
  MACRO_RULES,
  SAFETY_LIMITS,
  TRAINING_ADDENDUM,
  type Goal,
} from '@nutriweek/shared';
import {
  ageYearsAt,
  computeNutritionTarget,
  evaluateSafety,
  type ProfileSnapshot,
} from '@nutriweek/domain';

import { PRISMA_TOKEN } from '../../common/db/prisma.service.js';
import type { PrismaService } from '../../common/db/prisma.service.js';
import { badRequest } from '../../common/errors/app-error.js';
import { toNumber } from '../../common/mapping/numeric.js';

export const NUTRITION_SERVICE_TOKEN = 'NUTRITION_SERVICE';

/** Форма, из которой собирается снимок профиля: Prisma-строка или тело запроса. */
export interface ProfileSource {
  birthDate: Date;
  sex: string;
  heightCm: number | null;
  weightKg: number | string | { toNumber(): number } | null;
  activityLevel: string;
  jobActivity: string;
  trainingPerWeek: number;
  trainingIntensity: string;
  isPregnantOrLactating: boolean;
  hasChronicDisease: boolean;
  hasEatingDisorderHistory: boolean;
}

@Injectable()
export class NutritionService {
  constructor(@Inject(PRISMA_TOKEN) private readonly db: PrismaService) {}

  async profileSnapshot(userId: string, asOf = new Date()): Promise<ProfileSnapshot | null> {
    const row = await this.db.userProfile.findUnique({ where: { userId } });
    if (!row) return null;
    return this.toSnapshot(row, asOf);
  }

  toSnapshot(row: ProfileSource, asOf = new Date()): ProfileSnapshot {
    const weight = row.weightKg;
    return {
      birthDate: row.birthDate,
      ageYears: ageYearsAt(row.birthDate, asOf) ?? 0,
      sex: row.sex as ProfileSnapshot['sex'],
      heightCm: row.heightCm,
      weightKg: weight === null ? null : toNumber(weight, null),
      activityLevel: row.activityLevel as ProfileSnapshot['activityLevel'],
      jobActivity: row.jobActivity as ProfileSnapshot['jobActivity'],
      trainingPerWeek: row.trainingPerWeek,
      trainingIntensity: row.trainingIntensity as ProfileSnapshot['trainingIntensity'],
      isPregnantOrLactating: row.isPregnantOrLactating,
      hasChronicDisease: row.hasChronicDisease,
      hasEatingDisorderHistory: row.hasEatingDisorderHistory,
    };
  }

  async targetsForUser(userId: string, asOf = new Date()) {
    const profile = await this.profileSnapshot(userId, asOf);
    if (!profile) {
      throw badRequest(
        'Профиль не заполнен: нужны дата рождения, пол и хотя бы один параметр — рост или вес',
      );
    }
    const preferences = await this.db.userPreferences.findUnique({ where: { userId } });
    const goals = this.normalizeGoals(preferences?.goals ?? []);
    return this.evaluate(profile, goals, asOf);
  }

  evaluate(profile: ProfileSnapshot, goals: Goal[], asOf = new Date()) {
    const safety = evaluateSafety(profile, asOf);
    const target = computeNutritionTarget({ profile, goals, asOf });
    return {
      allowed: target.allowed,
      ageYears: safety.ageYears,
      blockedReasons: target.blockedReasons,
      notices: target.notices,
      basis: target.basis,
      bmrKcal: target.bmrKcal,
      tdeeKcal: target.tdeeKcal,
      kcalTarget: target.kcalTarget,
      activityFactor: target.activityFactor,
      macros: target.macros,
      approximate: target.approximate,
      formulaName: target.formulaName,
      goals,
    };
  }

  normalizeGoals(goals: string[]): Goal[] {
    const known = goals.filter((goal): goal is Goal => (GOALS as readonly string[]).includes(goal));
    return known.length > 0 ? [...new Set(known)] : ['BALANCED'];
  }

  /** Публичное описание правил расчёта: коэффициенты и границы, на которых держится результат. */
  ruleDescriptors() {
    return {
      formula: 'Mifflin–St Jeor',
      formulaRationale:
        'Базальный обмен рассчитывается по массе, росту, возрасту и полу; суточный расход — умножением на сводный коэффициент активности.',
      noDeficitPolicy:
        'Приложение не назначает дефицит или профицит калорий: рацион строится вокруг оценённого TDEE (поддержка веса).',
      activityFactors: ACTIVITY_FACTORS,
      jobActivityAddendum: JOB_ACTIVITY_ADDENDUM,
      trainingAddendum: TRAINING_ADDENDUM,
      macroRules: MACRO_RULES,
      safetyLimits: SAFETY_LIMITS,
      goals: GOALS,
      approximate: true,
    };
  }
}
