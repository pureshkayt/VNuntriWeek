import type { ReactNode } from 'react';

/** Встроенная иллюстрация блюда: эмодзи-плитка по категории (без внешних картинок и скрейпа чужих фото). */
const CATEGORY_EMOJI: Record<string, string> = {
  BREAKFAST: '🥣',
  SOUP: '🍲',
  SALAD: '🥗',
  MAIN: '🍛',
  SIDE: '🥟',
  SNACK: '🍎',
  DESSERT: '🍰',
  SAUCE: '🥫',
};

const CATEGORY_GRADIENT: Record<string, string> = {
  BREAKFAST: 'from-amber-100 to-orange-200',
  SOUP: 'from-orange-100 to-rose-200',
  SALAD: 'from-lime-100 to-emerald-200',
  MAIN: 'from-rose-100 to-red-200',
  SIDE: 'from-yellow-100 to-amber-200',
  SNACK: 'from-red-100 to-pink-200',
  DESSERT: 'from-fuchsia-100 to-purple-200',
  SAUCE: 'from-stone-100 to-neutral-200',
};

export function DishArt({
  category,
  label,
  size = 'md',
}: {
  category: string;
  label?: string;
  size?: 'sm' | 'md';
}) {
  const emoji = CATEGORY_EMOJI[category] ?? '🍽️';
  const gradient = CATEGORY_GRADIENT[category] ?? 'from-slate-100 to-slate-200';
  const box = size === 'sm' ? 'h-10 w-10 text-xl' : 'h-16 w-16 text-3xl';
  return (
    <div
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${gradient} ${box}`}
      title={label}
    >
      <span>{emoji}</span>
    </div>
  );
}

export function DishArtRow({ category, children }: { category: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <DishArt category={category} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}