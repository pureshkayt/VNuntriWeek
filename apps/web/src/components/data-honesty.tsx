import type { BasketViewDto, NutritionTargetDto, PlanNutritionDto } from '@nutriweek/api-client';

import { fidelityText, formatDateTimeRu, formatPercent, labelOf } from '../lib/format';
import { Alert, Badge } from './ui';

/** Честность данных: ни одного числа или статуса, которого нет в ответе API. */

export function DemoCatalogBadge({ usesDemoCatalog }: { usesDemoCatalog: boolean }) {
  if (!usesDemoCatalog) return null;
  return <Badge tone="warn">демо-каталог</Badge>;
}

export function DemoCatalogNotice({ usesDemoCatalog }: { usesDemoCatalog: boolean }) {
  if (!usesDemoCatalog) return null;
  return (
    <Alert tone="warn" title="Цены и товары взяты из демонстрационного каталога">
      <p>
        Реальные выгрузки сетей не подключены: в расчёте участвуют демо-позиции. Итоговую сумму нельзя считать ценой заказа в
        магазине.
      </p>
    </Alert>
  );
}

export function OptimalityNotice({ optimalGuaranteed }: { optimalGuaranteed: boolean }) {
  if (optimalGuaranteed) return null;
  return (
    <Alert tone="info" title="Подбор не оптимален">
      <p>
        Генератор даёт приемлемый вариант, а не математически лучший: цена и покрытие продуктов могут быть лучше в другой
        комбинации блюд и магазинов.
      </p>
    </Alert>
  );
}

export function NutritionFidelity({ nutrition }: { nutrition: PlanNutritionDto | null }) {
  if (!nutrition) {
    return <Alert tone="warn">API не вернул КБЖУ рациона — показывать нечего.</Alert>;
  }
  return (
    <Alert tone={nutrition.exact ? 'ok' : 'warn'} title="Точность КБЖУ">
      <p>{fidelityText(nutrition.exact, nutrition.unknownShare)}</p>
    </Alert>
  );
}

export function TargetHonesty({ target }: { target: NutritionTargetDto | null }) {
  if (!target) return null;
  return (
    <Alert tone="info">
      <p>
        Оценка приблизительная: {target.formulaName === 'MIFFLIN_ST_JEOR' ? 'формула Миффлина — Сан Жеора' : target.formulaName}.
        Это ориентир, а не медицинская норма.
      </p>
      {target.notices.length > 0 ? (
        <ul className="list-disc pl-5 text-slate-700">
          {target.notices.map((notice) => (
            <li key={notice}>{notice}</li>
          ))}
        </ul>
      ) : null}
    </Alert>
  );
}

export function BlockedNotice({ reasons }: { reasons: readonly string[] }) {
  if (reasons.length === 0) return null;
  return (
    <Alert tone="danger" title="Расчёт заблокирован правилом безопасности">
      <p>Причины от API:</p>
      <ul className="list-disc pl-5 text-slate-700">
        {reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
      <p className="text-slate-700">Числа рациона в этом случае не показываются: сервер их не рассчитал.</p>
    </Alert>
  );
}

export function WarningsList({ warnings, title = 'Предупреждения расчёта' }: { warnings: readonly string[]; title?: string }) {
  if (warnings.length === 0) return null;
  return (
    <Alert tone="warn" title={title}>
      <ul className="list-disc pl-5 text-slate-700">
        {warnings.map((warning) => (
          <li key={warning}>{warning}</li>
        ))}
      </ul>
    </Alert>
  );
}

export function PriceFreshness({ basket }: { basket: BasketViewDto }) {
  const { staleCount, oldestFetchedAt, newestFetchedAt } = basket.priceFreshness;
  return (
    <Alert tone={staleCount > 0 ? 'warn' : 'ok'} title={`Актуальность цен: у ${staleCount} позиций срок свежести истёк`}>
      <p>
        Самый старый срез цены: {formatDateTimeRu(oldestFetchedAt)}. Самый свежий: {formatDateTimeRu(newestFetchedAt)}.
      </p>
    </Alert>
  );
}

export function AvailabilityBadge({ availability, confirmed }: { availability: string; confirmed: boolean }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Badge tone={confirmed ? 'ok' : 'neutral'}>{labelOf('availability', availability)}</Badge>
      {confirmed ? null : <span className="text-xs text-slate-500">не подтверждено складом сети</span>}
    </span>
  );
}

export function SourceBadge({ sourceType }: { sourceType: string | null }) {
  if (!sourceType) return null;
  const tone = sourceType === 'DEMO_CATALOG' ? 'warn' : 'neutral';
  return <Badge tone={tone}>{labelOf('source', sourceType)}</Badge>;
}

/** unknownShare приходит долей (0..1) — переводим в проценты явно. */
export function UnknownShareValue({ unknownShare }: { unknownShare: number }) {
  return <span title="Доля рациона без точных КБЖУ">{formatPercent(unknownShare, 1)}</span>;
}
