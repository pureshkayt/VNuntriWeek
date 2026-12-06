/**
 * Временный скрипт калибровки: ккал/порцию по данным seed-data.ts.
 * Формула как в домене: grams = quantity × unitGrams(или ml, или unitMassGrams);
 * kcal = Σ(grams × kcal/100) / servingsDefault.
 */
import { ingredients, recipes, units } from '../seed-data';

const unitById = new Map(units.map((u) => [u.code, u]));
const ingById = new Map(ingredients.map((i) => [i.code, i]));

function gramsOf(quantity: number, unitCode: string, unitMassGrams?: number | null): number | null {
  const u = unitById.get(unitCode);
  if (!u) return null;
  if (u.gramsEquivalent !== null && u.gramsEquivalent > 0) return quantity * u.gramsEquivalent;
  if (u.kind === 'VOLUME' && u.mlEquivalent !== null && u.mlEquivalent > 0) return quantity * u.mlEquivalent;
  if (u.kind === 'VOLUME' && u.gramsEquivalent === null) return quantity;
  if (unitMassGrams != null && unitMassGrams > 0) return quantity * unitMassGrams;
  return null;
}

const filter = process.argv[2] ?? '';
const detail = process.argv.includes('--detail');

for (const r of recipes) {
  if (filter && !r.slug.includes(filter)) continue;
  let kcal = 0;
  let mass = 0;
  for (const ri of r.ingredients) {
    const ing = ingById.get(ri.ingredientCode);
    const g = gramsOf(ri.quantity, ri.unitCode, ing?.unitMassGrams);
    if (g === null || !ing?.nutrition) continue;
    kcal += (g * ing.nutrition.kcal) / 100;
    mass += g;
  }
  const perServing = Math.round(kcal / r.servingsDefault);
  console.log(`${r.slug}\t${r.servingsDefault} порц.\t≈${perServing} ккал/порц.\tмасса≈${Math.round(mass)}г`);
  if (detail) {
    for (const ri of r.ingredients) {
      const ing = ingById.get(ri.ingredientCode);
      const g = gramsOf(ri.quantity, ri.unitCode, ing?.unitMassGrams);
      const k = ing?.nutrition?.kcal;
      const line = `${ri.ingredientCode} ${ri.quantity}${ri.unitCode}` + (ing?.unitMassGrams ? ` (${ing.unitMassGrams}г/шт)` : '');
      console.log(`   ${line}${g !== null ? ` = ${g.toFixed(0)}г` : ' = ?'}${k != null ? ` @ ${k} ккал/100 → ${(((g ?? 0) * k) / 100).toFixed(1)}` : ''}`);
    }
  }
}