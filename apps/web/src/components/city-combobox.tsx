'use client';

import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { TextInput } from './ui';
import { getApi } from '../lib/client-api';

/**
 * Поле города с подсказками. Подсказки приходят с сервера: сначала Яндекс.Геокодер,
 * а если он недоступен (ключ ограничен/сеть режет) — города из каталога магазинов.
 * Ручной ввод остаётся возможным всегда.
 */
export function CityCombobox({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  const [query, setQuery] = useState(value);
  useEffect(()=>{
    const timer=setTimeout(()=>setQuery(value.trim()),300);
    return ()=>clearTimeout(timer);
  },[value]);
  const [open, setOpen] = useState(false);
  const suggestions = useQuery({
    queryKey: ['city-suggestions', query],
    queryFn: () => getApi().reference.geoSuggest(query.trim()),
    // Подсказки нужны только пока пользователь печатает новое значение: при уже
    // выбранном городе (открытый скрытый шаг) запрос не улетает.
    enabled: open && query.length >= 2 && query===value.trim(),
    retry: false,
  });
  const items = suggestions.data?.suggestions ?? [];

  function select(next: string) {
    onChange(next);
    setQuery(next);
    setOpen(false);
  }

  return (
    <div className="relative" onBlur={event=>{if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);}}>
      <TextInput
        value={value}
        required
        placeholder="Например: Казань"
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={event=>{if(event.key==='Escape')setOpen(false);}}
      />
      {open && query===value.trim() && query.length >= 2 && items.length > 0 ? (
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
