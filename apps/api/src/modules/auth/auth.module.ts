import { Module } from '@nestjs/common';

import { SessionModule } from '../../common/auth/session.module.js';
import { AuthController } from './auth.controller.js';
import { AUTH_SERVICE_TOKEN, AuthService } from './auth.service.js';

@Module({
  imports: [SessionModule],
  controllers: [AuthController],
  providers: [AuthService, { provide: AUTH_SERVICE_TOKEN, useExisting: AuthService }],
  exports: [AuthService, AUTH_SERVICE_TOKEN],
})
export class AuthModule {}
