'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { kopecksToRubles, rublesToKopecks } from '@nutriweek/shared';

import { NumberField, SwitchField } from '../../components/forms';
import { CityCombobox } from '../../components/city-combobox';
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
  const [mapOpen, setMapOpen] = useState(false);
  const [allowMultiStore, setAllowMultiStore] = useState(preferences?.allowMultiStore ?? false);
  const [includeDelivery, setIncludeDelivery] = useState(preferences?.includeDeliveryInBudget ?? true);

  const stores = useQuery({
    queryKey: queryKeys.catalog.stores(city.trim()),
    queryFn: () => getApi().catalog.stores(city.trim() || undefined),
    enabled: city.trim().length >= 2,
  });

  const filteredStores = useMemo(() => (stores.data?.stores ?? []).filter((store) => {
    if (!retailerCodes.includes(store.retailerCode)) return false;
    const needle = storeQuery.trim().toLowerCase();
    if (!needle) return true;
    return [store.nameRu, store.address ?? '', store.city, store.retailerNameRu].join(' ').toLowerCase().includes(needle);
  }), [stores.data, retailerCodes, storeQuery]);

  const mutation = useMutation({
    mutationFn: () =>
      getApi().users.saveBudgetRetailers({
        weeklyBudgetKopecks: rublesToKopecks(Number(budgetRubles)),
        budgetPerPerson,
        retailerCodes,
        city: city.trim(),
        storeIds: storeIds.filter(id=>stores.data?.stores.some(s=>s.id===id && retailerCodes.includes(s.retailerCode))),
        allowMultiStore,
        includeDeliveryInBudget: includeDelivery,
        preferredRetailers: retailerCodes,
        pantryItems: data.snapshot.pantry.map(i=>({ingredientId:i.ingredientId,quantityGrams:i.quantityGrams,...(i.expiryDate?{expiryDate:i.expiryDate}:{})})),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.me });
      void queryClient.invalidateQueries({ queryKey: queryKeys.catalog.all });
      saved('Бюджет и магазины сохранены.');
    },
  });


  return (
    <Card title="Бюджет и магазины" description="Бюджет на неделю — на весь план, не на день. Город и магазины влияют на подбор цен.">
      <DemoCatalogNotice usesDemoCatalog={!data.retailers.some((retailer) => retailer.adapterConfigured)} />
      {mutation.error && <ApiErrorNotice error={mutation.error}/>}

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
          <CityCombobox value={city} onChange={value=>{setCity(value);setStoreIds([]);setMapOpen(false);}} />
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
            {process.env.NEXT_PUBLIC_YANDEX_JS_API_KEY && filteredStores.some(s=>s.address) && <Button tone="secondary" onClick={()=>setMapOpen(!mapOpen)}>{mapOpen?'Скрыть карту':'Выбрать на карте'}</Button>}
            {mapOpen && <StoreMapPicker
              stores={filteredStores}
              city={city}
              selectedIds={storeIds}
              onToggle={(id) =>
                setStoreIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))
              }
            />}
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
        <SwitchField label="Разделить покупку между сетями" hint="Обычно сравниваем весь список в одном магазине. Включите, если готовы зайти в несколько." checked={allowMultiStore} onChange={setAllowMultiStore} />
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
