'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { type ShoppingListItemDto, type ShoppingListViewDto } from '@nutriweek/api-client';

import { DemoCatalogBadge } from '../../../components/data-honesty';
import { Alert, ApiErrorNotice, Badge, Button, Card, EmptyState, Field, PageHeader, Select, Spinner, Stat, TextInput } from '../../../components/ui';
import { getApi } from '../../../lib/client-api';
import { BASKET_SCOPE, SHOPPING_SCOPE, queryKeys } from '../../../lib/query-keys';
import { formatDateRu, formatRubles } from '../../../lib/format';

/**
 * Список покупок: выбор из GET /shopping-lists, группировка по сетям из GET /shopping-lists/:listId.
 * Правки позиции — PATCH /shopping-lists/items/:itemId (itemId из URL, тело — минимум одно поле).
 * После любой правки API помечает связанную корзину устаревшей: показываем заметку и ведём на пересчёт.
 */
export function ShoppingListWorkspace({ initialListId }: { initialListId: string | null }) {
  const queryClient = useQueryClient();
  const api = getApi();
  const [chosenId, setChosenId] = useState<string | null>(initialListId);

  const listsQuery = useQuery({
    queryKey: queryKeys.shopping.lists,
    queryFn: () => api.shopping.lists(),
  });

  const lists = listsQuery.data ?? [];
  const selectedId = chosenId && lists.some((list) => list.id === chosenId) ? chosenId : (lists[0]?.id ?? null);

  const viewQuery = useQuery({
    queryKey: queryKeys.shopping.view(selectedId ?? ''),
    queryFn: () => api.shopping.view(selectedId ?? ''),
    enabled: Boolean(selectedId),
  });

  const close = useMutation({
    mutationFn: () => api.shopping.close(selectedId ?? ''),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: SHOPPING_SCOPE });
    },
  });

  return (
    <>
      <PageHeader
        title="Список покупок"
        subtitle="Список создаётся пересчётом корзины. Отметки и количество упаковок отправляются в API; после правок корзина устаревает и требует пересчёта."
      />

      {listsQuery.isPending ? <Spinner text="Загружаем списки (GET /shopping-lists)…" /> : null}
      {listsQuery.error ? <ApiErrorNotice error={listsQuery.error} /> : null}
      {!listsQuery.isPending && !listsQuery.error && lists.length === 0 ? (
        <EmptyState title="Списков покупок пока нет">
          <p>
            Список появляется вместе с корзиной: пересчитайте корзину на странице{' '}
            <Link className="font-medium text-teal-800 underline" href="/app/basket">
              «Корзина»
            </Link>
            .
          </p>
        </EmptyState>
      ) : null}

      {lists.length > 0 ? (
        <Card title="Выбор списка" description="GET /shopping-lists возвращает все списки аккаунта, включая закрытые.">
          <Field label="Список">
            <Select value={selectedId ?? ''} onChange={(event) => setChosenId(event.target.value || null)}>
              {lists.map((list) => (
                <option key={list.id} value={list.id}>
                  {formatDateRu(list.createdAt)} · {list.itemCount} поз. · {formatRubles(list.totalKopecks)}
                  {list.closedAt ? ' · закрыт' : ''}
                </option>
              ))}
            </Select>
          </Field>
          {lists.length > 1 ? (
            <p className="text-xs text-slate-500">Всего списков: {lists.length}. Открытых: {lists.filter((list) => !list.closedAt).length}.</p>
          ) : null}
        </Card>
      ) : null}

      {close.error ? <ApiErrorNotice error={close.error} /> : null}
      {close.data ? <Alert tone="ok">API закрыл список: покупки отмечены как приобретённые, редактирование больше не меняется на стороне сервера.</Alert> : null}

      {selectedId && viewQuery.isPending ? <Spinner text="Загружаем список (GET /shopping-lists/:listId)…" /> : null}
      {viewQuery.error ? <ApiErrorNotice error={viewQuery.error} /> : null}

      {selectedId && viewQuery.data ? (
        <ShoppingListView
          view={viewQuery.data}
          onClose={() => close.mutate()}
          closing={close.isPending}
        />
      ) : null}
    </>
  );
}

function ShoppingListView({ view, onClose, closing }: { view: ShoppingListViewDto; onClose: () => void; closing: boolean }) {
  const [staleNote, setStaleNote] = useState(false);
  const queryClient = useQueryClient();
  const api = getApi();

  const refreshView = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.shopping.view(view.id) });
    void queryClient.invalidateQueries({ queryKey: SHOPPING_SCOPE });
  };

  const onItemChanged = () => {
    setStaleNote(true);
    refreshView();
    // Правка позиции делает связанную корзину неактуальной (API переводит её в STALE).
    void queryClient.invalidateQueries({ queryKey: BASKET_SCOPE });
  };

  const updateItem = useMutation({
    mutationFn: (input: { itemId: string; isChecked?: boolean; quantityPackages?: number }) => api.shopping.updateItem(input),
    onSuccess: onItemChanged,
  });

  const replaceProduct = useMutation({
    mutationFn: (input: { itemId: string; productId: string }) => api.shopping.replaceItemProduct(input),
    onSuccess: onItemChanged,
  });

  return (
    <>
      <Card
        title={`Список от ${formatDateRu(view.createdAt)}`}
        description={`id ${view.id} · позиций ${view.itemCount} · отмечено ${view.checkedCount} · исключено ${view.excludedCount}`}
        actions={
          view.closedAt ? (
            <Badge tone="neutral">закрыт {formatDateRu(view.closedAt)}</Badge>
          ) : (
            <Button tone="danger" disabled={closing} onClick={onClose}>
              {closing ? 'Закрываем…' : 'Закрыть список'}
            </Button>
          )
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Stat label="Сумма списка" value={formatRubles(view.totalKopecks)} hint="из ответа API (копейки → рубли)" />
          <Stat label="Прогресс" value={`${view.checkedCount} из ${view.itemCount}`} hint={view.excludedCount > 0 ? `исключено позиций: ${view.excludedCount}` : undefined} />
        </div>

        {updateItem.error ? <ApiErrorNotice error={updateItem.error} /> : null}
        {replaceProduct.error ? <ApiErrorNotice error={replaceProduct.error} /> : null}

        {staleNote ? (
          <Alert tone="warn" title="Корзина устарела — пересчитайте">
            <p>
              После правок списка связанная корзина помечена API как устаревшая. Перейдите на страницу{' '}
              <Link className="font-medium text-teal-800 underline" href="/app/basket">
                «Корзина»
              </Link>{' '}
              и нажмите «Пересчитать корзину».
            </p>
          </Alert>
        ) : null}
      </Card>

      {view.groups.length === 0 ? (
        <EmptyState title="В списке нет групп">API вернул список без позиций по сетям.</EmptyState>
      ) : (
        view.groups.map((group) => (
          <Card
            key={group.retailerCode ?? 'без-сети'}
            title={group.retailerNameRu ?? 'Сеть не указана'}
            description={`товары ${formatRubles(group.subtotalKopecks)} · доставка ${formatRubles(group.deliveryKopecks)}${
              group.minOrderKopecks === null
                ? ''
                : ` · минимум ${formatRubles(group.minOrderKopecks)} — ${group.minOrderMet ? 'выполнен' : 'НЕ выполнен'}`
            }`}
          >
            <ul className="space-y-2">
              {group.items.map((item) => (
                <li key={item.id}>
                  <ItemRow
                    item={item}
                    pending={updateItem.isPending || replaceProduct.isPending}
                    onUpdate={(input) => updateItem.mutate({ itemId: item.id, ...input })}
                    onReplace={(productId) => replaceProduct.mutate({ itemId: item.id, productId })}
                  />
                </li>
              ))}
            </ul>
          </Card>
        ))
      )}
    </>
  );
}

function ItemRow({
  item,
  pending,
  onUpdate,
  onReplace,
}: {
  item: ShoppingListItemDto;
  pending: boolean;
  onUpdate: (input: { isChecked?: boolean; quantityPackages?: number }) => void;
  onReplace: (productId: string) => void;
}) {
  const api = getApi();
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const packages = item.packages;

  const products = useQuery({
    queryKey: queryKeys.catalog.products(`${term}:${item.id}`),
    queryFn: () => api.catalog.products({ q: term || undefined, limit: 12 }),
    enabled: open,
  });

  return (
    <div className={`rounded-lg border p-3 text-sm ${item.isExcluded ? 'border-rose-200 bg-rose-50' : 'border-slate-200 bg-white'}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4"
            checked={item.isChecked}
            disabled={pending}
            onChange={(event) => onUpdate({ isChecked: event.target.checked })}
          />
          <span>
            <span className={`font-medium ${item.isChecked ? 'text-slate-500 line-through' : ''}`}>{item.nameRu}</span>
            <span className="block text-xs text-slate-600">
              {item.quantityText}
              {item.neededForRecipes.length > 0 ? ` · нужно для: ${item.neededForRecipes.join(', ')}` : ''}
            </span>
            <span className="block text-xs text-slate-500">
              {item.lineTotalKopecks === null ? 'цена API не вернула' : formatRubles(item.lineTotalKopecks)}
              {item.productId === null ? ' · товар не привязан к каталогу' : ''}
            </span>
          </span>
        </label>

        <div className="flex flex-wrap items-center gap-2">
          {packages === null ? null : (
            <div className="flex items-center gap-1">
              <Button tone="secondary" disabled={pending || packages <= 0} onClick={() => onUpdate({ quantityPackages: packages - 1 })}>
                −1
              </Button>
              <span className="min-w-16 text-center text-xs">{packages} упак.</span>
              <Button tone="secondary" disabled={pending || packages >= 500} onClick={() => onUpdate({ quantityPackages: packages + 1 })}>
                +1
              </Button>
            </div>
          )}
          {item.productId === null ? null : (
            <Button tone="secondary" onClick={() => setOpen((value) => !value)}>
              {open ? 'Скрыть замену' : 'Заменить товар'}
            </Button>
          )}
          {item.isExcluded ? <Badge tone="danger">исключена</Badge> : null}
        </div>
      </div>

      {open ? (
        <div className="mt-3 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <TextInput
            placeholder="Поиск товара в каталоге (GET /catalog/products?q=)"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
          />
          {products.error ? <ApiErrorNotice error={products.error} /> : null}
          {products.isPending ? <Spinner text="Ищем товары…" /> : null}
          {products.data && products.data.items.length === 0 ? (
            <p className="text-xs text-slate-600">Каталог не вернул товаров по этому запросу.</p>
          ) : null}
          {products.data && products.data.isDemoCatalog ? (
            <Alert tone="warn">
              <p>Каталог сейчас демонстрационный: цены товаров — не реальные цены сетей.</p>
            </Alert>
          ) : null}
          {products.data ? (
            <ul className="space-y-1">
              {products.data.items.map((product) => (
                <li key={product.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2">
                  <div>
                    <p className="font-medium">
                      {product.titleRu} <DemoCatalogBadge usesDemoCatalog={product.isDemoCatalog} />
                    </p>
                    <p className="text-xs text-slate-600">
                      {product.retailerNameRu} · {product.packageQuantity} упак.
                      {product.packageGrams !== null ? ` × ${product.packageGrams} г` : ''}
                      {product.priceKopecks === null ? ' · цены нет' : ` · ${formatRubles(product.priceKopecks)}`}
                    </p>
                    {product.freshnessLabel ? <p className="text-xs text-slate-500">{product.freshnessLabel}</p> : null}
                  </div>
                  <Button disabled={pending} onClick={() => onReplace(product.id)}>
                    Поставить этот товар
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

