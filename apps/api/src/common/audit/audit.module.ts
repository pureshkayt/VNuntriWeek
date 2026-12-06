import { Global, Module } from '@nestjs/common';

import { AuditService, AUDIT_SERVICE_TOKEN } from './audit.service.js';

@Global()
@Module({
  providers: [AuditService, { provide: AUDIT_SERVICE_TOKEN, useExisting: AuditService }],
  exports: [AuditService, AUDIT_SERVICE_TOKEN],
})
export class AuditModule {}
