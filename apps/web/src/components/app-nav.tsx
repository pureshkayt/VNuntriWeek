'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import type { SessionUserDto } from '@nutriweek/api-client';

const LINKS = [
  { href: '/app', label: 'Обзор' },
  { href: '/app/plan', label: 'План' },
  { href: '/app/basket', label: 'Корзина' },
  { href: '/app/shopping', label: 'Список покупок' },
  { href: '/app/recipes', label: 'Блюда' },
  { href: '/app/pantry', label: 'Кладовка' },
  { href: '/app/settings', label: 'Профиль и настройки' },
] as const;

export function AppNav({ user }: { user: SessionUserDto }) {
  const pathname = usePathname();

  return (
    <nav className="mb-6 border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-3">
        <Link href="/app" className="mr-2 text-sm font-semibold text-teal-800">
          NutriWeek
        </Link>
        {LINKS.map((link) => {
          const active =
            link.href === '/app' ? pathname === '/app' : pathname === link.href || pathname.startsWith(`${link.href}/`);
          return (
            <Link
              key={link.href}
              href={link.href}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
                active ? 'bg-teal-700 text-white' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              {link.label}
            </Link>
          );
        })}
        <span className="ml-auto text-xs text-slate-500">
          {user.displayName} · {user.email}
        </span>
      </div>
    </nav>
  );
}
