import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { PRISMA_TOKEN } from '../../common/db/prisma.service.js';
import type { PrismaService } from '../../common/db/prisma.service.js';
import { CONFIG_TOKEN, type ConfigService } from '../../common/config/config.service.js';
import { Public } from '../../common/auth/types.js';

interface HealthResponse {
  status: 'ok';
  service: string;
  environment: string;
  uptimeSeconds: number;
  timestamp: string;
}

interface ReadinessResponse {
  status: 'ok' | 'degraded';
  database: boolean;
  demoCatalogAllowed: boolean;
  retailerSyncEnabled: boolean;
  timestamp: string;
}

@ApiTags('health')
@Controller('health')
export class HealthController {
  private readonly startedAt = Date.now();

  constructor(
    @Inject(PRISMA_TOKEN) private readonly db: PrismaService,
    @Inject(CONFIG_TOKEN) private readonly config: ConfigService,
  ) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Жив ли процесс API' })
  health(): HealthResponse {
    return {
      status: 'ok',
      service: this.config.env.APP_NAME,
      environment: this.config.env.NODE_ENV,
      uptimeSeconds: Math.round((Date.now() - this.startedAt) / 1000),
      timestamp: new Date().toISOString(),
    };
  }

  @Public()
  @Get('ready')
  @ApiOperation({ summary: 'Готовность: проверка подключения к PostgreSQL и режим интеграций' })
  async ready(): Promise<ReadinessResponse> {
    const database = await this.db.probe();
    const body: ReadinessResponse = {
      status: database ? 'ok' : 'degraded',
      database,
      demoCatalogAllowed: this.config.env.ALLOW_DEMO_CATALOG,
      retailerSyncEnabled: this.config.env.RETAILER_SYNC_ENABLED,
      timestamp: new Date().toISOString(),
    };
    if (!database) throw new ServiceUnavailableException(body);
    return body;
  }
}
