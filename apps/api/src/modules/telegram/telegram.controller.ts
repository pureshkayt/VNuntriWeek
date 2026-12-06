import { Body, Controller, Delete, Get, Headers, Inject, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import { CurrentUser, Public } from '../../common/auth/types.js';
import type { AuthUser } from '../../common/auth/types.js';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { TELEGRAM_SERVICE_TOKEN, TelegramService } from './telegram.service.js';

const linkBodySchema = z.object({
  telegramUserId: z.string().regex(/^\d{1,20}$/, 'telegramUserId должен быть числом'),
  code: z.string().min(16).max(512),
  botUsername: z.string().min(3).max(64).optional(),
});

type LinkBody = z.infer<typeof linkBodySchema>;

@ApiTags('telegram')
@Controller('telegram')
export class TelegramController {
  constructor(@Inject(TELEGRAM_SERVICE_TOKEN) private readonly telegram: TelegramService) {}

  @Post('link-code')
  @ApiOperation({ summary: 'Получить одноразовый код привязки Telegram' })
  linkCode(@CurrentUser() user: AuthUser) {
    return this.telegram.createLinkCode(user.id);
  }

  @Get('status')
  @ApiOperation({ summary: 'Статус привязки Telegram' })
  status(@CurrentUser() user: AuthUser) {
    return this.telegram.status(user.id);
  }

  @Delete('link')
  @ApiOperation({ summary: 'Отменить привязку Telegram' })
  unlink(@CurrentUser() user: AuthUser) {
    return this.telegram.unlink(user.id);
  }

  @Public()
  @Post('internal/link')
  @ApiOperation({ summary: 'Привязка Telegram от бота (защита: x-internal-token)' })
  link(
    @Body(new ZodValidationPipe(linkBodySchema)) body: LinkBody,
    @Headers('x-internal-token') internalToken?: string,
  ) {
    return this.telegram.link(body, internalToken);
  }

  @Public()
  @Get('internal/by-telegram/:telegramUserId')
  @ApiOperation({ summary: 'Найти пользователя по Telegram (защита: x-internal-token)' })
  byTelegram(
    @Param('telegramUserId') telegramUserId: string,
    @Headers('x-internal-token') internalToken?: string,
  ) {
    return this.telegram.lookupByTelegram(telegramUserId, internalToken);
  }
}
