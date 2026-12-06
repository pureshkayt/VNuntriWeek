import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SESSION } from '@nutriweek/shared';

import {
  api,
  authed,
  createTestApp,
  getAuthed,
  loadCsrf,
  newSession,
  putAuthed,
  testEmail,
  type TestApp,
} from './helpers/test-app.js';

/**
 * Гостевая сессия и доступные замены блюда: реальный HTTP-стек + реальный PostgreSQL.
 * Замены проверяются на фикстурах: два простых завтрака, один сложный и один обед —
 * в выдаче должны остаться только простые завтраки, не являющиеся текущим блюдом.
 */
describe('гостевая сессия и замены блюда (API + PostgreSQL)', () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    if (!app) return;
    await app.cleanup();
    await app.close();
  });

  it('POST /auth/guest создаёт временный аккаунт и сессию (201)', async () => {
    const response = await app.http().post(api('/auth/guest')).expect(201);
    const body = response.body as {
      user: { email: string; displayName: string; role: string; consentVersion: string | null };
    };
    expect(body.user.email).toMatch(/^guest-.+@guest\.nutriweek\.local$/);
    expect(body.user.displayName).toBe('Гость');
    expect(body.user.role).toBe('USER');
    // Явного согласия на обработку ПДн у гостя нет — поля согласия пусты.
    expect(body.user.consentVersion).toBeNull();
    const setCookie = response.headers['set-cookie'] as unknown as string[];
    expect(setCookie.some((line: string) => line.startsWith(`${SESSION.cookieName}=`))).toBe(true);
  });

  it('гостевая сессия даёт доступ к /auth/session и сохранению профиля', async () => {
    const session = newSession(app);
    await session.agent.post(api('/auth/guest')).expect(201);

    const me = await session.agent.get(api('/auth/session')).expect(200);
    expect((me.body as { user: { displayName: string } }).user.displayName).toBe('Гость');

    const csrf = await loadCsrf(app, session);
    await putAuthed(app, session, '/users/me/profile')
      .send({ birthDate: '1990-05-14', sex: 'FEMALE', heightCm: 170, weightKg: 70 })
      .set('x-csrf-token', csrf)
      .expect(200);
  });

  it('замены блюда: только подходящие рецепты того же приёма пищи', async () => {
    const session = await authed(app, {
      email: testEmail('alt'),
      password: 'Str0ng-Password-2026',
      displayName: 'Альт Тест',
    });
    await putAuthed(app, session, '/users/me/profile')
      .send({ birthDate: '1990-05-14', sex: 'FEMALE', heightCm: 170, weightKg: 70 })
      .expect(200);

    const unit = await app.prisma.unit.create({
      data: { code: 'g-alt', nameRu: 'грамм', kind: 'MASS', gramsEquivalent: 1 },
    });
    const oat = await app.prisma.ingredient.create({
      data: { code: 'oat-alt', nameRu: 'Овёс', category: 'grains', defaultUnitId: unit.id },
    });
    const flour = await app.prisma.ingredient.create({
      data: { code: 'flour-alt', nameRu: 'Мука', category: 'grains', defaultUnitId: unit.id },
    });
    const createRecipe = async (
      slug: string,
      titleRu: string,
      category: 'BREAKFAST' | 'MAIN',
      difficulty: 'EASY' | 'HARD',
      ingredientId: string,
    ) =>
      app.prisma.recipe.create({
        data: {
          slug,
          titleRu,
          descriptionRu: 'Фикстура интеграционного теста.',
          category,
          cuisine: 'HOME',
          servingsDefault: 1,
          cookMinutes: 10,
          prepMinutes: 5,
          difficulty,
          isPublished: true,
          ingredients: { create: [{ ingredientId, unitId: unit.id, quantity: 1, position: 0 }] },
        },
      });

    const breakfastEasyA = await createRecipe('alt-b1', 'Завтрак простой A', 'BREAKFAST', 'EASY', oat.id);
    const breakfastEasyB = await createRecipe('alt-b2', 'Завтрак простой B', 'BREAKFAST', 'EASY', flour.id);
    const breakfastHard = await createRecipe('alt-bh', 'Завтрак сложный', 'BREAKFAST', 'HARD', oat.id);
    const mainEasy = await createRecipe('alt-m', 'Обед простой', 'MAIN', 'EASY', oat.id);

    const plan = await app.prisma.mealPlan.create({
      data: {
        userId: session.user!.id,
        startDate: new Date('2026-12-07T00:00:00.000Z'),
        budgetKopecks: 600000,
        inputChecksum: 'integration-alternatives-test',
      },
    });
    const day = await app.prisma.mealPlanDay.create({
      data: { mealPlanId: plan.id, dayIndex: 0, date: new Date('2026-12-07T00:00:00.000Z') },
    });
    const meal = await app.prisma.plannedMeal.create({
      data: { mealPlanId: plan.id, dayId: day.id, recipeId: breakfastEasyA.id, mealType: 'BREAKFAST', servings: 1 },
    });

    const response = await getAuthed(app, session, `/plans/meals/${meal.id}/alternatives`).expect(200);
    const ids = (response.body as { id: string }[]).map((recipe) => recipe.id);

    expect(ids).toContain(breakfastEasyB.id);
    expect(ids).not.toContain(breakfastEasyA.id); // текущее блюдо не предлагается
    expect(ids).not.toContain(breakfastHard.id); // сложность выше допустимой
    expect(ids).not.toContain(mainEasy.id); // другой приём пищи
  });
});