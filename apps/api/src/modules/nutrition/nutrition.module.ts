import { Module } from '@nestjs/common';

import { NUTRITION_SERVICE_TOKEN, NutritionService } from './nutrition.service.js';
import { NutritionController } from './nutrition.controller.js';

@Module({
  controllers: [NutritionController],
  providers: [NutritionService, { provide: NUTRITION_SERVICE_TOKEN, useExisting: NutritionService }],
  exports: [NutritionService, NUTRITION_SERVICE_TOKEN],
})
export class NutritionModule {}
