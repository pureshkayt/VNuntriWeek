/**
 * Интеграционные тесты справочников (/reference/*) на реальной PostgreSQL.
 *
 * Справочные строки загружаются фикстурой helpers/reference-fixtures.ts
 * (коды и БЖУ те же, что в prisma/seed-data.ts), поэтому эндпоинты читают
 * настоящие строки таблицы, а тест сверяет ответ с теми же строками в БД.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  api,
  authed,
  createTestApp,
  putAuthed,
  testEmail,
  type ApiErrorBody,
  type TestApp,
  type TestSession,
} from './helpers/test-app.js';
import { loadReferenceFixtures, type ReferenceFixtures } from './helpers/reference-fixtures.js';

interface IngredientRow {
  id: string;
  code: string;
  nameRu: string;
  category: string;
  storageClass: string;
  defaultUnitId: string;
  nutritionKnown: boolean;
  nutrition: { kcal: number; proteinG: number; fatG: number; carbsG: number; confidence: string } | null;
}

describe('reference directories (API + PostgreSQL)', () => {
  let app: TestApp;
  let fixtures: ReferenceFixtures;

  beforeAll(async () => {
    app = await createTestApp();
    fixtures = await loadReferenceFixtures(app.prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('все справочники доступны без авторизации', async () => {
    for (const path of ['/reference/enums', '/reference/allergens', '/reference/restrictions', '/reference/units', '/reference/equipment', '/reference/tags', '/reference/ingredients']) {
      const response = await app.http().get(api(path)).expect(200);
      expect(response.body).toBeTruthy();
    }
  });

  it('GET /reference/enums отдаёт enum-значения и значения по умолчанию', async () => {
    const body = (await app.http().get(api('/reference/enums')).expect(200)).body as Record<string, unknown>;

    expect(body.goals).toContain('BALANCED');
    expect(body.goals).toContain('ACTIVE_FUEL');
    expect(body.activityLevels).toEqual(['SEDENTARY', 'LIGHT', 'MODERATE', 'HIGH', 'ATHLETE']);
    expect(body.jobActivities).toEqual(['SEDENTARY', 'MIXED', 'PHYSICAL']);
    expect(body.sexes).toEqual(['MALE', 'FEMALE']);
    expect(body.defaults).toBeTruthy();
    expect(typeof body.defaults).toBe('object');
  });

  it('GET /reference/allergens читает аллергены из таблицы allergens', async () => {
    const body = (await app.http().get(api('/reference/allergens')).expect(200)).body as { id: string; code: string; nameRu: string }[];
    const codes = body.map((row) => row.code);

    expect(codes).toEqual(expect.arrayContaining(['milk_lactose', 'gluten_wheat', 'egg', 'sesame']));
    expect(body).toHaveLength(await app.prisma.allergen.count());
    // id из справочника совпадают с id в БД — именно они принимаются шагом ограничений.
    expect(body.find((row) => row.code === 'sesame')?.id).toBe(fixtures.allergens.sesame);
    const names = body.map((row) => row.nameRu);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'ru')));
  });

  it('GET /reference/restrictions отдаёт коды и признак жёсткости', async () => {
    const body = (await app.http().get(api('/reference/restrictions')).expect(200)).body as { code: string; kind: string; isHard: boolean }[];
    const byCode = new Map(body.map((row) => [row.code, row]));

    expect([...byCode.keys()]).toEqual(expect.arrayContaining(['vegetarian', 'vegan', 'lactose_free', 'gluten_free', 'low_salt']));
    expect(byCode.get('vegetarian')).toMatchObject({ kind: 'VEGETARIAN', isHard: true });
    expect(byCode.get('low_salt')).toMatchObject({ kind: 'MEDICAL', isHard: false });
    expect(byCode.get('lactose_free')).toMatchObject({ kind: 'INTOLERANCE', isHard: true });
  });

  it('GET /reference/units отдаёт перевод единиц в граммы и миллилитры', async () => {
    const body = (await app.http().get(api('/reference/units')).expect(200)).body as {
      id: string; code: string; kind: string; gramsEquivalent: string | number | null; mlEquivalent: string | number | null;
    }[];
    const byCode = new Map(body.map((row) => [row.code, row]));

    expect(Number(byCode.get('kg')?.gramsEquivalent)).toBe(1000);
    expect(Number(byCode.get('g')?.gramsEquivalent)).toBe(1);
    expect(byCode.get('ml')?.kind).toBe('VOLUME');
    expect(Number(byCode.get('ml')?.mlEquivalent)).toBe(1);
    expect(byCode.get('pcs')?.kind).toBe('PIECE');
    expect(byCode.get('pcs')?.gramsEquivalent).toBeNull();
    expect(byCode.get('g')?.id).toBe(fixtures.units.g);
  });

  it('GET /reference/equipment и /reference/tags читают справочники', async () => {
    const equipment = (await app.http().get(api('/reference/equipment')).expect(200)).body as { code: string }[];
    const tags = (await app.http().get(api('/reference/tags')).expect(200)).body as { code: string }[];

    expect(equipment.map((row) => row.code)).toEqual(expect.arrayContaining(['skillet', 'saucepan', 'oven', 'knife']));
    expect(equipment).toHaveLength(await app.prisma.equipment.count());
    expect(tags.map((row) => row.code)).toEqual(expect.arrayContaining(['high_protein', 'quick', 'budget']));
    expect(tags.find((row) => row.code === 'quick')?.id).toBe(fixtures.tags.quick);
  });

  it('GET /reference/ingredients: поиск без учёта регистра и БЖУ из таблицы', async () => {
    const body = (await app.http().get(api('/reference/ingredients?q=овс&limit=10')).expect(200)).body as IngredientRow[];
    const oats = body.find((row) => row.code === 'oat_flakes');

    expect(oats).toBeTruthy();
    expect(oats?.nameRu).toBe('Овсяные хлопья');
    expect(oats?.category).toBe('grains');
    expect(oats?.nutritionKnown).toBe(true);
    expect(oats?.nutrition).toMatchObject({ kcal: 379, proteinG: 13.1, fatG: 6.2, carbsG: 61.4, confidence: 'EXACT' });
    expect(oats?.defaultUnitId).toBe(fixtures.units.g);
    expect(body).toHaveLength(1);
  });

  it('GET /reference/ingredients: фильтр по категории и limit', async () => {
    const grains = (await app.http().get(api('/reference/ingredients?category=grains')).expect(200)).body as IngredientRow[];
    expect(grains.map((row) => row.code).sort()).toEqual(['buckwheat', 'oat_flakes', 'rice_white']);

    const limited = (await app.http().get(api('/reference/ingredients?category=grains&limit=2')).expect(200)).body as IngredientRow[];
    expect(limited).toHaveLength(2);

    const empty = (await app.http().get(api('/reference/ingredients?category=no_such_category')).expect(200)).body as IngredientRow[];
    expect(empty).toEqual([]);
  });

  it('GET /reference/ingredients проверяет query: limit 0 и limit 500 — 422', async () => {
    for (const query of ['limit=0', 'limit=500', 'q=']) {
      const response = await app.http().get(api(`/reference/ingredients?${query}`)).expect(422);
      const error = (response.body as ApiErrorBody).error;
      expect(error?.code).toBe('VALIDATION_ERROR');
      expect(Array.isArray(error?.details)).toBe(true);
    }
  });

  it('id ингредиента из справочника принимается шагом предпочтений', async () => {
    const session: TestSession = await authed(app, { email: testEmail('reference-pref'), password: 'Test-Pass-2026', displayName: 'Справочник' });
    const chicken = fixtures.ingredients.chicken_fillet;

    const response = await putAuthed(app, session, '/users/me/preferences')
      .send({ goals: ['ACTIVE_FUEL'], favouriteIngredientIds: [chicken], dislikedIngredientIds: [fixtures.ingredients.potato] })
      .expect(200);
    const body = response.body as { favouriteIngredientIds: string[]; dislikedIngredientIds: string[] };

    expect(body.favouriteIngredientIds).toEqual([chicken]);
    expect(body.dislikedIngredientIds).toEqual([fixtures.ingredients.potato]);

    const rows = await app.prisma.userIngredientPreference.findMany({ where: { userId: session.user!.id } });
    expect(rows.map((row) => row.sentiment).sort()).toEqual(['DISLIKED', 'FAVOURITE']);
  });

  it('несуществующий ingredientId в предпочтениях — 422 со ссылкой на справочник', async () => {
    const session = await authed(app, { email: testEmail('reference-bad'), password: 'Test-Pass-2026', displayName: 'Бад' });
    const foreignId = await app.prisma.allergen.create({ data: { code: 'fish_test_ref', nameRu: 'Рыба (тест)' } });

    const response = await putAuthed(app, session, '/users/me/preferences')
      .send({ goals: ['BALANCED'], favouriteIngredientIds: [foreignId.id] })
      .expect(422);
    const error = (response.body as ApiErrorBody).error;

    expect(error?.code).toBe('VALIDATION_ERROR');
    expect(error?.message).toContain('Ингредиенты не найдены в справочнике');
    expect(error?.message).toContain('/reference/ingredients');
  });

  it('справочники не зависят от пользователя и не меняются между запросами', async () => {
    const anonymous = (await app.http().get(api('/reference/ingredients?category=dairy')).expect(200)).body as IngredientRow[];
    const session = await authed(app, { email: testEmail('reference-anon'), password: 'Test-Pass-2026', displayName: 'Аноним' });
    await putAuthed(app, session, '/users/me/preferences').send({ goals: ['BALANCED'] }).expect(200);
    const authedBody = (await app.http().get(api('/reference/ingredients?category=dairy')).expect(200)).body as IngredientRow[];

    expect(authedBody.map((row) => row.code)).toEqual(anonymous.map((row) => row.code));
    expect(authedBody.find((row) => row.code === 'milk_25')?.nutrition).toMatchObject({ kcal: 52, confidence: 'EXACT' });
  });
});
