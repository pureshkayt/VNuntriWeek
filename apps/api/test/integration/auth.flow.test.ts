import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PRIVACY, SESSION } from '@nutriweek/shared';

import {
  api,
  authed,
  createTestApp,
  deleteAuthed,
  getAuthed,
  loadCsrf,
  login,
  newSession,
  postAuthed,
  registerUser,
  testEmail,
  type ApiErrorBody,
  type TestApp,
  type TestSession,
} from './helpers/test-app.js';

/**
 * Интеграционный тест сценария авторизации: реальный HTTP-стек Nest + реальный PostgreSQL.
 * Ни одного мока: проверка читается и из ответов API, и из таблиц БД.
 */
describe('auth flow (API + PostgreSQL)', () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    if (!app) return;
    await app.cleanup();
    await app.close();
  });

  it('GET /auth/csrf выдаёт токен и cookie nw_csrf', async () => {
    const response = await app.http().get(api('/auth/csrf')).expect(200);

    const body = response.body as { csrfToken: string };
    // randomToken(24) = 24 байта, в base64url это 32 символа.
    expect(body.csrfToken).toHaveLength(32);

    const setCookie = response.headers['set-cookie'] as unknown as string[];
    const csrfCookie = setCookie.find((line: string) => line.startsWith(`${SESSION.csrfCookieName}=`));
    expect(csrfCookie).toBeDefined();
    // nw_csrf читается браузером (не HttpOnly): токен нужен фронтенду для заголовка.
    expect(csrfCookie).not.toMatch(/httponly/i);
  });

  it('POST /auth/register создаёт пользователя, сессию и согласия (201)', async () => {
    const email = testEmail('register');
    const response = await app
      .http()
      .post(api('/auth/register'))
      .send({
        email: email.toUpperCase(), // email нормализуется к lower-case
        password: 'Str0ng-Password-2026',
        displayName: '  Анна Тест  ',
        consentAccepted: true,
      })
      .expect(201);

    const body = response.body as { user: { id: string; email: string; displayName: string; role: string; consentVersion: string } };
    expect(body.user.email).toBe(email);
    expect(body.user.displayName).toBe('Анна Тест');
    expect(body.user.role).toBe('USER');
    expect(body.user.consentVersion).toBe(PRIVACY.consentVersion);

    const setCookie = response.headers['set-cookie'] as unknown as string[];
    const sessionCookie = setCookie.find((line: string) => line.startsWith(`${SESSION.cookieName}=`));
    expect(sessionCookie).toBeDefined();
    expect(sessionCookie).toMatch(/httponly/i);
    expect(sessionCookie).toMatch(/samesite=lax/i);
    // В тестовом окружении COOKIE_SECURE=false, поэтому cookie отдаётся по http без флага Secure.
    expect(sessionCookie).not.toMatch(/;\s*secure/i);

    const stored = await app.prisma.user.findUnique({
      where: { id: body.user.id },
      include: { consentRecords: true },
    });
    expect(stored?.emailNormalized).toBe(email);
    expect(stored?.consentRecords).toHaveLength(PRIVACY.purposes.length);
    expect(new Set(stored?.consentRecords.map((record) => record.purpose))).toEqual(new Set(PRIVACY.purposes));

    const audit = await app.prisma.auditLog.findFirst({ where: { action: 'auth.register', entityId: body.user.id } });
    expect(audit).not.toBeNull();

    // Пароль не хранится в открытом виде.
    expect(stored?.passwordHash).not.toContain('Str0ng-Password-2026');
    expect(stored?.passwordHash).toMatch(/^\$argon2(id|id2|if)/);
  });

  it('POST /auth/register с уже занятым email — 409 CONFLICT', async () => {
    const email = testEmail('duplicate');
    const first = await registerUser(app, { email, password: 'Str0ng-Password-2026', displayName: 'Дубликат' });
    expect(first.status).toBe(201);

    const second = await registerUser(app, { email, password: 'Another-Password-2026', displayName: 'Дубликат 2' });
    expect(second.status).toBe(409);
    expect(second.body.error?.code).toBe('CONFLICT');
    expect(second.body.error?.message).toContain('уже зарегистрирован');

    // Повторная попытка не создала вторую учётную запись.
    expect(await app.prisma.user.count({ where: { emailNormalized: email } })).toBe(1);
  });

  it('POST /auth/login: неверный пароль и неизвестный email дают одинаковый 401', async () => {
    const email = testEmail('login');
    await registerUser(app, { email, password: 'Str0ng-Password-2026', displayName: 'Вход' });

    const wrongPassword = await login(app, { email, password: 'Wrong-Password-2026' });
    expect(wrongPassword.status).toBe(401);
    expect(wrongPassword.body.error?.code).toBe('UNAUTHORIZED');

    const unknownEmail = await login(app, { email: testEmail('ghost'), password: 'Str0ng-Password-2026' });
    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body.error?.code).toBe('UNAUTHORIZED');
    // Ответ не сообщает, что именно не так — email не «прощупывается».
    expect(unknownEmail.body.error?.message).toBe(wrongPassword.body.error?.message);
  });

  it('POST без CSRF-заголовка при живой сессии — 403', async () => {
    const registered = await registerUser(app, {
      email: testEmail('csrf'),
      password: 'Str0ng-Password-2026',
      displayName: 'Без CSRF',
    });
    expect(registered.status).toBe(201);
    const session = registered.session;
    await loadCsrf(app, session);

    const response = await session.agent.post(api('/users/me/pantry')).send({ ingredientId: '00000000-0000-4000-8000-000000000001', quantityGrams: 100 });
    expect(response.status).toBe(403);
    expect((response.body as ApiErrorBody).error?.code).toBe('FORBIDDEN');
    expect((response.body as ApiErrorBody).error?.message).toContain('CSRF');

    // С тем же cookie, но с корректным заголовком — уже не 403.
    const ok = await postAuthed(app, session, '/users/me/pantry')
      .send({ ingredientId: 'not-a-uuid', quantityGrams: 100 });
    expect(ok.status).toBe(422);
    expect((ok.body as ApiErrorBody).error?.code).toBe('VALIDATION_ERROR');
  });

  it('GET /auth/session возвращает текущего пользователя по cookie', async () => {
    const email = testEmail('session');
    const { session } = await registerUser(app, { email, password: 'Str0ng-Password-2026', displayName: 'Сессия' });

    const response = await getAuthed(app, session, '/auth/session').expect(200);
    const body = response.body as { user: { id: string; email: string } };
    expect(body.user.email).toBe(email);

    const anonymous = await app.http().get(api('/auth/session')).expect(401);
    expect((anonymous.body as ApiErrorBody).error?.code).toBe('UNAUTHORIZED');
  });

  it('GET /auth/sessions помечает текущую сессию и позволяет отозвать чужую', async () => {
    const email = testEmail('sessions');
    const first = await authed(app, { email, password: 'Str0ng-Password-2026', displayName: 'Сессии' });

    const secondLogin = await login(app, { email, password: 'Str0ng-Password-2026' });
    expect(secondLogin.status).toBe(200);
    const second: TestSession = secondLogin.session;

    const listResponse = await getAuthed(app, first, '/auth/sessions').expect(200);
    const sessions = listResponse.body as { id: string; current: boolean; expiresAt: string }[];
    expect(Array.isArray(sessions)).toBe(true);
    expect(sessions.length).toBe(2);
    expect(sessions.filter((row) => row.current)).toHaveLength(1);
    expect(sessions.find((row) => row.current)?.id).not.toBeUndefined();

    const foreign = sessions.find((row) => !row.current);
    expect(foreign).toBeDefined();

    const revoked = await deleteAuthed(app, first, `/auth/sessions/${foreign!.id}`).expect(200);
    expect(revoked.body).toEqual({ revoked: true });

    // Отозванная сессия больше не работает.
    const afterRevoke = await getAuthed(app, second, '/auth/session');
    expect(afterRevoke.status).toBe(401);

    // Повторный отзыв той же сессии — 404.
    const again = await deleteAuthed(app, first, `/auth/sessions/${foreign!.id}`);
    expect(again.status).toBe(404);
    expect((again.body as ApiErrorBody).error?.code).toBe('NOT_FOUND');
  });

  it('POST /auth/password/change отзывает остальные сессии и старые пароли', async () => {
    const email = testEmail('password-change');
    const password = 'Str0ng-Password-2026';
    const primary = await authed(app, { email, password, displayName: 'Смена пароля' });

    const otherLogin = await login(app, { email, password });
    expect(otherLogin.status).toBe(200);

    const change = await postAuthed(app, primary, '/auth/password/change')
      .send({ currentPassword: password, newPassword: 'New-Str0ng-Password-2026' })
      .expect(200);
    expect((change.body as { revokedSessions: number }).revokedSessions).toBe(1);

    // Вторая сессия отозвана.
    const otherSession = await getAuthed(app, otherLogin.session, '/auth/session');
    expect(otherSession.status).toBe(401);

    // Текущая сессия сохранена.
    const currentSession = await getAuthed(app, primary, '/auth/session').expect(200);
    expect((currentSession.body as { user: { email: string } }).user.email).toBe(email);

    // Старый пароль больше не принимается, новый — принимается.
    const oldPasswordLogin = await login(app, { email, password });
    expect(oldPasswordLogin.status).toBe(401);
    const newPasswordLogin = await login(app, { email, password: 'New-Str0ng-Password-2026' });
    expect(newPasswordLogin.status).toBe(200);

    const hash = await app.prisma.user.findUnique({ where: { emailNormalized: email }, select: { passwordHash: true } });
    expect(hash?.passwordHash).toMatch(/^\$argon2/);
  });

  it('POST /auth/password/reset без SMTP — 404, отправка не имитируется', async () => {
    const email = testEmail('reset');
    await registerUser(app, { email, password: 'Str0ng-Password-2026', displayName: 'Сброс' });

    const response = await app
      .http()
      .post(api('/auth/password/reset'))
      .send({ email })
      .expect(404);

    const body = response.body as ApiErrorBody;
    expect(body.error?.code).toBe('NOT_FOUND');
    expect(body.error?.message).toContain('SMTP_HOST/MAIL_FROM');

    // Никаких «сгенерированных» токенов восстановления в БД не появляется.
    expect(await app.prisma.session.count({ where: { user: { emailNormalized: email }, revokedAt: null } })).toBe(1);
  });

  it('POST /auth/logout отзывает сессию и очищает cookies', async () => {
    const session = await authed(app, {
      email: testEmail('logout'),
      password: 'Str0ng-Password-2026',
      displayName: 'Выход',
    });

    const response = await postAuthed(app, session, '/auth/logout').expect(204);
    expect(response.text).toBe('');

    // Cookie сессии сброшен (Max-Age=0 / пустое значение), сессия в БД отозвана.
    const cleared = response.headers['set-cookie'] as unknown as string[];
    const sessionCookie = cleared.find((line: string) => line.startsWith(`${SESSION.cookieName}=`));
    expect(sessionCookie).toBeDefined();
    expect(String(sessionCookie).split(';')[0]).toBe(`${SESSION.cookieName}=`);

    const stored = await app.prisma.session.findMany({ where: { userId: session.user!.id } });
    expect(stored.every((row) => row.revokedAt !== null)).toBe(true);

    const after = await getAuthed(app, session, '/auth/session');
    expect(after.status).toBe(401);

    const audit = await app.prisma.auditLog.findFirst({ where: { action: 'auth.logout', actorUserId: session.user!.id } });
    expect(audit).not.toBeNull();
  });

  it('GET /auth/session без cookies — 401 UNAUTHORIZED', async () => {
    const anonymous = newSession(app);
    const response = await anonymous.agent.get(api('/auth/session'));
    expect(response.status).toBe(401);
    expect((response.body as ApiErrorBody).error?.code).toBe('UNAUTHORIZED');
  });

  it('неудачный вход не создаёт пользователя, сессию и «слепую» запись аудита', async () => {
    const email = testEmail('ghost2');
    const anonymousAuditsBefore = await app.prisma.auditLog.count({ where: { actorUserId: null } });

    const failed = await login(app, { email, password: 'Str0ng-Password-2026' });
    expect(failed.status).toBe(401);

    expect(await app.prisma.user.count({ where: { emailNormalized: email } })).toBe(0);
    expect(await app.prisma.session.count({ where: { user: { emailNormalized: email } } })).toBe(0);
    // Неудачные попытки не пишутся в аудит как записи «без пользователя».
    expect(await app.prisma.auditLog.count({ where: { actorUserId: null } })).toBe(anonymousAuditsBefore);
  });
});
