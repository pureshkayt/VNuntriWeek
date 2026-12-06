import { ShoppingListWorkspace } from './shopping-list-workspace';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Список покупок' };

/** Глубокая ссылка `/shopping-list?list=<id>` (например, из корзины): searchParams приходит промисом. */
export default async function ShoppingListPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const raw = params.list;
  const initialListId = typeof raw === 'string' && raw.length > 0 ? raw : null;
  return <ShoppingListWorkspace initialListId={initialListId} />;
}