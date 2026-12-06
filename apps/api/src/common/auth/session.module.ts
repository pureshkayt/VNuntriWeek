import { Global, Module } from '@nestjs/common';

import { SESSION_SERVICE_TOKEN, SessionService } from './session.service.js';

/**
 * Сессии нужны не только модулю auth: глобальный SessionGuard читает их на каждом
 * авторизованном запросе. Модуль сделан глобальным, чтобы guard'ы AppModule
 * получали SessionService без циклических импортов.
 */
@Global()
@Module({
  providers: [SessionService, { provide: SESSION_SERVICE_TOKEN, useExisting: SessionService }],
  exports: [SessionService, SESSION_SERVICE_TOKEN],
})
export class SessionModule {}
