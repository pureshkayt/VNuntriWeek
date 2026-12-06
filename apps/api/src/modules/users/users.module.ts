import { Module } from '@nestjs/common';

import { NutritionModule } from '../nutrition/nutrition.module.js';
import { USER_CONTEXT_SERVICE_TOKEN, UserContextService } from './user-context.service.js';
import { USERS_SERVICE_TOKEN, UsersService } from './users.service.js';
import { UsersController } from './users.controller.js';

@Module({
  imports: [NutritionModule],
  controllers: [UsersController],
  providers: [
    UsersService,
    UserContextService,
    { provide: USERS_SERVICE_TOKEN, useExisting: UsersService },
    { provide: USER_CONTEXT_SERVICE_TOKEN, useExisting: UserContextService },
  ],
  exports: [UsersService, USERS_SERVICE_TOKEN, UserContextService, USER_CONTEXT_SERVICE_TOKEN],
})
export class UsersModule {}
