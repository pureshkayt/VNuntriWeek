/**
 * Публичный API доменного слоя.
 *
 * Здесь собраны только те функции и типы, которыми пользуются backend-модули,
 * веб и Telegram-бот. Домен не знает про HTTP, Prisma и React: вход — обычные
 * данные (View-типы), выход —Draft-структуры с объяснениями решений.
 */

export * from './types.js';

// Питание и безопасность
export * from './nutrition/safety.js';
export * from './nutrition/target.js';

// Единицы измерения и масштабирование рецептов
export * from './units/conversion.js';
export * from './recipes/scaling.js';
export * from './recipes/filtering.js';
export * from './recipes/scoring.js';

// Планирование рациона
export * from './planning/plan-builder.js';

// Каталог: актуальность цен
export * from './catalog/freshness.js';

// Корзина и оптимизация покупки
export * from './basket/demand.js';
export * from './basket/candidates.js';
export * from './basket/packing.js';
export * from './basket/stores.js';
export * from './basket/budget.js';
export * from './basket/engine.js';
