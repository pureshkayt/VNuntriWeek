'use client';

import { useEffect, useRef, useState } from 'react';

export interface MapStore {
  id: string;
  nameRu: string;
  address: string | null;
  city: string;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    ymaps?: any;
  }
}

const SCRIPT_ID = 'yandex-maps-js';
const JS_KEY = process.env.NEXT_PUBLIC_YANDEX_JS_API_KEY ?? '';

function loadMapsScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.ymaps) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let script = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.id = SCRIPT_ID;
      script.src = `https://api-maps.yandex.ru/2.1/?apikey=${encodeURIComponent(JS_KEY)}&lang=ru_RU`;
      script.async = true;
      document.head.appendChild(script);
    }
    script.addEventListener('load', () => resolve());
    script.addEventListener('error', () => reject(new Error('Не удалось загрузить Яндекс.Карты')));
  });
}

/**
 * Карта магазинов сети: метки по адресам из нашего каталога (геокодируются на клиенте
 * через Яндекс.Карты), клик по метке отмечает/снимает магазин в выборе.
 * Без ключа NEXT_PUBLIC_YANDEX_JS_API_KEY компонент не рендерится — выбор остаётся списком.
 */
export function StoreMapPicker({
  stores,
  city,
  selectedIds,
  onToggle,
}: {
  stores: MapStore[];
  city: string;
  selectedIds: string[];
  onToggle: (id: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [failed, setFailed] = useState(false);
  const toggleRef = useRef(onToggle);
  toggleRef.current = onToggle;
  const selectedRef = useRef(selectedIds);
  selectedRef.current = selectedIds;

  useEffect(() => {
    if (!JS_KEY) return;
    let map: any = null;
    let cancelled = false;

    async function build() {
      try {
        await loadMapsScript();
        if (cancelled || !window.ymaps || !containerRef.current) return;
        const ymaps = window.ymaps;
        await ymaps.ready();
        const center = await geocodeCity(ymaps, city);
        if (cancelled || !containerRef.current) return;
        map = new ymaps.Map(containerRef.current, {
          center,
          zoom: 11,
          controls: ['zoomControl', 'searchControl'],
        });
        const withAddress = stores.filter((store) => store.address).slice(0, 15);
        for (const store of withAddress) {
          const coordinates = await geocodeAddress(ymaps, `${store.city}, ${store.address}`);
          if (!coordinates || cancelled) continue;
          const selected = selectedRef.current.includes(store.id);
          const placemark = new ymaps.Placemark(
            coordinates,
            { hintContent: `${store.nameRu} — клик, чтобы ${selected ? 'снять' : 'выбрать'}` },
            {
              preset: selected ? 'islands#redDotIcon' : 'islands#greenDotIcon',
            },
          );
          placemark.events.add('click', () => toggleRef.current(store.id));
          map.geoObjects.add(placemark);
        }
        if (!cancelled && map.geoObjects.getLength() > 0) map.setBounds(map.geoObjects.getBounds(), { checkZoomRange: true });
        else if (!cancelled) setFailed(true);
      } catch {
        if (!cancelled) setFailed(true);
      }
    }

    void build();
    return () => {
      cancelled = true;
      if (map && typeof map.destroy === 'function') map.destroy();
    };
  }, [stores, city]);

  if (!JS_KEY || failed) return <p className="text-sm text-slate-600">Карта недоступна. Выберите магазин по адресу ниже.</p>;

  return (
    <div className="space-y-1">
      <p className="text-xs text-slate-500">
        Карта магазинов города: клик по метке отмечает магазин в списке ниже. Без адреса метка не ставится.
      </p>
      <div data-map ref={containerRef} className="h-72 w-full rounded-xl border border-slate-200" />
    </div>
  );
}

async function geocodeCity(ymaps: any, city: string): Promise<[number, number]> {
  const fallback: [number, number] = [55.753964, 37.620393];
  if (!city.trim()) return fallback;
  try {
    const result = await ymaps.geocode(city, { results: 1 });
    const object = result.geoObjects.get(0);
    const coordinates = object?.geometry?.getCoordinates();
    return Array.isArray(coordinates) ? (coordinates as [number, number]) : fallback;
  } catch {
    return fallback;
  }
}

async function geocodeAddress(ymaps: any, text: string): Promise<[number, number] | null> {
  try {
    const result = await ymaps.geocode(text, { results: 1, strictBounds: false });
    const object = result.geoObjects.get(0);
    const coordinates = object?.geometry?.getCoordinates();
    return Array.isArray(coordinates) ? (coordinates as [number, number]) : null;
  } catch {
    return null;
  }
}
