import { Inject, Injectable } from '@nestjs/common';

import { PRISMA_TOKEN } from '../../common/db/prisma.service.js';
import type { PrismaService } from '../../common/db/prisma.service.js';
import { notFound } from '../../common/errors/app-error.js';

export const NOTIFICATION_SERVICE_TOKEN = 'NOTIFICATION_SERVICE';

export interface NotificationView {
  id: string;
  kind: string;
  titleRu: string;
  bodyRu: string;
  readAt: string | null;
  createdAt: string | null;
}

@Injectable()
export class NotificationsService {
  constructor(@Inject(PRISMA_TOKEN) private readonly db: PrismaService) {}

  async list(userId: string, unreadOnly = false): Promise<{ items: NotificationView[]; unread: number }> {
    const where = unreadOnly ? { userId, readAt: null } : { userId };
    const [rows, unread] = await Promise.all([
      this.db.notification.findMany({ where, orderBy: { createdAt: 'desc' }, take: 50 }),
      this.db.notification.count({ where: { userId, readAt: null } }),
    ]);
    return {
      items: rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        titleRu: row.titleRu,
        bodyRu: row.bodyRu,
        readAt: row.readAt ? row.readAt.toISOString() : null,
        createdAt: row.createdAt ? row.createdAt.toISOString() : null,
      })),
      unread,
    };
  }

  async notify(input: { userId: string; kind: 'INFO' | 'WARNING' | 'ERROR' | 'SUCCESS'; titleRu: string; bodyRu: string }): Promise<NotificationView> {
    const row = await this.db.notification.create({ data: input, select: { id: true, kind: true, titleRu: true, bodyRu: true, readAt: true, createdAt: true } });
    return {
      id: row.id,
      kind: row.kind,
      titleRu: row.titleRu,
      bodyRu: row.bodyRu,
      readAt: row.readAt ? row.readAt.toISOString() : null,
      createdAt: row.createdAt ? row.createdAt.toISOString() : null,
    };
  }

  async markRead(userId: string, id: string): Promise<{ read: true }> {
    const row = await this.db.notification.findUnique({ where: { id } });
    if (!row || row.userId !== userId) throw notFound('Уведомление не найдено');
    await this.db.notification.update({ where: { id }, data: { readAt: row.readAt ?? new Date() } });
    return { read: true };
  }

  async markAllRead(userId: string): Promise<{ updated: number }> {
    const result = await this.db.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
    return { updated: result.count };
  }
}
