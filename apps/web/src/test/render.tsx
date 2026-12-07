import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { StoreProvider } from '@/lib/store/store-context';

/**
 * Renders a page at /app inside a fresh query client (no retries, so errors
 * surface at once) and a router that also knows the session route.
 *
 * A fresh userId per render gives each test its own store, so content
 * downloaded in one test can't satisfy another's checks.
 */
export function renderHome(page: ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <StoreProvider userId={crypto.randomUUID()}>
        <MemoryRouter initialEntries={['/app']}>
          <Routes>
            <Route path="/app" element={page} />
            <Route path="/app/session" element={<p>Session screen</p>} />
          </Routes>
        </MemoryRouter>
      </StoreProvider>
    </QueryClientProvider>
  );
  return { queryClient };
}
