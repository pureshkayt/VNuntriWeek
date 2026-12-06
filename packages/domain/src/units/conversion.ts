/**
 * Перевод рецептурных единиц в базовые единицы покупки (граммы / миллилитры)
 * и правила округления.
 *
 * Дисциплина округления (единая для всего продукта):
 *  - граммы массы никогда не округляются вниз: неполная упаковка покупается целиком;
 *  - перед округлением величина нормализуется до 1e-6, чтобы накопленная
 *    погрешность float (300.00000000004) не превращалась в лишний грамм;
 *  - деньги всегда целые копейки (packages × unitPriceKopecks);
 *  - энергетическая ценность округляется до 1 ккал, макронутриенты — до 1 г.
 */

import type { UnitView } from '../types.js';

const EPSILON = 1e-6;

export function ceilToInt(value: number): number {
  const normalized = Math.round(value / EPSILON) * EPSILON;
  return Math.ceil(normalized);
}

export function roundToInt(value: number): number {
  const normalized = Math.round(value / EPSILON) * EPSILON;
  return Math.round(normalized);
}

export function roundToTenth(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Сколько граммов весит одна базовая единица измерения.
 * null — конвертация неизвестна (например, «щепотка» без справочного веса).
 */
export function unitToGrams(unit: UnitView | undefined): number | null {
  if (!unit) return null;
  if (unit.gramsEquivalent !== null && unit.gramsEquivalent > 0) return unit.gramsEquivalent;
  // Для объёмных единиц (мл) считаем 1 мл ≈ 1 г только если масса не указана:
  // это явное приближение, помечаемое как approximate в вызывающем коде.
  if (unit.kind === 'VOLUME' && unit.mlEquivalent !== null && unit.mlEquivalent > 0) {
    return unit.mlEquivalent;
  }
  return null;
}

export interface QuantityInGrams {
  grams: number;
  /** false — точный справочный вес единицы; true — приближение (1 мл ≈ 1 г или справочная масса ингредиента). */
  approximate: boolean;
}

/**
 * Перевод рецептурного количества в граммы.
 *
 * Порядок опор: справочный вес единицы → объём единицы (1 мл ≈ 1 г) →
 * справочная масса одной единицы конкретного ингредиента (например,
 * «шт» для яйца = 55 г). Если ни одна опора не найдена — null: выдумывать
 * вес мы не вправе, позиция честно помечается как непереводимая.
 */
export function quantityToGrams(
  quantity: number,
  unit: UnitView | undefined,
  ingredientUnitMassGrams: number | null | undefined = null,
): QuantityInGrams | null {
  if (unit && unit.gramsEquivalent !== null && unit.gramsEquivalent > 0) {
    return { grams: quantity * unit.gramsEquivalent, approximate: false };
  }
  if (unit && unit.kind === 'VOLUME' && unit.mlEquivalent !== null && unit.mlEquivalent > 0) {
    return { grams: quantity * unit.mlEquivalent, approximate: true };
  }
  if (unit && unit.kind === 'VOLUME' && unit.gramsEquivalent === null) {
    // Явное допущение: плотность не известна.
    return { grams: quantity, approximate: true };
  }
  if (ingredientUnitMassGrams !== null && ingredientUnitMassGrams !== undefined && ingredientUnitMassGrams > 0) {
    return { grams: quantity * ingredientUnitMassGrams, approximate: true };
  }
  return null;
}

/** Точное масштабирование количества под другое число порций (без округления). */
export function scaleQuantity(quantity: number, servingsDefault: number, servings: number): number {
  if (servingsDefault <= 0) {
    throw new Error(`servingsDefault должен быть положительным, получено ${servingsDefault}`);
  }
  if (servings <= 0) {
    throw new Error(`servings должен быть положительным, получено ${servings}`);
  }
  return (quantity * servings) / servingsDefault;
}

/**
 * Число упаковок, необходимых чтобы покрыть спрос.
 * Основа — базовые единицы упаковки (packageQuantity в граммах/мл товара).
 */
export function packagesNeeded(requiredBaseUnits: number, packageBaseUnits: number): number {
  if (packageBaseUnits <= 0) {
    throw new Error(`packageBaseUnits должен быть положительным, получено ${packageBaseUnits}`);
  }
  return Math.max(1, ceilToInt(requiredBaseUnits / packageBaseUnits));
}
