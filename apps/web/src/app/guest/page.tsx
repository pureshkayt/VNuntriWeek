'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { getApi } from '../../lib/client-api';

/**
 * Гостевой режим: расчёт норм без регистрации и без сохранения данных.
 * Эндпоинт POST /api/v1/nutrition/preview публичный (@Public) — сервер не пишет ничего.
 * Результаты можно распечатать/сохранить в PDF (кнопка «Печать / PDF») и отправить
 * в мессенджер (кнопка «Поделиться», Web Share API; fallback — буфер обмена).
 */

const ACTIVITY_OPTIONS = [
  { value: 'SEDENTARY', label: 'Минимальная (сидячий образ жизни)' },
  { value: 'LIGHT', label: 'Лёгкая (1–2 тренировки в неделю)' },
  { value: 'MODERATE', label: 'Умеренная (3–5 тренировок в неделю)' },
  { value: 'HIGH', label: 'Высокая (6–7 тренировок в неделю)' },
  { value: 'ATHLETE', label: 'Очень высокая (тяжёлые тренировки ежедневно)' },
] as const;

type PreviewResult = {
  allowed: boolean;
  ageYears?: number;
  bmrKcal?: number;
  tdeeKcal?: number;
  macros?: { proteinG?: number; fatG?: number; carbsG?: number };
  blockedReasons?: string[];
  notices?: string[];
};

export default function GuestPage() {
  const router = useRouter();
  const [entering, setEntering] = useState(false);
  const [enterError, setEnterError] = useState<string | null>(null);

  /** Гостевой вход в полный функционал: временный аккаунт на сервере, без регистрации. */
  async function enterAsGuest() {
    setEntering(true);
    setEnterError(null);
    try {
      await getApi().auth.guest();
      router.push('/app');
      router.refresh();
    } catch (err) {
      setEnterError(err instanceof Error ? err.message : String(err));
      setEntering(false);
    }
  }

  const [birthDate, setBirthDate] = useState('1990-05-14');
  const [sex, setSex] = useState<'MALE' | 'FEMALE'>('FEMALE');
  const [heightCm, setHeightCm] = useState('170');
  const [weightKg, setWeightKg] = useState('70');
  const [activityLevel, setActivityLevel] = useState<string>('LIGHT');
  const [result, setResult] = useState<PreviewResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);

  async function calculate() {
    setBusy(true);
    setError(null);
    setShareNote(null);
    try {
      // CSRF-пара для публичного мутационного эндпоинта (cookie + заголовок).
      const csrfRes = await fetch('/api/v1/auth/csrf', { credentials: 'same-origin' });
      const csrfJson = await csrfRes.json().catch(() => ({}));
      const token = String((csrfJson as { token?: string; csrfToken?: string }).token ?? (csrfJson as { csrfToken?: string }).csrfToken ?? '');
      const res = await fetch('/api/v1/nutrition/preview', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', accept: 'application/json', ...(token ? { 'x-csrf-token': token } : {}) },
        body: JSON.stringify({
          birthDate,
          sex,
          heightCm: Number(heightCm),
          weightKg: Number(weightKg),
          activityLevel,
          goals: ['BALANCED'],
        }),
      });
      const json = (await res.json()) as PreviewResult & { error?: { message?: string } };
      if (!res.ok) {
        setError(json.error?.message ?? `Сервер ответил ${res.status}`);
        setResult(null);
        return;
      }
      setResult(json);
    } catch (err) {
      setError(String(err));
      setResult(null);
    } finally {
      setBusy(false);
    }
  }

  function shareText(): string {
    if (!result || !result.allowed) return 'NutriWeek — ориентировочные нормы калорийности';
    const m = result.macros;
    return [
      `NutriWeek — ориентировочный расчёт (возраст ${result.ageYears ?? '?'}):`,
      `Базовый обмен (BMR): ${result.bmrKcal ?? '?'} ккал`,
      `Расход с активностью (TDEE): ${result.tdeeKcal ?? '?'} ккал`,
      m ? `БЖУ: белки ${m.proteinG ?? '?'} г / жиры ${m.fatG ?? '?'} г / углеводы ${m.carbsG ?? '?'} г` : '',
      'Расчёт носит информационный характер и не является медицинской рекомендацией.',
    ].filter(Boolean).join('\n');
  }

  async function share() {
    const text = shareText();
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'NutriWeek — мои нормы', text, url });
        setShareNote('Отправлено через системное меню «Поделиться».');
        return;
      }
      await navigator.clipboard.writeText(`${text}\n${url}`);
      setShareNote('Скопировано в буфер обмена — вставьте в любой мессенджер.');
    } catch {
      setShareNote('Не удалось открыть меню «Поделиться» — скопируйте результаты вручную.');
    }
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-10 print:px-0 print:py-2">
      <div className="mb-6 flex items-baseline justify-between print:hidden">
        <h1 className="text-2xl font-semibold">Гостевой расчёт норм</h1>
        <a href="/login" className="text-sm text-teal-700 underline">У меня есть аккаунт</a>
      </div>
      <p className="mb-6 text-sm text-slate-600 print:hidden">
        Без регистрации и без сохранения данных: введите параметры — получите ориентировочные BMR/TDEE и БЖУ.
        Расчёт носит информационный характер.
      </p>

      <section className="mb-6 rounded-xl border border-teal-200 bg-teal-50 p-4 print:hidden">
        <h2 className="font-semibold text-teal-900">Полная версия без регистрации</h2>
        <p className="mt-1 text-sm text-teal-800">
          Меню на неделю, корзина и список покупок — весь функционал доступен и в гостевом режиме: создадим
          временный аккаунт, ничего не привязывая к вашей почте.
        </p>
        <button
          type="button"
          onClick={enterAsGuest}
          disabled={entering}
          className="mt-3 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {entering ? 'Создаём гостевую сессию…' : 'Войти в полную версию как гость'}
        </button>
        {enterError ? <p className="mt-2 text-sm text-rose-700">{enterError}</p> : null}
      </section>

      <section className="mb-6 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 print:hidden md:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Дата рождения</span>
          <input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Пол</span>
          <select value={sex} onChange={(e) => setSex(e.target.value as 'MALE' | 'FEMALE')} className="w-full rounded-lg border border-slate-300 px-3 py-2">
            <option value="FEMALE">Женский</option>
            <option value="MALE">Мужской</option>
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Рост, см</span>
          <input inputMode="decimal" value={heightCm} onChange={(e) => setHeightCm(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Вес, кг</span>
          <input inputMode="decimal" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
        </label>
        <label className="block text-sm md:col-span-2">
          <span className="mb-1 block font-medium">Активность</span>
          <select value={activityLevel} onChange={(e) => setActivityLevel(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2">
            {ACTIVITY_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-2 md:col-span-2">
          <button type="button" onClick={calculate} disabled={busy} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
            {busy ? 'Считаю…' : 'Рассчитать'}
          </button>
          {result?.allowed ? (
            <>
              <button type="button" onClick={() => window.print()} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium">
                Печать / PDF
              </button>
              <button type="button" onClick={share} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium">
                Поделиться
              </button>
            </>
          ) : null}
        </div>
        {shareNote ? <p className="text-xs text-slate-600 md:col-span-2">{shareNote}</p> : null}
        {error ? <p className="text-sm text-rose-700 md:col-span-2">{error}</p> : null}
      </section>

      {result ? (
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="mb-3 text-lg font-semibold">Результат расчёта</h2>
          {result.allowed ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-xs uppercase tracking-wide text-slate-500">Базовый обмен (BMR)</p>
                <p className="mt-1 text-lg font-semibold">{result.bmrKcal} ккал</p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-xs uppercase tracking-wide text-slate-500">Расход с активностью (TDEE)</p>
                <p className="mt-1 text-lg font-semibold">{result.tdeeKcal} ккал</p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-xs uppercase tracking-wide text-slate-500">БЖУ на день</p>
                <p className="mt-1 text-sm font-semibold">
                  Б {result.macros?.proteinG} г / Ж {result.macros?.fatG} г / У {result.macros?.carbsG} г
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <p className="font-medium">Расчёт заблокирован правилом безопасности:</p>
              <ul className="mt-1 list-disc pl-5">
                {(result.blockedReasons ?? []).map((r, i) => <li key={i}>{r}</li>)}
              </ul>
            </div>
          )}
          {(result.notices ?? []).length > 0 ? (
            <ul className="mt-3 list-disc pl-5 text-xs text-slate-600">
              {(result.notices ?? []).map((n, i) => <li key={i}>{n}</li>)}
            </ul>
          ) : null}
          <p className="mt-3 text-xs text-slate-500">
            Оценки приблизительные (формула Миффлина — Сан Жеора); не является медицинской рекомендацией.
          </p>
        </section>
      ) : null}
    </main>
  );
}