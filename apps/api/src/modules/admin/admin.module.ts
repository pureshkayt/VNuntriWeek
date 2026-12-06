import { Module } from '@nestjs/common';

import { AdminController } from './admin.controller.js';
import { ADMIN_SERVICE_TOKEN, AdminService } from './admin.service.js';

@Module({
  controllers: [AdminController],
  providers: [AdminService, { provide: ADMIN_SERVICE_TOKEN, useExisting: AdminService }],
  exports: [AdminService, ADMIN_SERVICE_TOKEN],
})
export class AdminModule {}
