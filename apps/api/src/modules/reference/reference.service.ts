import { Inject, Injectable } from '@nestjs/common';
import {
  ACTIVITY_LEVELS,
  CUISINES,
  DIFFICULTIES,
  DISLIKE_CATEGORIES,
  GOALS,
  JOB_ACTIVITIES,
  LABELS_RU,
  MEAL_TYPES,
  PLAN_DEFAULTS,
  RECIPE_CATEGORIES,
  SEXES,
  TRAINING_INTENSITIES,
  UNIT_KINDS,
  STORAGE_CLASSES,
} from '@nutriweek/shared';

import { PRISMA_TOKEN } from '../../common/db/prisma.service.js';
import type { PrismaService } from '../../common/db/prisma.service.js';
import { toNumber } from '../../common/mapping/numeric.js';

export const REFERENCE_SERVICE_TOKEN = 'REFERENCE_SERVICE';

@Injectable()
export class ReferenceService {
  constructor(@Inject(PRISMA_TOKEN) private readonly db: PrismaService) {}

  allergens() {
    return this.db.allergen.findMany({ orderBy: { nameRu: 'asc' } });
  }

  restrictions() {
    return this.db.dietaryRestriction.findMany({ orderBy: [{ kind: 'asc' }, { nameRu: 'asc' }] });
  }

  units() {
    return this.db.unit.findMany({
      orderBy: [{ kind: 'asc' }, { nameRu: 'asc' }],
      select: {
        id: true,
        code: true,
        nameRu: true,
        kind: true,
        gramsEquivalent: true,
        mlEquivalent: true,
      },
    });
  }

  equipment() {
    return this.db.equipment.findMany({ orderBy: { nameRu: 'asc' } });
  }

  tags() {
    return this.db.tag.findMany({ orderBy: { nameRu: 'asc' } });
  }

  async ingredients(query: { q?: string; category?: string; limit: number }) {
    const where = {
      ...(query.q ? { nameRu: { contains: query.q, mode: 'insensitive' as const } } : {}),
      ...(query.category ? { category: query.category } : {}),
    };
    const rows = await this.db.ingredient.findMany({
      where,
      orderBy: { nameRu: 'asc' },
      take: query.limit,
      include: { nutrition: { select: { kcal: true, proteinG: true, fatG: true, carbsG: true, confidence: true } } },
    });
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      nameRu: row.nameRu,
      category: row.category,
      storageClass: row.storageClass,
      defaultUnitId: row.defaultUnitId,
      nutritionKnown: row.nutritionKnown,
      nutrition: row.nutrition
        ? {
            kcal: toNumber(row.nutrition.kcal, 0),
            proteinG: toNumber(row.nutrition.proteinG, 0),
            fatG: toNumber(row.nutrition.fatG, 0),
            carbsG: toNumber(row.nutrition.carbsG, 0),
            confidence: row.nutrition.confidence,
          }
        : null,
    }));
  }

  /** Справочники enum-значений: UI строит формы из них, а не хардкодом. */
  enums() {
    return {
      goals: GOALS,
      cuisines: CUISINES,
      activityLevels: ACTIVITY_LEVELS,
      jobActivities: JOB_ACTIVITIES,
      trainingIntensities: TRAINING_INTENSITIES,
      sexes: SEXES,
      mealTypes: MEAL_TYPES,
      difficulties: DIFFICULTIES,
      recipeCategories: RECIPE_CATEGORIES,
      dislikeCategories: DISLIKE_CATEGORIES,
      unitKinds: UNIT_KINDS,
      storageClasses: STORAGE_CLASSES,
      labelsRu: LABELS_RU,
      defaults: PLAN_DEFAULTS,
    };
  }
}
