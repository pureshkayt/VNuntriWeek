'use client';

import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { isApiError } from '@nutriweek/api-client';
import { SAFETY_LIMITS, type NutritionPreviewInput, type OnboardingProfileInput } from '@nutriweek/shared';

import type { NutritionPreviewDto } from '@nutriweek/api-client';

import { BlockedNotice, TargetHonesty } from '../../components/data-honesty';
import { NumberField, SwitchField } from '../../components/forms';
import { ApiErrorNotice, Button, Card, Field, Select, Stat, TextInput } from '../../components/ui';
import { getApi } from '../../lib/client-api';
import { formatKcal, labelOf } from '../../lib/format';
import { parseNumber, toDateInputValue, type StepProps } from './types';

/**
 * Единое поле «Активность»: каждая опция — комбинация уровня активности, типа работы
 * и тренировок. Доменные параметры остаются прежними (миграция не нужна): вариант
 * просто раскладывается в четыре значения профиля при сохранении.
 */
const ACTIVITY_COMBOS = [
  { id: 'SEDENTARY', label: 'Сидячий: работа за столом, спорта нет', hint: 'Мало движения: офис, отсутствие регулярных тренировок.', activityLevel: 'SEDENTARY', jobActivity: 'SEDENTARY', trainingPerWeek: 0, trainingIntensity: 'LOW' },
  { id: 'LIGHT', label: 'Лёгкий: прогулки или спорт 1–2 раза в неделю', hint: 'Умеренно подвижный режим: прогулки, редкие тренировки.', activityLevel: 'LIGHT', jobActivity: 'SEDENTARY', trainingPerWeek: 2, trainingIntensity: 'LOW' },
  { id: 'MODERATE', label: 'Умеренный: спорт 3–5 раз в неделю', hint: 'Регулярный спорт несколько раз в неделю.', activityLevel: 'MODERATE', jobActivity: 'SEDENTARY', trainingPerWeek: 4, trainingIntensity: 'MODERATE' },
  { id: 'HIGH', label: 'Высокий: спорт 6–7 раз в неделю', hint: 'Частые интенсивные тренировки.', activityLevel: 'HIGH', jobActivity: 'SEDENTARY', trainingPerWeek: 6, trainingIntensity: 'HIGH' },
  { id: 'ON_FEET', label: 'Работа на ногах, спорта нет', hint: 'Работа с движением: на ногах, физический труд без дополнительных тренировок.', activityLevel: 'LIGHT', jobActivity: 'PHYSICAL', trainingPerWeek: 0, trainingIntensity: 'LOW' },
  { id: 'SPORT_AND_WORK', label: 'Спорт + активная работа', hint: 'Физическая работа плюс регулярные тренировки.', activityLevel: 'MODERATE', jobActivity: 'MIXED', trainingPerWeek: 5, trainingIntensity: 'MODERATE' },
] as const;

type ActivityProfileShape = { activityLevel: string; jobActivity: string; trainingPerWeek: number; trainingIntensity: string } | null;

/** Обратное отображение сохранённого профиля в комбинацию: точная, затем по уровню. */
function comboForProfile(profile: ActivityProfileShape): string {
  if (!profile) return 'LIGHT';
  const exact = ACTIVITY_COMBOS.find(
    (combo) =>
      combo.activityLevel === profile.activityLevel &&
      combo.jobActivity === profile.jobActivity &&
      combo.trainingPerWeek === profile.trainingPerWeek &&
      combo.trainingIntensity === profile.trainingIntensity,
  );
  if (exact) return exact.id;
  const byLevel = ACTIVITY_COMBOS.find((combo) => combo.activityLevel === profile.activityLevel);
  return byLevel?.id ?? 'LIGHT';
}

export function ProfileStep({
  data,
  saved,
  goNext,
  preview,
  onPreview,
}: StepProps & {
  preview: NutritionPreviewDto | null;
  onPreview: (next: NutritionPreviewDto | null) => void;
}) {
  const profile = data.snapshot.profile;
  const [birthDate, setBirthDate] = useState(toDateInputValue(profile?.birthDate ?? null));
  const [sex, setSex] = useState(profile?.sex ?? '');
  const [heightCm, setHeightCm] = useState(profile?.heightCm !== null && profile?.heightCm !== undefined ? String(profile.heightCm) : '');
  const [weightKg, setWeightKg] = useState(profile?.weightKg !== null && profile?.weightKg !== undefined ? String(profile.weightKg) : '');
  const [activityCombo, setActivityCombo] = useState<string>(() => comboForProfile(profile));
  const combo = ACTIVITY_COMBOS.find((item) => item.id === activityCombo) ?? ACTIVITY_COMBOS[0];
  const [isPregnantOrLactating, setIsPregnantOrLactating] = useState(profile?.isPregnantOrLactating ?? false);
  const [hasChronicDisease, setHasChronicDisease] = useState(profile?.hasChronicDisease ?? false);
  const [hasEatingDisorderHistory, setHasEatingDisorderHistory] = useState(profile?.hasEatingDisorderHistory ?? false);

  // Цель задаётся на шаге «Цели и предпочтения» (единственный источник); здесь расчёт превью
  // использует сохранённые цели или нейтральное поддержание веса.
  const previewGoals = (data.snapshot.preferences?.goals?.length
    ? data.snapshot.preferences.goals
    : ['MAINTENANCE']) as NutritionPreviewInput['goals'];

  const [formError, setFormError] = useState<string | null>(null);

  function profileInput(): OnboardingProfileInput {
    return {
      birthDate,
      sex: sex as OnboardingProfileInput['sex'],
      heightCm: parseNumber(heightCm),
      weightKg: parseNumber(weightKg),
      activityLevel: combo.activityLevel as OnboardingProfileInput['activityLevel'],
      jobActivity: combo.jobActivity as OnboardingProfileInput['jobActivity'],
      trainingPerWeek: combo.trainingPerWeek,
      trainingIntensity: combo.trainingIntensity as OnboardingProfileInput['trainingIntensity'],
      isPregnantOrLactating,
      hasChronicDisease,
      hasEatingDisorderHistory,
    };
  }

  function validate(): boolean {
    if (!birthDate) {
      setFormError('Укажите дату рождения: по ней считается возраст и правило совершеннолетия.');
      return false;
    }
    if (!sex) {
      setFormError('Выберите пол: от него зависит базовый обмен.');
      return false;
    }
    if (!heightCm && !weightKg) {
      setFormError('Нужен рост или вес — хотя бы один параметр для расчёта.');
      return false;
    }
    setFormError(null);
    return true;
  }

  const previewMutation = useMutation({
    mutationFn: () =>
      getApi().nutrition.preview({
        ...profileInput(),
        goals: previewGoals,
      }),
    onSuccess: (result) => onPreview(result),
    onError: () => onPreview(null),
  });

  const saveMutation = useMutation({
    mutationFn: () => getApi().users.saveProfile(profileInput()),
    onSuccess: () => saved('Профиль сохранён: шаг 1 закрыт.'),
  });

  const lastError = previewMutation.error ?? saveMutation.error;
  // POST /nutrition/preview — публичный калькулятор: при allowed:false он отвечает 200 с
  // blockedReasons В ТЕЛЕ (не ошибкой), поэтому причины блокировки берём из ответа превью,
  // а не только из lastError. Иначе при блокировке пользователь не видел бы ни числа, ни причины.
  const previewBlockedReasons =
    preview && !preview.allowed && Array.isArray(preview.blockedReasons) ? preview.blockedReasons : [];
  const blockedReasons =
    previewBlockedReasons.length > 0
      ? previewBlockedReasons
      : isApiError(lastError)
        ? lastError.blockedReasons
        : [];

  return (
    <div className="space-y-4">
      <Card title="Шаг 1. Профиль" description="От этих данных зависят нормы КБЖУ и правила безопасности.">
        {formError ? <ApiErrorNotice error={new Error(formError)} /> : null}
        {lastError ? <ApiErrorNotice error={lastError} /> : null}
        {blockedReasons.length > 0 ? <BlockedNotice reasons={blockedReasons} /> : null}

        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Дата рождения" hint={`Сервер принимает возраст от ${SAFETY_LIMITS.adultMinAgeYears} лет`}>
            <TextInput type="date" value={birthDate} onChange={(event) => setBirthDate(event.target.value)} required />
          </Field>
          <Field label="Пол">
            <Select value={sex} onChange={(event) => setSex(event.target.value)} required>
              <option value="">— выберите —</option>
              {data.enums.sexes.map((value) => (
                <option key={value} value={value}>
                  {labelOf('sex', value)}
                </option>
              ))}
            </Select>
          </Field>
          <NumberField
            label="Рост, см"
            value={heightCm}
            onChange={setHeightCm}
            min={SAFETY_LIMITS.profileHeightMinCm}
            max={SAFETY_LIMITS.profileHeightMaxCm}
            hint={`Диапазон ${SAFETY_LIMITS.profileHeightMinCm}–${SAFETY_LIMITS.profileHeightMaxCm}`}
          />
          <NumberField
            label="Вес, кг"
            value={weightKg}
            onChange={setWeightKg}
            min={SAFETY_LIMITS.profileWeightMinKg}
            max={SAFETY_LIMITS.profileWeightMaxKg}
            step={0.1}
            hint={`Диапазон ${SAFETY_LIMITS.profileWeightMinKg}–${SAFETY_LIMITS.profileWeightMaxKg}`}
          />
          <Field label="Активность" hint="Одно поле вместо четырёх: уровень, работа и тренировки собраны в готовые комбинации.">
            <Select value={activityCombo} onChange={(event) => setActivityCombo(event.target.value)}>
              {ACTIVITY_COMBOS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </Select>
            <p className="mt-1 text-xs text-slate-500">{combo.hint}</p>
          </Field>
        </div>

        <div className="space-y-2">
          <SwitchField
            label="Беременность или кормление"
            checked={isPregnantOrLactating}
            onChange={setIsPregnantOrLactating}
            hint="Это особый период: пересчитаем рекомендации бережно и не будем назначать дефицит калорий."
          />
          <SwitchField label="Есть хроническое заболевание" checked={hasChronicDisease} onChange={setHasChronicDisease} />
          <SwitchField label="Были расстройства пищевого поведения" checked={hasEatingDisorderHistory} onChange={setHasEatingDisorderHistory} hint="При этом флаге дефицит калорий не назначается" />
                  </div>

        
        <div className="flex flex-wrap gap-2">
          <Button
            tone="secondary"
            onClick={() => {
              if (validate()) previewMutation.mutate();
            }}
            disabled={previewMutation.isPending}
          >
            {previewMutation.isPending ? 'Считаем нормы...' : 'Рассчитать нормы'}
          </Button>
          <Button
            onClick={() => {
              if (validate()) saveMutation.mutate();
            }}
            disabled={saveMutation.isPending}
          >
            {saveMutation.isPending ? 'Сохраняем...' : 'Сохранить профиль'}
          </Button>
          {profile ? (
            <Button tone="secondary" onClick={goNext} disabled={saveMutation.isPending}>
              Дальше без изменений
            </Button>
          ) : null}
        </div>
      </Card>

      {preview && preview.allowed ? (
        <Card title="Ориентиры расчёта" description="Ответ API: базовый обмен, расход с активностью и целевая калорийность">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Базовый обмен (BMR)" value={formatKcal(preview.bmrKcal)} />
            <Stat label="Расход с активностью (TDEE)" value={formatKcal(preview.tdeeKcal)} />
            <Stat label="Целевая калорийность" value={formatKcal(preview.kcalTarget)} />
            <Stat label="Коэффициент активности" value={preview.activityFactor === null ? '—' : String(preview.activityFactor)} />
          </div>
          {preview.macros ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <Stat label="Белок" value={`${preview.macros.proteinG} г`} hint={`${Math.round(preview.macros.proteinPct * 100)} % энергии`} />
              <Stat label="Жир" value={`${preview.macros.fatG} г`} hint={`${Math.round(preview.macros.fatPct * 100)} % энергии`} />
              <Stat label="Углеводы" value={`${preview.macros.carbsG} г`} hint={`${Math.round(preview.macros.carbsPct * 100)} % энергии`} />
            </div>
          ) : null}
          <TargetHonesty target={preview} />
          <p className="text-sm text-slate-600">
            Возраст: {preview.ageYears}. Цели: {preview.goals.map((goal) => labelOf('goal', goal)).join(', ')}.
          </p>
          <p className="text-xs text-slate-500">
            Диапазоны сервера: возраст от {preview.safetyLimits.adultMinAgeYears} лет, вес {preview.safetyLimits.weightMinKg}–
            {preview.safetyLimits.weightMaxKg} кг, рост {preview.safetyLimits.heightMinCm}–{preview.safetyLimits.heightMaxCm} см.
          </p>
        </Card>
      ) : null}
    </div>
  );
}
