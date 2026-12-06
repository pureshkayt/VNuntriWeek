import { Controller, Get, Inject, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { idSchema } from '@nutriweek/shared';

import { CurrentUser } from '../../common/auth/types.js';
import type { AuthUser } from '../../common/auth/types.js';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { NOTIFICATION_SERVICE_TOKEN, NotificationsService, type NotificationView } from './notifications.service.js';

@ApiTags('notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(@Inject(NOTIFICATION_SERVICE_TOKEN) private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'Уведомления пользователя' })
  list(
    @CurrentUser() user: AuthUser,
    @Query('unreadOnly') unreadOnly?: string,
  ): Promise<{ items: NotificationView[]; unread: number }> {
    return this.notifications.list(user.id, unreadOnly === 'true' || unreadOnly === '1');
  }

  @Post(':id/read')
  @ApiOperation({ summary: 'Отметить уведомление прочитанным' })
  read(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
  ) {
    return this.notifications.markRead(user.id, id);
  }

  @Post('read-all')
  @ApiOperation({ summary: 'Отметить все уведомления прочитанными' })
  readAll(@CurrentUser() user: AuthUser) {
    return this.notifications.markAllRead(user.id);
  }
}
