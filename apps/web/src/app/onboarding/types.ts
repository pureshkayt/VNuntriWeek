import type {
  AllergenRefDto,
  EnumsDto,
  EquipmentRefDto,
  NutritionPreviewDto,
  RetailerDto,
  RestrictionRefDto,
  UserSnapshotDto,
} from '@nutriweek/api-client';

/** Данные, без которых мастер онбординга не может построить формы: всё приходит из API. */
export interface WizardData {
  enums: EnumsDto;
  allergens: AllergenRefDto[];
  restrictionRefs: RestrictionRefDto[];
  equipment: EquipmentRefDto[];
  retailers: RetailerDto[];
  snapshot: UserSnapshotDto;
}

export interface StepProps {
  data: WizardData;
  /** Шаг сохранён в API: перечитать профиль и перейти к следующему шагу. */
  saved: (message: string) => void;
  goNext: () => void;
  goBack: () => void;
}

export interface PreviewState {
  preview: NutritionPreviewDto | null;
}

export const STEP_TITLES = [
  'Профиль',
  'Цели и предпочтения',
  'Аллергии и ограничения',
  'Домохозяйство и кухня',
  'Бюджет и магазины',
  'Проверка и подтверждение',
] as const;

/** Пустую строку числового поля переводим в undefined, чтобы сервер принял поле как отсутствующее. */
export function parseNumber(value: string): number | undefined {
  const parsed = Number(value);
  return value.trim() !== '' && Number.isFinite(parsed) ? parsed : undefined;
}

export function toDateInputValue(iso: string | null): string {
  if (!iso) return '';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toISOString().slice(0, 10);
}
