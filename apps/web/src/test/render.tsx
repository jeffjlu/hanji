import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { StoreProvider } from '@/lib/store/store-context';
import { SyncProvider } from '@/lib/sync/sync-context';

/** Renders a page at /app with a fresh query client, store and sync manager. */
export function renderHome(page: ReactElement, userId: string = crypto.randomUUID()) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <StoreProvider userId={userId}>
        <SyncProvider>
          +{' '}
          <SyncProvider>
            <MemoryRouter initialEntries={['/app']}>
              <Routes>
                <Route path="/app" element={page} />
                <Route path="/app/session" element={<p>Session screen</p>} />
              </Routes>
            </MemoryRouter>
          </SyncProvider>
        </SyncProvider>
      </StoreProvider>
    </QueryClientProvider>
  );
  return { queryClient, userId };
}
