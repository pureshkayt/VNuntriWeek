import { Body, Controller, Get, Inject, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  excludeMealSchema,
  type ExcludeMealInput,
  generatePlanSchema,
  type GeneratePlanInput as SharedGeneratePlanInput,
  idSchema,
  replaceMealSchema,
  type ReplaceMealInput,
  setServingsSchema,
  type SetServingsInput,
  substituteIngredientSchema,
  type SubstituteIngredientInput,
} from '@nutriweek/shared';

import { CurrentUser } from '../../common/auth/types.js';
import type { AuthUser } from '../../common/auth/types.js';
import { RateLimit } from '../../common/auth/types.js';
import { notFound } from '../../common/errors/app-error.js';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { PLANNING_SERVICE_TOKEN, PlanningService, type PlanView } from './planning.service.js';

@ApiTags('plans')
@Controller('plans')
export class PlanningController {
  constructor(@Inject(PLANNING_SERVICE_TOKEN) private readonly planning: PlanningService) {}

  @Post('generate')
  @RateLimit({ max: 6, windowMs: 60_000 })
  @ApiOperation({
    summary: 'Собрать рацион',
    description:
      'Детерминированный подбор блюд под ограничения, цели и бюджет. ' +
      'Персональные калорийные ориентиры берутся из расчёта Mifflin–St Jeor; ' +
      'если расчёт небезопасен (несовершеннолетние, беременность, хронические заболевания, РПП в анамнезе) — 409 SAFETY_BLOCKED.',
  })
  generate(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(generatePlanSchema)) input: SharedGeneratePlanInput,
  ): Promise<PlanView> {
    return this.planning.generate(user.id, input);
  }

  @Get('current')
  @ApiOperation({ summary: 'Текущий активный рацион' })
  async current(@CurrentUser() user: AuthUser): Promise<PlanView> {
    const plan = await this.planning.current(user.id);
    if (!plan) throw notFound('Активного рациона нет: сгенерируйте его через POST /plans/generate');
    return plan;
  }

  @Post('meals/replace')
  @ApiOperation({ summary: 'Заменить блюдо вручную' })
  replaceMeal(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(replaceMealSchema)) input: ReplaceMealInput,
  ) {
    if (!input.recipeId) {
      throw notFound('Нужен recipeId: автоматический подбор замены выполняется при генерации рациона');
    }
    return this.planning.replaceMeal(user.id, input.mealId, input.recipeId);
  }

  @Get('meals/:mealId/alternatives')
  @ApiOperation({
    summary: 'Доступные замены блюда: только рецепты, подходящие пользователю',
    description:
      'Возвращает опубликованные рецепты того же приёма пищи, которые проходят фильтры пользователя ' +
      '(ограничения, нелюбимые ингредиенты, сложность), кроме текущего блюда. Неудобные варианты не выдаются.',
  })
  async mealAlternatives(@CurrentUser() user: AuthUser, @Param('mealId') mealId: string) {
    idSchema.parse(mealId);
    return this.planning.mealAlternatives(user.id, mealId);
  }

  @Post('meals/servings')
  @ApiOperation({ summary: 'Изменить число порций блюда' })
  servings(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(setServingsSchema)) input: SetServingsInput,
  ) {
    return this.planning.setServings(user.id, input.mealId, input.servings);
  }

  @Post('meals/exclude')
  @ApiOperation({ summary: 'Убрать блюдо из рациона и исключить рецепт' })
  exclude(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(excludeMealSchema)) input: ExcludeMealInput,
  ) {
    return this.planning.excludeMeal(user.id, input.mealId, input.reason ?? null);
  }

  @Post('meals/substitute')
  @ApiOperation({ summary: 'Заменить ингредиент в блюде' })
  substitute(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(substituteIngredientSchema)) input: SubstituteIngredientInput,
  ) {
    return this.planning.substituteIngredient(user.id, input.mealId, input.recipeIngredientId, input.ingredientId, null);
  }

  @Get(':planId')
  @ApiOperation({ summary: 'Рацион по идентификатору' })
  async byId(
    @CurrentUser() user: AuthUser,
    @Param('planId', new ZodValidationPipe(idSchema)) planId: string,
  ): Promise<PlanView> {
    await this.planning.assertOwned(user.id, planId);
    return this.planning.view(planId);
  }

  @Post(':planId/archive')
  @ApiOperation({ summary: 'Вывести рацион в архив' })
  archive(
    @CurrentUser() user: AuthUser,
    @Param('planId', new ZodValidationPipe(idSchema)) planId: string,
  ) {
    return this.planning.archive(user.id, planId);
  }
}
