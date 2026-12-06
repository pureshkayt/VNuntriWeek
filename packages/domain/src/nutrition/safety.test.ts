import { describe, expect, it } from 'vitest';

import type { ProfileSnapshot } from '../types.js';
import { STANDING_NOTICES, ageYearsAt, evaluateSafety } from './safety.js';

const AS_OF = new Date('2026-03-10T00:00:00.000Z');

function profile(overrides: Partial<ProfileSnapshot> = {}): ProfileSnapshot {
  return {
    birthDate: new Date('1991-03-10T00:00:00.000Z'),
    ageYears: 35,
    sex: 'MALE',
    heightCm: 180,
    weightKg: 80,
    activityLevel: 'LIGHT',
    jobActivity: 'SEDENTARY',
    trainingPerWeek: 0,
    trainingIntensity: 'LOW',
    isPregnantOrLactating: false,
    hasChronicDisease: false,
    hasEatingDisorderHistory: false,
    ...overrides,
  };
}

describe('возраст на дату', () => {
  it('день рождения ещё не наступил', () => {
    expect(ageYearsAt(new Date('1991-03-10T00:00:00.000Z'), new Date('2026-03-09T00:00:00.000Z'))).toBe(34);
  });

  it('день рождения ровно сегодня', () => {
    expect(ageYearsAt(new Date('1991-03-10T00:00:00.000Z'), AS_OF)).toBe(35);
  });
});

describe('правила безопасности персональных норм', () => {
  it('взрослый без медицинских флагов — расчёт разрешён', () => {
    const decision = evaluateSafety(profile(), AS_OF);
    expect(decision.allowed).toBe(true);
    expect(decision.ageYears).toBe(35);
    expect(decision.blockedReasons).toEqual([]);
    expect(decision.notices.length).toBeGreaterThanOrEqual(STANDING_NOTICES.length);
  });

  it('совершеннолетие ровно в 18 лет разрешает расчёт', () => {
    const decision = evaluateSafety(profile({ birthDate: new Date('2008-03-10T00:00:00.000Z') }), AS_OF);
    expect(decision.ageYears).toBe(18);
    expect(decision.allowed).toBe(true);
  });

  it('пользователю меньше 18 лет — персональные калории не выдаются', () => {
    const decision = evaluateSafety(profile({ birthDate: new Date('2009-03-11T00:00:00.000Z') }), AS_OF);
    expect(decision.ageYears).toBe(16);
    expect(decision.allowed).toBe(false);
    expect(decision.blockedReasons.join(' ')).toContain('младше 18');
    expect(decision.notices.join(' ')).toContain('общий подбор рецептов');
  });

  it('возраст вне диапазона модели блокирует расчёт', () => {
    const decision = evaluateSafety(profile({ birthDate: new Date('1920-01-01T00:00:00.000Z') }), AS_OF);
    expect(decision.allowed).toBe(false);
    expect(decision.blockedReasons.join(' ')).toContain('вне диапазона модели');
  });

  it('дата рождения в будущем — ошибка данных', () => {
    const decision = evaluateSafety(profile({ birthDate: new Date('2030-01-01T00:00:00.000Z') }), AS_OF);
    expect(decision.allowed).toBe(false);
    expect(decision.blockedReasons.join(' ')).toContain('в будущем');
  });

  it('некорректная дата рождения не приводится к числам', () => {
    const decision = evaluateSafety(profile({ birthDate: new Date('не дата') }), AS_OF);
    expect(decision.allowed).toBe(false);
    expect(decision.ageYears).toBeNull();
    expect(decision.blockedReasons.join(' ')).toContain('дата рождения');
  });

  it('беременность и лактация — лечебный рацион не формируется', () => {
    const decision = evaluateSafety(profile({ isPregnantOrLactating: true }), AS_OF);
    expect(decision.allowed).toBe(false);
    expect(decision.blockedReasons.join(' ')).toContain('Беременность');
  });

  it('хроническое заболевание — числовые ориентиры недоступны', () => {
    const decision = evaluateSafety(profile({ hasChronicDisease: true }), AS_OF);
    expect(decision.allowed).toBe(false);
    expect(decision.blockedReasons.join(' ')).toContain('хроническое заболевание');
  });

  it('анамнез РПП — калории и БЖУ не отображаются', () => {
    const decision = evaluateSafety(profile({ hasEatingDisorderHistory: true }), AS_OF);
    expect(decision.allowed).toBe(false);
    expect(decision.blockedReasons.join(' ')).toContain('расстройства пищевого поведения');
  });

  it('три медицинских флага суммируются в причинах', () => {
    const decision = evaluateSafety(
      profile({ isPregnantOrLactating: true, hasChronicDisease: true, hasEatingDisorderHistory: true }),
      AS_OF,
    );
    expect(decision.blockedReasons.length).toBe(3);
  });

  it('без роста и веса расчёт невозможен', () => {
    const decision = evaluateSafety(profile({ heightCm: null, weightKg: null }), AS_OF);
    expect(decision.allowed).toBe(false);
    expect(decision.blockedReasons.join(' ')).toContain('ни рост, ни вес');
  });

  it('достаточно одного из двух антропометрических значений', () => {
    const decision = evaluateSafety(profile({ heightCm: null }), AS_OF);
    expect(decision.allowed).toBe(true);
  });

  it('рост и вес вне допустимых диапазонов блокируются', () => {
    const tall = evaluateSafety(profile({ heightCm: 245 }), AS_OF);
    expect(tall.blockedReasons.join(' ')).toContain('Рост 245 см');
    const light = evaluateSafety(profile({ weightKg: 30 }), AS_OF);
    expect(light.blockedReasons.join(' ')).toContain('Вес 30 кг');
  });

  it('постоянные дисклеймеры присутствуют всегда', () => {
    const decision = evaluateSafety(profile(), AS_OF);
    for (const notice of STANDING_NOTICES) {
      expect(decision.notices).toContain(notice);
    }
  });
});
