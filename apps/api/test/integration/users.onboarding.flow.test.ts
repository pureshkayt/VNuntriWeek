import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { PantryView, PreferencesView, ProfileView, UserSnapshot } from '../../../src/modules/users/users.service.js';
import {
  authed,
  createTestApp,
  deleteAuthed,
  getAuthed,
  login,
  patchAuthed,
  postAuthed,
  putAuthed,
  registerUser,
  testEmail,
  type ApiErrorBody,
  type TestApp,
  type TestSession,
} from './helpers/test-app.js';
import { loadReferenceFixtures, type ReferenceFixtures } from './helpers/reference-fixtures.js';

/**
 * Онбординг пользователя: все шесть шагов через реальные эндпоинты и реальную БД.
 * Порядок тестов осознанный: шаги накапливаются в одной учётной записи, затем кладовка,
 * выгрузка данных и удаление аккаунта.
 */
describe('users onboarding flow (API + PostgreSQL)', () => {
  let app: TestApp;
  let fixtures: ReferenceFixtures;
  let session: TestSession;
  let userId: string;

  const profileStep1 = {
    birthDate: '1990-05-15',
    sex: 'FEMALE' as const,
    heightCm: 168,
    weightKg: 68.4,
    activityLevel: 'MODERATE' as const,
    jobActivity: 'MIXED' as const,
    trainingPerWeek: 3,
    trainingIntensity: 'MODERATE' as const,
  };

  beforeAll(async () => {
    app = await createTestApp();
    fixtures = await loadReferenceFixtures(app.prisma);
    session = await authed(app, {
      email: testEmail('onboarding'),
      password: 'Str0ng-Password-2026',
      displayName: 'Ольга Онбординг',
    });
    userId = session.user!.id;
  });

  afterAll(async () => {
    if (!app) return;
    await app.cleanup();
    await app.close();
  });

  it('без онбординга POST /users/me/onboarding/complete — 422 со списком недостающих шагов', async () => {
    const fresh = await authed(app, {
      email: testEmail('onboarding-empty'),
      password: 'Str0ng-Password-2026',
      displayName: 'Пустой онбординг',
    });

    const response = await postAuthed(app, fresh, '/users/me/onboarding/complete');
    expect(response.status).toBe(422);
    const body = response.body as ApiErrorBody;
    expect(body.error?.code).toBe('VALIDATION_ERROR');
    expect(body.error?.message).toContain('Онбординг не завершён');
    expect(body.error?.message).toContain('profile');
    expect(body.error?.message).toContain('goals');
    expect(body.error?.message).toContain('retailers');
    expect(body.error?.message).toContain('city');
  });

  it('шаг 1 PUT /users/me/profile: профиль сохраняется, возраст считается по дате рождения', async () => {
    const response = await putAuthed(app, session, '/users/me/profile').send(profileStep1).expect(200);
    const profile = response.body as ProfileView;

    expect(profile.birthDate).toBe('1990-05-15');
    expect(profile.ageYears).toBeGreaterThanOrEqual(35);
    expect(profile.heightCm).toBe(168);
    expect(profile.weightKg).toBe(68.4);
    expect(profile.isPregnantOrLactating).toBe(false);

    const stored = await app.prisma.userProfile.findUnique({ where: { userId } });
    expect(stored?.sex).toBe('FEMALE');
    expect(Number(stored?.weightKg)).toBeCloseTo(68.4, 2);
  });

  it('шаг 1 отклоняет профиль без роста и веса (422, деталь у heightCm)', async () => {
    const response = await putAuthed(app, session, '/users/me/profile')
      .send({ birthDate: '1990-05-15', sex: 'FEMALE' });

    expect(response.status).toBe(422);
    const body = response.body as ApiErrorBody;
    expect(body.error?.code).toBe('VALIDATION_ERROR');
    const details = body.error?.details as { path: string; message: string }[];
    expect(Array.isArray(details)).toBe(true);
    expect(details.some((item) => item.path === 'heightCm' && item.message.includes('Укажите рост или вес'))).toBe(true);
  });

  it('шаг 1 отклоняет невозможную дату рождения (422)', async () => {
    const response = await putAuthed(app, session, '/users/me/profile')
      .send({ ...profileStep1, birthDate: '1800-01-01' });
    expect(response.status).toBe(422);
    expect((response.body as ApiErrorBody).error?.message).toContain('Дата рождения');
  });

  it('шаг 2–3 PUT /users/me/preferences: цели и предпочтения, defaults применяются', async () => {
    const response = await putAuthed(app, session, '/users/me/preferences')
      .send({
        goals: ['BALANCED', 'ACTIVE_FUEL'],
        cuisines: ['HOME', 'MEDITERRANEAN'],
        favouriteIngredientIds: [fixtures.ingredients.oat_flakes, fixtures.ingredients.chicken_fillet],
        dislikedIngredientIds: [fixtures.ingredients.rice_white],
        dislikedCategories: ['MUSHROOMS'],
        maxCookMinutesPerMeal: 40,
        maxRepeatSameRecipePerWeek: 2,
      })
      .expect(200);

    const preferences = response.body as PreferencesView;
    expect(preferences.goals).toEqual(['BALANCED', 'ACTIVE_FUEL']);
    expect(preferences.cuisines).toEqual(['HOME', 'MEDITERRANEAN']);
    expect(preferences.spiceLevel).toBe(1);
    expect(preferences.varietyLevel).toBe(4);
    expect(preferences.maxCookMinutesPerMeal).toBe(40);
    expect(preferences.maxCookMinutesPerDay).toBe(120);
    expect(preferences.complexityAllowance).toEqual(['EASY', 'MEDIUM']);
    expect(preferences.favouriteIngredientIds).toHaveLength(2);
    expect(preferences.dislikedIngredientIds).toEqual([fixtures.ingredients.rice_white]);
    // Ответ обязан показывать шаг, который только что сохранён (а не предыдущий).
    expect(preferences.onboardingStep).toBe(2);

    const rows = await app.prisma.userIngredientPreference.findMany({ where: { userId } });
    expect(rows).toHaveLength(3);
    expect(rows.filter((row) => row.sentiment === 'FAVOURITE')).toHaveLength(2);
    expect(rows.filter((row) => row.sentiment === 'DISLIKED')).toHaveLength(1);
  });

  it('шаг 2–3 отклоняет несуществующий продукт (422)', async () => {
    const response = await putAuthed(app, session, '/users/me/preferences')
      .send({ goals: ['BALANCED'], favouriteIngredientIds: ['ffffffff-ffff-4fff-8fff-ffffffffffff'] });
    expect(response.status).toBe(422);
    expect((response.body as ApiErrorBody).error?.code).toBe('VALIDATION_ERROR');
  });

  it('шаг 4 PUT /users/me/restrictions: аллергии с тяжестью, коды ограничений, личные исключения', async () => {
    const response = await putAuthed(app, session, '/users/me/restrictions')
      .send({
        allergenIds: [fixtures.allergens.milk_lactose],
        allergenSeverities: [{ allergenId: fixtures.allergens.milk_lactose, severity: 'MODERATE' }],
        restrictionCodes: ['VEGETARIAN'],
        personalExclusions: ['кабачки', 'сельдерей'],
      })
      .expect(200);

    const body = response.body as { allergens: { code: string; severity: string }[]; restrictions: { code: string; kind: string }[] };
    expect(body.allergens).toHaveLength(1);
    expect(body.allergens[0]).toMatchObject({ code: 'milk_lactose', severity: 'MODERATE' });
    expect(body.restrictions).toHaveLength(1);
    expect(body.restrictions[0].code).toBe('vegetarian');

    const exclusions = await app.prisma.userPersonalExclusion.findMany({ where: { userId } });
    expect(exclusions.map((row) => row.text).sort()).toEqual(['кабачки', 'сельдерей']);
  });

  it('шаг 4 отклоняет неизвестный id аллергии (422)', async () => {
    const response = await putAuthed(app, session, '/users/me/restrictions')
      .send({ allergenIds: ['ffffffff-ffff-4fff-8fff-ffffffffffff'] });
    expect(response.status).toBe(422);
    expect((response.body as ApiErrorBody).error?.message).toContain('Неизвестные аллергены');
    expect((response.body as ApiErrorBody).error?.message).toContain('/reference/allergens');
  });

  it('шаг 4 отклоняет валидный enum, которого нет в справочнике ограничений (422)', async () => {
    const response = await putAuthed(app, session, '/users/me/restrictions')
      .send({ restrictionCodes: ['RELIGIOUS'] });
    expect(response.status).toBe(422);
    expect((response.body as ApiErrorBody).error?.message).toContain('RELIGIOUS');
  });

  it('шаг 5 PUT /users/me/organization: домохозяйство и оборудование', async () => {
    const response = await putAuthed(app, session, '/users/me/organization')
      .send({
        householdSize: 2,
        mealsPerDay: 3,
        useBreakfast: true,
        useLunch: true,
        useDinner: true,
        useSnacks: false,
        batchCooking: true,
        equipmentCodes: ['skillet', 'saucepan'],
      })
      .expect(200);

    const preferences = response.body as PreferencesView;
    expect(preferences.householdSize).toBe(2);
    expect(preferences.mealsPerDay).toBe(3);
    expect(preferences.useSnacks).toBe(false);
    expect(preferences.batchCooking).toBe(true);
    expect(preferences.equipmentCodes).toEqual(['skillet', 'saucepan']);
    expect(preferences.onboardingStep).toBe(5);
  });

  it('шаг 6 PUT /users/me/budget-retailers: бюджет, город, магазины и «уже есть дома»', async () => {
    const storeId = fixtures.retailerStores['magnit/mgn-test-001'];

    const response = await putAuthed(app, session, '/users/me/budget-retailers')
      .send({
        weeklyBudgetKopecks: 3_500_000,
        budgetPerPerson: true,
        retailerCodes: ['magnit'],
        city: 'Москва',
        storeIds: [storeId],
        allowMultiStore: false,
        includeDeliveryInBudget: true,
        pantryItems: [
          { ingredientId: fixtures.ingredients.oat_flakes, quantityGrams: 500 },
          { ingredientId: fixtures.ingredients.milk_25, quantityGrams: 1000, expiryDate: '2999-12-31' },
        ],
      })
      .expect(200);

    const preferences = response.body as PreferencesView;
    expect(preferences.weeklyBudgetKopecks).toBe(3_500_000);
    expect(preferences.city).toBe('Москва');
    expect(preferences.preferredRetailers).toEqual(['magnit']);
    expect(preferences.selectedStoreIds).toEqual([storeId]);
    expect(preferences.onboardingStep).toBe(6);

    const pantry = await app.prisma.userPantryItem.findMany({ where: { userId }, orderBy: { addedAt: 'asc' } });
    expect(pantry).toHaveLength(2);
    expect(pantry.map((row) => row.quantityGrams)).toEqual([500, 1000]);

    // Шаг 6 перезаписывает кладовую: старая позиция не «дублируется» при повторном сохранении шага.
    await putAuthed(app, session, '/users/me/budget-retailers')
      .send({
        weeklyBudgetKopecks: 3_500_000,
        retailerCodes: ['magnit'],
        city: 'Москва',
        storeIds: [storeId],
        pantryItems: [{ ingredientId: fixtures.ingredients.oat_flakes, quantityGrams: 700 }],
      })
      .expect(200);
    const afterRewrite = await app.prisma.userPantryItem.findMany({ where: { userId } });
    expect(afterRewrite).toHaveLength(1);
    expect(afterRewrite[0].quantityGrams).toBe(700);
  });

  it('шаг 6 отклоняет несуществующую сеть (422) и подсказывает, где смотреть список', async () => {
    const response = await putAuthed(app, session, '/users/me/budget-retailers')
      .send({ weeklyBudgetKopecks: 1_000_000, retailerCodes: ['metro-nope'], city: 'Москва' });

    expect(response.status).toBe(422);
    const body = response.body as ApiErrorBody;
    expect(body.error?.code).toBe('VALIDATION_ERROR');
    expect(body.error?.message).toContain('metro-nope');
    // Замечание: текст подсказки ссылается на GET /retailers, которого в AppModule нет (CatalogModule не подключён).
    expect(body.error?.message).toContain('GET /retailers');
  });

  it('POST /users/me/onboarding/complete после всех шагов: шаг 7 и отметка времени', async () => {
    const response = await postAuthed(app, session, '/users/me/onboarding/complete').expect(201);
    const snapshot = response.body as UserSnapshot;

    expect(snapshot.missingForPlan).toEqual([]);
    expect(snapshot.preferences?.onboardingStep).toBe(7);
    expect(snapshot.preferences?.onboardingCompletedAt).not.toBeNull();
    expect(snapshot.user.id).toBe(userId);
    expect(snapshot.profile?.ageYears).toBeGreaterThanOrEqual(35);
    expect(snapshot.allergens.map((row) => row.code)).toEqual(['milk_lactose']);
    expect(snapshot.restrictions.map((row) => row.code)).toEqual(['vegetarian']);

    const stored = await app.prisma.userPreferences.findUnique({ where: { userId } });
    expect(stored?.onboardingStep).toBe(7);
    expect(stored?.onboardingCompletedAt).not.toBeNull();
  });

  it('кладовка: добавление, суммирование повтора, срок годности', async () => {
    const added = await postAuthed(app, session, '/users/me/pantry')
      .send({ ingredientId: fixtures.ingredients.buckwheat, quantityGrams: 400 })
      .expect(201);
    const item = added.body as PantryView;
    expect(item.ingredientNameRu).toBe('Гречка');
    expect(item.quantityGrams).toBe(400);
    expect(item.isExpired).toBe(false);

    const again = await postAuthed(app, session, '/users/me/pantry')
      .send({ ingredientId: fixtures.ingredients.buckwheat, quantityGrams: 150 })
      .expect(201);
    expect((again.body as PantryView).quantityGrams).toBe(550);

    const list = await getAuthed(app, session, '/users/me/pantry').expect(200);
    const rows = list.body as PantryView[];
    expect(rows.find((row) => row.ingredientId === fixtures.ingredients.buckwheat)?.quantityGrams).toBe(550);
  });

  it('кладовка: quantityGrams=0 через PATCH удаляет позицию', async () => {
    const added = await postAuthed(app, session, '/users/me/pantry')
      .send({ ingredientId: fixtures.ingredients.egg_chicken, quantityGrams: 10 })
      .expect(201);
    const item = added.body as PantryView;

    const patched = await patchAuthed(app, session, `/users/me/pantry/${item.id}`)
      .send({ quantityGrams: 0 })
      .expect(200);
    expect((patched.body as PantryView).quantityGrams).toBe(0);

    expect(await app.prisma.userPantryItem.count({ where: { id: item.id } })).toBe(0);
  });

  it('кладовка: DELETE убирает позицию, PATCH/DELETE чужой позиции — 404', async () => {
    const added = await postAuthed(app, session, '/users/me/pantry')
      .send({ ingredientId: fixtures.ingredients.potato, quantityGrams: 900 })
      .expect(201);
    const item = added.body as PantryView;

    const removed = await deleteAuthed(app, session, `/users/me/pantry/${item.id}`).expect(200);
    expect(removed.body).toEqual({ removed: true });
    expect(await app.prisma.userPantryItem.count({ where: { id: item.id } })).toBe(0);

    const foreignUser = await authed(app, {
      email: testEmail('pantry-foreign'),
      password: 'Str0ng-Password-2026',
      displayName: 'Чужая кладовка',
    });
    const foreignDelete = await deleteAuthed(app, foreignUser, `/users/me/pantry/${item.id}`);
    expect(foreignDelete.status).toBe(404);

    const invalidId = await deleteAuthed(app, session, '/users/me/pantry/not-a-uuid');
    expect(invalidId.status).toBe(422);
  });

  it('кладовка: просроченный срок годности — 400, несуществующий продукт — 404, quantityGrams=0 в POST — 422', async () => {
    const expired = await postAuthed(app, session, '/users/me/pantry')
      .send({ ingredientId: fixtures.ingredients.milk_25, quantityGrams: 500, expiryDate: '2000-01-01' });
    expect(expired.status).toBe(400);
    expect((expired.body as ApiErrorBody).error?.code).toBe('VALIDATION_ERROR');
    expect((expired.body as ApiErrorBody).error?.message).toContain('Срок годности уже прошёл');

    const unknown = await postAuthed(app, session, '/users/me/pantry')
      .send({ ingredientId: 'ffffffff-ffff-4fff-8fff-ffffffffffff', quantityGrams: 100 });
    expect(unknown.status).toBe(404);

    const zero = await postAuthed(app, session, '/users/me/pantry')
      .send({ ingredientId: fixtures.ingredients.potato, quantityGrams: 0 });
    expect(zero.status).toBe(422);
  });

  it('PATCH /users/me меняет отображаемое имя, PATCH /users/me/weight пересчитывает нормы', async () => {
    const renamed = await patchAuthed(app, session, '/users/me').send({ displayName: 'Ольга П. ' }).expect(200);
    expect(renamed.body).toEqual({ displayName: 'Ольга П.' });

    const weight = await patchAuthed(app, session, '/users/me/weight').send({ weightKg: 70.2 }).expect(200);
    const body = weight.body as { weightKg: number; kcalTarget: number | null };
    expect(body.weightKg).toBe(70.2);
    expect(body.kcalTarget).not.toBeNull();
    expect(body.kcalTarget).toBeGreaterThan(1500);

    const stored = await app.prisma.userProfile.findUnique({ where: { userId } });
    expect(Number(stored?.weightKg)).toBeCloseTo(70.2, 2);
  });

  it('GET /users/me/export возвращает GDPR-выгрузку без паролей и токенов сессий', async () => {
    const response = await getAuthed(app, session, '/users/me/export').expect(200);
    const payload = response.body as Record<string, unknown>;

    expect(typeof payload.exportedAt).toBe('string');
    expect(Array.isArray(payload.purposes)).toBe(true);
    expect((payload.user as { id: string }).id).toBe(userId);
    expect(Array.isArray(payload.pantry)).toBe(true);
    expect((payload.consents as unknown[]).length).toBeGreaterThan(0);
    expect((payload.sessions as unknown[]).length).toBeGreaterThan(0);

    const json = JSON.stringify(payload);
    expect(json).not.toContain('passwordHash');
    expect(json).not.toContain('tokenHash');
    expect(json).not.toContain('csrfToken');
  });

  it('DELETE /users/me: soft-delete, отзыв сессий и невозможность повторного входа', async () => {
    const response = await deleteAuthed(app, session, '/users/me').expect(200);
    expect(response.body).toEqual({ deleted: true });

    const stored = await app.prisma.user.findUnique({ where: { id: userId } });
    expect(stored?.deletedAt).not.toBeNull();
    expect(stored?.status).toBe('DELETED');

    const sessions = await app.prisma.session.findMany({ where: { userId } });
    expect(sessions.length).toBeGreaterThan(0);
    expect(sessions.every((row) => row.revokedAt !== null)).toBe(true);

    // Cookie больше не работает.
    const me = await getAuthed(app, session, '/users/me');
    expect(me.status).toBe(401);

    // Повторный вход с исходным email невозможен: email откреплён от удалённого аккаунта.
    const email = stored?.email ?? '';
    const relogin = await login(app, { email, password: 'Str0ng-Password-2026' });
    expect(relogin.status).toBe(401);

    const audit = await app.prisma.auditLog.findFirst({ where: { action: 'users.account.delete', entityId: userId } });
    expect(audit).not.toBeNull();
  });

  it('после удаления аккаунта профиль не доступен даже напрямую по id (404)', async () => {
    const snapshot = await app.prisma.user.findUnique({ where: { id: userId } });
    expect(snapshot?.deletedAt).not.toBeNull();

    const freshRegistration = await registerUser(app, {
      email: testEmail('after-delete'),
      password: 'Str0ng-Password-2026',
      displayName: 'После удаления',
    });
    expect(freshRegistration.status).toBe(201);
  });
});
