import type { AuditEntry } from './audit.service.js';

/**
 * Порт журнала критических операций.
 *
 * Сервисы зависят от интерфейса, а не от класса AuditService: реализация
 * (AuditService поверх Prisma) подменяется в unit-тестах фикстурой без насилия
 * над типами класса. Токен инъекции AUDIT_SERVICE_TOKEN не меняется.
 */
export interface AuditPort {
  /** Запись одной операции. Реализация обязана глотать собственные ошибки записи. */
  record(entry: AuditEntry): Promise<void>;
}
