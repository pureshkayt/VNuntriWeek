import 'reflect-metadata';

import { INestApplication, Logger as NestLogger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';

import { CONFIG_TOKEN, ConfigService } from '../../../src/common/config/config.service.js';
import { parseEnv, type AppConfig } from '../../../src/common/config/env.js';
import { PRISMA_TOKEN, PrismaService } from '../../../src/common/db/prisma.service.js';
import { AppModule } from '../../../src/app.module.js';
import { SESSION } from '@nutriweek/shared';

import { truncateTestDatabase } from './db-admin.js';
import { testEnvRecord } from './test-env.js';

/** Префикс API такой же, как в main.ts: все URL тестов идут через него. */
export const API_PREFIX = '/api/v1';

export const api = (path: string): string => `${API_PREFIX}${path}`;

export interface AuthUserView {
  id: string;
  email: string;
  displayName: string;
  role: string;
  timezone?: string;
  locale?: string;
  consentVersion?: string | null;
  createdAt?: string;
}

export interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
    requestId?: string;
  };
}

export interface TestApp {
  app: INestApplication;
  env: AppConfig;
  config: ConfigService;
  /** Подключённый PrismaClient приложения — для fixture-данных и проверок в БД. */
  prisma: PrismaService;
  /** supertest без сохранения cookies (проверки «без авторизации»). */
  http(): request.SuperTest<request.Test>;
  /** supertest-agent, который сохраняет cookies между запросами. */
  agent(): request.Agent;
  /** Полный сброс тестовой БД (TRUNCATE ... CASCADE). */
  cleanup(): Promise<void>;
  close(): Promise<void>;
}

/**
 * Собирает реальное приложение AppModule, но с переопределённым ConfigService:
 * тестовое окружение задаётся явно (helpers/test-env.ts) и не зависит от .env разработчика.
 */
export async function createTestApp(overrides: Record<string, string> = {}): Promise<TestApp> {
  const env = parseEnv(testEnvRecord(overrides) as NodeJS.ProcessEnv);
  const config = new ConfigService(env);

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(CONFIG_TOKEN)
    .useValue(config)
    .compile();

  const app = moduleRef.createNestApplication();
  // Повторяем существенные части main.ts: глобальный префикс и разбор cookies.
  // cookieParser() в main.ts вызывается явно и в AppModule отсутствует — без него
  // SessionGuard/CsrfGuard не увидят nw_session и nw_csrf. Добавляем его здесь, а не в main.ts.
  app.setGlobalPrefix(API_PREFIX);
  app.use(cookieParser());
  // Прикладные логи (request-id на каждый запрос) в интеграционных тестах только мешают.
  NestLogger.overrideLogger(['error']);
  await app.init();

  const server = app.getHttpServer() as Parameters<typeof request>[0];

  return {
    app,
    env,
    config,
    prisma: app.get<PrismaService>(PRISMA_TOKEN),
    http: () => request(server),
    agent: () => request.agent(server),
    cleanup: () => truncateTestDatabase(),
    close: async () => {
      await app.close();
    },
  };
}

/** Сессия supertest + cookies, полученные от сервера (нужны, чтобы подставить CSRF-заголовок). */
export interface TestSession {
  agent: request.Agent;
  cookies: Record<string, string>;
  user: AuthUserView | null;
}

function absorbCookies(session: TestSession, response: request.Response): void {
  const raw = response.headers['set-cookie'] as unknown as string[] | string | undefined;
  const lines = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/\r?\n/) : [];
  for (const line of lines) {
    const pair = String(line).split(';')[0];
    const index = pair.indexOf('=');
    if (index <= 0) continue;
    const name = pair.slice(0, index).trim();
    const value = pair.slice(index + 1).trim();
    if (value.length === 0) delete session.cookies[name];
    else session.cookies[name] = value;
  }
}

export function newSession(app: TestApp): TestSession {
  return { agent: app.agent(), cookies: {}, user: null };
}

/** CSRF-токен из cookie nw_csrf (тот же источник, что сверяет CsrfGuard). */
export function csrfFromCookies(session: TestSession): string {
  const token = session.cookies[SESSION.csrfCookieName];
  if (!token) {
    throw new Error(`В cookies нет ${SESSION.csrfCookieName}: сначала GET ${api('/auth/csrf')}`);
  }
  return token;
}

/** GET /auth/csrf: сервер выдаёт cookie nw_csrf и токен в теле. */
export async function loadCsrf(app: TestApp, session: TestSession): Promise<string> {
  const response = await session.agent.get(api('/auth/csrf')).expect(200);
  absorbCookies(session, response);
  const fromBody = (response.body as { csrfToken?: string }).csrfToken ?? '';
  const fromCookie = session.cookies[SESSION.csrfCookieName];
  if (!fromCookie) {
    throw new Error(`GET ${api('/auth/csrf')} не установил cookie ${SESSION.csrfCookieName}`);
  }
  if (fromBody !== fromCookie) {
    throw new Error(`CSRF-токен в теле (${fromBody}) не совпадает с cookie ${SESSION.csrfCookieName} (${fromCookie})`);
  }
  return fromCookie;
}

export interface RegisterInput {
  email: string;
  password: string;
  displayName: string;
}

/** POST /auth/register. Тело соответствует registerSchema (consentAccepted обязателен). Статус проверяет тест. */
export async function registerUser(
  app: TestApp,
  input: RegisterInput,
  session: TestSession = newSession(app),
): Promise<{ session: TestSession; status: number; body: { user?: AuthUserView } & ApiErrorBody }> {
  const response = await session.agent
    .post(api('/auth/register'))
    .send({ email: input.email, password: input.password, displayName: input.displayName, consentAccepted: true });
  absorbCookies(session, response);
  session.user = (response.body as { user?: AuthUserView }).user ?? null;
  return { session, status: response.status, body: response.body as { user?: AuthUserView } & ApiErrorBody };
}

export interface LoginInput {
  email: string;
  password: string;
}

/** POST /auth/login. */
export async function login(
  app: TestApp,
  input: LoginInput,
  session: TestSession = newSession(app),
): Promise<{ session: TestSession; status: number; body: { user?: AuthUserView } & ApiErrorBody }> {
  const response = await session.agent.post(api('/auth/login')).send({ email: input.email, password: input.password });
  absorbCookies(session, response);
  if (response.status === 200) session.user = (response.body as { user?: AuthUserView }).user ?? null;
  return { session, status: response.status, body: response.body as { user?: AuthUserView } & ApiErrorBody };
}

/**
 * Регистрирует пользователя и сразу получает CSRF-токен: готовая «залогиненная» сессия
 * для POST/PATCH/PUT/DELETE-запросов.
 */
export async function authed(app: TestApp, input: RegisterInput): Promise<TestSession> {
  const { session, status, body } = await registerUser(app, input);
  if (status !== 201) {
    throw new Error(`authed(): регистрация ${input.email} завершилась со статусом ${status}: ${JSON.stringify(body)}`);
  }
  await loadCsrf(app, session);
  return session;
}

/** Авторизованный POST/PATCH/PUT с обязательным CSRF-заголовком. */
export function postAuthed(
  app: TestApp,
  session: TestSession,
  path: string,
): request.Request {
  return session.agent.post(api(path)).set('x-csrf-token', csrfFromCookies(session));
}

export function putAuthed(
  app: TestApp,
  session: TestSession,
  path: string,
): request.Request {
  return session.agent.put(api(path)).set('x-csrf-token', csrfFromCookies(session));
}

export function patchAuthed(
  app: TestApp,
  session: TestSession,
  path: string,
): request.Request {
  return session.agent.patch(api(path)).set('x-csrf-token', csrfFromCookies(session));
}

export function deleteAuthed(
  app: TestApp,
  session: TestSession,
  path: string,
): request.Request {
  return session.agent.delete(api(path)).set('x-csrf-token', csrfFromCookies(session));
}

export function getAuthed(app: TestApp, session: TestSession, path: string): request.Request {
  return session.agent.get(api(path));
}

/** Уникальный email для теста: тесты не должны мешать друг другу данными. */
export function testEmail(prefix: string): string {
  const unique = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}-${unique}@integration.nutriweek.test`;
}
