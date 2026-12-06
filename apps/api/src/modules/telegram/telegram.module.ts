import { Module } from '@nestjs/common';

import { TelegramController } from './telegram.controller.js';
import { TELEGRAM_SERVICE_TOKEN, TelegramService } from './telegram.service.js';

@Module({
  controllers: [TelegramController],
  providers: [TelegramService, { provide: TELEGRAM_SERVICE_TOKEN, useExisting: TelegramService }],
  exports: [TelegramService, TELEGRAM_SERVICE_TOKEN],
})
export class TelegramModule {}
