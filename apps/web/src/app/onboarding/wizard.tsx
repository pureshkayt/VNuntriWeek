'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import type { NutritionPreviewDto, UserSnapshotDto } from '@nutriweek/api-client';

import { ApiErrorNotice, Card, Spinner } from '../../components/ui';
import { getApi } from '../../lib/client-api';
import { queryKeys } from '../../lib/query-keys';
import { ConfirmStep } from './confirm-step';
import { OrganizationStep } from './organization-step';
import { PreferencesStep } from './preferences-step';
import { ProfileStep } from './profile-step';
import { RestrictionsStep } from './restrictions-step';
import { BudgetStep } from './budget-step';
import { STEP_TITLES, type WizardData } from './types';

export function OnboardingWizard({ initialSnapshot }: { initialSnapshot: UserSnapshotDto | null }) {
  const queryClient = useQueryClient();

  const enums = useQuery({ queryKey: queryKeys.reference.enums, queryFn: () => getApi().reference.enums() });
  const allergens = useQuery({ queryKey: queryKeys.reference.allergens, queryFn: () => getApi().reference.allergens() });
  const restrictionRefs = useQuery({
    queryKey: queryKeys.reference.restrictions,
    queryFn: () => getApi().reference.restrictions(),
  });
  const equipment = useQuery({ queryKey: queryKeys.reference.equipment, queryFn: () => getApi().reference.equipment() });
  const retailers = useQuery({ queryKey: queryKeys.retailers, queryFn: () => getApi().retailers.list() });
  const me = useQuery({
    queryKey: queryKeys.me,
    queryFn: () => getApi().users.me(),
    ...(initialSnapshot ? { initialData: initialSnapshot } : {}),
  });

  // Сервер считает шаги 1..7 (7 — подтверждение пройдено): переводим в индекс шага мастера.
  // Завершённый пользователь приходит в мастер менять данные: начинаем с первого шага.
  const [step, setStep] = useState(() => {
    if (initialSnapshot?.preferences?.onboardingCompletedAt) return 0;
    const saved = initialSnapshot?.preferences?.onboardingStep ?? 0;
    return Math.min(Math.max(saved - 1, 0), STEP_TITLES.length - 1);
  });
  const [preview, setPreview] = useState<NutritionPreviewDto | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // Шаги, которые пользователь уже сохранил на сервере: по ним решаем,
  // предупреждать ли о перезагрузке страницы с несохранёнными данными.
  const dirtySteps = useRef(new Set<number>());

  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      // Предупреждаем только если пользователь что-то ввёл и не сохранил:
      // простое открытие мастера не должно блокировать закрытие вкладки.
      if (!dirtySteps.current.size) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, []);

  // Свайпы влево/вправо листают шаги мастера на телефоне (горизонтальный жест > 60px).
  // Ref объявляется ДО раннего возврата: число хуков не должно зависеть от загрузки данных.
  const touchStartX = useRef<number | null>(null);
  // Был ли ввод в мастер с момента последнего сохранения (для beforeunload).
  const touchStartY = useRef<number | null>(null);

  const data: WizardData | null =
    enums.data && allergens.data && restrictionRefs.data && equipment.data && retailers.data && me.data
      ? {
          enums: enums.data,
          allergens: allergens.data,
          restrictionRefs: restrictionRefs.data,
          equipment: equipment.data,
          retailers: retailers.data.retailers,
          snapshot: me.data,
        }
      : null;

  if (!data) {
    const failed = [enums, allergens, restrictionRefs, equipment, retailers, me].find((query) => query.error);
    if (failed?.error) return <ApiErrorNotice error={failed.error} />;
    return <Spinner text="Загружаем настройки питания…" />;
  }

  const saved = async (text: string) => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.me });
    dirtySteps.current.delete(step);
    setMessage(text);
    setStep((current) => Math.min(current + 1, STEP_TITLES.length - 1));
  };

  const goNext = () => setStep((current) => Math.min(current + 1, STEP_TITLES.length - 1));
  const goBack = () => setStep((current) => Math.max(current - 1, 0));

  const stepProps = { data, saved, goNext, goBack };

  return (
    <div
      className="space-y-4"
      onInputCapture={() => {
        dirtySteps.current.add(step);
      }}
      onTouchStart={(event) => {
        touchStartX.current = event.touches[0]?.clientX ?? null;
        touchStartY.current = event.touches[0]?.clientY ?? null;
      }}
      onTouchEnd={(event) => {
        const start = touchStartX.current;
        const end = event.changedTouches[0]?.clientX ?? null;
        touchStartX.current = null;
        if (start === null || end === null) return;
        const dx = end - start;
        if (Math.abs(dx) < 60 || Math.abs(dx)<1.5*Math.abs((event.changedTouches[0]?.clientY ?? 0)-(touchStartY.current ?? 0))) return;
        if ((event.target as Element).closest('input,select,[data-map]')) return;
        if (dx < 0) goNext();
        else goBack();
      }}
    >
      <div className="flex items-center justify-between gap-4"><span className="eyebrow">Шаг {step+1} из {STEP_TITLES.length}</span><progress aria-label="Шаг настройки" className="h-2 w-1/2" max={STEP_TITLES.length} value={step+1}/></div>
      <ol className="flex flex-wrap gap-2 text-sm">
        {STEP_TITLES.map((title, index) => (
          <li key={title}>
            <button
               type="button"
               aria-current={index===step?'step':undefined}
               aria-label={`${index+1}. ${title}`}
              onClick={() => setStep(index)}
              className={`rounded-lg border px-3 py-1.5 ${
                index === step ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              {index + 1}<span className={index===step?'':'hidden sm:inline'}>. {title}</span>
            </button>
          </li>
        ))}
      </ol>

      {message ? (
        <Card>
          <p className="text-sm text-emerald-800">{message}</p>
        </Card>
      ) : null}

      {/* Шаги держатся смонтированными (неактивные скрыты классом): введённые данные
          не теряются при переключении вкладок мастера. */}
      <div className={step === 0 ? undefined : 'hidden'}>
        <ProfileStep {...stepProps} preview={preview} onPreview={setPreview} />
      </div>
      <div className={step === 1 ? undefined : 'hidden'}>
        <PreferencesStep {...stepProps} />
      </div>
      <div className={step === 2 ? undefined : 'hidden'}>
        <RestrictionsStep {...stepProps} />
      </div>
      <div className={step === 3 ? undefined : 'hidden'}>
        <OrganizationStep {...stepProps} />
      </div>
      <div className={step === 4 ? undefined : 'hidden'}>
        <BudgetStep {...stepProps} />
      </div>
      <div className={step === 5 ? undefined : 'hidden'}>
        <ConfirmStep {...stepProps} preview={preview} />
      </div>
    </div>
  );
}
