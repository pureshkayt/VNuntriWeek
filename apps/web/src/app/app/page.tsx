import Link from 'next/link';
import { createServerApi } from '../../lib/server-api';
import { formatDateRu, formatKcal, formatRubles } from '../../lib/format';
import { Alert, ApiErrorNotice, Card, Stat } from '../../components/ui';
import { BlockedNotice, DemoCatalogBadge } from '../../components/data-honesty';

export const dynamic = 'force-dynamic';
export const metadata = { title:'Моя неделя' };

export default async function Overview() {
  const api = await createServerApi();
  const [me, plan, lists] = await Promise.allSettled([api.users.me(), api.plans.current(), api.shopping.lists()]);
  if (me.status==='rejected') return <ApiErrorNotice error={me.reason}/>;
  const needsProfile = me.value.missingForPlan.length > 0;
  const active = plan.status==='fulfilled' ? plan.value : null;
  const latest = lists.status==='fulfilled' ? lists.value[0] : null;
  let target = null;
  let targetError:unknown = null;
  if (me.value.profile) {
    try { target = await api.nutrition.targets(); } catch(error) { targetError = error; }
  }
  return <>
    <section className="edition">
      <p className="eyebrow"><i/> Моя неделя</p>
      <h1 className="spread-title">{needsProfile ? 'Начнём с ваших вкусов' : active ? 'Ваше меню готово' : 'Что готовим на неделе?'}</h1>
      <p className="mb-5 text-slate-600">{needsProfile ? 'Укажите цели, ограничения и магазины, чтобы собрать первый рацион.' : active ? `Начало плана — ${formatDateRu(active.startDate)}. Можно менять блюда и порции.` : 'Настройки сохранены. Выберите период и соберите меню.'}</p>
      <Link className="main-link" href={needsProfile ? '/onboarding':'/app/plan'}>{needsProfile?'Настроить питание':active?'Открыть мой план':'Собрать план'} →</Link>
    </section>
    {targetError ? <ApiErrorNotice error={targetError}/> : null}
    {target && <BlockedNotice reasons={target.blockedReasons}/>}
    {plan.status==='rejected' && <ApiErrorNotice error={plan.reason}/>}
    {lists.status==='rejected' && <ApiErrorNotice error={lists.reason}/>}
    <div className="grid gap-4 md:grid-cols-2">
      <Card title="Ориентир на день" actions={<Link className="quiet-link" href="/onboarding">Настроить ↗</Link>}>
        {target?.allowed ? <>
          <strong className="font-serif text-4xl font-normal">{formatKcal(target.kcalTarget)}</strong>
          {target.macros && <p>Белки {target.macros.proteinG} г · Жиры {target.macros.fatG} г · Углеводы {target.macros.carbsG} г</p>}
          <details className="fold"><summary>Как получена норма</summary>
            <p className="mb-2 text-sm">Формула Миффлина — Сан Жеора с поправкой на активность и цель. Это ориентир, а не медицинское назначение.</p>
            <Stat label="Базовый обмен / расход с активностью" value={`${formatKcal(target.bmrKcal)} / ${formatKcal(target.tdeeKcal)}`}/>
          </details>
        </> : <p className="text-sm text-slate-600">{target && !target.allowed?'Для этого профиля расчёт недоступен.':'После заполнения профиля здесь появятся калории и БЖУ.'}</p>}
      </Card>
      <Card title="Ближайшая закупка">
        {active && <><p>Бюджет плана · <b>{formatRubles(active.budgetKopecks)}</b></p><DemoCatalogBadge usesDemoCatalog={active.usesDemoCatalog}/></>}
        {latest ? <Link className="quiet-link" href={`/app/shopping-list?list=${latest.id}`}>Список от {formatDateRu(latest.createdAt)} →</Link> : <p className="text-sm text-slate-600">Список появится, когда вы рассчитаете корзину для меню.</p>}
        {active && <Link className="quiet-link" href="/app/basket">Посмотреть корзину →</Link>}
      </Card>
    </div>
    {target?.notices.length ? <details className="fold"><summary>О расчёте нормы</summary><Alert>{target.notices.join(' ')}</Alert></details> : null}
  </>;
}
