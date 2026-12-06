import { Module } from '@nestjs/common';

import { ReferenceService, REFERENCE_SERVICE_TOKEN } from './reference.service.js';
import { ReferenceController } from './reference.controller.js';

@Module({
  controllers: [ReferenceController],
  providers: [ReferenceService, { provide: REFERENCE_SERVICE_TOKEN, useExisting: ReferenceService }],
  exports: [ReferenceService, REFERENCE_SERVICE_TOKEN],
})
export class ReferenceModule {}
