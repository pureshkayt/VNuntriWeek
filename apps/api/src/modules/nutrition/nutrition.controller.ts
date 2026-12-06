import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  nutritionPreviewSchema,
  type NutritionPreviewInput,
  RATE_LIMIT,
  SAFETY_LIMITS,
} from '@nutriweek/shared';

import { CurrentUser, Public, RateLimit } from '../../common/auth/types.js';
import type { AuthUser } from '../../common/auth/types.js';
import { safetyBlocked } from '../../common/errors/app-error.js';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { dateFromIso } from '../../common/mapping/numeric.js';
import { NUTRITION_SERVICE_TOKEN, type NutritionService } from './nutrition.service.js';

@ApiTags('nutrition')
@Controller('nutrition')
export class NutritionController {
  constructor(@Inject(NUTRITION_SERVICE_TOKEN) private readonly nutrition: NutritionService) {}

  @Get('targets')
  @ApiOperation({
    summary: 'Персональные ориентиры калорийности и БЖУ',
    description:
      'Расчёт Mifflin–St Jeor + сводный коэффициент активности. Приложение не назначает дефицит или профицит: ' +
      'ориентир строится вокруг оценённого TDEE. Если правила безопасности запрещают расчёт, числа не выдаются.',
  })
  async targets(@CurrentUser() user: AuthUser) {
    const result = await this.nutrition.targetsForUser(user.id);
    if (!result.allowed) {
      throw safetyBlocked(
        result.blockedReasons[0] ?? 'Расчёт норм недоступен для этих данных',
        { blockedReasons: result.blockedReasons, notices: result.notices, basis: result.basis },
      );
    }
    return result;
  }

  @Post('preview')
  @Public()
  // Публичный калькулятор ничего не создаёт: POST без явного кода Nest отвечает 201, здесь нужен 200.
  @HttpCode(HttpStatus.OK)
  @RateLimit({ max: 10, windowMs: 60_000 })
  @ApiOperation({
    summary: 'Публичный калькулятор норм без сохранения данных',
    description: 'Тот же детерминированный расчёт, что и для авторизованных пользователей. Ничего не записывается в базу.',
  })
  preview(@Body(new ZodValidationPipe(nutritionPreviewSchema)) input: NutritionPreviewInput) {
    const profile = this.nutrition.toSnapshot({
      birthDate: dateFromIso(input.birthDate),
      sex: input.sex,
      heightCm: input.heightCm ?? null,
      weightKg: input.weightKg ?? null,
      activityLevel: input.activityLevel,
      jobActivity: input.jobActivity,
      trainingPerWeek: input.trainingPerWeek,
      trainingIntensity: input.trainingIntensity,
      isPregnantOrLactating: input.isPregnantOrLactating,
      hasChronicDisease: input.hasChronicDisease,
      hasEatingDisorderHistory: input.hasEatingDisorderHistory,
    });
    const result = this.nutrition.evaluate(profile, input.goals);
    return {
      ...result,
      safetyLimits: {
        adultMinAgeYears: SAFETY_LIMITS.adultMinAgeYears,
        weightMinKg: SAFETY_LIMITS.profileWeightMinKg,
        weightMaxKg: SAFETY_LIMITS.profileWeightMaxKg,
        heightMinCm: SAFETY_LIMITS.profileHeightMinCm,
        heightMaxCm: SAFETY_LIMITS.profileHeightMaxCm,
      },
    };
  }

  @Get('rules')
  @Public()
  @RateLimit({ max: RATE_LIMIT.defaultMax, windowMs: RATE_LIMIT.defaultWindowMs })
  @ApiOperation({ summary: 'Правила расчёта и границы безопасности (публично, для прозрачности)' })
  rules() {
    return this.nutrition.ruleDescriptors();
  }
}
