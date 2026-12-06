import { Module } from '@nestjs/common';

import { CatalogModule } from '../catalog/catalog.module.js';
import { UsersModule } from '../users/users.module.js';
import { RecipesController } from './recipes.controller.js';
import { RECIPES_SERVICE_TOKEN, RecipesService } from './recipes.service.js';

/**
 * Рецепты: HTTP-слой и сервис поверх CatalogRepository (справочники блюд,
 * единиц и ингредиентов) + Prisma для избранного, исключений и замен.
 *
 * Модуль не создаёт второй репозиторий: справочные данные берутся из
 * CATALOG_SERVICE_TOKEN, а персональные таблицы — через глобальный PrismaModule.
 */
@Module({
  imports: [CatalogModule, UsersModule],
  controllers: [RecipesController],
  providers: [RecipesService, { provide: RECIPES_SERVICE_TOKEN, useExisting: RecipesService }],
  exports: [RecipesService, RECIPES_SERVICE_TOKEN],
})
export class RecipesModule {}
