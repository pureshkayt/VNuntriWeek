import facts from '../src/modules/recipes/medline-facts.json' with { type: 'json' };
import type { RecipeSeed } from './seed-data.js';

// Reviewed adaptations, with gram weights for ONE serving. No free-text ingredient
// is automatically admitted to the planner's allergy / shopping pipeline.
type Adaptation = [string, RecipeSeed['category'], number, number, boolean, string, Record<string, number>, string[]];
const editions: Record<string, Adaptation> = {
  'stovetop-quinoa': ['Рассыпчатая киноа', 'SIDE', 5, 25, true, 'saucepan',
    { quinoa: 45, water: 120 }, ['Промойте крупу в сите и залейте водой.', 'Томите под крышкой около 15 минут. Снимите с огня и дайте постоять ещё 5 минут.']],
  'sauteed-zucchini': ['Кабачки с чесноком', 'SIDE', 5, 10, true, 'skillet',
    { zucchini: 150, oil_olive: 4, garlic: 2 }, ['Нарежьте кабачок тонкими полукружьями и положите на горячую сковороду с маслом.', 'Подрумяньте с двух сторон. Добавьте мелко нарезанный чеснок в последнюю минуту.']],
  'potato-wedges': ['Картофельные дольки с укропом', 'SIDE', 10, 35, true, 'oven',
    { potato: 200, oil_sunflower: 5, garlic: 2, dill: 3 }, ['Перемешайте дольки картофеля с маслом и разложите одним слоем.', 'Запекайте при 200 °C до мягкости, перевернув один раз. Горячие дольки посыпьте чесноком и укропом.']],
  'perfect-hard-cooked-eggs': ['Яйцо вкрутую', 'SNACK', 1, 12, false, 'saucepan',
    { egg_chicken: 50 }, ['На порцию возьмите одно среднее яйцо. Покройте холодной водой и доведите до кипения.', 'Варите около 10 минут до плотного желтка, затем охладите и очистите.']],
  'sauteed-peppers': ['Сладкий перец с луком', 'SIDE', 5, 15, true, 'skillet',
    { bell_pepper: 120, onion: 40, oil_olive: 4 }, ['Нарежьте овощи длинными полосками.', 'Прогрейте лук в масле и добавьте перец. Готовьте до мягкости, помешивая.']],
  'roasted-cauliflower-steaks': ['Цветная капуста под сыром', 'SIDE', 10, 35, false, 'oven',
    { cauliflower: 200, cheese_semihard: 15, oil_olive: 4, garlic: 2 }, ['Нарежьте капусту пластинами толщиной в палец. Смажьте маслом с чесноком.', 'Запекайте при 200 °C до мягкости. В конце добавьте тёртый сыр и дайте ему расплавиться.']],
  'veggie-skillet-eggs': ['Яйца на овощной сковороде', 'BREAKFAST', 5, 12, false, 'skillet',
    { egg_chicken: 100, tomato: 65, zucchini: 60, onion: 20, cheese_semihard: 10, oil_sunflower: 4 }, ['Нарежьте овощи кубиками и обжарьте в масле до мягкости.', 'Залейте взбитыми яйцами, добавьте сыр. Готовьте под крышкой до полного схватывания яиц.']],
  'green-pea-soup': ['Суп из зелёного горошка', 'SOUP', 5, 15, false, 'saucepan',
    { peas_green: 150, milk_25: 65, onion: 25, water: 120, garlic: 1 }, ['Проварите лук и горошек в воде до мягкости.', 'Разомните часть горошка, добавьте чеснок и молоко. Ещё раз прогрейте суп.']],
  'breakfast-banana-split': ['Банан с йогуртом и овсяной крошкой', 'BREAKFAST', 5, 3, false, 'skillet',
    { banana: 100, yogurt_natural_2: 100, oat_flakes: 25, apple: 50 }, ['Подсушите хлопья на сухой сковороде и дайте им остыть.', 'Разрежьте банан вдоль. Выложите сверху йогурт, яблочные кубики и хлопья.']],
};
export const adaptations: RecipeSeed[] = facts.map(({ slug }) => {
  const edition = editions[slug];
  if (!edition) throw Error(`Нет проверенного состава: ${slug}`);
  const [titleRu, category, prepMinutes, cookMinutes, isVegan, tool, grams, steps] = edition;
  return {
    slug: `foodhero-${slug}`, titleRu, category, descriptionRu: 'Домашняя адаптация по материалам MedlinePlus / Food Hero.',
    prepMinutes, cookMinutes, servingsDefault: 1, isVegan, isVegetarian:true, cuisine:'HOME', difficulty:'EASY',
    tags:['vegetarian'], equipment:[tool], steps:steps.map(textRu=>({ textRu })),
    ingredients:Object.entries(grams).map(([ingredientCode, quantity], i)=>({ ingredientCode, unitCode:'g', quantity, isMain:i===0 })),
  };
});
