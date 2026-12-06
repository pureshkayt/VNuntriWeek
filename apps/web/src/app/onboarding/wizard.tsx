'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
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
  const [step, setStep] = useState(() => {
    const saved = initialSnapshot?.preferences?.onboardingStep ?? 0;
    return Math.min(Math.max(saved - 1, 0), STEP_TITLES.length - 1);
  });
  const [preview, setPreview] = useState<NutritionPreviewDto | null>(null);
  const [message, setMessage] = useState<string | null>(null);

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
    return <Spinner text="Загружаем справочники и ваш профиль из API..." />;
  }

  const saved = async (text: string) => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.me });
    setMessage(text);
    setStep((current) => Math.min(current + 1, STEP_TITLES.length - 1));
  };

  const goNext = () => setStep((current) => Math.min(current + 1, STEP_TITLES.length - 1));
  const goBack = () => setStep((current) => Math.max(current - 1, 0));

  const stepProps = { data, saved, goNext, goBack };

  return (
    <div className="space-y-4">
      <ol className="flex flex-wrap gap-2 text-sm">
        {STEP_TITLES.map((title, index) => (
          <li key={title}>
            <button
              type="button"
              onClick={() => setStep(index)}
              className={`rounded-lg border px-3 py-1.5 ${
                index === step ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              {index + 1}. {title}
            </button>
          </li>
        ))}
      </ol>

      {message ? (
        <Card>
          <p className="text-sm text-emerald-800">{message}</p>
        </Card>
      ) : null}

      {step === 0 ? <ProfileStep {...stepProps} preview={preview} onPreview={setPreview} /> : null}
      {step === 1 ? <PreferencesStep {...stepProps} /> : null}
      {step === 2 ? <RestrictionsStep {...stepProps} /> : null}
      {step === 3 ? <OrganizationStep {...stepProps} /> : null}
      {step === 4 ? <BudgetStep {...stepProps} /> : null}
      {step === 5 ? <ConfirmStep {...stepProps} preview={preview} /> : null}
    </div>
  );
}
