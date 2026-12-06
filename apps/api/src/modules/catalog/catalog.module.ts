import { Module } from '@nestjs/common';

import { UsersModule } from '../users/users.module.js';
import { CATALOG_REPOSITORY_TOKEN, CatalogRepository } from './catalog.repository.js';
import { CATALOG_SERVICE_TOKEN, CatalogService } from './catalog.service.js';
import { CatalogController } from './catalog.controller.js';

/**
 * Каталог: репозиторий справочников и товарных кандидатов + сервис
 * (поиск товаров по сетям пользователя, импорт прайса CSV/JSON).
 *
 * CATALOG_REPOSITORY_TOKEN остаётся экспортируемым: planning/basket/shopping/retailers
 * инжектируют именно его.
 */
@Module({
  imports: [UsersModule],
  controllers: [CatalogController],
  providers: [
    CatalogRepository,
    { provide: CATALOG_REPOSITORY_TOKEN, useExisting: CatalogRepository },
    CatalogService,
    { provide: CATALOG_SERVICE_TOKEN, useExisting: CatalogService },
  ],
  exports: [CatalogRepository, CATALOG_REPOSITORY_TOKEN, CatalogService, CATALOG_SERVICE_TOKEN],
})
export class CatalogModule {}
