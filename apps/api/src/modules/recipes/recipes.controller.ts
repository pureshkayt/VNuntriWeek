import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { idSchema, recipeSearchSchema, slugSchema } from '@nutriweek/shared';
import type { RecipeSearchInput } from '@nutriweek/shared';

import { CurrentUser, Public } from '../../common/auth/types.js';
import type { AuthUser, AuthenticatedRequest } from '../../common/auth/types.js';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { RECIPES_SERVICE_TOKEN } from './recipes.service.js';
import type { RecipesService } from './recipes.service.js';
import { publisherIndex, type PublisherSection } from './publisher.js';
import { ServiceUnavailableException } from '@nestjs/common';

/** Идентификатор блюда в URL: uuid или slug. */
const recipeRefSchema = z.union([idSchema, slugSchema]);

/** Причина исключения блюда из личного планирования (необязательная, 2..200 символов). */
const excludeReasonSchema = z.object({ reason: z.string().min(2).max(200).optional() });
type ExcludeReasonInput = z.infer<typeof excludeReasonSchema>;

/**
 * HTTP-слой рецептов.
 *
 * Справочная часть (поиск, карточка, допустимые замены) открыта без авторизации —
 * как в reference.controller.ts: это данные библиотеки блюд, а не персональные.
 * Персональная безопасность (safeForUser/unsafeReasons) вычисляется только для
 * авторизованного пользователя: аноним получает safeForUser = null и
 * safety.requiresAuth = true, чтобы UI честно объяснял отсутствие персональных причин.
 */
@ApiTags('recipes')
@ApiBearerAuth()
@Controller('recipes')
export class RecipesController {
  constructor(@Inject(RECIPES_SERVICE_TOKEN) private readonly recipes: RecipesService) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: 'Поиск по библиотеке рецептов',
    description:
      'Фильтры: q, category, cuisine[], tags[], maxCookMinutes, difficulties[], vegetarianOnly, veganOnly, page, pageSize. Ответ: items + total/limit/offset.',
  })
  @ApiResponse({ status: 200, description: 'У анонима safeForUser = null и requiresAuth = true.' })
  async search(@Query(new ZodValidationPipe(recipeSearchSchema)) query: RecipeSearchInput, @Req() request: AuthenticatedRequest) {
    return this.recipes.search(query, request.user?.id ?? null);
  }

  @Public()
  @Get('publisher-index')
  async publisher(@Query('section', new ZodValidationPipe(z.enum(['breakfast','soups','salads','dinner']).default('breakfast'))) section:PublisherSection) {
    try { return await publisherIndex(section); }
    catch { throw new ServiceUnavailableException('Не удалось загрузить рецепты MedlinePlus. Попробуйте позже.'); }
  }

  @Get('favourites')
  @ApiOperation({ summary: 'Избранные блюда пользователя' })
  async favourites(@CurrentUser() user: AuthUser) {
    return this.recipes.favourites(user.id);
  }

  @Public()
  @Get(':slug')
  @ApiOperation({
    summary: 'Карточка рецепта (uuid или slug)',
    description: 'Полный состав, шаги, оборудование, КБЖУ на порцию и честный признак точности расчёта (nutritionExact/unknownShare).',
  })
  @ApiResponse({ status: 404, description: 'Рецепт не найден или не опубликован.' })
  async detail(
    @Param('slug', new ZodValidationPipe(recipeRefSchema)) slug: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.recipes.detail(slug, request.user?.id ?? null);
  }

  @Public()
  @Get(':slug/substitutions')
  @ApiOperation({ summary: 'Допустимые замены ингредиентов блюда (справочник)' })
  @ApiResponse({ status: 404, description: 'Рецепт не найден или не опубликован.' })
  async substitutions(@Param('slug', new ZodValidationPipe(recipeRefSchema)) slug: string) {
    return this.recipes.substitutions(slug);
  }

  @Post(':slug/favourite')
  @HttpCode(200)
  @ApiOperation({ summary: 'Добавить блюдо в избранное (идемпотентно)' })
  async addFavourite(@CurrentUser() user: AuthUser, @Param('slug', new ZodValidationPipe(recipeRefSchema)) slug: string) {
    return this.recipes.addFavourite(user.id, slug);
  }

  @Delete(':slug/favourite')
  @ApiOperation({ summary: 'Убрать блюдо из избранного (идемпотентно)' })
  async removeFavourite(@CurrentUser() user: AuthUser, @Param('slug', new ZodValidationPipe(recipeRefSchema)) slug: string) {
    return this.recipes.removeFavourite(user.id, slug);
  }

  @Post(':slug/exclude')
  @HttpCode(200)
  @ApiOperation({ summary: 'Исключить блюдо из личного планирования (body опционален)' })
  async exclude(
    @CurrentUser() user: AuthUser,
    @Param('slug', new ZodValidationPipe(recipeRefSchema)) slug: string,
    @Body(new ZodValidationPipe(excludeReasonSchema)) body: ExcludeReasonInput,
  ) {
    return this.recipes.exclude(user.id, slug, body.reason ?? null);
  }

  @Delete(':slug/exclude')
  @ApiOperation({ summary: 'Снять исключение блюда (идемпотентно)' })
  async removeExclude(@CurrentUser() user: AuthUser, @Param('slug', new ZodValidationPipe(recipeRefSchema)) slug: string) {
    return this.recipes.removeExclude(user.id, slug);
  }
}
