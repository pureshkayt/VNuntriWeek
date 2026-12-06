import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: { default: 'NutriWeek', template: '%s — NutriWeek' },
  description: 'Планирование рациона, корзины и списка покупок для домохозяйства: расчёт норм, подбор блюд, бюджет и цены.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body className="min-h-screen">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
