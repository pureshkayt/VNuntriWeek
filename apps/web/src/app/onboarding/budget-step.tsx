'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { kopecksToRubles, rublesToKopecks } from '@nutriweek/shared';

import { NumberField, SwitchField } from '../../components/forms';
import { StoreMapPicker } from '../../components/store-map-picker';
import { Alert, ApiErrorNotice, Button, Card, Field, TextInput } from '../../components/ui';
import { DemoCatalogNotice } from '../../components/data-honesty';
import { getApi } from '../../lib/client-api';
import { formatRubles } from '../../lib/format';
import { queryKeys } from '../../lib/query-keys';
import type { StepProps } from './types';

/** Шаг 5 мастера: бюджет, город и магазины. */
export function BudgetStep({ data, saved, goBack }: StepProps) {
  const queryClient = useQueryClient();
  const preferences = data.snapshot.preferences;

  const budgetRublesDefault = preferences?.weeklyBudgetKopecks ?? data.enums.defaults.weeklyBudgetKopecks;
  const [budgetRubles, setBudgetRubles] = useState(String(kopecksToRubles(budgetRublesDefault)));
  const [budgetPerPerson, setBudgetPerPerson] = useState(preferences?.budgetPerPerson ?? false);
  const [city, setCity] = useState(preferences?.city ?? 'Москва');
  const [retailerCodes, setRetailerCodes] = useState<string[]>(preferences?.preferredRetailers ?? []);
  const [storeIds, setStoreIds] = useState<string[]>(preferences?.selectedStoreIds ?? []);
  const [storeQuery, setStoreQuery] = useState('');
  const [allowMultiStore, setAllowMultiStore] = useState(preferences?.allowMultiStore ?? true);
  const [includeDelivery, setIncludeDelivery] = useState(preferences?.includeDeliveryInBudget ?? true);

  const stores = useQuery({
    queryKey: queryKeys.catalog.stores(city.trim()),
    queryFn: () => getApi().catalog.stores(city.trim() || undefined),
    enabled: city.trim().length >= 2,
  });

  const filteredStores = (stores.data?.stores ?? []).filter((store) => {
    const needle = storeQuery.trim().toLowerCase();
    if (!needle) return true;
    return [store.nameRu, store.address ?? '', store.city, store.retailerNameRu].join(' ').toLowerCase().includes(needle);
  });

  const mutation = useMutation({
    mutationFn: () =>
      getApi().users.saveBudgetRetailers({
        weeklyBudgetKopecks: rublesToKopecks(Number(budgetRubles)),
        budgetPerPerson,
        retailerCodes,
        city: city.trim(),
        storeIds,
        allowMultiStore,
        includeDeliveryInBudget: includeDelivery,
        preferredRetailers: retailerCodes,
        pantryItems: [],
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.me });
      void queryClient.invalidateQueries({ queryKey: queryKeys.catalog.all });
      saved('Бюджет и магазины сохранены.');
    },
  });

  if (mutation.error) return <ApiErrorNotice error={mutation.error} />;

  return (
    <Card title="Бюджет и магазины" description="Бюджет на неделю — на весь план, не на день. Город и магазины влияют на подбор цен.">
      <DemoCatalogNotice usesDemoCatalog={!data.retailers.some((retailer) => retailer.adapterConfigured)} />

      <div className="grid gap-3 sm:grid-cols-2">
        <NumberField
          label="Бюджет на неделю, ₽"
          value={budgetRubles}
          onChange={setBudgetRubles}
          min={100}
          max={100000}
          step={100}
          hint={`Сейчас установлен бюджет ${formatRubles(budgetRublesDefault)}. Можно менять на свой.`}
        />
        <Field label="Город для поиска магазинов" hint="Начните печатать — появятся подсказки городов.">
          <CityCombobox value={city} onChange={setCity} />
        </Field>
      </div>

      <SwitchField
        label="Бюджет указан на человека"
        checked={budgetPerPerson}
        onChange={setBudgetPerPerson}
        hint="Если включить, бюджет пересчитывается на каждого человека в домохозяйстве."
      />

      <fieldset>
        <legend className="mb-1 text-sm font-medium">Сети, которые разрешено использовать</legend>
        <div className="grid gap-1 sm:grid-cols-2">
          {data.retailers.map((retailer) => (
            <label key={retailer.code} className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={retailerCodes.includes(retailer.code)}
                onChange={() =>
                  setRetailerCodes((current) =>
                    current.includes(retailer.code) ? current.filter((code) => code !== retailer.code) : [...current, retailer.code],
                  )
                }
              />
              <span>
                {retailer.nameRu}
                {!retailer.isActive ? <span className="text-xs text-rose-700">отключена</span> : null}
                <span className="block text-xs text-slate-500">
                  доставка {retailer.deliveryAvailable ? `${retailer.deliveryFeeRub ?? 0} ₽` : 'нет'} · минимум заказа{' '}
                  {retailer.minOrderRub ?? 0} ₽
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium">Магазины в городе (необязательно)</legend>
        {stores.isPending ? <p className="text-xs text-slate-500">Загружаем магазины города…</p> : null}
        {stores.error ? <ApiErrorNotice error={stores.error} /> : null}
        {stores.data && stores.data.stores.length === 0 ? (
          <p className="text-xs text-slate-500">Для города «{city}» магазинов в каталоге нет — можно выбрать только сети.</p>
        ) : null}
        {stores.data ? (
          <>
            <StoreMapPicker
              stores={filteredStores}
              city={city}
              selectedIds={storeIds}
              onToggle={(id) =>
                setStoreIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))
              }
            />
            <TextInput
              placeholder="Поиск магазина по названию или адресу…"
              value={storeQuery}
              onChange={(event) => setStoreQuery(event.target.value)}
              className="max-w-md"
            />
            <div className="grid gap-1 sm:grid-cols-2">
              {filteredStores.map((store) => (
                <label key={store.id} className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={storeIds.includes(store.id)}
                    onChange={() =>
                      setStoreIds((current) => (current.includes(store.id) ? current.filter((id) => id !== store.id) : [...current, store.id]))
                    }
                  />
                  <span>
                    {store.nameRu}
                    <span className="block text-xs text-slate-500">
                      {store.retailerNameRu}
                      {store.address ? ` · ${store.address}` : ''}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </>
        ) : null}
      </fieldset>

      <div className="space-y-2">
        <SwitchField label="Разрешить несколько сетей в одной корзине" checked={allowMultiStore} onChange={setAllowMultiStore} />
        <SwitchField
          label="Стоимость доставки входит в бюджет"
          checked={includeDelivery}
          onChange={setIncludeDelivery}
          hint="Если выключить, планировщик будет считать только товары."
        />
      </div>

      {retailerCodes.length === 0 ? (
        <Alert tone="warn" title="Нужна хотя бы одна сеть">
          <p>Выберите хотя бы одну сеть — без магазина корзину собрать нельзя.</p>
        </Alert>
      ) : null}

      <div className="flex gap-2">
        <Button type="button" tone="secondary" onClick={goBack}>
          Назад
        </Button>
        <Button
          type="button"
          onClick={() => mutation.mutate()}
          disabled={mutation.isPending || retailerCodes.length === 0 || city.trim().length < 2}
        >
          {mutation.isPending ? 'Сохраняем...' : 'Сохранить и дальше'}
        </Button>
      </div>
    </Card>
  );
}

/**
 * Поле города с подсказками из Яндекс.Геокодера (через серверное прокси).
 * Если прокси недоступен (ключ не настроен) — остаётся обычный ручной ввод.
 */
function CityCombobox({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  const [query, setQuery] = useState(value);
  const [open, setOpen] = useState(false);
  const suggestions = useQuery({
    queryKey: ['city-suggestions', query],
    queryFn: () => getApi().reference.geoSuggest(query.trim()),
    // Подсказки нужны только пока пользователь печатает новое значение: при уже
    // выбранном городе (открытый скрытый шаг) запрос не улетает.
    enabled: query.trim().length >= 2 && query.trim() !== value.trim(),
    retry: false,
  });
  const items = suggestions.data?.suggestions ?? [];

  function select(next: string) {
    onChange(next);
    setQuery(next);
    setOpen(false);
  }

  return (
    <div className="relative">
      <TextInput
        value={query}
        required
        placeholder="Например: Казань"
        onChange={(event) => {
          setQuery(event.target.value);
          onChange(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
      />
      {open && query.trim().length >= 2 && items.length > 0 ? (
        <ul className="absolute z-10 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg">
          {items.map((item) => (
            <li key={item}>
              <button type="button" className="block w-full px-3 py-2 text-left text-sm hover:bg-teal-50" onClick={() => select(item)}>
                {item}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}