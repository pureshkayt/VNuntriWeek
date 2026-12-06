import { describe, expect, it } from 'vitest';

import type { UnitView } from '../types.js';
import {
  ceilToInt,
  packagesNeeded,
  quantityToGrams,
  roundToInt,
  roundToTenth,
  scaleQuantity,
  unitToGrams,
} from './conversion.js';

const gramUnit: UnitView = { id: 'u1', code: 'G', nameRu: 'грамм', kind: 'MASS', gramsEquivalent: 1, mlEquivalent: null };
const kgUnit: UnitView = { id: 'u2', code: 'KG', nameRu: 'килограмм', kind: 'MASS', gramsEquivalent: 1000, mlEquivalent: null };
const mlUnit: UnitView = { id: 'u3', code: 'ML', nameRu: 'миллилитр', kind: 'VOLUME', gramsEquivalent: null, mlEquivalent: 1 };
const cupUnit: UnitView = { id: 'u4', code: 'CUP', nameRu: 'стакан', kind: 'VOLUME', gramsEquivalent: null, mlEquivalent: 250 };
const pinchUnit: UnitView = { id: 'u5', code: 'PINCH', nameRu: 'щепотка', kind: 'OTHER', gramsEquivalent: null, mlEquivalent: null };
const pieceUnit: UnitView = { id: 'u6', code: 'PCS', nameRu: 'штука', kind: 'PIECE', gramsEquivalent: 120, mlEquivalent: null };

describe('перевод единиц в граммы', () => {
  it('массовые единицы используют точный справочный вес', () => {
    expect(unitToGrams(gramUnit)).toBe(1);
    expect(unitToGrams(kgUnit)).toBe(1000);
    expect(quantityToGrams(2, kgUnit)).toEqual({ grams: 2000, approximate: false });
    expect(quantityToGrams(1, pieceUnit)).toEqual({ grams: 120, approximate: false });
  });

  it('объёмные единицы помечаются как приближение', () => {
    expect(unitToGrams(mlUnit)).toBe(1);
    expect(unitToGrams(cupUnit)).toBe(250);
    expect(quantityToGrams(250, mlUnit)).toEqual({ grams: 250, approximate: true });
    expect(quantityToGrams(2, cupUnit)).toEqual({ grams: 500, approximate: true });
  });

  it('единица без справочного веса возвращает null вместо выдуманного числа', () => {
    expect(unitToGrams(pinchUnit)).toBeNull();
    expect(quantityToGrams(3, pinchUnit)).toBeNull();
    expect(unitToGrams(undefined)).toBeNull();
    expect(quantityToGrams(3, undefined)).toBeNull();
  });

  it('масса единицы ингредиента спасает «штуку», но помечается как приближение', () => {
    const eggPiece: UnitView = { id: 'u7', code: 'PCS', nameRu: 'штука', kind: 'PIECE', gramsEquivalent: null, mlEquivalent: null };
    expect(quantityToGrams(2, eggPiece, 65)).toEqual({ grams: 130, approximate: true });
    expect(quantityToGrams(0.5, eggPiece, 65)).toEqual({ grams: 32.5, approximate: true });
    // Справочный вес самой единицы важнее справочной массы ингредиента.
    expect(quantityToGrams(1, pieceUnit, 999)).toEqual({ grams: 120, approximate: false });
    // Ноль и null в справочной массе не превращаются в выдуманный вес.
    expect(quantityToGrams(2, eggPiece, 0)).toBeNull();
    expect(quantityToGrams(2, eggPiece, null)).toBeNull();
  });
});

describe('масштабирование порций', () => {
  it('точное масштабирование без округления', () => {
    expect(scaleQuantity(300, 4, 6)).toBe(450);
    expect(scaleQuantity(1, 3, 1)).toBeCloseTo(1 / 3, 12);
  });

  it('ноль порций — ошибка, а не бесконечность', () => {
    expect(() => scaleQuantity(300, 0, 4)).toThrow(Error);
    expect(() => scaleQuantity(300, 4, 0)).toThrow(Error);
  });
});

describe('округление и число упаковок', () => {
  it('ceilToInt устойчив к двоичной погрешности', () => {
    expect(ceilToInt(2.0000000001)).toBe(2);
    expect(ceilToInt(2.000001)).toBe(3);
    expect(ceilToInt(1.9999999)).toBe(2);
    expect(roundToInt(2.4999)).toBe(2);
    expect(roundToInt(2.5)).toBe(3);
    expect(roundToTenth(1.24)).toBe(1.2);
  });

  it('650 г филе требуют две упаковки по 500 г', () => {
    expect(packagesNeeded(650, 500)).toBe(2);
    expect(packagesNeeded(1000, 500)).toBe(2);
    expect(packagesNeeded(1001, 500)).toBe(3);
    expect(packagesNeeded(1300, 500)).toBe(3);
  });

  it('меньший спрос всё равно требует одну упаковку', () => {
    expect(packagesNeeded(120, 500)).toBe(1);
    expect(packagesNeeded(0, 500)).toBe(1);
  });

  it('нулевой вес упаковки — ошибка конфигурации', () => {
    expect(() => packagesNeeded(650, 0)).toThrow(Error);
    expect(() => packagesNeeded(650, -500)).toThrow(Error);
  });
});
