'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import type { NutritionPreviewDto } from '@nutriweek/api-client';

import { BlockedNotice, TargetHonesty } from '../../components/data-honesty';
import { Alert, ApiErrorNotice, Button, Card, Stat } from '../../components/ui';
import { getApi } from '../../lib/client-api';
import { formatDateRu, formatKcal, formatRubles, labelOf, numberOrDash } from '../../lib/format';
import { queryKeys } from '../../lib/query-keys';
import type { StepProps } from './types';

/** Шаг 6 мастера: проверка сохранённых данных и POST /users/me/onboarding/complete. */
export function ConfirmStep({ data, preview }: StepProps & { preview: NutritionPreviewDto | null }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const snapshot = data.snapshot;

  const targets = useQuery({ queryKey: queryKeys.nutrition.targets, queryFn: () => getApi().nutrition.targets() });

  const complete = useMutation({
    mutationFn: () => getApi().users.completeOnboarding(),
    onSuccess: (fresh) => {
      queryClient.setQueryData(queryKeys.me, fresh);
      void queryClient.invalidateQueries({ queryKey: queryKeys.me });
      router.push('/app/plan');
    },
  });

  const missing = snapshot.missingForPlan;
  const profile = snapshot.profile;
  const preferences = snapshot.preferences;

  return (
    <Card title="Проверка и подтверждение" description="Проверьте настройки перед подбором меню.">
      {complete.error ? <ApiErrorNotice error={complete.error} /> : null}

      {missing.length > 0 ? (
        <Alert tone="warn" title="Планировщик ещё не может считать рацион">
          <p>Заполните: {missing.map(k=>({profile:'профиль',goals:'цели',city:'город',retailers:'магазины'} as Record<string,string>)[k] ?? k).join(', ')}.</p>
        </Alert>
      ) : (
        <Alert tone="ok" title="Данных достаточно для генерации плана">
          <p>После подтверждения можно открыть страницу плана и нажать «Собрать план».</p>
        </Alert>
      )}

      <div className="grid gap-2 sm:grid-cols-3">
        <Stat label="Возраст" value={numberOrDash(profile?.ageYears, ' лет')} hint={`дата рождения ${formatDateRu(profile?.birthDate ?? null)}`} />
        <Stat label="Пол" value={profile ? labelOf('sex', profile.sex) : 'не указан'} />
        <Stat
          label="Рост / вес"
          value={`${numberOrDash(profile?.heightCm, ' см')} / ${numberOrDash(profile?.weightKg, ' кг')}`}
          hint={profile?.weightUpdatedAt ? `вес обновлён ${formatDateRu(profile.weightUpdatedAt)}` : 'вес не подтверждён датой'}
        />
        <Stat label="Активность" value={profile ? labelOf('activityLevel', profile.activityLevel) : '—'} />
        <Stat label="Тренировки" value={numberOrDash(profile?.trainingPerWeek, '/нед')} />
        <Stat label="Домохозяйство" value={numberOrDash(preferences?.householdSize, ' чел.')} />
        <Stat label="Приёмы пищи" value={numberOrDash(preferences?.mealsPerDay, '/день')} />
        <Stat label="Бюджет недели" value={preferences ? formatRubles(preferences.weeklyBudgetKopecks) : '—'} />
        <Stat label="Магазины" value={(preferences?.preferredRetailers ?? []).join(', ') || 'не выбраны'} />
        <Stat label="Аллергены" value={snapshot.allergens.map((item) => item.nameRu).join(', ') || 'нет'} />
        <Stat label="Ограничения" value={snapshot.restrictions.map((item) => item.nameRu).join(', ') || 'нет'} />
        <Stat label="Избранные блюда" value={numberOrDash(snapshot.favourites.length)} />
      </div>

      {targets.data ? (
        <div className="grid gap-2 sm:grid-cols-3">
          <Stat label="Калорийность цели" value={formatKcal(targets.data.kcalTarget)} />
          <Stat label="Базовый обмен" value={formatKcal(targets.data.bmrKcal)} />
          <Stat label="Суточный расход" value={formatKcal(targets.data.tdeeKcal)} />
          <Stat
            label="БЖУ"
            value={
              targets.data.macros
                ? `${targets.data.macros.proteinG} / ${targets.data.macros.fatG} / ${targets.data.macros.carbsG} г`
                : '—'
            }
          />
        </div>
      ) : targets.error ? (
        <ApiErrorNotice error={targets.error} />
      ) : null}

      {targets.data ? <TargetHonesty target={targets.data} /> : null}
      {targets.data ? <BlockedNotice reasons={targets.data.blockedReasons} /> : null}
      {preview ? (
        <Alert tone="info">
          <p>
            Предварительный расчёт: {formatKcal(preview.kcalTarget)} — он не сохранён, если вы меняли профиль без
            кнопки «Сохранить».
          </p>
        </Alert>
      ) : null}

      {complete.isPending ? <p className="text-sm text-slate-500">Подтверждаем онбординг...</p> : null}

      <div className="flex flex-wrap gap-2">
        <Button type="button" tone="secondary" onClick={() => router.push('/login')}>
          Выйти
        </Button>
        <Button type="button" onClick={() => complete.mutate()} disabled={complete.isPending}>
          {complete.isPending ? 'Подтверждаем...' : 'Подтвердить и перейти к плану'}
        </Button>
      </div>
    </Card>
  );
}
