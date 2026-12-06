import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { adminUserQuerySchema, idSchema, type AdminUserQueryInput } from '@nutriweek/shared';

import { Roles } from '../../common/auth/types.js';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { ADMIN_SERVICE_TOKEN, AdminService } from './admin.service.js';

@ApiTags('admin')
@Controller('admin')
@Roles('ADMIN')
export class AdminController {
  constructor(@Inject(ADMIN_SERVICE_TOKEN) private readonly admin: AdminService) {}

  @Get('stats')
  @ApiOperation({ summary: 'Сводка: пользователи, рационы, корзины, доля демо-каталога' })
  stats() {
    return this.admin.stats();
  }

  @Get('users')
  @ApiOperation({ summary: 'Поиск и постраничный список пользователей' })
  users(@Query(new ZodValidationPipe(adminUserQuerySchema)) query: AdminUserQueryInput) {
    return this.admin.users(query);
  }

  @Get('users/:userId')
  @ApiOperation({ summary: 'Срез пользователя (без хеша пароля)' })
  user(@Param('userId', new ZodValidationPipe(idSchema)) userId: string) {
    return this.admin.user(userId);
  }

  @Get('jobs')
  @ApiOperation({ summary: 'Фоновые задачи (50 последних)' })
  jobs() {
    return this.admin.jobs();
  }

  @Get('audit')
  @ApiOperation({ summary: 'Журнал действий (50 последних записей)' })
  audit() {
    return this.admin.audit();
  }
}
