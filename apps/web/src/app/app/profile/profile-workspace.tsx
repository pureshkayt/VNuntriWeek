'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { type PreferencesDto, type UserSnapshotDto } from '@nutriweek/api-client';

import { Alert, ApiErrorNotice, Badge, Button, Card, EmptyState, Field, PageHeader, Spinner, Stat, TextInput } from '../../../components/ui';
import { CityCombobox } from '../../../components/city-combobox';
import { getApi } from '../../../lib/client-api';
import { queryKeys } from '../../../lib/query-keys';
import { formatDateTimeRu, formatRubles } from '../../../lib/format';

/**
 * Профиль:organization (PUT /users/me/organization), бюджет и сети
 * (PUT /users/me/budget-retailers, деньги в API — копейки), выгрузка данных
 * (GET /users/me/export → JSON-файл) и выход (POST /auth/logout).
 */
export function ProfileWorkspace() {
  const router = useRouter();
  const api = getApi();

  const meQuery = useQuery({ queryKey: queryKeys.me, queryFn: () => api.users.me() });
  const catalogRetailers = useQuery({ queryKey: queryKeys.catalog.retailers, queryFn: () => api.catalog.retailers() });

  const me = meQuery.data ?? null;
  // Гостевые аккаунты имеют служебный домен email: кнопка выхода им не показывается,
  // потому что гость не «заходил в аккаунт».
  const isGuest = me?.user.email.endsWith('@guest.nutriweek.local') ?? false;
  const retailerNames = new Map((catalogRetailers.data?.retailers ?? []).map((retailer) => [retailer.code, retailer.nameRu]));

  const logout = useMutation({
    mutationFn: () => api.auth.logout(),
    onSuccess: () => {
      router.push('/login');
    },
  });

  const exportData = useMutation({
    mutationFn: () => api.users.exportData(),
  });

  return (
    <>
      <PageHeader
        title="Профиль"
        subtitle="Аккаунт и настройки питания. Правки сразу меняют следующий расчёт норм и подбор блюд."
      />

      {meQuery.isPending ? <Spinner text="Загружаем профиль…" /> : null}
      {meQuery.error ? <ApiErrorNotice error={meQuery.error} /> : null}

      {me ? (
        <>
          <Card
            title="Данные для расчёта"
            description="Рост, вес, возраст, активность, цели и ограничения — всё меняется в мастере."
            actions={
              <Link className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-medium text-white" href="/onboarding">
                Изменить данные
              </Link>
            }
          >
            <p className="text-sm text-slate-600">
              Мастер откроется на первом шаге: проходите или пропускайте шаги — каждый сохранённый шаг
              сразу меняет расчёт норм и подбор блюд. Повторный расчёт выполняется кнопкой на странице «План».
            </p>
          </Card>

          <details className="fold"><summary>{isGuest?'Гостевой профиль':me.user.displayName} · аккаунт</summary><Card>
            <div className="grid gap-3 sm:grid-cols-3">
              <Stat label="Имя" value={me.user.displayName} />
               {!isGuest && <Stat label="E-mail" value={me.user.email} />}
               <Stat label="Часовой пояс" value={me.user.timezone} />
            </div>
            <p className="text-xs text-slate-500">Аккаунт создан {formatDateTimeRu(me.user.createdAt)}.</p>
            {me.missingForPlan.length > 0 ? (
              <Alert tone="warn" title="Для подбора рациона не хватает данных">
                <ul className="list-disc pl-5 text-slate-700">
                  {me.missingForPlan.map((item) => (
                     <li key={item}>{({profile:'Личные данные',goals:'Цели питания',city:'Город',retailers:'Магазины'} as Record<string,string>)[item] ?? item}</li>
                  ))}
                </ul>
              </Alert>
            ) : null}
          </Card></details>

          {me.preferences ? (
            <details className="fold"><summary>Дом и приёмы пищи · {me.preferences.householdSize} чел.</summary><OrganizationCard preferences={me.preferences} /></details>
          ) : (
            <EmptyState title="Настройки питания ещё не заполнены">
              <p>Пройдите онбординг: страницы настроек появятся после первого сохранения предпочтений.</p>
            </EmptyState>
          )}

          {me.preferences ? <details className="fold" id="budget"><summary>Бюджет и магазины · {formatRubles(me.preferences.weeklyBudgetKopecks)}</summary><BudgetCard snapshot={me} preferences={me.preferences} retailerNames={retailerNames} /></details> : null}

          <Card title="Экспорт данных" description="Скачать все данные аккаунта файлом JSON.">
            {exportData.error ? <ApiErrorNotice error={exportData.error} /> : null}
            <Button
              tone="secondary"
              disabled={exportData.isPending}
              onClick={() => {
                exportData.mutate(undefined, {
                  onSuccess: (data) => {
                    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const anchor = document.createElement('a');
                    anchor.href = url;
                    anchor.download = `nutriweek-export-${new Date().toISOString().slice(0, 10)}.json`;
                    anchor.click();
                    URL.revokeObjectURL(url);
                  },
                });
              }}
            >
              {exportData.isPending ? 'Получаем выгрузку…' : 'Скачать JSON'}
            </Button>
            {exportData.data ? (
              <Alert tone="ok">
                <p>Файл сохранён через браузер: разделов {Object.keys(exportData.data).length}.</p>
              </Alert>
            ) : null}
          </Card>

          {isGuest ? (
            <Card
              title="Гостевой режим"
              description="Вы не заходили в аккаунт: привязки к почте нет, кнопка выхода не нужна."
            >
              <p className="text-sm text-slate-600">
                Гостевая сессия живёт, пока открыт браузер. Чтобы сохранить рацион и настройки навсегда,
                зарегистрируйтесь; данные гостя в новый аккаунт не переносятся.
              </p>
            </Card>
          ) : (
            <Card title="Выход" description="Завершает сеанс на этом устройстве.">
              {logout.error ? <ApiErrorNotice error={logout.error} /> : null}
              <Button tone="danger" disabled={logout.isPending} onClick={() => logout.mutate()}>
                {logout.isPending ? 'Выходим…' : 'Выйти из аккаунта'}
              </Button>
            </Card>
          )}

        </>
      ) : null}
    </>
  );
}

function OrganizationCard({ preferences }: { preferences: PreferencesDto }) {
  const queryClient = useQueryClient();
  const api = getApi();

  const [householdSize, setHouseholdSize] = useState(String(preferences.householdSize));
  const [mealsPerDay, setMealsPerDay] = useState(String(preferences.mealsPerDay));
  const [useBreakfast, setUseBreakfast] = useState(preferences.useBreakfast);
  const [useLunch, setUseLunch] = useState(preferences.useLunch);
  const [useDinner, setUseDinner] = useState(preferences.useDinner);
  const [useSnacks, setUseSnacks] = useState(preferences.useSnacks);
  const [batchCooking, setBatchCooking] = useState(preferences.batchCooking);

  const save = useMutation({
    mutationFn: () =>
      api.users.saveOrganization({
        householdSize: Number(householdSize),
        mealsPerDay: Number(mealsPerDay),
        useBreakfast,
        useLunch,
        useDinner,
        useSnacks,
        batchCooking,
        equipmentCodes: preferences.equipmentCodes,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.me });
    },
  });

  return (
    <Card
      title="Организация питания"
      description="Кто ест, сколько приёмов пищи в день и готовка одним блоком."
      actions={
        <Button disabled={save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? 'Сохраняем…' : 'Сохранить'}
        </Button>
      }
    >
      {save.error ? <ApiErrorNotice error={save.error} /> : null}
      {save.data ? <Alert tone="ok">Настройки сохранены.</Alert> : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Человек в домохозяйстве (1–12)">
          <TextInput type="number" min={1} max={12} value={householdSize} onChange={(event) => setHouseholdSize(event.target.value)} />
        </Field>
        <Field label="Приёмов пищи в день (2–6)">
          <TextInput type="number" min={2} max={6} value={mealsPerDay} onChange={(event) => setMealsPerDay(event.target.value)} />
        </Field>
      </div>

      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" className="h-4 w-4" checked={useBreakfast} onChange={(event) => setUseBreakfast(event.target.checked)} />
          Завтрак
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" className="h-4 w-4" checked={useLunch} onChange={(event) => setUseLunch(event.target.checked)} />
          Обед
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" className="h-4 w-4" checked={useDinner} onChange={(event) => setUseDinner(event.target.checked)} />
          Ужин
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" className="h-4 w-4" checked={useSnacks} onChange={(event) => setUseSnacks(event.target.checked)} />
          Перекусы
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" className="h-4 w-4" checked={batchCooking} onChange={(event) => setBatchCooking(event.target.checked)} />
          Готовка на несколько дней
        </label>
      </div>

      <p className="text-xs text-slate-500">
        Оборудование на кухне: {preferences.equipmentCodes.length > 0 ? preferences.equipmentCodes.join(', ') : 'не отмечено'}
      </p>
    </Card>
  );
}

function BudgetCard({
  snapshot,
  preferences,
  retailerNames,
}: {
  snapshot: UserSnapshotDto;
  preferences: PreferencesDto;
  retailerNames: Map<string, string>;
}) {
  const queryClient = useQueryClient();
  const api = getApi();

  const [budgetRub, setBudgetRub] = useState(String(Math.round(preferences.weeklyBudgetKopecks / 100)));
  const [city, setCity] = useState(preferences.city ?? '');
  const [retailerCodes, setRetailerCodes] = useState<string[]>(preferences.preferredRetailers);
  const [budgetPerPerson, setBudgetPerPerson] = useState(preferences.budgetPerPerson);
  const [allowMultiStore, setAllowMultiStore] = useState(preferences.allowMultiStore);
  const [includeDeliveryInBudget, setIncludeDeliveryInBudget] = useState(preferences.includeDeliveryInBudget);

  const availableCodes = retailerNames.size > 0 ? [...retailerNames.keys()] : retailerCodes;

  const save = useMutation({
    mutationFn: () =>
      api.users.saveBudgetRetailers({
        weeklyBudgetKopecks: rubToKopecks(budgetRub),
        budgetPerPerson,
        retailerCodes,
        city,
        storeIds: city.trim()===preferences.city && preferences.preferredRetailers.every(c=>retailerCodes.includes(c)) ? preferences.selectedStoreIds : [],
        allowMultiStore,
        includeDeliveryInBudget,
        preferredRetailers: retailerCodes,
        // Сервер полностью перезаписывает кладовую этим запросом, поэтому текущие позиции
        // «уже есть дома» отправляем обратно без изменений — иначе правка бюджета их стёрла бы.
        pantryItems: snapshot.pantry.map((item) => ({
          ingredientId: item.ingredientId,
          quantityGrams: item.quantityGrams,
          ...(item.expiryDate ? { expiryDate: item.expiryDate } : {}),
        })),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.me });
    },
  });

  return (
    <Card
      title="Бюджет и сети"
      description="Недельный бюджет, город и магазины. Нужна хотя бы одна сеть."
      actions={
        <Button disabled={save.isPending || retailerCodes.length === 0 || city.trim().length < 2} onClick={() => save.mutate()}>
          {save.isPending ? 'Сохраняем…' : 'Сохранить'}
        </Button>
      }
    >
      {save.error ? <ApiErrorNotice error={save.error} /> : null}
      {save.data ? <Alert tone="ok">Бюджет и сети сохранены: следующий расчёт корзины пойдёт с новыми ограничениями.</Alert> : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Недельный бюджет, ₽" hint={`Текущий бюджет: ${formatRubles(preferences.weeklyBudgetKopecks)}.`}>
          <TextInput type="number" min={0} step={50} value={budgetRub} onChange={(event) => setBudgetRub(event.target.value)} />
        </Field>
        <Field label="Город" hint="Минимум 2 символа; подсказки — геокодер или города каталога магазинов.">
          <CityCombobox value={city} onChange={setCity} />
        </Field>
      </div>

      <div>
        <p className="mb-1 text-sm font-medium">Сети для покупок (минимум одна)</p>
        {retailerNames.size === 0 ? (
          <p className="text-xs text-slate-500">Справочник сетей не загрузился — показываем только текущий выбор.</p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {availableCodes.map((code) => {
            const active = retailerCodes.includes(code);
            return (
              <button
                key={code}
                type="button"
                className={`rounded-lg border px-3 py-2 text-left text-sm ${
                  active ? 'border-teal-700 bg-teal-50' : 'border-slate-300 bg-white hover:bg-slate-50'
                }`}
                onClick={() =>
                  setRetailerCodes((current) => (current.includes(code) ? current.filter((item) => item !== code) : [...current, code]))
                }
              >
                {retailerNames.get(code) ?? code}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" className="h-4 w-4" checked={budgetPerPerson} onChange={(event) => setBudgetPerPerson(event.target.checked)} />
          Бюджет на человека
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" className="h-4 w-4" checked={allowMultiStore} onChange={(event) => setAllowMultiStore(event.target.checked)} />
          Разрешить несколько сетей
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={includeDeliveryInBudget}
            onChange={(event) => setIncludeDeliveryInBudget(event.target.checked)}
          />
          Включать доставку в бюджет
        </label>
      </div>

      <div className="flex flex-wrap gap-2 text-xs text-slate-600">
        <Badge>предпочитаемые сети: {preferences.preferredRetailers.length > 0 ? preferences.preferredRetailers.join(', ') : 'не заданы'}</Badge>
        <Badge>кладовая: {snapshot.pantry.length} позиций</Badge>
        <Badge>ограничений: {snapshot.allergens.length + snapshot.restrictions.length}</Badge>
      </div>
    </Card>
  );
}

function rubToKopecks(value: string): number {
  const rubles = Number(value);
  return Number.isFinite(rubles) ? Math.round(rubles * 100) : 0;
}
