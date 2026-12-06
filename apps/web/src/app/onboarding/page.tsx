import { redirect } from 'next/navigation';
import type { UserSnapshotDto } from '@nutriweek/api-client';

import { Alert, PageHeader } from '../../components/ui';
import { getServerSession } from '../../lib/session';
import { createServerApi } from '../../lib/server-api';
import { OnboardingWizard } from './wizard';

export const metadata = { title: 'Онбординг' };

export default async function OnboardingPage() {
  const { user, error } = await getServerSession();

  if (error) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-10">
        <PageHeader title="Онбординг" />
        <Alert tone="danger" title="API недоступен">
          <p>{error.message}</p>
        </Alert>
      </main>
    );
  }

  if (!user) redirect('/login');

  let snapshot: UserSnapshotDto | null = null;
  try {
    const api = await createServerApi();
    snapshot = await api.users.me();
  } catch {
    snapshot = null;
  }

  // Мастер доступен и завершённым пользователям: это интерфейс редактирования
  // данных расчёта, а не одноразовый онбординг.
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <PageHeader
        title="Настройка NutriWeek"
        subtitle="Шесть шагов: профиль, цели, ограничения, домохозяйство, бюджет и магазины. Каждый шаг сохраняется в API сразу, в браузере ничего не остаётся."
      />
      <OnboardingWizard initialSnapshot={snapshot} />
    </main>
  );
}
