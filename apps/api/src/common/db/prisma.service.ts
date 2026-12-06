import { Inject, Injectable } from '@nestjs/common';
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';

import { CONFIG_TOKEN, type ConfigService } from '../config/config.service.js';
import { PrismaClient } from '../../generated/prisma/client.js';

export const PRISMA_TOKEN = 'PRISMA';

/**
 * PrismaClient (Prisma 7, ESM-генерация) с драйвером pg.
 * URL берётся из типизированного окружения; протестировать доступность БД можно через probe().
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor(@Inject(CONFIG_TOKEN) config: ConfigService) {
    super({
      adapter: new PrismaPg({
        connectionString: config.env.DATABASE_URL,
        max: config.env.DATABASE_CONNECTION_LIMIT,
        ssl: config.env.DATABASE_SSL,
      }),
      log:
        config.env.LOG_LEVEL === 'debug'
          ? [{ emit: 'stdout', level: 'query' }, { emit: 'stdout', level: 'warn' }, { emit: 'stdout', level: 'error' }]
          : [{ emit: 'stdout', level: 'warn' }, { emit: 'stdout', level: 'error' }],
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  /** Проверка живости БД для /health/ready. */
  async probe(): Promise<boolean> {
    try {
      await this.$queryRaw`select 1 as ok`;
      return true;
    } catch {
      return false;
    }
  }
}
