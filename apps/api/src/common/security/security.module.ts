import { Global, Module } from '@nestjs/common';

import { PasswordService, PASSWORD_SERVICE_TOKEN } from './password.service.js';

@Global()
@Module({
  providers: [PasswordService, { provide: PASSWORD_SERVICE_TOKEN, useExisting: PasswordService }],
  exports: [PasswordService, PASSWORD_SERVICE_TOKEN],
})
export class SecurityModule {}
