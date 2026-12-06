'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { type BasketItemDto, type BasketStoreDto, type BasketViewDto } from '@nutriweek/api-client';

import { AvailabilityBadge, DemoCatalogNotice, PriceFreshness, SourceBadge, WarningsList } from '../../../components/data-honesty';
import { Alert, ApiErrorNotice, Badge, Button, Card, EmptyState, PageHeader, Spinner, Stat } from '../../../components/ui';
import { getApi } from '../../../lib/client-api';
import { BASKET_SCOPE, SHOPPING_SCOPE, queryKeys } from '../../../lib/query-keys';
import { formatDateTimeRu, formatGrams, formatRubles } from '../../../lib/format';

/**
 * Корзина последнего пересчёта активного плана (GET /baskets/latest/:planId).
 * Все числа приходят из API в копейках; здесь ничего не пересчитывается «на глаз».
 * Статусы, которые выдаёт API: COMPUTED (рассчитана), STALE (данные устарели после правок),
 * INFEASIBLE (не укладывается в бюджет/наличие). Неизвестный статус показываем как есть.
 */
export function BasketWorkspace() {
  const queryClient = useQueryClient();
  const api = getApi();
  const [single, setSingle] = useState(true);

  const planQuery = useQuery({
    queryKey: queryKeys.plans.current,
    queryFn: () => api.plans.current(),
  });

  const plan = planQuery.data ?? null;

  const basketQuery = useQuery({
    queryKey: queryKeys.baskets.latest(plan?.id ?? ''),
    queryFn: () => api.baskets.latest(plan?.id ?? ''),
    enabled: Boolean(plan),
  });

  const recalc = useMutation({
    mutationFn: () =>
      api.baskets.recalc({
        mealPlanId: plan?.id ?? '',
        ...(single ? {maxStoreCount:1} : {}),
        idempotencyKey: `web-basket-${Date.now()}`,
      }),
    onSuccess: (basket) => {
      queryClient.setQueryData(queryKeys.baskets.latest(plan?.id ?? ''), basket);
      void queryClient.invalidateQueries({ queryKey: BASKET_SCOPE });
      void queryClient.invalidateQueries({ queryKey: SHOPPING_SCOPE });
    },
  });

  return (
    <>
      <PageHeader
        title="Корзина"
        subtitle="Сравним не отдельные ценники, а стоимость закупки для вашего меню."
        actions={
          plan ? (
            <><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={single} onChange={e=>setSingle(e.target.checked)}/> Один магазин</label>
            <Button disabled={recalc.isPending} onClick={() => recalc.mutate()}>
              {recalc.isPending ? 'Пересчитываем…' : 'Пересчитать корзину'}
            </Button></>
          ) : null
        }
      />

      {!single && <p className="text-sm text-slate-600">Используются настройки из <Link className="underline" href="/app/profile#budget">профиля</Link>. Разделение покупки возможно, если там разрешены несколько сетей.</p>}
      {planQuery.isPending ? <Spinner text="Загружаем меню…" /> : null}
      {planQuery.error ? <ApiErrorNotice error={planQuery.error} /> : null}
      {!plan && !planQuery.isPending && !planQuery.error ? (
        <EmptyState title="Активного плана нет">
          <p>
            Корзина считается по рациону. Сначала соберите план на странице{' '}
            <Link className="font-medium text-teal-800 underline" href="/app/plan">
              «План»
            </Link>
            .
          </p>
        </EmptyState>
      ) : null}

      {recalc.error ? <ApiErrorNotice error={recalc.error} /> : null}
      {recalc.data ? (
        <Alert tone="ok">
          Список покупок обновлён. Итог по найденным товарам: {formatRubles(recalc.data.totalKopecks)}.
        </Alert>
      ) : null}

      {plan && basketQuery.isPending ? <Spinner text="Загружаем корзину…" /> : null}
      {basketQuery.error ? <ApiErrorNotice error={basketQuery.error} /> : null}

      {plan && !basketQuery.isPending && !basketQuery.error && !basketQuery.data ? (
        <EmptyState title="Для этого плана корзины ещё нет">
          <p>Нажмите «Пересчитать корзину», чтобы сравнить доступные предложения.</p>
        </EmptyState>
      ) : null}

      {basketQuery.data ? <BasketView basket={basketQuery.data} /> : null}
    </>
  );
}

const STATUS_INFO: Record<string, { label: string; tone: 'ok' | 'warn' | 'danger' | 'info' | 'neutral'; hint: string }> = {
  COMPUTED: {
    label: 'Рассчитана',
    tone: 'ok',
    hint: 'Корзина актуальна: товары подобраны по текущим ценам, расчёт не менялся с последней правки.',
  },
  FRESH: {
    label: 'Актуальна',
    tone: 'ok',
    hint: 'Корзина актуальна: расчёт соответствует текущему рациону и списку.',
  },
  STALE: {
    label: 'Данные устарели',
    tone: 'warn',
    hint: 'Данные устарели после правок списка, пересчитайте корзину.',
  },
  INFEASIBLE: {
    label: 'Не выполнима',
    tone: 'danger',
    hint: 'В текущих ограничениях (бюджет, наличие, минимальные заказы) корзина не собирается. Смотрите рекомендации ниже.',
  },
};

function BasketView({ basket }: { basket: BasketViewDto }) {
  const status = STATUS_INFO[basket.status] ?? {
    label: basket.status,
    tone: 'neutral' as const,
    hint: 'API вернул статус, расшифровки которого в интерфейсе нет — показываем кодовое значение как есть.',
  };

  return (
    <>
      <Card title={basket.stores.length===1 ? `Закупка · ${basket.stores[0]?.retailerNameRu}` : 'Итог закупки'} description={`Рассчитано ${formatDateTimeRu(basket.computedAt)}`}>
        <Badge tone={status.tone}>{status.label}</Badge>

        <DemoCatalogNotice usesDemoCatalog={basket.usesDemoCatalog} />
        <details className="fold"><summary>Цены, место покупки и условия расчёта</summary><PriceFreshness basket={basket} />
        <WarningsList warnings={basket.warnings} /></details>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Товары" value={formatRubles(basket.productsKopecks)} hint={`${basket.items.length} позиций`} />
          <Stat label="Доставка" value={formatRubles(basket.deliveryKopecks)} hint="сумма по всем сетям" />
          <Stat label={basket.unmetDemands.length?'Найденная часть':'Итого'} value={formatRubles(basket.totalKopecks)} hint="включая добор до минимума заказа, если он нужен" />
          <Stat
            label="Бюджет плана"
            value={formatRubles(basket.budgetKopecks)}
            hint={basket.withinBudget ? 'корзина укладывается в бюджет' : 'корзина выше бюджета плана'}
          />
        </div>

        {basket.unmetDemands.length > 0 ? (
          <Alert tone="warn" title={`Не вошло в корзину: ${basket.unmetDemands.length}`}>
            <p>В выбранном варианте для этих ингредиентов не нашлось подходящих товаров. Их стоимость не входит в итог:</p>
            <ul className="list-disc pl-5 text-slate-700">
              {basket.unmetDemands.map((demand) => (
                <li key={demand.ingredientNameRu}>
                  {demand.ingredientNameRu}: не хватает {formatGrams(demand.shortfallGrams)}
                </li>
              ))}
            </ul>
          </Alert>
        ) : null}

        {basket.shoppingListId ? (
          <p className="text-sm">
            <Link className="font-medium text-teal-800 underline" href={`/app/shopping-list?list=${encodeURIComponent(basket.shoppingListId)}`}>
              Открыть связанный список покупок
            </Link>
          </p>
        ) : null}
      </Card>

      <StoresBreakdown stores={basket.stores} />
      <ItemsList items={basket.items} />
      {basket.remediations.length>0 && <Remediations remediations={basket.remediations} />}
    </>
  );
}

function StoresBreakdown({ stores }: { stores: BasketStoreDto[] }) {
  return (
    <details className="fold"><summary>Условия магазинов · {stores.length}</summary>
      {stores.length === 0 ? <p className="text-sm text-slate-600">В этой корзине нет товаров из каталога.</p> : null}
      <ul className="space-y-2">
        {stores.map((store) => (
          <li key={store.retailerCode ?? store.retailerNameRu} className="rounded-lg border border-slate-200 p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">{store.retailerNameRu || 'Сеть не указана'}</span>
              <span className="font-semibold">{formatRubles(store.subtotalKopecks)}</span>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              позиций: {store.itemCount} · доставка {formatRubles(store.deliveryKopecks)}
              {store.minOrderKopecks === null
                 ? ' · минимум заказа не указан'
                : ` · минимум ${formatRubles(store.minOrderKopecks)} — ${store.minOrderMet ? 'выполнен' : 'НЕ выполнен'}`}
            </p>
          </li>
        ))}
      </ul>
    </details>
  );
}

function ItemsList({ items }: { items: BasketItemDto[] }) {
  return (
    <Card title={`Продукты · ${items.length}`}>
      {items.length === 0 ? <p className="text-sm text-slate-600">Не найдено товаров для покупки.</p> : null}
      <ul className="space-y-2">
        {items.map((item) => (
          <li key={item.id} className="rounded-lg border border-slate-200 p-3 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-medium">{item.titleRu}</p>
                <p className="text-xs text-slate-600">
                  {item.ingredientNameRu ? `ингредиент: ${item.ingredientNameRu} · ` : ''}
                  {item.retailerNameRu ?? 'сеть не указана'} · нужно {formatGrams(item.requiredGrams)}, покупаем{' '}
                  {formatGrams(item.purchasedGrams)}
                  {item.leftoverGrams > 0 ? `, остаток ${formatGrams(item.leftoverGrams)}` : ''}
                  {item.fromPantry ? ' · частично из кладовой' : ''}
                </p>
                <p className="text-xs text-slate-600">{item.packageHint}</p>
              </div>
              <div className="text-right">
                <p className="font-semibold">{formatRubles(item.lineTotalKopecks)}</p>
                <p className="text-xs text-slate-600">
                   {item.packages} упак. · по {formatRubles(item.lineTotalKopecks / item.packages)}
                </p>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <AvailabilityBadge availability={item.availability} confirmed={item.availabilityConfirmed} />
              <SourceBadge sourceType={item.sourceType} />
              {item.priceStale ? <Badge tone="warn">цена устарела</Badge> : null}
              {item.priceFetchedAt ? <span className="text-xs text-slate-500">цена получена {formatDateTimeRu(item.priceFetchedAt)}</span> : null}
            </div>
            {item.reasons.length > 0 ? (
              <details className="mt-2 text-xs"><summary>Почему этот товар</summary><ul className="mt-2 list-disc pl-5 text-xs text-slate-700">
                {item.reasons.map((reason) => (
                  <li key={`${item.id}-${reason.code}`}>{reason.messageRu}</li>
                ))}
              </ul></details>
            ) : null}
            {item.alternatives.length > 0 ? (
              <details className="mt-2 text-xs text-slate-700">
                <summary>Альтернативы от оптимизатора ({item.alternatives.length})</summary>
                <ul className="mt-1 list-disc pl-5">
                  {item.alternatives.map((alternative) => (
                    <li key={alternative.productId}>
                      {alternative.titleRu} ({alternative.retailerNameRu}): {formatRubles(alternative.lineTotalKopecks)} (
                      {alternative.deltaKopecks <= 0 ? 'дешевле' : 'дороже'} на {formatRubles(Math.abs(alternative.deltaKopecks))}) —{' '}
                      {alternative.reasonRu}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Remediations({ remediations }: { remediations: BasketViewDto['remediations'] }) {
  return (
    <Card
      title={`Рекомендации (${remediations.length})`}
      description="Что сервер предлагает сделать, чтобы корзина сошлась: порции, бюджет или замена товаров."
    >
      {remediations.length === 0 ? (
        <p className="text-sm text-slate-600">Рекомендаций нет: расчёт уже выполним в рамках ограничений.</p>
      ) : (
        <ul className="space-y-2">
          {remediations.map((remediation, index) => (
            <li key={`${remediation.subjectType}-${remediation.subjectId}-${index}`} className="rounded-lg border border-slate-200 p-3 text-sm">
              <p className="font-medium">{remediation.messageRu}</p>
              <p className="mt-0.5 text-xs text-slate-600">
                 {remediation.savingKopecks > 0 ? `Экономия до ${formatRubles(remediation.savingKopecks)}` : ''}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
