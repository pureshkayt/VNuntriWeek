import Link from 'next/link';
import Image from 'next/image';
import { getServerSession } from '../lib/session';
import { Brand } from '../components/brand';

export default async function LandingPage() {
  const { user } = await getServerSession();
  return <main className="landing">
    <header className="mast"><Brand/><Link className="quiet-link" href={user ? '/app' : '/login'}>{user ? 'Мой кабинет' : 'Войти'} ↗</Link></header>
    <section className="cover">
      <div>
        <p className="eyebrow"><i/> Персональный план питания</p>
        <h1>Вкусная неделя<br/><em>по плану.</em></h1>
        <p className="lead">От «что приготовить?» до списка покупок. Соберите меню под свой ритм, вкусы и бюджет.</p>
        <div className="cover-actions"><Link className="main-link" href={user ? '/app' : '/guest'}>{user ? 'Открыть мою неделю' : 'Попробовать без регистрации'} <span>→</span></Link>
        {!user && <Link className="quiet-link" href="/register">Создать аккаунт</Link>}</div>
      </div>
      <figure><Image src="/harvest.svg" alt="Иллюстрация: зелень, томат и авокадо на тарелке" width={520} height={390} priority/>
        <figcaption><span>Кухонный альманах</span><span>Этюд № 01 / Овощи</span></figcaption></figure>
    </section>
    <section className="contents" aria-label="Как устроен NutriWeek">
      {[
        ['01', 'Личная норма', 'Ориентир по калориям и БЖУ с учётом вашей активности.'],
        ['02', 'Меню по дням', 'Блюда, которые подходят по составу и времени готовки.'],
        ['03', 'Одна закупка', 'Целые упаковки, продукты из кладовой и список для магазина.'],
      ].map(([n,title,copy])=><article key={n}><small>{n} /</small><h2>{title}</h2><p>{copy}</p></article>)}
    </section>
    <footer>NutriWeek · Планировщик питания <span>Расчёты приблизительны. Демонстрационные цены отмечены в корзине.</span></footer>
  </main>;
}
