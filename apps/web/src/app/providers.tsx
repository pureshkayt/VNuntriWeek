'use client';

import { isApiError } from '@nutriweek/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';

/** TanStack Query: единый кэш ответов API для всех клиентских экранов. */
export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            refetchOnWindowFocus: false,
            retry: (failureCount, error) => {
              // Повторять бессмысленно: 401/403/404/409 требуют действия пользователя.
              if (isApiError(error) && (error.status === 401 || error.status === 403 || error.status === 404 || error.isSafetyBlocked)) {
                return false;
              }
              return failureCount < 1;
            },
          },
        },
      }),
  );

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
