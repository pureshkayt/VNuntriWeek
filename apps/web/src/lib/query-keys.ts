/** Ключи TanStack Query. Префиксы используются для инвалидации после правок. */
export const queryKeys = {
  session: ['session'] as const,
  me: ['me'] as const,
  nutrition: {
    targets: ['nutrition', 'targets'] as const,
    rules: ['nutrition', 'rules'] as const,
  },
  reference: {
    enums: ['reference', 'enums'] as const,
    allergens: ['reference', 'allergens'] as const,
    restrictions: ['reference', 'restrictions'] as const,
    equipment: ['reference', 'equipment'] as const,
    ingredients: (term: string) => ['reference', 'ingredients', term] as const,
  },
  retailers: ['retailers'] as const,
  catalog: {
    all: ['catalog'] as const,
    retailers: ['catalog', 'retailers'] as const,
    stores: (city: string) => ['catalog', 'stores', city] as const,
    products: (term: string) => ['catalog', 'products', term] as const,
  },
  plans: {
    current: ['plans', 'current'] as const,
    byId: (planId: string) => ['plans', 'byId', planId] as const,
  },
  baskets: {
    latest: (planId: string) => ['baskets', 'latest', planId] as const,
    byId: (basketId: string) => ['baskets', 'byId', basketId] as const,
  },
  shopping: {
    lists: ['shopping', 'lists'] as const,
    view: (listId: string) => ['shopping', 'view', listId] as const,
  },
  recipes: {
    all: ['recipes'] as const,
    search: (signature: string) => ['recipes', 'search', signature] as const,
    favourites: ['recipes', 'favourites'] as const,
    bySlug: (slug: string) => ['recipes', 'bySlug', slug] as const,
    substitutions: (slug: string) => ['recipes', 'substitutions', slug] as const,
  },
  pantry: ['users', 'pantry'] as const,
  export: ['users', 'export'] as const,
  sessions: ['auth', 'sessions'] as const,
  telegram: ['telegram', 'status'] as const,
};

/** Любая правка рациона меняет корзину и список покупок: инвалидируем все три группы. */
export const PLAN_SCOPE = ['plans'] as const;
export const BASKET_SCOPE = ['baskets'] as const;
export const SHOPPING_SCOPE = ['shopping'] as const;
/** Избранное и исключения влияют на подбор блюд. */
export const RECIPE_SCOPE = ['recipes'] as const;
