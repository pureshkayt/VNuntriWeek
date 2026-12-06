import { Module } from '@nestjs/common';

import { CatalogModule } from '../catalog/catalog.module.js';
import { RetailersController } from './retailers.controller.js';
import { RETAILERS_SERVICE_TOKEN, RetailersService } from './retailers.service.js';

@Module({
  imports: [CatalogModule],
  controllers: [RetailersController],
  providers: [RetailersService, { provide: RETAILERS_SERVICE_TOKEN, useExisting: RetailersService }],
  exports: [RetailersService, RETAILERS_SERVICE_TOKEN],
})
export class RetailersModule {}
