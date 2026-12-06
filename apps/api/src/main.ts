import 'dotenv/config';
import 'reflect-metadata';

import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';

import { AppModule } from './app.module.js';
import { ConfigurationError, corsOriginsOf, loadConfig } from './common/config/env.js';

const logger = new Logger('Bootstrap');

async function bootstrap(): Promise<void> {
  // Окружение проверяется до создания приложения: нехватка SECRET или DATABASE_URL
  // должна останавливать старт, а не приводить к неявно сломанным маршрутам.
  const env = loadConfig();

  const app = await NestFactory.create(AppModule, {
    logger: env.LOG_LEVEL === 'debug' ? ['error', 'warn', 'log', 'debug', 'verbose'] : ['error', 'warn', 'log'],
  });

  app.setGlobalPrefix('api/v1');
  app.use(cookieParser());
  app.use(
    helmet({
      // Swagger UI и SPA-клиент грузятся с того же origins; строгая CSP включается на этапе деплоя.
      contentSecurityPolicy: false,
      referrerPolicy: { policy: 'no-referrer' },
    }),
  );

  if (env.TRUST_PROXY) {
    app.getHttpAdapter().getInstance().set('trust proxy', 1);
  }

  app.enableCors({
    origin: corsOriginsOf(env),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['content-type', 'x-csrf-token', env.REQUEST_ID_HEADER],
    exposedHeaders: [env.REQUEST_ID_HEADER],
  });

  app.enableShutdownHooks();

  const swagger = new DocumentBuilder()
    .setTitle(env.APP_NAME)
    .setDescription(
      'NutriWeek API: безопасные нормы питания, планирование меню и оптимизация корзины по ценам сетей. ' +
        'Цены в ответах — целые рубли в копейках. Доступ к реальным сетям требует ключей (см. INTEGRATIONS.md).',
    )
    .setVersion('1.0.0')
    .addTag('auth', 'Регистрация, вход, сессии, смена пароля')
    .addTag('health', 'Живость и готовность сервиса')
    .build();
  const document = SwaggerModule.createDocument(app, swagger);
  SwaggerModule.setup('docs', app, document, );

  const port = env.API_PORT;
  const host = env.API_HOST;
  await app.listen(port, host);

  logger.log(`API слушает http://${host}:${port}/api/v1 (Swagger: http://${host}:${port}/docs)`);
  logger.log(`Режим: ${env.NODE_ENV}, демо-каталог: ${env.ALLOW_DEMO_CATALOG ? 'разрешён' : 'запрещён'}`);
  if (!env.RETAILER_SYNC_ENABLED) {
    logger.warn('RETAILER_SYNC_ENABLED=false: живые цены сетей не запрашиваются, используются импортированные данные');
  }
}

bootstrap().catch((error: unknown) => {
  if (error instanceof ConfigurationError) {
    logger.error(error.message);
    logger.error('Скопируйте .env.example в .env и заполните значения. Приложение не запущено.');
  } else {
    logger.error(error instanceof Error ? `${error.name}: ${error.message}` : String(error));
  }
  process.exitCode = 1;
});
