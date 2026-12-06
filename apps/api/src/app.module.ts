import { Module } from '@nestjs/common';
import type { MiddlewareConsumer, NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';

import { AuditModule } from './common/audit/audit.module.js';
import { CsrfGuard } from './common/auth/csrf.guard.js';
import { RateLimitGuard } from './common/auth/rate-limit.guard.js';
import { RolesGuard } from './common/auth/roles.guard.js';
import { SessionGuard } from './common/auth/session.guard.js';
import { SessionModule } from './common/auth/session.module.js';
import { ConfigModule } from './common/config/config.module.js';
import { PrismaModule } from './common/db/prisma.module.js';
import { ApiExceptionFilter } from './common/http/api-exception.filter.js';
import { RequestIdMiddleware } from './common/http/request-id.middleware.js';
import { SecurityModule } from './common/security/security.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { AdminModule } from './modules/admin/admin.module.js';
import { BasketModule } from './modules/basket/basket.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { NutritionModule } from './modules/nutrition/nutrition.module.js';
import { PlanningModule } from './modules/planning/planning.module.js';
import { ReferenceModule } from './modules/reference/reference.module.js';
import { RecipesModule } from './modules/recipes/recipes.module.js';
import { RetailersModule } from './modules/retailers/retailers.module.js';
import { ShoppingModule } from './modules/shopping/shopping.module.js';
import { TelegramModule } from './modules/telegram/telegram.module.js';
import { UsersModule } from './modules/users/users.module.js';

/**
 * Порядок глобальных guard'ов важен:
 * 1) RateLimitGuard — самая дешёвая проверка, отбивает flood до обращения к БД.
 * 2) SessionGuard — определяет пользователя (или пустит публичный маршрут).
 * 3) CsrfGuard — только для небезопасных методов при наличии сессии.
 * 4) RolesGuard — права администратора там, где они заявлены.
 */
@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    SecurityModule,
    SessionModule,
    AuditModule,
    AuthModule,
    HealthModule,
    NutritionModule,
    ReferenceModule,
    UsersModule,
    CatalogModule,
    RecipesModule,
    PlanningModule,
    BasketModule,
    ShoppingModule,
    RetailersModule,
    NotificationsModule,
    TelegramModule,
    AdminModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_GUARD, useClass: SessionGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}

