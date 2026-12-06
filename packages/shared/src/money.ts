/**
 * Денежные вычисления в целых копейках.
 * Никаких float в бизнес-расчётах стоимости: только целые числа и явное округление.
 */

export const RUB_IN_KOPECKS = 100;

export type Kopecks = number;

export function assertIntegerKopecks(value: number, label = 'kopecks'): number {
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    throw new RangeError(`${label} должно быть целым числом копеек, получено: ${value}`);
  }
  if (value < 0) {
    throw new RangeError(`${label} не может быть отрицательным: ${value}`);
  }
  return value;
}

/** Округление значения в рублях до копеек (12.99 -> 1299). Только на границе импорта данных. */
export function rublesToKopecks(rubles: number): Kopecks {
  if (!Number.isFinite(rubles)) throw new RangeError('значение в рублях должно быть конечным');
  return Math.round(rubles * RUB_IN_KOPECKS);
}

export function kopecksToRubles(kopecks: Kopecks): number {
  assertIntegerKopecks(kopecks);
  return Math.round((kopecks / RUB_IN_KOPECKS) * 100) / 100;
}

/** Цена за 1 базовой единицы (г/мл) в копейках, округлённая вверх — консервативно для бюджета. */
export function unitPriceKopecks(priceKopecks: number, packageBaseUnits: number): number {
  assertIntegerKopecks(priceKopecks, 'priceKopecks');
  if (!Number.isFinite(packageBaseUnits) || packageBaseUnits <= 0) {
    throw new RangeError(`packageBaseUnits должно быть > 0, получено: ${packageBaseUnits}`);
  }
  return Math.ceil(priceKopecks / packageBaseUnits);
}

/** «1 234 ₽ 50 к.» / «1 234 ₽». */
export function formatRubles(kopecks: Kopecks): string {
  assertIntegerKopecks(kopecks);
  const rubles = Math.floor(kopecks / RUB_IN_KOPECKS);
  const rest = ((kopecks % RUB_IN_KOPECKS) + RUB_IN_KOPECKS) % RUB_IN_KOPECKS;
  const rublesText = formatInteger(rubles);
  return rest > 0 ? `${rublesText} ₽ ${String(rest).padStart(2, '0')} к.` : `${rublesText} ₽`;
}

export function formatInteger(value: number): string {
  const sign = value < 0 ? '-' : '';
  const digits = String(Math.abs(Math.trunc(value)));
  return sign + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function formatPercent(fraction: number, digits = 0): string {
  if (!Number.isFinite(fraction)) throw new RangeError('fraction не конечна');
  return `${(fraction * 100).toFixed(digits)} %`;
}

export function trimNumber(value: number): string {
  return String(Math.round(value * 100) / 100).replace('.', ',');
}

export function formatGrams(grams: number): string {
  if (!Number.isFinite(grams)) throw new RangeError('grams не конечны');
  if (grams >= 1000) return `${trimNumber(grams / 1000)} кг`;
  return `${trimNumber(Math.round(grams))} г`;
}

export function formatMillilitres(ml: number): string {
  if (!Number.isFinite(ml)) throw new RangeError('ml не конечен');
  if (ml >= 1000) return `${trimNumber(ml / 1000)} л`;
  return `${trimNumber(Math.round(ml))} мл`;
}

export function formatMinutes(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes < 0) throw new RangeError('minutes некорректны');
  const total = Math.round(minutes);
  if (total < 60) return `${total} мин`;
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return rest === 0 ? `${hours} ч` : `${hours} ч ${rest} мин`;
}
