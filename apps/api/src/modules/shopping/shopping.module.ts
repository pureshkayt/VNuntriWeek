import { Module } from '@nestjs/common';

import { ShoppingController } from './shopping.controller.js';
import { SHOPPING_SERVICE_TOKEN, ShoppingService } from './shopping.service.js';

@Module({
  controllers: [ShoppingController],
  providers: [ShoppingService, { provide: SHOPPING_SERVICE_TOKEN, useExisting: ShoppingService }],
  exports: [ShoppingService, SHOPPING_SERVICE_TOKEN],
})
export class ShoppingModule {}
