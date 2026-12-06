import { Global, Module } from '@nestjs/common';

import { CONFIG_TOKEN, createConfigService } from './config.service.js';

/** Глобальный модуль конфигурации: единый типизированный источник AppConfig. */
@Global()
@Module({
  providers: [{ provide: CONFIG_TOKEN, useFactory: createConfigService }],
  exports: [CONFIG_TOKEN],
})
export class ConfigModule {}
