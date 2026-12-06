import { describe, expect, it } from 'vitest';

import { PRICE_FRESHNESS } from '@nutriweek/shared';
import { NOW } from '../testing/fixtures.js';
import { ageInHours, evaluateFreshness } from './freshness.js';

const hoursAfter = (hours: number): Date => new Date(NOW.getTime() + hours * 3_600_000);

describe('возраст записи о цене', () => {
  it('возраст считается в часах с одним знаком после запятой', () => {
    expect(ageInHours(NOW, NOW)).toBe(0);
    expect(ageInHours(hoursAfter(-2), NOW)).toBe(2);
    expect(ageInHours(hoursAfter(-2.5), NOW)).toBe(2.5);
    expect(ageInHours(hoursAfter(-1.2345), NOW)).toBe(1.2);
  });

  it('отрицательный возраст означает будущую дату', () => {
    expect(ageInHours(hoursAfter(5), NOW)).toBe(-5);
  });

  it('нет данных о времени получения — возраст не вычисляется', () => {
    expect(Number.isNaN(ageInHours(new Date('not-a-date'), NOW))).toBe(true);
  });
});

describe('оценка актуальности цены', () => {
  it('свежая цена из официального источника', () => {
    const info = evaluateFreshness(hoursAfter(-3), NOW, 'OFFICIAL_API');
    expect(info).toEqual({ ageHours: 3, state: 'FRESH', demo: false, usable: true, labelRu: 'Цена актуальна (3 ч)' });
  });

  it('цена старше суток, но в пределах порога — предупреждение', () => {
    const info = evaluateFreshness(hoursAfter(-30), NOW, 'PARTNER_API');
    expect(info.state).toBe('WARN');
    expect(info.usable).toBe(true);
    expect(info.labelRu).toBe('Цене 30 ч — проверьте перед покупкой');
  });

  it('цена старше порога актуальности помечается устаревшей, но остаётся в расчёте', () => {
    const info = evaluateFreshness(hoursAfter(-60), NOW, 'USER_IMPORT');
    expect(info.state).toBe('STALE');
    expect(info.usable).toBe(true);
    expect(info.labelRu).toContain('может быть неактуальной');
  });

  it('цена старше максимально полезного возраста не участвует в расчёте корзины', () => {
    const info = evaluateFreshness(hoursAfter(-(PRICE_FRESHNESS.maxUsefulAgeHours + 32)), NOW, 'OFFICIAL_API');
    expect(info.state).toBe('UNUSABLE');
    expect(info.usable).toBe(false);
    expect(info.labelRu).toContain('не используется');
  });

  it('границы порогов: ровно 48 ч — ещё не устарела, ровно 168 ч — ещё используется', () => {
    expect(evaluateFreshness(hoursAfter(-48), NOW, 'OFFICIAL_API').state).toBe('WARN');
    expect(evaluateFreshness(hoursAfter(-PRICE_FRESHNESS.maxUsefulAgeHours), NOW, 'OFFICIAL_API').state).toBe('STALE');
    expect(evaluateFreshness(hoursAfter(-PRICE_FRESHNESS.warnAfterHours), NOW, 'OFFICIAL_API').state).toBe('FRESH');
  });

  it('будущая дата получения — источник неисправен', () => {
    const info = evaluateFreshness(hoursAfter(5), NOW, 'OFFICIAL_API');
    expect(info.ageHours).toBe(-5);
    expect(info.state).toBe('UNUSABLE');
    expect(info.usable).toBe(false);
    expect(info.labelRu).toContain('из будущего');
  });

  it('отсутствие времени получения делает запись непригодной', () => {
    const info = evaluateFreshness(new Date('not-a-date'), NOW, 'MANUAL');
    expect(info.state).toBe('UNUSABLE');
    expect(info.usable).toBe(false);
    expect(info.labelRu).toBe('Нет данных о времени получения цены');
  });

  it('демонстрационный источник помечается всегда', () => {
    const info = evaluateFreshness(NOW, NOW, 'DEMO');
    expect(info.demo).toBe(true);
    expect(info.usable).toBe(true);
    expect(info.labelRu).toContain('Демо-цена');
  });

  it('демонстрационная цена с индивидуальным порогом устаревания', () => {
    const info = evaluateFreshness(hoursAfter(-5), NOW, 'DEMO', 0);
    expect(info.state).toBe('STALE');
    expect(info.demo).toBe(true);
    expect(info.usable).toBe(true);
  });

  it('индивидуальный порог сети учитывается вместо значения по умолчанию', () => {
    const info = evaluateFreshness(hoursAfter(-20), NOW, 'PARTNER_API', 12);
    expect(info.state).toBe('STALE');
    expect(info.ageHours).toBe(20);
  });

  it('статусы строго упорядочены по возрасту', () => {
    const states = [1, 20, 30, 60, 200].map((hours) => evaluateFreshness(hoursAfter(-hours), NOW, 'OFFICIAL_API').state);
    expect(states).toEqual(['FRESH', 'FRESH', 'WARN', 'STALE', 'UNUSABLE']);
  });
});
