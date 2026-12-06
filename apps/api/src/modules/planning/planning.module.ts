import { Module } from '@nestjs/common';

import { CatalogModule } from '../catalog/catalog.module.js';
import { NutritionModule } from '../nutrition/nutrition.module.js';
import { UsersModule } from '../users/users.module.js';
import { PlanningController } from './planning.controller.js';
import { PLANNING_SERVICE_TOKEN, PlanningService } from './planning.service.js';

@Module({
  imports: [CatalogModule, NutritionModule, UsersModule],
  controllers: [PlanningController],
  providers: [PlanningService, { provide: PLANNING_SERVICE_TOKEN, useExisting: PlanningService }],
  exports: [PlanningService, PLANNING_SERVICE_TOKEN],
})
export class PlanningModule {}
