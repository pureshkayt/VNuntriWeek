// Network only at import time. Validate every record before replacing the snapshots.
import { writeFile, rename } from 'node:fs/promises';
const release = '1e457b599af101ce463a195867574eba16c81acb';
const mirror = `https://raw.githubusercontent.com/alyssaq/usda-sqlite/${release}/data/`;
const ids = {
  egg_chicken:'01123', oil_olive:'04053', oil_sunflower:'04506', oat_flakes:'08120', apple:'09003',
  banana:'09040', pear:'09252', plum:'09279', beetroot:'11080', broccoli:'11090', cabbage:'11109',
  carrot:'11124', cauliflower:'11135', cucumber:'11205', eggplant:'11209', garlic:'11215',
  mushrooms_champignon:'11260', onion:'11282', parsley:'11297', dill:'02045', peas_green:'11312',
  potato:'11352', spinach:'11457', zucchini:'11477', tomato:'11529', bell_pepper:'11821',
  walnuts:'12155', lentils_red:'16144', honey:'19296', sugar_white:'19335', buckwheat:'20009',
  bulgur:'20012', quinoa:'20035', rice_white:'20444',
};
const slugs = ['stovetop-quinoa','sauteed-zucchini','potato-wedges','perfect-hard-cooked-eggs',
  'sauteed-peppers','roasted-cauliflower-steaks','veggie-skillet-eggs','green-pea-soup','breakfast-banana-split'];
async function text(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw Error(`${url}: ${res.status}`);
  return res.text();
}
function numeric(field, unit) {
  const match = new RegExp(`^(\\d+(?:\\.\\d+)?)\\s+(?:${unit})$`, 'i').exec(field);
  if (!match) throw Error(`Неизвестный формат: ${field}`);
  return Number(match[1]);
}
async function medline(slug) {
  const url = `https://medlineplus.gov/recipes/${slug}/`;
  const html = await text(url);
  const row = [...html.matchAll(/<script\s+type=['"]application\/ld\+json['"]>([\s\S]*?)<\/script>/gi)]
    .map(m => JSON.parse(m[1])).find(x => x['@type'] === 'Recipe');
  if (!row?.nutrition || !row.recipeIngredient?.length) throw Error(`Нет данных рецепта: ${url}`);
  const n = row.nutrition;
  return { slug, url, title:row.name, servings:numeric(row.recipeYield,'servings?'),
    servingSize:n.servingSize, kcal:numeric(n.calories,'calories?'), proteinG:numeric(n.proteinContent,'grams?'),
    fatG:numeric(n.fatContent,'grams?'), carbsG:numeric(n.carbohydrateContent,'grams?') };
}
async function snapshot(path, rows) {
  const target = new URL(path, import.meta.url);
  const tmp = new URL(`${target.href}.tmp`);
  await writeFile(tmp, `${JSON.stringify(rows, null, 2)}\n`);
  await rename(tmp, target);
}
const recipes = [];
for (const slug of slugs) recipes.push(await medline(slug));
const nutrientKeys = {203:'proteinG',204:'fatG',205:'carbsG',208:'kcal'};
const mapped = new Map(Object.entries(ids).map(([code, ndb])=>[ndb,{code,ndb}]));
for (const row of (await text(mirror+'NUT_DATA.txt')).split(/\r?\n/)) {
  const [id, nutrient, value] = row.replaceAll('~','').split('^');
  if (mapped.has(id) && Object.hasOwn(nutrientKeys,nutrient)) {
    if (!value || !Number.isFinite(Number(value))) throw Error(`Нет данных ${id}/${nutrient}`);
    mapped.get(id)[nutrientKeys[nutrient]] = Number(value);
  }
}
for (const record of mapped.values()) {
  if (Object.values(nutrientKeys).some(key=>record[key] === undefined)) throw Error(`Неполная запись USDA ${record.ndb}`);
}
await snapshot('../apps/api/src/modules/recipes/medline-facts.json', recipes);
await snapshot('../apps/api/prisma/usda-sr28.json', [...mapped.values()]);
console.log(`Загружено: ${recipes.length} рецептов MedlinePlus, ${mapped.size} ингредиента USDA SR28.`);
