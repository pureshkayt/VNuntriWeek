/**
 * Временный скрипт калибровки: масса и калорийность каждого сид-рецепта
 * + проверка попадания в правдоподобные диапазоны на порцию.
 * Логика перевода единиц — копия quantityToGrams из packages/domain/src/units/conversion.ts
 * (сам пакет не импортируем: seed-data содержит "плоские" seed-типы, а не UnitView).
 */
import { ingredients, recipes, units } from '../seed-data.js';

const unitByCode = new Map(units.map((u) => [u.code, u]));
const ingByCode = new Map(ingredients.map((i) => [i.code, i]));

interface QtyGrams {
  grams: number;
  approximate: boolean;
  unresolved: boolean;
}

function quantityToGrams(quantity: number, unitCode: string, ingredientCode: string): QtyGrams {
  const unit = unitByCode.get(unitCode);
  const ing = ingByCode.get(ingredientCode);
  const mass = ing?.unitMassGrams ?? null;

  if (unit && unit.gramsEquivalent !== null && unit.gramsEquivalent > 0) {
    return { grams: quantity * unit.gramsEquivalent, approximate: false, unresolved: false };
  }
  if (unit && unit.kind === 'VOLUME' && unit.mlEquivalent !== null && unit.mlEquivalent > 0) {
    return { grams: quantity * unit.mlEquivalent, approximate: true, unresolved: false };
  }
  if (unit && unit.kind === 'VOLUME' && unit.gramsEquivalent === null) {
    return { grams: quantity, approximate: true, unresolved: false };
  }
  if (mass !== null && mass > 0) {
    return { grams: quantity * mass, approximate: true, unresolved: false };
  }
  return { grams: 0, approximate: true, unresolved: true };
}

// Диапазоны бытовой порции: [мин г, макс г, мин ккал, макс ккал] на 1 порцию.
const RANGES: Record<string, [number, number, number, number]> = {
  BREAKFAST: [250, 450, 280, 520],
  SOUP: [300, 450, 180, 420],
  MAIN: [250, 450, 300, 650],
  SIDE: [150, 300, 150, 420],
  SALAD: [120, 250, 90, 320],
  SNACK: [100, 250, 140, 380],
  DESSERT: [100, 220, 150, 420],
  // Для SAUCE и DRINK бытовых диапазонов в задании нет — помечаем как вне классификации.
};

interface Row {
  slug: string;
  titleRu: string;
  category: string;
  servingsDefault: number;
  totalGrams: number;
  gramsPerServing: number;
  kcalPerServing: number;
  kcalPer100g: number;
  verdict: string;
  unresolved: string[];
}

const rows: Row[] = [];

for (const r of recipes) {
  let totalGrams = 0;
  let totalKcal = 0;
  const unresolved: string[] = [];

  for (const ri of r.ingredients) {
    const q = quantityToGrams(ri.quantity, ri.unitCode, ri.ingredientCode);
    totalGrams += q.grams;
    if (q.unresolved) unresolved.push(`${ri.ingredientCode}/${ri.unitCode}`);
    const n = ingByCode.get(ri.ingredientCode)?.nutrition ?? null;
    if (n) totalKcal += (n.kcal * q.grams) / 100;
  }

  const gramsPerServing = Math.round(totalGrams / r.servingsDefault);
  const kcalPerServing = Math.round(totalKcal / r.servingsDefault);
  const range = RANGES[r.category];

  let verdict: string;
  if (!range) {
    verdict = 'НЕТ ДИАПАЗОНА (SAUCE/DRINK)';
  } else {
    const [gMin, gMax, kMin, kMax] = range;
    const problems: string[] = [];
    if (gramsPerServing < gMin) problems.push(`масса ${gramsPerServing} < ${gMin}`);
    if (gramsPerServing > gMax) problems.push(`масса ${gramsPerServing} > ${gMax}`);
    if (kcalPerServing < kMin) problems.push(`ккал ${kcalPerServing} < ${kMin}`);
    if (kcalPerServing > kMax) problems.push(`ккал ${kcalPerServing} > ${kMax}`);
    verdict = problems.length ? `ВНЕ: ${problems.join('; ')}` : 'OK';
  }

  rows.push({
    slug: r.slug,
    titleRu: r.titleRu,
    category: r.category,
    servingsDefault: r.servingsDefault,
    totalGrams: Math.round(totalGrams),
    gramsPerServing,
    kcalPerServing,
    kcalPer100g: totalGrams > 0 ? Math.round((totalKcal / totalGrams) * 100) : 0,
    verdict,
    unresolved,
  });
}

for (const r of rows) {
  console.log(
    `${r.titleRu}\t${r.category}\tsv=${r.servingsDefault}\ttotal=${r.totalGrams}g\t` +
      `perServ=${r.gramsPerServing}g\tkcal/serv=${r.kcalPerServing}\tkcal/100g=${r.kcalPer100g}\t${r.verdict}` +
      (r.unresolved.length ? `\tUNRESOLVED: ${r.unresolved.join(',')}` : ''),
  );
}

const outOfRange = rows.filter((r) => r.verdict !== 'OK');
console.log(`\nrecipes: ${rows.length}, вне диапазона: ${outOfRange.length}`);
for (const r of outOfRange) console.log(`  - ${r.titleRu} [${r.category}]: ${r.verdict}`);

// Справочно: среднее по категории (для сверки с целью 2234 ккал/сутки на человека).
const byCat = new Map<string, { n: number; kcal: number }>();
for (const r of rows) {
  const cur = byCat.get(r.category) ?? { n: 0, kcal: 0 };
  cur.n += 1;
  cur.kcal += r.kcalPerServing;
  byCat.set(r.category, cur);
}
console.log('\nсреднее ккал/порцию по категории:');
for (const [cat, v] of byCat) console.log(`  ${cat}: ${Math.round(v.kcal / v.n)} (n=${v.n})`);
