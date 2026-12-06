import { Inject, Injectable, Logger } from '@nestjs/common';

import { Prisma } from '../../generated/prisma/client.js';

import { PRISMA_TOKEN } from '../db/prisma.service.js';
import type { PrismaService } from '../db/prisma.service.js';
import type { AuditPort } from './audit.port.js';

export const AUDIT_SERVICE_TOKEN = 'AUDIT_SERVICE';

export interface AuditEntry {
  actorUserId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  meta?: Record<string, unknown>;
  ipHash?: string | null;
}

/**
 * Журнал критических операций (вход, изменение профиля, удаление данных, импорт каталога).
 * Ошибка записи в журнал не должна ронять бизнес-операцию — она логируется.
 */
@Injectable()
export class AuditService implements AuditPort {
  private readonly logger = new Logger(AuditService.name);

  constructor(@Inject(PRISMA_TOKEN) private readonly db: PrismaService) {}

  async record(entry: AuditEntry): Promise<void> {
    try {
      await this.db.auditLog.create({
        data: {
          actorUserId: entry.actorUserId ?? null,
          action: entry.action,
          entity: entry.entity,
          entityId: entry.entityId ?? null,
          meta: (entry.meta ?? {}) as Prisma.InputJsonObject,
          ipHash: entry.ipHash ?? null,
        },
      });
    } catch (error) {
      this.logger.error(
        `Не удалось записать аудит ${entry.action}/${entry.entity}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /** Выборка для администраторов: только метаданные операций, без персональных полей. */
  async list(filters: { entity?: string; entityId?: string; actorUserId?: string; limit?: number }) {
    const limit = Math.min(filters.limit ?? 50, 200);
    const rows = await this.db.auditLog.findMany({
      where: {
        ...(filters.entity ? { entity: filters.entity } : {}),
        ...(filters.entityId ? { entityId: filters.entityId } : {}),
        ...(filters.actorUserId ? { actorUserId: filters.actorUserId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return rows.map((row) => ({
      id: row.id,
      actorUserId: row.actorUserId,
      action: row.action,
      entity: row.entity,
      entityId: row.entityId,
      meta: row.meta,
      createdAt: row.createdAt,
    }));
  }
}
