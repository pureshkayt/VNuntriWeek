import { Inject, Injectable } from '@nestjs/common';
import type { AdminUserQueryInput } from '@nutriweek/shared';

import { PRISMA_TOKEN } from '../../common/db/prisma.service.js';
import type { PrismaService } from '../../common/db/prisma.service.js';
import { notFound } from '../../common/errors/app-error.js';

export const ADMIN_SERVICE_TOKEN = 'ADMIN_SERVICE';

@Injectable()
export class AdminService {
  constructor(@Inject(PRISMA_TOKEN) private readonly db: PrismaService) {}

  async stats() {
    const [users, activePlans, baskets, products, demoProducts, syncRuns, jobsFailed] = await Promise.all([
      this.db.user.count({ where: { deletedAt: null } }),
      this.db.mealPlan.count({ where: { status: 'ACTIVE' } }),
      this.db.shoppingBasket.count(),
      this.db.retailerProduct.count({ where: { isActive: true } }),
      this.db.retailerProduct.count({ where: { isActive: true, sourceType: 'DEMO' } }),
      this.db.catalogSyncRun.count({ where: { status: 'FAILED' } }),
      this.db.backgroundJob.count({ where: { status: 'FAILED' } }),
    ]);
    return {
      users,
      activePlans,
      baskets,
      activeProducts: products,
      demoProducts,
      realProducts: products - demoProducts,
      failedSyncRuns: syncRuns,
      failedJobs: jobsFailed,
    };
  }

  async users(input: AdminUserQueryInput) {
    const search = input.q?.trim();
    const where = search
      ? {
          deletedAt: null,
          OR: [{ emailNormalized: { contains: search.toLowerCase() } }, { displayName: { contains: search, mode: 'insensitive' as const } }],
        }
      : { deletedAt: null };

    const [rows, total] = await Promise.all([
      this.db.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (input.page - 1) * input.pageSize,
        take: input.pageSize,
        select: {
          id: true,
          email: true,
          displayName: true,
          role: true,
          status: true,
          timezone: true,
          createdAt: true,
          consentVersion: true,
          _count: { select: { mealPlans: true, baskets: true, pantry: true } },
        },
      }),
      this.db.user.count({ where }),
    ]);

    return {
      page: input.page,
      pageSize: input.pageSize,
      total,
      items: rows.map((row) => ({
        id: row.id,
        email: row.email,
        displayName: row.displayName,
        role: row.role,
        status: row.status,
        timezone: row.timezone,
        createdAt: row.createdAt.toISOString(),
        consentVersion: row.consentVersion,
        plansCount: row._count.mealPlans,
        basketsCount: row._count.baskets,
        pantryCount: row._count.pantry,
      })),
    };
  }

  async user(userId: string) {
    const row = await this.db.user.findUnique({
      where: { id: userId },
      include: {
        profile: true,
        preferences: true,
        allergens: { include: { allergen: { select: { code: true, nameRu: true } } } },
        restrictions: { include: { restriction: { select: { code: true, nameRu: true } } } },
        telegram: { select: { telegramUserId: true, botUsername: true, linkedAt: true } },
        _count: { select: { mealPlans: true, baskets: true, shoppingLists: true, pantry: true, sessions: true } },
      },
    });
    if (!row) throw notFound('Пользователь не найден');

    return {
      id: row.id,
      email: row.email,
      displayName: row.displayName,
      role: row.role,
      status: row.status,
      timezone: row.timezone,
      createdAt: row.createdAt.toISOString(),
      hasProfile: Boolean(row.profile),
      hasPreferences: Boolean(row.preferences),
      weeklyBudgetKopecks: row.preferences?.weeklyBudgetKopecks ?? null,
      householdSize: row.preferences?.householdSize ?? null,
      allergens: row.allergens.map((item) => ({ code: item.allergen.code, nameRu: item.allergen.nameRu, severity: item.severity })),
      restrictions: row.restrictions.map((item) => ({ code: item.restriction.code, nameRu: item.restriction.nameRu })),
      telegram: row.telegram
        ? { telegramUserId: row.telegram.telegramUserId.toString(), botUsername: row.telegram.botUsername, linkedAt: row.telegram.linkedAt.toISOString() }
        : null,
      counts: {
        plans: row._count.mealPlans,
        baskets: row._count.baskets,
        shoppingLists: row._count.shoppingLists,
        pantry: row._count.pantry,
        sessions: row._count.sessions,
      },
    };
  }

  async jobs() {
    const rows = await this.db.backgroundJob.findMany({ orderBy: { createdAt: 'desc' }, take: 50 });
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      status: row.status,
      attempts: row.attempts,
      maxAttempts: row.maxAttempts,
      runAt: row.runAt.toISOString(),
      errorText: row.errorText,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async audit() {
    const rows = await this.db.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { actor: { select: { email: true } } },
    });
    return rows.map((row) => ({
      id: row.id,
      action: row.action,
      entity: row.entity,
      entityId: row.entityId,
      actorEmail: row.actor?.email ?? null,
      createdAt: row.createdAt.toISOString(),
    }));
  }
}
