import { expect,test } from '@playwright/test';

test.use({viewport:{width:390,height:844},hasTouch:true});
test('телефон: гостевая библиотека, состав, источник и переход к покупкам',async({page})=>{
  await page.goto('/guest');
  await page.getByRole('button',{name:'Собрать меню как гость'}).click();
  await expect(page).toHaveURL(/onboarding/);
  await page.goto('/app/recipes');
  await page.getByPlaceholder('Например: каша').fill('Кабачки с чесноком');
  await page.getByRole('button',{name:'Найти',exact:true}).click();
  await page.getByRole('button',{name:'Открыть рецепт'}).click();
  await page.getByText('Откуда взяты КБЖУ').click();
  await expect(page.getByRole('link',{name:/Sautéed Zucchini/})).toBeVisible();
  await expect(page.getByText(/Кабачок — USDA SR28/)).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  await page.getByRole('navigation').getByRole('link',{name:'Покупки'}).click();
  await expect(page.getByRole('heading',{name:'Список покупок'})).toBeVisible();
});
