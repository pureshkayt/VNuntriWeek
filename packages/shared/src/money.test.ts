import { describe, expect, it } from 'vitest';

import {
  RUB_IN_KOPECKS,
  assertIntegerKopecks,
  formatGrams,
  formatInteger,
  formatMillilitres,
  formatMinutes,
  formatPercent,
  formatRubles,
  kopecksToRubles,
  rublesToKopecks,
  trimNumber,
  unitPriceKopecks,
} from './money.js';

describe('копейки как целые числа', () => {
  it('рубли → копейки без ошибок двоичной арифметики', () => {
    expect(rublesToKopecks(6000)).toBe(600_000);
    expect(rublesToKopecks(199.99)).toBe(19_999);
    expect(rublesToKopecks(0.07)).toBe(7);
    expect(rublesToKopecks(1234.56)).toBe(123_456);
  });

  it('копейки → рубли возвращают не более двух знаков', () => {
    expect(kopecksToRubles(600_000)).toBe(6000);
    expect(kopecksToRubles(19_999)).toBe(199.99);
    expect(kopecksToRubles(1)).toBe(0.01);
  });

  it('assertIntegerKopecks отклоняет дробные и отрицательные значения', () => {
    expect(assertIntegerKopecks(12_345)).toBe(12_345);
    expect(() => assertIntegerKopecks(12_345.5)).toThrow(RangeError);
    expect(() => assertIntegerKopecks(-1)).toThrow(RangeError);
    expect(() => assertIntegerKopecks(Number.NaN)).toThrow(RangeError);
  });

  it('RUB_IN_KOPECKS — единственная константа пересчёта', () => {
    expect(RUB_IN_KOPECKS).toBe(100);
  });
});

describe('цена за базовую единицу (учёт упаковок)', () => {
  it('делит цену на вес упаковки и округляет вверх', () => {
    // 29.90 ₽ за упаковку 650 г → 46 к./г (консервативно)
    expect(unitPriceKopecks(29_900, 650)).toBe(46);
    expect(unitPriceKopecks(30_000, 500)).toBe(60);
    expect(unitPriceKopecks(1_000, 3)).toBe(334);
  });

  it('не принимает нулевой или отрицательный вес упаковки', () => {
    expect(() => unitPriceKopecks(1000, 0)).toThrow(RangeError);
    expect(() => unitPriceKopecks(1000, -500)).toThrow(RangeError);
    expect(() => unitPriceKopecks(1000.5, 500)).toThrow(RangeError);
  });

  it('большая упаковка по низкой цене за единицу дешевле меньшей', () => {
    const small = unitPriceKopecks(12_900, 400); // 33 к./г
    const large = unitPriceKopecks(21_900, 900); // 25 к./г
    expect(large).toBeLessThan(small);
  });
});

describe('форматирование для интерфейса ru-RU', () => {
  it('рубли форматируются с разделителями разрядов', () => {
    expect(formatRubles(600_000)).toBe('6 000 ₽');
    expect(formatRubles(1_234_500)).toBe('12 345 ₽');
    expect(formatRubles(10_050)).toBe('100 ₽ 50 к.');
    expect(formatRubles(0)).toBe('0 ₽');
  });

  it('форматирует числа, проценты, граммы и время', () => {
    expect(formatInteger(-1234567)).toBe('-1 234 567');
    expect(formatPercent(0.25)).toBe('25 %');
    expect(formatPercent(0.3335, 1)).toBe('33.4 %');
    expect(trimNumber(1.5)).toBe('1,5');
    expect(formatGrams(650)).toBe('650 г');
    expect(formatGrams(1250)).toBe('1,25 кг');
    expect(formatMillilitres(250)).toBe('250 мл');
    expect(formatMillilitres(1500)).toBe('1,5 л');
    expect(formatMinutes(45)).toBe('45 мин');
    expect(formatMinutes(95)).toBe('1 ч 35 мин');
  });

  it('отклоняет неконечные значения при форматировании', () => {
    expect(() => formatGrams(Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => formatMinutes(-5)).toThrow(RangeError);
    expect(() => formatPercent(Number.NaN)).toThrow(RangeError);
  });
});
