import { Module } from '@nestjs/common';

import { CatalogModule } from '../catalog/catalog.module.js';
import { UsersModule } from '../users/users.module.js';
import { BasketController } from './basket.controller.js';
import { BASKET_SERVICE_TOKEN, BasketService } from './basket.service.js';

@Module({
  imports: [CatalogModule, UsersModule],
  controllers: [BasketController],
  providers: [BasketService, { provide: BASKET_SERVICE_TOKEN, useExisting: BasketService }],
  exports: [BasketService, BASKET_SERVICE_TOKEN],
})
export class BasketModule {}
