import Link from 'next/link';

import { formatDateTimeRu } from '../lib/format';
import { getServerSession } from '../lib/session';
import { createServerApi } from '../lib/server-api';
import { Alert, Badge, Card, PageHeader } from '../components/ui';

export const metadata = { title: 'NutriWeek' };

/** Серверная страница: состояние API и наличие сессии проверяются реальными запросами. */
export default async function LandingPage() {
  const { user, error } = await getServerSession();

  let health: { status: string; environment: string; uptimeSeconds: number; timestamp: string } | null = null;
  let readiness: { status: string; database: boolean; demoCatalogAllowed: boolean; retailerSyncEnabled: boolean } | null = null;
  try {
    const api = await createServerApi();
    health = await api.health.ping();
    readiness = await api.health.ready();
  } catch {
    health = null;
    readiness = null;
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <PageHeader
        title="NutriWeek"
        subtitle="Рацион на неделю для домохозяйства: нормы, подбор блюд, корзина по выбранным сетям и список покупок."
        actions={
          user ? (
            <Link className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-medium text-white" href="/app">
              Перейти в приложение
            </Link>
          ) : (
            <div className="flex gap-2">
              <Link className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-medium text-white" href="/register">
                Создать аккаунт
              </Link>
              <Link className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium" href="/login">
                Войти
              </Link>
            </div>
          )
        }
      />

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Что делает сервис">
          <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-700">
            <li>Мастер онбординга собирает профиль, цели, ограничения, состав домохозяйства и бюджет.</li>
            <li>Нормы считаются формулой Миффлина — Сан Жеора; при рисках расчёт блокируется правилом безопасности.</li>
            <li>Генератор собирает рацион на 1–14 дней и подбирает товары в выбранных сетях.</li>
            <li>Корзина и список покупок пересчитываются после правок рациона.</li>
          </ol>
        </Card>

        <Card title="Состояние сервиса" description="Ответы GET /health и GET /health/ready">
          {error ? <ApiStatusNotice text={error.message} /> : null}
          {health ? (
            <p className="text-sm">
              <Badge tone="ok">API отвечает</Badge> <span className="ml-1 text-slate-600">статус {health.status}</span>, окружение{' '}
              {health.environment}, аптайм {Math.round(health.uptimeSeconds)} с. Проверено {formatDateTimeRu(health.timestamp)}.
            </p>
          ) : (
            <ApiStatusNotice text="GET /health не ответил: сервис приложений недоступен." />
          )}
          {readiness ? (
            <ul className="space-y-1 text-sm text-slate-700">
              <li>
                Готовность: <Badge tone={readiness.status === 'ok' ? 'ok' : 'warn'}>{readiness.status}</Badge>
              </li>
              <li>База данных: {readiness.database ? 'доступна' : 'недоступна'}</li>
              <li>Демонстрационный каталог разрешён: {readiness.demoCatalogAllowed ? 'да' : 'нет'}</li>
              <li>Синхронизация сетей включена: {readiness.retailerSyncEnabled ? 'да' : 'нет'}</li>
            </ul>
          ) : null}
        </Card>
      </div>

      {user ? (
        <div className="mt-4">
          <Alert tone="info" title={`Вы вошли: ${user.displayName}`}>
            <p>
              {user.email} — роль {user.role}. Данные приложения загружаются из API, демо-заполнения в интерфейсе нет.
            </p>
          </Alert>
        </div>
      ) : null}
    </main>
  );
}

function ApiStatusNotice({ text }: { text: string }) {
  return <Alert tone="warn">{text}</Alert>;
}
