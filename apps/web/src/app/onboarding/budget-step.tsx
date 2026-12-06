'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { kopecksToRubles, rublesToKopecks } from '@nutriweek/shared';

import { NumberField, SwitchField } from '../../components/forms';
import { Alert, ApiErrorNotice, Button, Card, Field, TextInput } from '../../components/ui';
import { DemoCatalogNotice } from '../../components/data-honesty';
import { getApi } from '../../lib/client-api';
import { formatRubles } from '../../lib/format';
import { queryKeys } from '../../lib/query-keys';
import type { StepProps } from './types';

/** Шаг 5 мастера: бюджет и магазины — PUT /users/me/budget-retailers. */
export function BudgetStep({ data, saved, goBack }: StepProps) {
  const queryClient = useQueryClient();
  const preferences = data.snapshot.preferences;

  const budgetRublesDefault = preferences?.weeklyBudgetKopecks ?? data.enums.defaults.weeklyBudgetKopecks;
  const [budgetRubles, setBudgetRubles] = useState(String(kopecksToRubles(budgetRublesDefault)));
  const [budgetPerPerson, setBudgetPerPerson] = useState(preferences?.budgetPerPerson ?? false);
  const [city, setCity] = useState(preferences?.city ?? 'Москва');
  const [retailerCodes, setRetailerCodes] = useState<string[]>(preferences?.preferredRetailers ?? []);
  const [storeIds, setStoreIds] = useState<string[]>(preferences?.selectedStoreIds ?? []);
  const [allowMultiStore, setAllowMultiStore] = useState(preferences?.allowMultiStore ?? true);
  const [includeDelivery, setIncludeDelivery] = useState(preferences?.includeDeliveryInBudget ?? true);

  const stores = useQuery({
    queryKey: queryKeys.catalog.stores(city.trim()),
    queryFn: () => getApi().catalog.stores(city.trim() || undefined),
    enabled: city.trim().length >= 2,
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
    <Card title="Бюджет и магазины" description="Бюджет weekly: на весь план, не на день.">
      <DemoCatalogNotice usesDemoCatalog={!data.retailers.some((retailer) => retailer.adapterConfigured)} />

      <div className="grid gap-3 sm:grid-cols-2">
        <NumberField
          label="Бюджет на неделю, ₽"
          value={budgetRubles}
          onChange={setBudgetRubles}
          min={100}
          max={100000}
          step={100}
          hint={`Сейчас: ${formatRubles(budgetRublesDefault)}. Контракт принимает от 100 ₽ (10 000 копеек) — в API budget сохраняется в копейках.`}
        />
        <Field label="Город для поиска магазинов">
          <TextInput value={city} onChange={(event) => setCity(event.target.value)} required />
        </Field>
      </div>

      <SwitchField
        label="Бюджет указан на человека"
        checked={budgetPerPerson}
        onChange={setBudgetPerPerson}
        hint="Если включить, сервер умножит бюджет на размер домохозяйства."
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
                {retailer.nameRu}{' '}
                {!retailer.isActive ? <span className="text-xs text-rose-700">отключена</span> : null}
                <span className="block text-xs text-slate-500">
                  товаров {retailer.productsCount}, магазинов {retailer.storesCount} · доставка{' '}
                  {retailer.deliveryAvailable ? `${retailer.deliveryFeeRub ?? 0} ₽` : 'нет'} · минимум{' '}
                  {retailer.minOrderRub ?? 0} ₽ · {retailer.adapterConfigured ? 'адаптер настроен' : 'адаптер не настроен'}
                </span>
              </span>
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Цены и стоимость доставки в этом списке показаны в рублях — как их отдаёт GET /retailers; корзина считает копейки.
        </p>
      </fieldset>

      <fieldset>
        <legend className="mb-1 text-sm font-medium">Конкретные магазины в городе (необязательно)</legend>
        {stores.isPending ? <p className="text-xs text-slate-500">Загружаем GET /catalog/stores...</p> : null}
        {stores.error ? <ApiErrorNotice error={stores.error} /> : null}
        {stores.data && stores.data.stores.length === 0 ? (
          <p className="text-xs text-slate-500">Для города «{city}» магазинов в каталоге нет — можно выбрать только сети.</p>
        ) : null}
        {stores.data ? (
          <div className="grid gap-1 sm:grid-cols-2">
            {stores.data.stores.map((store) => (
              <label key={store.id} className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={storeIds.includes(store.id)}
                  onChange={() =>
                    setStoreIds((current) =>
                      current.includes(store.id) ? current.filter((id) => id !== store.id) : [...current, store.id],
                    )
                  }
                />
                <span>
                  {store.nameRu}
                  <span className="block text-xs text-slate-500">
                    {store.retailerNameRu} · {store.city}
                    {store.region ? ` · ${store.region}` : ''}
                  </span>
                </span>
              </label>
            ))}
          </div>
        ) : null}
      </fieldset>

      <div className="space-y-2">
        <SwitchField
          label="Разрешить несколько сетей в одной корзине"
          checked={allowMultiStore}
          onChange={setAllowMultiStore}
        />
        <SwitchField
          label="Стоимость доставки входит в бюджет"
          checked={includeDelivery}
          onChange={setIncludeDelivery}
          hint="Если выключить, планировщик будет считать только товары."
        />
      </div>

      {retailerCodes.length === 0 ? (
        <Alert tone="warn" title="Нужна хотя бы одна сеть">
          <p>Контракт budgetRetailerSchema отклоняет пустой список магазинов: выберите хотя бы одну сеть.</p>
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
