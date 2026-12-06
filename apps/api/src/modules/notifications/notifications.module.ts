import { Module } from '@nestjs/common';

import { NotificationsController } from './notifications.controller.js';
import { NOTIFICATION_SERVICE_TOKEN, NotificationsService } from './notifications.service.js';

@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, { provide: NOTIFICATION_SERVICE_TOKEN, useExisting: NotificationsService }],
  exports: [NotificationsService, NOTIFICATION_SERVICE_TOKEN],
})
export class NotificationsModule {}
