import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';

import { AppNav } from '../../components/app-nav';
import { ApiErrorNotice } from '../../components/ui';
import { getServerSession } from '../../lib/session';

export const dynamic = 'force-dynamic';

/**
 * Единая проверка входа для всех страниц `/app/*`: сессия читается на сервере
 * (GET /auth/session), поэтому страница никогда не рисует данные «впустую».
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const { user, error } = await getServerSession();

  if (!user) {
    if (error) {
      return (
        <main className="mx-auto max-w-3xl px-4 py-10">
          <h1 className="mb-3 text-xl font-semibold">Не удалось войти в аккаунт</h1>
          <ApiErrorNotice error={error} />
          <p className="mt-3 text-sm text-slate-600">
            Это не «вы вышли»: приложение не получило ответ от API. Проверьте, что запущен apps/api и что веб обращается к
            нему по адресу из переменной окружения.
          </p>
        </main>
      );
    }
    redirect('/login');
  }

  return (
    <>
      <AppNav user={user} />
      <main className="mx-auto max-w-6xl px-4 pb-12">{children}</main>
    </>
  );
}
