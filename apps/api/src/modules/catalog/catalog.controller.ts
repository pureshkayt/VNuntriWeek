import { Body, Controller, Get, Inject, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { catalogImportSchema, idSchema } from '@nutriweek/shared';
import type { CatalogImportInput } from '@nutriweek/shared';

import { CurrentUser, Public, Roles } from '../../common/auth/types.js';
import type { AuthUser } from '../../common/auth/types.js';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { CATALOG_SERVICE_TOKEN } from './catalog.service.js';
import type { CatalogService } from './catalog.service.js';

/**
 * HTTP-слой каталога.
 *
 * Публично: справочники сетей и магазинов (в них нет персональных данных).
 * Под авторизацией: поиск товаров и карточка — они ограничены сетями пользователя.
 * Только ADMIN: импорт прайса и история синхронизаций.
 */
@ApiTags('catalog')
@ApiBearerAuth()
@Controller('catalog')
export class CatalogController {
  constructor(@Inject(CATALOG_SERVICE_TOKEN) private readonly catalog: CatalogService) {}

  @Public()
  @Get('retailers')
  @ApiOperation({ summary: 'Сети каталога и честное состояние их адаптеров' })
  @ApiResponse({ status: 200, description: 'Автоматической синхронизации нет; цены появляются импортом.' })
  async retailers() {
    return this.catalog.listRetailers();
  }

  @Public()
  @Get('stores')
  @ApiOperation({ summary: 'Магазины сетей (по городу)' })
  async stores(@Query('city') city?: string) {
    return this.catalog.listStores(typeof city === 'string' && city.trim() ? city.trim() : undefined);
  }

  @Get('products')
  @ApiOperation({ summary: 'Поиск товаров только по сетям, разрешённым пользователю' })
  async products(@CurrentUser() user: AuthUser, @Query('q') q?: string, @Query('limit') limitRaw?: string) {
    const limit = Number(limitRaw ?? 30);
    return this.catalog.searchProducts(
      user.id,
      typeof q === 'string' ? q.trim() : '',
      Number.isFinite(limit) ? Math.min(Math.max(Math.trunc(limit), 1), 50) : 30,
    );
  }

  @Get('products/:id')
  @ApiOperation({ summary: 'Карточка товара с признаками свежести цены' })
  async product(@CurrentUser() user: AuthUser, @Param('id', new ZodValidationPipe(idSchema)) id: string) {
    return this.catalog.productById(user.id, id);
  }

  @Roles('ADMIN')
  @Post('import')
  @ApiOperation({
    summary: 'Импорт прайса сети (CSV/JSON) — единственный путь реальных цен',
    description:
      'Строки с ошибками возвращаются в errors[] и не мешают импорту валидных. asDemo=true помечает всё как DEMO.',
  })
  @ApiResponse({ status: 201, description: 'Импорт выполнен; часть строк могла быть отбракована.' })
  @ApiResponse({ status: 422, description: 'Ни одной валидной строки.' })
  async import(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(catalogImportSchema)) body: CatalogImportInput) {
    return this.catalog.importCatalog(body, user.id);
  }

  @Roles('ADMIN')
  @Get('sync-runs')
  @ApiOperation({ summary: 'История импортов и честных отказов синхронизации' })
  async syncRuns(@Query('retailerCode') retailerCode?: string) {
    return this.catalog.syncRuns(typeof retailerCode === 'string' && retailerCode.trim() ? retailerCode.trim() : undefined);
  }
}
