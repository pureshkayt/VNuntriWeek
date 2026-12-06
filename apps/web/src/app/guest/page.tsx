'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { NutritionPreviewInput } from '@nutriweek/shared';
import { Brand } from '../../components/brand';
import { Alert, ApiErrorNotice, Button, Card, Field, Select, Stat, TextInput } from '../../components/ui';
import { BlockedNotice } from '../../components/data-honesty';
import { getApi } from '../../lib/client-api';
import { formatKcal } from '../../lib/format';

export default function GuestPage() {
  const router = useRouter();
  const queries = useQueryClient();
  const guest = useMutation({mutationFn:()=>getApi().auth.guest(),onSuccess:()=>{queries.clear();router.push('/onboarding');router.refresh();}});
  const preview = useMutation({mutationFn:(input:NutritionPreviewInput)=>getApi().nutrition.preview(input)});
  const [shareNote,setShareNote] = useState('');
  const result = preview.data;
  const [showCalculator,setShowCalculator] = useState(false);
  async function share() {
    if (!result?.allowed || !result.macros) return;
    const text=`NutriWeek · ${formatKcal(result.kcalTarget)} в день. Белки ${result.macros.proteinG} г, жиры ${result.macros.fatG} г, углеводы ${result.macros.carbsG} г. Ориентировочный расчёт.`;
    try { if (navigator.share) await navigator.share({text}); else {await navigator.clipboard.writeText(text);setShareNote('Результат скопирован');} }
    catch(e){if (!(e instanceof Error && e.name==='AbortError')) setShareNote('Не удалось поделиться. Можно сохранить результат в PDF.');}
  }
  return <main className="mx-auto max-w-3xl space-y-5 px-4 pb-10">
    <header className="mast print:hidden"><Brand/><Link className="quiet-link" href="/login">Войти ↗</Link></header>
    <section className="edition print:hidden"><p className="eyebrow"><i/> Гостевой режим</p>
      <h1 className="spread-title">Питание в вашем ритме</h1>
      <p className="mb-5 text-slate-600">Для меню и списка покупок создадим временный профиль без почты. Нужна только норма на день? Откройте калькулятор — он не сохраняет введённые данные.</p>
      <div className="flex flex-wrap gap-2"><Button disabled={guest.isPending} onClick={()=>guest.mutate()}>{guest.isPending?'Открываем…':'Собрать меню как гость →'}</Button>
      <Button tone="secondary" aria-expanded={showCalculator} onClick={()=>setShowCalculator(!showCalculator)}>Калькулятор нормы</Button></div>
      {guest.error && <ApiErrorNotice error={guest.error}/>}
    </section>
    {showCalculator && <><div className="print:hidden"><Card title="Моя дневная норма" description="Для взрослых. Расчёт по формуле Миффлина — Сан Жеора.">
      <form className="space-y-4" onChange={()=>{preview.reset();setShareNote('');}} onSubmit={e=>{
        e.preventDefault(); const f=new FormData(e.currentTarget);
        preview.mutate({birthDate:String(f.get('birth')),sex:f.get('sex') as 'FEMALE'|'MALE',heightCm:Number(f.get('height')),weightKg:Number(f.get('weight')),
          activityLevel:f.get('activity') as NutritionPreviewInput['activityLevel'],jobActivity:'MIXED',trainingPerWeek:0,trainingIntensity:'LOW',
          goals:[f.get('goal') as NutritionPreviewInput['goals'][number]],isPregnantOrLactating:f.has('pregnant'),hasChronicDisease:f.has('chronic'),hasEatingDisorderHistory:f.has('history')});
      }}><fieldset disabled={preview.isPending} className="grid gap-3 sm:grid-cols-2">
        <Field label="Дата рождения"><TextInput type="date" name="birth" required/></Field>
        <Field label="Пол"><Select name="sex" defaultValue="" required><option disabled value="">Выберите</option><option value="FEMALE">Женский</option><option value="MALE">Мужской</option></Select></Field>
        <Field label="Рост, см"><TextInput name="height" type="number" min={120} max={230} required/></Field>
        <Field label="Вес, кг"><TextInput name="weight" type="number" min={35} max={250} step=".1" required/></Field>
        <Field label="Активность"><Select name="activity" defaultValue="LIGHT"><option value="SEDENTARY">Мало движения</option><option value="LIGHT">Прогулки, лёгкая нагрузка</option><option value="MODERATE">Регулярные тренировки</option><option value="HIGH">Высокая нагрузка</option><option value="ATHLETE">Интенсивный спорт</option></Select></Field>
        <Field label="Цель"><Select name="goal"><option value="MAINTENANCE">Поддержать вес</option><option value="WEIGHT_LOSS">Снизить вес</option><option value="WEIGHT_GAIN">Набрать вес</option></Select></Field>
        <fieldset className="space-y-2 text-sm sm:col-span-2"><legend className="mb-2 font-semibold">Отметьте, если относится к вам</legend>
          {[['pregnant','Беременность или грудное вскармливание'],['chronic','Хроническое заболевание'],['history','Расстройство пищевого поведения в анамнезе']].map(([key,label])=><label key={key} className="flex items-center gap-2"><input name={key} type="checkbox"/>{label}</label>)}
        </fieldset>
      </fieldset>
      <Button disabled={preview.isPending} type="submit">{preview.isPending?'Считаем…':'Рассчитать нормы'}</Button>
      {preview.error && <ApiErrorNotice error={preview.error}/>}</form></Card></div>
      {result && <div aria-live="polite">{result.allowed ? <Card title="Ориентир на день">
        <p className="spread-title">{formatKcal(result.kcalTarget)}</p>
        {result.macros && <div className="grid grid-cols-3 gap-2"><Stat label="Белки" value={`${result.macros.proteinG} г`}/><Stat label="Жиры" value={`${result.macros.fatG} г`}/><Stat label="Углеводы" value={`${result.macros.carbsG} г`}/></div>}
        <p className="text-sm">Базовый обмен — {formatKcal(result.bmrKcal)}. Расход с активностью — {formatKcal(result.tdeeKcal)}.</p>
        {result.notices.length>0 && <Alert>{result.notices.join(' ')}</Alert>}
        <div className="flex gap-2 print:hidden"><Button tone="secondary" onClick={()=>window.print()}>Печать / PDF</Button><Button tone="secondary" onClick={()=>void share()}>Поделиться</Button></div>
        {shareNote && <p role="status">{shareNote}</p>}
      </Card> : <BlockedNotice reasons={result.blockedReasons}/>}</div>}
    </>}
  </main>;
}
