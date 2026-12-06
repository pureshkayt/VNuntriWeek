#!/usr/bin/env node
/**
 * fetch-magnit-prices.mjs — сбор РЕАЛЬНЫХ цен magnit.ru через браузер Edge.
 *
 * Контекст (честно):
 *  - У Магнита нет публичного API с ключами; официальный путь — партнёрский договор.
 *  - Прямые HTTP-запросы к API закрыты, но страница поиска magnit.ru открывается
 *    в настоящем браузере и содержит реальные цены (SSR). Этот инструмент открывает
 *    поиск в headless Edge (Playwright, channel: msedge) и извлекает карточки.
 *  - ВАЖНО: без выбора конкретного магазина цены не привязаны кstores-остаткам
 *    (сайт показывает каталог «в целом»). Инструмент пишет это предупреждение в мету.
 *  - Использование противорит публичной оферте сайта — решение о промышленном
 *    применении принимает владелец проекта; данные помечаются sourceType=LIVE_SCRAPE.
 *
 * Использование:
 *   node tools/fetch-magnit-prices.mjs --query "молоко" --query "хлеб" [--limit 12] [--out каталог]
 *
 * Результат:
 *   <out>/magnit-<дата>.csv   — колонки под POST /catalog/import (sku,name,цена,oldprice)
 *   <out>/magnit-<дата>.meta.json — когда/откуда/с какими оговорками получены данные
 */
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Playwright живёт в e2e-пакете воркспейса (pnpm не хоистит его в корень),
// поэтому резолвим через createRequire от package.json пакета e2e.
const requireFromE2e = createRequire(new URL('../e2e/package.json', import.meta.url));
const { chromium } = requireFromE2e('@playwright/test');

const args = process.argv.slice(2);
const queries = [];
let limit = 12;
let outDir = 'tools/magnit-prices';
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--query' && args[i + 1]) queries.push(args[++i]);
  else if (args[i] === '--limit' && args[i + 1]) limit = Math.min(60, parseInt(args[++i], 10) || 12);
  else if (args[i] === '--out' && args[i + 1]) outDir = args[++i];
}
if (queries.length === 0) {
  console.error('Нужен хотя бы один --query "запрос"');
  process.exit(2);
}

const FETCHED_AT = new Date().toISOString();
const rows = [];
const errors = [];

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const ctx = await browser.newContext({ locale: 'ru-RU', viewport: { width: 1366, height: 900 } });
const page = await ctx.newPage();

for (const query of queries) {
  // Реальный URL поиска Магнита (проверено живьём): /search?term=...
  // Вариант /search/?query=... отдаёт нерелевантный SSR-оффер-каталог.
  const url = `https://magnit.ru/search?term=${encodeURIComponent(query)}`;
  console.log(`[${query}] открываю ${url}`);
  try {
    const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    if (!resp || resp.status() !== 200) {
      errors.push({ query, error: `HTTP ${resp ? resp.status() : 'нет ответа'}` });
      continue;
    }
    // Закрываем диалог «Выберите магазин или адрес», иначе страница показывает
    // не результаты поиска, а оффер-каталог по умолчанию.
    try {
      const dismiss = page.getByRole('button', { name: /Не сейчас|Пропустить|Отмена|Закрыть/i }).first();
      if (await dismiss.isVisible({ timeout: 4000 })) {
        await dismiss.click();
        await page.waitForTimeout(4000);
      }
    } catch {
      /* диалога нет — ок */
    }
    // Ждём карточки товаров (ссылки /product/ с ценой внутри).
    await page.waitForSelector('a[href*="/product/"]', { timeout: 20000 });
    await page.waitForTimeout(3000);

    const cards = await page.evaluate((maxItems) => {
      const toKopecks = (s) => {
        const m = s.match(/(\d[\d\s]*),\s*(\d{2})/);
        return m ? parseInt(m[1].replace(/\s/g, ''), 10) * 100 + parseInt(m[2], 10) : null;
      };
      const out = [];
      const seen = new Set();
      for (const a of document.querySelectorAll('a[href*="/product/"]')) {
        if (out.length >= maxItems) break;
        const href = a.getAttribute('href') ?? '';
        const skuMatch = href.match(/\/product\/(\d+)/);
        if (!skuMatch) continue;
        const sku = skuMatch[1];
        if (seen.has(sku)) continue;
        seen.add(sku);
        const card = a.closest('li, article, div[class*="card"], div[class*="product"]') ?? a;
        const raw = (card.innerText ?? '').replace(/\u00a0/g, ' ');
        if (!raw) continue;
        // Цены: первое «N,NN ₽» — текущая; вторая (если есть, после «-NN%») — старая.
        const prices = [...raw.matchAll(/(\d[\d\s]*,\d{2})\s*₽/g)].map((m) => m[0]);
        if (prices.length === 0) continue;
        const priceKopecks = toKopecks(prices[0]);
        if (priceKopecks === null) continue;
        const oldPriceKopecks = prices.length > 1 ? toKopecks(prices[1]) : null;
        // Название: убираем бейджи, цены, рейтинг, кнопку корзины и служебный мусор.
        let name = raw
          .replace(/Финальная цена/g, ' ')
          .replace(/\+\d+% с (?:Магнит Пэй|Премиум|Магнит Плюс)/g, ' ')
          .replace(/Только у нас/g, ' ')
          .replace(/-\d+%/g, ' ')
          .replace(/\d[\d\s]*,\d{2}\s*₽?/g, ' ')
          .replace(/₽/g, ' ')
          .replace(/\d+[.,]\d\s*·\s*\d+\s*отзыв[а-яё]*/gi, ' ')
          .replace(/\d+\s*·\s*\d+\s*отзыв[а-яё]*/gi, ' ')
          .replace(/Нет отзывов/g, ' ')
          .replace(/В корзину/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        out.push({ sku, name, priceKopecks, oldPriceKopecks, url: `https://magnit.ru${href.split('?')[0]}` });
      }
      return out;
    }, limit);

    for (const c of cards) {
      rows.push({ query, ...c });
    }
    console.log(`[${query}] собрано карточек: ${cards.length}`);
  } catch (err) {
    const msg = String(err).slice(0, 160);
    errors.push({ query, error: msg });
    console.log(`[${query}] ошибка: ${msg}`);
  }
}

await browser.close();

// CSV под POST /catalog/import: priceKopecks/oldPriceKopecks — прямые ключи импорта (целые копейки).
const csvEscape = (v) => (/[",;\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const csvLines = ['sku,name,priceKopecks,oldPriceKopecks'];
for (const r of rows) {
  csvLines.push([r.sku, csvEscape(r.name), String(r.priceKopecks), r.oldPriceKopecks !== null ? String(r.oldPriceKopecks) : ''].join(','));
}

mkdirSync(outDir, { recursive: true });
const stamp = FETCHED_AT.slice(0, 10);
const csvPath = join(outDir, `magnit-${stamp}.csv`);
writeFileSync(csvPath, csvLines.join('\n') + '\n', 'utf8');

const meta = {
  fetchedAt: FETCHED_AT,
  source: 'magnit.ru search pages (headless Edge, Playwright msedge)',
  queries,
  cardsCollected: rows.length,
  errors,
  caveats: [
    'Цены НЕ привязаны к конкретному магазину: на сайте не выбирался адрес/магазин (без него остаток и локальная цена не показываются).',
    'Извлечение из отрисованной страницы: название включает бейджи/бренд/фасовку, если верстка их не отделила.',
    'Данные получены скрейпингом публичной страницы; промышленное использование может противоречить оферте сайта — решает владелец проекта.',
  ],
  importHint: 'POST /api/v1/catalog/import (тело — JSON-массив или CSV), цены получат sourceType из импорта и fetchedAt=момент импорта.',
};
writeFileSync(join(outDir, `magnit-${stamp}.meta.json`), JSON.stringify(meta, null, 2), 'utf8');

console.log(`\nИтого: ${rows.length} цен из ${queries.length} запросов`);
console.log(`CSV:  ${csvPath}`);
console.log(`Мета: ${join(outDir, `magnit-${stamp}.meta.json`)}`);
if (errors.length) console.log('Ошибки:', JSON.stringify(errors));
