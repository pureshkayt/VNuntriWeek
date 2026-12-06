import { Controller, Get, Inject, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ingredientQuerySchema, type IngredientQueryInput, RATE_LIMIT } from '@nutriweek/shared';

import { Public, RateLimit } from '../../common/auth/types.js';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { REFERENCE_SERVICE_TOKEN, type ReferenceService } from './reference.service.js';

@ApiTags('reference')
@Controller('reference')
export class ReferenceController {
  constructor(@Inject(REFERENCE_SERVICE_TOKEN) private readonly reference: ReferenceService) {}

  @Get('enums')
  @Public()
  @RateLimit({ max: RATE_LIMIT.defaultMax, windowMs: RATE_LIMIT.defaultWindowMs })
  @ApiOperation({ summary: 'Справочник enum-значений и значения по умолчанию' })
  enums() {
    return this.reference.enums();
  }

  @Get('allergens')
  @Public()
  @ApiOperation({ summary: 'Справочник аллергенов' })
  allergens() {
    return this.reference.allergens();
  }

  @Get('restrictions')
  @Public()
  @ApiOperation({ summary: 'Справочник диетических ограничений' })
  restrictions() {
    return this.reference.restrictions();
  }

  @Get('units')
  @Public()
  @ApiOperation({ summary: 'Справочник единиц измерения с переводом в граммы и миллилитры' })
  units() {
    return this.reference.units();
  }

  @Get('equipment')
  @Public()
  @ApiOperation({ summary: 'Справочник кухонного оборудования' })
  equipment() {
    return this.reference.equipment();
  }

  @Get('tags')
  @Public()
  @ApiOperation({ summary: 'Справочник меток рецептов' })
  tags() {
    return this.reference.tags();
  }

  @Get('ingredients')
  @Public()
  @ApiOperation({ summary: 'Поиск по справочнику ингредиентов' })
  ingredients(@Query(new ZodValidationPipe(ingredientQuerySchema)) query: IngredientQueryInput) {
    return this.reference.ingredients(query);
  }
}
