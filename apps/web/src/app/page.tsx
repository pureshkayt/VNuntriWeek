import Link from 'next/link';

import { getServerSession } from '../lib/session';
import { Card } from '../components/ui';

export const metadata = { title: 'NutriWeek — рацион на неделю без лишних усилий' };

const FEATURES = [
  {
    icon: '🥗',
    title: 'Личные нормы',
    text: 'Базовый обмен и расход с активностью считаются по формуле Миффлина — Сан Жеора; цель (похудение, поддержание, набор) смещает целевую калорийность в безопасных пределах.',
  },
  {
    icon: '📅',
    title: 'Меню на неделю',
    text: 'Планировщик собирает рацион на 1–14 дней под ваши ограничения, нелюбимые продукты, бюджет времени на готовку и кошелёк.',
  },
  {
    icon: '🛒',
    title: 'Корзина и список покупок',
    text: 'Товары подбираются по выбранным сетям и городам, корзина оптимизируется по цене, список покупок — готов к походу в магазин.',
  },
  {
    icon: '🛡️',
    title: 'Безопасность прежде всего',
    text: 'Расчёт не выдаётся при рисках (возраст, беременность, расстройства пищевого поведения): сервис честно объясняет причину, а не «подгоняет» цифры.',
  },
];

/** Публичная витрина: без технических блоков — только суть продукта и вход. */
export default async function LandingPage() {
  const { user } = await getServerSession();

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <div className="rounded-2xl bg-gradient-to-br from-teal-700 to-emerald-600 px-6 py-10 text-white shadow-lg">
        <h1 className="text-3xl font-bold sm:text-4xl">Что съесть на неделе — решено за вас</h1>
        <p className="mt-3 max-w-2xl text-teal-50">
          NutriWeek считает ваши нормы калорийности, собирает рацион из простых блюд под ограничения и бюджет,
          превращает его в корзину и список покупок по вашим магазинам.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          {user ? (
            <Link className="rounded-xl bg-white px-5 py-2.5 font-medium text-teal-800 shadow" href="/app">
              Перейти в приложение
            </Link>
          ) : (
            <>
              <Link className="rounded-xl bg-white px-5 py-2.5 font-medium text-teal-800 shadow" href="/register">
                Создать аккаунт
              </Link>
              <Link
                className="rounded-xl border border-white/60 px-5 py-2.5 font-medium text-white hover:bg-white/10"
                href="/login"
              >
                Войти
              </Link>
            </>
          )}
          <Link
            className="rounded-xl border border-white/60 px-5 py-2.5 font-medium text-white hover:bg-white/10"
            href="/guest"
          >
            Попробовать как гость — без регистрации
          </Link>
        </div>
      </div>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {FEATURES.map((feature) => (
          <Card key={feature.title}>
            <div className="flex items-start gap-3">
              <span className="text-2xl" aria-hidden>
                {feature.icon}
              </span>
              <div>
                <h2 className="font-semibold">{feature.title}</h2>
                <p className="mt-1 text-sm text-slate-600">{feature.text}</p>
              </div>
            </div>
          </Card>
        ))}
      </div>

      <p className="mt-6 text-xs text-slate-500">
        Расчёты носят информационный характер и не являются медицинской рекомендацией. Цены каталога до получения
        реальных прайсов помечаются как демонстрационные.
      </p>
    </main>
  );
}