'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { SessionUserDto } from '@nutriweek/api-client';
import { Brand } from './brand';

const links = [
  ['/app','Обзор','M3 11 12 3l9 8v10h-6v-7H9v7H3z'],
  ['/app/plan','План','M3 7h18v14H3zM3 11h18M7 3v6m10-6v6m-10 6h3m3 0h3'],
  ['/app/recipes','Блюда','M3 4q5-2 9 2 4-4 9-2v15q-5-2-9 2-4-4-9-2zM12 6v15'],
  ['/app/basket','Корзина','M2 9h20l-3 11H5zM6 9l4-6m8 6-4-6m-5 9 1 5m5-5-1 5'],
  ['/app/shopping-list','Покупки','M5 4h14v17H5zM8 10l1 1 2-3m2 2h3m-8 6 1 1 2-3m2 2h3'],
] as const;
export function AppNav({ user }: { user: SessionUserDto }) {
  const path = usePathname();
  return <header className="appbar"><div className="mast"><Brand href="/app"/>
    <nav className="dock" aria-label="Основная навигация">{links.map(([href,label,d])=>
      <Link href={href} key={href} aria-current={path === href ? 'page' : undefined}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={d}/></svg>{label}
      </Link>)}</nav>
    <Link href="/app/profile" className="avatar-link" aria-current={path==='/app/profile'?'page':undefined}><b aria-hidden>{user.displayName.slice(0,1).toUpperCase() || 'Я'}</b> Профиль</Link>
  </div></header>;
}
