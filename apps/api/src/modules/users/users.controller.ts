import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Put, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  budgetRetailerSchema,
  type BudgetRetailerInput,
  displayNameSchema,
  type DisplayNameInput,
  idSchema,
  onboardingProfileSchema,
  type OnboardingProfileInput,
  organizationSchema,
  type OrganizationInput,
  pantryItemSchema,
  type PantryItemInput,
  pantryUpdateSchema,
  type PantryUpdateInput,
  preferencesSchema,
  type PreferencesInput,
  restrictionsSchema,
  type RestrictionsInput,
  weightUpdateSchema,
  type WeightUpdateInput,
} from '@nutriweek/shared';

import { CurrentUser } from '../../common/auth/types.js';
import type { AuthUser, AuthenticatedRequest } from '../../common/auth/types.js';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { NUTRITION_SERVICE_TOKEN, NutritionService } from '../nutrition/nutrition.service.js';
import { USERS_SERVICE_TOKEN, type PantryView, type PreferencesView, type ProfileView, type UserSnapshot, UsersService } from './users.service.js';

const requestMeta = (request: AuthenticatedRequest) => ({
  userAgent: request.headers['user-agent'] ?? undefined,
  ip: request.ip ?? undefined,
});

@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(
    @Inject(USERS_SERVICE_TOKEN) private readonly users: UsersService,
    @Inject(NUTRITION_SERVICE_TOKEN) private readonly nutrition: NutritionService,
  ) {}

  @Get('me')
  @ApiOperation({ summary: 'Срез пользователя: профиль, предпочтения, ограничения, кладовая' })
  me(@CurrentUser() user: AuthUser): Promise<UserSnapshot> {
    return this.users.snapshot(user.id);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Изменить отображаемое имя' })
  updateDisplayName(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(displayNameSchema)) input: DisplayNameInput,
  ): Promise<{ displayName: string }> {
    return this.users.updateDisplayName(user.id, input.displayName);
  }

  @Delete('me')
  @ApiOperation({
    summary: 'Удаление аккаунта',
    description: 'Soft-delete: аккаунт деактивируется, сессии отзываются, персональные данные удаляются каскадом.',
  })
  deleteAccount(@CurrentUser() user: AuthUser, @Req() request: AuthenticatedRequest): Promise<{ deleted: true }> {
    return this.users.deleteAccount(user.id, requestMeta(request));
  }

  @Get('me/export')
  @ApiOperation({ summary: 'Выгрузка всех данных пользователя (JSON)' })
  exportData(@CurrentUser() user: AuthUser): Promise<Record<string, unknown>> {
    return this.users.exportData(user.id);
  }

  @Put('me/profile')
  @ApiOperation({ summary: 'Шаг 1 онбординга: пол, дата рождения, рост/вес, активность' })
  saveProfile(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(onboardingProfileSchema)) input: OnboardingProfileInput,
  ): Promise<ProfileView> {
    return this.users.saveProfile(user.id, input);
  }

  @Put('me/preferences')
  @ApiOperation({ summary: 'Шаг 2–3: цели, кухни, сложность, любимые и нелюбимые продукты' })
  savePreferences(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(preferencesSchema)) input: PreferencesInput,
  ): Promise<PreferencesView> {
    return this.users.savePreferences(user.id, input);
  }

  @Put('me/restrictions')
  @ApiOperation({ summary: 'Шаг 4: аллергии, диетические ограничения, личные исключения' })
  saveRestrictions(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(restrictionsSchema)) input: RestrictionsInput,
  ): Promise<{ allergens: unknown[]; restrictions: unknown[] }> {
    return this.users.saveRestrictions(user.id, input);
  }

  @Put('me/organization')
  @ApiOperation({ summary: 'Шаг 5: домохозяйство, число приёмов пищи, оборудование' })
  saveOrganization(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(organizationSchema)) input: OrganizationInput,
  ): Promise<PreferencesView> {
    return this.users.saveOrganization(user.id, input);
  }

  @Put('me/budget-retailers')
  @ApiOperation({ summary: 'Шаг 6: бюджет, магазины, город и «что уже есть дома»' })
  saveBudget(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(budgetRetailerSchema)) input: BudgetRetailerInput,
  ): Promise<PreferencesView> {
    return this.users.saveBudgetRetailers(user.id, input);
  }

  @Post('me/onboarding/complete')
  @ApiOperation({ summary: 'Завершение онбординга (проверяет полноту данных)' })
  completeOnboarding(@CurrentUser() user: AuthUser): Promise<UserSnapshot> {
    return this.users.completeOnboarding(user.id);
  }

  @Get('me/pantry')
  @ApiOperation({ summary: 'Список «уже есть дома»' })
  pantry(@CurrentUser() user: AuthUser): Promise<PantryView[]> {
    return this.users.listPantry(user.id);
  }

  @Post('me/pantry')
  @ApiOperation({ summary: 'Добавить продукт в кладовую (повтор суммирует количество)' })
  addPantry(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(pantryItemSchema)) input: PantryItemInput,
  ): Promise<PantryView> {
    return this.users.addPantry(user.id, input);
  }

  @Patch('me/pantry/:id')
  @ApiOperation({ summary: 'Изменить количество или срок годности' })
  updatePantry(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(pantryUpdateSchema)) input: PantryUpdateInput,
  ): Promise<PantryView> {
    return this.users.updatePantry(user.id, id, input);
  }

  @Delete('me/pantry/:id')
  @ApiOperation({ summary: 'Убрать продукт из кладовой' })
  removePantry(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
  ): Promise<{ removed: true }> {
    return this.users.removePantry(user.id, id);
  }

  @Patch('me/weight')
  @ApiOperation({ summary: 'Обновить массу тела и пересчитать нормы' })
  async updateWeight(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(weightUpdateSchema)) input: WeightUpdateInput,
  ): Promise<{ weightKg: number; kcalTarget: number | null }> {
    const weightKg = await this.users.saveWeight(user.id, input.weightKg);
    const targets = await this.nutrition.targetsForUser(user.id);
    return { weightKg, kcalTarget: targets.kcalTarget };
  }
}

