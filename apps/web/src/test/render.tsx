import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';

/**
 * Renders a page at /app inside a fresh query client (no retries, so errors
 * surface at once) and a router that also knows the session route.
 */
export function renderHome(page: ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/app']}>
        <Routes>
          <Route path="/app" element={page} />
          <Route path="/app/session" element={<p>Session screen</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
  return { queryClient };
}
