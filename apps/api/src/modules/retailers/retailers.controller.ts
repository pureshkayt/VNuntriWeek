import { Body, Controller, Get, Inject, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { retailerSyncSchema, type RetailerSyncInput } from '@nutriweek/shared';

import { Roles } from '../../common/auth/types.js';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { RETAILERS_SERVICE_TOKEN, RetailersService } from './retailers.service.js';

@ApiTags('retailers')
@Controller('retailers')
export class RetailersController {
  constructor(@Inject(RETAILERS_SERVICE_TOKEN) private readonly retailers: RetailersService) {}

  @Get()
  @ApiOperation({ summary: 'Сети, их условия доставки и статус адаптеров' })
  list() {
    return this.retailers.list();
  }

  @Post('sync')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Синхронизация каталога сети (503, если адаптер не настроен)' })
  sync(@Body(new ZodValidationPipe(retailerSyncSchema)) input: RetailerSyncInput) {
    return this.retailers.sync(input);
  }

  @Get('sync-runs')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'История попыток синхронизации (включая честные отказы)' })
  runs(@Query('retailerCode') retailerCode?: string) {
    return this.retailers.syncRuns(retailerCode);
  }
}
