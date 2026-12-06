/**
 * Интеграционные тесты расчёта норм (nutriweek_test, реальное Nest-приложение).
 *
 * Ожидания считаются независимо от packages/domain: формула Mifflin–St Jeor и
 * коэффициенты активности подняты из документации/констант @nutriweek/shared
 * и перемножены в тесте вручную. Так проверка остаётся внешней по отношению
 * к реализованному расчёту.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  api,
  authed,
  createTestApp,
  getAuthed,
  patchAuthed,
  putAuthed,
  registerUser,
  testEmail,
  type ApiErrorBody,
  type TestApp,
  type TestSession,
} from './helpers/test-app.js';

interface MacroView {
  proteinG: number;
  fatG: number;
  carbsG: number;
  proteinPct: number;
  fatPct: number;
  carbsPct: number;
}

interface NutritionView {
  allowed: boolean;
  ageYears: number;
  blockedReasons: string[];
  notices: string[];
  basis: string[];
  bmrKcal: number | null;
  tdeeKcal: number | null;
  kcalTarget: number | null;
  activityFactor: number | null;
  macros: MacroView | null;
  approximate: boolean;
  formulaName: string;
  goals: string[];
  safetyLimits?: Record<string, number>;
}

interface SafetyErrorDetails {
  blockedReasons?: string[];
  notices?: string[];
  basis?: string[];
}

const BIRTH_WOMAN = '1990-05-15';
const BIRTH_MAN = '1988-02-20';

/** Возраст в полных годах по календарной дате (тот же календарный расчёт, что описан в домене). */
function ageAt(birthIso: string, asOf: Date): number {
  const [year, month, day] = birthIso.split('-').map(Number);
  let years = asOf.getUTCFullYear() - year;
  const asMonth = asOf.getUTCMonth() + 1;
  const asDay = asOf.getUTCDate();
  if (asMonth < month || (asMonth === month && asDay < day)) years -= 1;
  return years;
}

/** Дата рождения «N полных лет назад» — чтобы тест не зависел от года запуска. */
function birthYearsAgo(years: number): string {
  const now = new Date();
  return `${now.getUTCFullYear() - years}-01-02`;
}

/** Mifflin–St Jeor: 10·вес + 6,25·рост − 5·возраст + (муж +5 / жен −161). */
function expectedBmr(weightKg: number, heightCm: number, ageYears: number, sex: 'MALE' | 'FEMALE'): number {
  const sexTerm = sex === 'MALE' ? 5 : -161;
  return 10 * weightKg + 6.25 * heightCm - 5 * ageYears + sexTerm;
}

const ACTIVITY = { SEDENTARY: 1.2, LIGHT: 1.375, MODERATE: 1.55, HIGH: 1.725, ATHLETE: 1.9 } as const;
const JOB_ADD = { SEDENTARY: -0.05, MIXED: 0, PHYSICAL: 0.1 } as const;
const TRAINING_ADD = { LOW: 0.05, MODERATE: 0.1, HIGH: 0.15 } as const;

function expectedFactor(input: {
  activityLevel: keyof typeof ACTIVITY;
  jobActivity: keyof typeof JOB_ADD;
  trainingPerWeek: number;
  trainingIntensity: keyof typeof TRAINING_ADD;
}): number {
  const training = input.trainingPerWeek >= 2 ? TRAINING_ADD[input.trainingIntensity]
    : input.trainingPerWeek >= 1 ? TRAINING_ADD[input.trainingIntensity] * 0.5
      : 0;
  const raw = ACTIVITY[input.activityLevel] + JOB_ADD[input.jobActivity] + training;
  return Math.round(Math.min(1.9, Math.max(1.1, raw)) * 1000) / 1000;
}

const profileWoman = {
  birthDate: BIRTH_WOMAN,
  sex: 'FEMALE',
  heightCm: 168,
  weightKg: 68.4,
  activityLevel: 'MODERATE',
  jobActivity: 'MIXED',
  trainingPerWeek: 3,
  trainingIntensity: 'MODERATE',
};

const profileMan = {
  birthDate: BIRTH_MAN,
  sex: 'MALE',
  heightCm: 182,
  weightKg: 84.6,
  activityLevel: 'LIGHT',
  jobActivity: 'PHYSICAL',
  trainingPerWeek: 2,
  trainingIntensity: 'HIGH',
};

describe('nutrition targets (API + PostgreSQL)', () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  async function saveProfile(session: TestSession, body: Record<string, unknown>): Promise<void> {
    const response = await putAuthed(app, session, '/users/me/profile').send(body).expect(200);
    expect((response.body as { ageYears?: number }).ageYears).toBeGreaterThan(0);
  }

  it('GET /nutrition/targets без профиля — 400 без выдуманных чисел', async () => {
    const session = await authed(app, { email: testEmail('nutrition-noprofile'), password: 'Test-Pass-2026', displayName: 'Без профиля' });

    const response = await getAuthed(app, session, '/nutrition/targets').expect(400);
    const error = (response.body as ApiErrorBody).error;
    expect(error?.code).toBe('VALIDATION_ERROR');
    expect(error?.message).toContain('Профиль не заполнен');
    expect(JSON.stringify(response.body)).not.toContain('kcalTarget');
  });

  it('GET /nutrition/targets: BMR, TDEE и БЖУ совпадают с Mifflin–St Jeor', async () => {
    const session = await authed(app, { email: testEmail('nutrition-woman'), password: 'Test-Pass-2026', displayName: 'Женщина 36' });
    await saveProfile(session, profileWoman);
    await putAuthed(app, session, '/users/me/preferences').send({ goals: ['BALANCED'] }).expect(200);

    const response = await getAuthed(app, session, '/nutrition/targets').expect(200);
    const body = response.body as NutritionView;

    const age = ageAt(BIRTH_WOMAN, new Date());
    const bmr = expectedBmr(68.4, 168, age, 'FEMALE');
    const factor = expectedFactor({
      activityLevel: 'MODERATE',
      jobActivity: 'MIXED',
      trainingPerWeek: 3,
      trainingIntensity: 'MODERATE',
    });

    expect(body.allowed).toBe(true);
    expect(body.formulaName).toBe('MIFFLIN_ST_JEOR');
    expect(body.approximate).toBe(true);
    expect(body.blockedReasons).toEqual([]);
    expect(body.goals).toEqual(['BALANCED']);
    expect(body.ageYears).toBe(age);
    expect(body.activityFactor).toBe(factor);
    expect(body.bmrKcal).toBe(Math.round(bmr));
    expect(body.tdeeKcal).toBe(Math.round(bmr * factor));
    // Приложение не назначает дефицит/профицит: ориентир = оценённый TDEE.
    expect(body.kcalTarget).toBe(Math.round(bmr * factor));

    // Коэффициент активности: 1,55 (MODERATE) + 0 (MIXED) + 0,1 (3 тренировки/нед × MODERATE).
    expect(factor).toBe(1.65);
    expect(body.basis.join(' | ')).toContain('Mifflin');
    expect(body.notices.join(' | ')).toContain('не является медицинской рекомендацией');
  });

  it('БЖУ в границах MACRO_RULES и сходится с kcalTarget', async () => {
    const session = await authed(app, { email: testEmail('nutrition-macros'), password: 'Test-Pass-2026', displayName: 'БЖУ' });
    await saveProfile(session, profileWoman);
    await putAuthed(app, session, '/users/me/preferences').send({ goals: ['BALANCED'] }).expect(200);

    const body = (await getAuthed(app, session, '/nutrition/targets').expect(200)).body as NutritionView;
    const macros = body.macros!;

    expect(macros.proteinPct).toBeGreaterThanOrEqual(15);
    expect(macros.proteinPct).toBeLessThanOrEqual(35);
    expect(macros.fatPct).toBeGreaterThanOrEqual(20);
    expect(macros.fatPct).toBeLessThanOrEqual(40);
    expect(macros.carbsPct).toBeGreaterThanOrEqual(35);
    expect(macros.carbsPct).toBeLessThanOrEqual(60);
    expect(macros.proteinPct + macros.fatPct + macros.carbsPct).toBe(100);

    // 1.65 ≥ 1.55 (MODERATE) → активный профиль БЖУ: 30/30/40.
    expect(macros.proteinPct).toBe(30);
    expect(macros.fatPct).toBe(30);
    expect(macros.carbsPct).toBe(40);

    const kcalFromMacros = macros.proteinG * 4 + macros.fatG * 9 + macros.carbsG * 4;
    expect(Math.abs(kcalFromMacros - body.kcalTarget!)).toBeLessThanOrEqual(20);

    const gramsFromPct = (pct: number, perGram: number) => Math.round((body.kcalTarget! * pct) / 100 / perGram);
    expect(macros.proteinG).toBe(gramsFromPct(30, 4));
    expect(macros.fatG).toBe(gramsFromPct(30, 9));
    expect(macros.carbsG).toBe(gramsFromPct(40, 4));
  });

  it('цель ACTIVE_FUEL меняет профиль БЖУ даже при низкой активности', async () => {
    const session = await authed(app, { email: testEmail('nutrition-activefuel'), password: 'Test-Pass-2026', displayName: 'Активная цель' });
    await saveProfile(session, {
      birthDate: BIRTH_WOMAN,
      sex: 'FEMALE',
      heightCm: 168,
      weightKg: 68.4,
      activityLevel: 'SEDENTARY',
      jobActivity: 'MIXED',
      trainingPerWeek: 0,
      trainingIntensity: 'LOW',
    });

    await putAuthed(app, session, '/users/me/preferences').send({ goals: ['BALANCED'] }).expect(200);
    const balanced = (await getAuthed(app, session, '/nutrition/targets').expect(200)).body as NutritionView;
    expect(balanced.activityFactor).toBe(1.2);
    expect(balanced.macros!.proteinPct).toBe(25);

    await putAuthed(app, session, '/users/me/preferences').send({ goals: ['ACTIVE_FUEL'] }).expect(200);
    const active = (await getAuthed(app, session, '/nutrition/targets').expect(200)).body as NutritionView;
    expect(active.macros!.proteinPct).toBe(30);
    expect(active.kcalTarget).toBe(balanced.kcalTarget);
  });

  it('POST /nutrition/preview (публично, без cookie и CSRF) считает те же числа', async () => {
    const usersBefore = await app.prisma.user.count();
    const response = await app.http().post(api('/nutrition/preview')).send({ ...profileMan, goals: ['BALANCED'] }).expect(200);
    const body = response.body as NutritionView;

    const age = ageAt(BIRTH_MAN, new Date());
    const bmr = expectedBmr(84.6, 182, age, 'MALE');
    const factor = expectedFactor({
      activityLevel: 'LIGHT',
      jobActivity: 'PHYSICAL',
      trainingPerWeek: 2,
      trainingIntensity: 'HIGH',
    });

    expect(body.allowed).toBe(true);
    expect(body.ageYears).toBe(age);
    expect(body.bmrKcal).toBe(Math.round(bmr));
    expect(body.activityFactor).toBe(factor);
    expect(body.kcalTarget).toBe(Math.round(bmr * factor));
    expect(body.safetyLimits).toMatchObject({ adultMinAgeYears: 18, weightMinKg: 35, heightMaxCm: 230 });
    // Публичный калькулятор ничего не записывает: пользователя с таким email нет.
    const users = await app.prisma.user.count({ where: { emailNormalized: 'preview@nutrition.test' } });
    expect(users).toBe(0);
  });

  it('preview: TDEE ниже безопасного минимума для пола — расчёт не выдаётся', async () => {
    const response = await app.http().post(api('/nutrition/preview')).send({
      birthDate: '1955-03-10',
      sex: 'FEMALE',
      heightCm: 150,
      weightKg: 52,
      activityLevel: 'SEDENTARY',
      jobActivity: 'SEDENTARY',
      trainingPerWeek: 0,
      trainingIntensity: 'LOW',
      goals: ['BALANCED'],
    }).expect(200);
    const body = response.body as NutritionView;

    expect(body.allowed).toBe(false);
    expect(body.bmrKcal).toBeNull();
    expect(body.tdeeKcal).toBeNull();
    expect(body.kcalTarget).toBeNull();
    expect(body.activityFactor).toBeNull();
    expect(body.macros).toBeNull();
    expect(body.blockedReasons.join(' | ')).toContain('1600');
    expect(body.basis.join(' | ')).toContain('ниже безопасного минимума');
  });

  it('несовершеннолетний: 409 SAFETY_BLOCKED без числовых норм', async () => {
    const session = await authed(app, { email: testEmail('nutrition-teen'), password: 'Test-Pass-2026', displayName: 'Подросток' });
    await saveProfile(session, {
      birthDate: birthYearsAgo(15),
      sex: 'FEMALE',
      heightCm: 165,
      weightKg: 58,
      activityLevel: 'LIGHT',
      jobActivity: 'MIXED',
      trainingPerWeek: 2,
      trainingIntensity: 'MODERATE',
    });

    const response = await getAuthed(app, session, '/nutrition/targets').expect(409);
    const error = (response.body as ApiErrorBody).error;
    const details = error?.details as SafetyErrorDetails;

    expect(error?.code).toBe('SAFETY_BLOCKED');
    expect(error?.message).toContain('младше 18');
    expect(details?.blockedReasons?.length).toBeGreaterThan(0);
    expect(details?.notices?.join(' | ')).toContain('общий подбор рецептов');
    // Числовые ориентиры не отдаются вообще.
    expect(JSON.stringify(response.body)).not.toContain('kcalTarget');
    expect(JSON.stringify(response.body)).not.toContain('proteinG');
  });

  it('беременность/лактация: 409 SAFETY_BLOCKED', async () => {
    const session = await authed(app, { email: testEmail('nutrition-pregnant'), password: 'Test-Pass-2026', displayName: 'Беременность' });
    await saveProfile(session, { ...profileWoman, isPregnantOrLactating: true });

    const response = await getAuthed(app, session, '/nutrition/targets').expect(409);
    const error = (response.body as ApiErrorBody).error;
    expect(error?.code).toBe('SAFETY_BLOCKED');
    expect(error?.message).toContain('Беременность или лактация');
    expect((error?.details as SafetyErrorDetails).basis?.join(' | ')).toContain('Возраст на');
  });

  it('анамнез РПП и хроническое заболевание: 409 SAFETY_BLOCKED с обеими причинами', async () => {
    const session = await authed(app, { email: testEmail('nutrition-ed'), password: 'Test-Pass-2026', displayName: 'РПП и ХЗ' });
    await saveProfile(session, { ...profileWoman, hasEatingDisorderHistory: true, hasChronicDisease: true });

    const response = await getAuthed(app, session, '/nutrition/targets').expect(409);
    const error = (response.body as ApiErrorBody).error;
    const reasons = (error?.details as SafetyErrorDetails).blockedReasons ?? [];

    expect(error?.code).toBe('SAFETY_BLOCKED');
    expect(reasons.join(' | ')).toContain('расстройства пищевого поведения');
    expect(reasons.join(' | ')).toContain('хроническое заболевание');
    expect(reasons).toHaveLength(2);
  });

  it('PATCH /users/me/weight меняет kcalTarget в том же расчёте', async () => {
    const session = await authed(app, { email: testEmail('nutrition-weight'), password: 'Test-Pass-2026', displayName: 'Вес меняется' });
    await saveProfile(session, profileWoman);
    await putAuthed(app, session, '/users/me/preferences').send({ goals: ['BALANCED'] }).expect(200);

    const before = (await getAuthed(app, session, '/nutrition/targets').expect(200)).body as NutritionView;

    const weightResponse = await patchAuthed(app, session, '/users/me/weight').send({ weightKg: 75 }).expect(200);
    const weightBody = weightResponse.body as { weightKg: number; kcalTarget: number };
    expect(weightBody.weightKg).toBe(75);

    const after = (await getAuthed(app, session, '/nutrition/targets').expect(200)).body as NutritionView;
    const age = ageAt(BIRTH_WOMAN, new Date());
    expect(after.bmrKcal).toBe(Math.round(expectedBmr(75, 168, age, 'FEMALE')));
    expect(after.kcalTarget).toBe(Math.round(expectedBmr(75, 168, age, 'FEMALE') * 1.65));
    expect(after.kcalTarget).toBeGreaterThan(before.kcalTarget!);

    const row = await app.prisma.userProfile.findUnique({ where: { userId: session.user!.id } });
    expect(Number(row?.weightKg)).toBe(75);
  });

  it('GET /nutrition/rules публично раскрывает коэффициенты и границы', async () => {
    const response = await app.http().get(api('/nutrition/rules')).expect(200);
    const body = response.body as Record<string, unknown>;

    expect(body.formula).toBe('Mifflin–St Jeor');
    expect(body.approximate).toBe(true);
    expect((body.activityFactors as Record<string, number>).MODERATE).toBe(1.55);
    expect((body.macroRules as { limits: Record<string, number> }).limits.kcalMinAdultFemale).toBe(1600);
    expect((body.safetyLimits as Record<string, number>).adultMinAgeYears).toBe(18);
    expect(body.noDeficitPolicy).toContain('не назначает дефицит');
    expect(body.goals).toContain('BALANCED');
  });

  it('несуществующий enum в preview — 422 VALIDATION_ERROR с деталями', async () => {
    const response = await app.http().post(api('/nutrition/preview')).send({
      birthDate: '1990-05-15',
      sex: 'OTHER',
      heightCm: 168,
      weightKg: 68.4,
      goals: ['BALANCED'],
    }).expect(422);
    const error = (response.body as ApiErrorBody).error;
    expect(error?.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(error?.details)).toBe(true);
  });

  it('preview без роста и веса — 422 с подсказкой у heightCm', async () => {
    const response = await app.http().post(api('/nutrition/preview')).send({
      birthDate: '1990-05-15',
      sex: 'FEMALE',
      goals: ['BALANCED'],
    }).expect(422);
    const details = ((response.body as ApiErrorBody).error?.details ?? []) as { path: string; message: string }[];
    expect(details.some((item) => item.path === 'heightCm')).toBe(true);
    expect(JSON.stringify(details)).toContain('хотя бы один параметр');
  });

  it('цели из preferences влияют на targets только у этого пользователя', async () => {
    const first = await authed(app, { email: testEmail('nutrition-iso-a'), password: 'Test-Pass-2026', displayName: 'Альфа' });
    const second = await authed(app, { email: testEmail('nutrition-iso-b'), password: 'Test-Pass-2026', displayName: 'Бета' });
    await registerUser(app, { email: testEmail('nutrition-iso-c'), password: 'Test-Pass-2026', displayName: 'Вега' });

    await saveProfile(first, profileWoman);
    await saveProfile(second, profileMan);
    await putAuthed(app, first, '/users/me/preferences').send({ goals: ['ACTIVE_FUEL'] }).expect(200);
    await putAuthed(app, second, '/users/me/preferences').send({ goals: ['VARIETY'] }).expect(200);

    const firstBody = (await getAuthed(app, first, '/nutrition/targets').expect(200)).body as NutritionView;
    const secondBody = (await getAuthed(app, second, '/nutrition/targets').expect(200)).body as NutritionView;

    expect(firstBody.goals).toEqual(['ACTIVE_FUEL']);
    expect(secondBody.goals).toEqual(['VARIETY']);
    expect(firstBody.macros!.proteinPct).toBe(secondBody.macros!.proteinPct);
    expect(firstBody.kcalTarget).not.toBe(secondBody.kcalTarget);
  });
});
