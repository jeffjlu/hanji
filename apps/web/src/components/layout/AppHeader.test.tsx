import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { AppHeader } from './AppHeader';

vi.mock('@/lib/queries/auth', () => ({
  useCurrentUser: () => ({
    data: { id: 'u1', email: 'learner@example.com' },
  }),
  useLogout: () => ({
    mutate: vi.fn(),
    isPending: false,
    isError: false,
  }),
}));

vi.mock('@/components/sync/SyncStatusChip', () => ({
  SyncStatusChip: () => <span>Up to date</span>,
}));

function renderHeader(initialPath = '/app') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/app" element={<AppHeader />} />
          <Route path="/app/stats" element={<AppHeader />} />
          <Route path="/app/offline" element={<AppHeader />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe('AppHeader', () => {
  it('renders Today, Seen cards, and Stats in the top navigation', () => {
    renderHeader('/app/stats');

    expect(screen.getByRole('link', { name: 'Today' }).getAttribute('href')).toBe('/app');
    expect(screen.getByRole('link', { name: 'Seen cards' }).getAttribute('href')).toBe('/app/seen');
    const statsLink = screen.getByRole('link', { name: 'Stats' });
    expect(statsLink.getAttribute('href')).toBe('/app/stats');
    expect(statsLink.getAttribute('aria-current')).toBe('page');
    expect(screen.queryByRole('link', { name: 'Offline audio' })).toBeNull();
  });

  it('opens the Account dropdown with email, Offline audio, and Sign out', () => {
    renderHeader();

    const trigger = screen.getByRole('button', { name: 'Account' });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('menu')).toBeNull();

    fireEvent.click(trigger);

    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(trigger.className).toContain('bg-muted');
    expect(screen.getByRole('menu', { name: 'Account menu' })).toBeTruthy();
    expect(screen.getByText('Signed in as')).toBeTruthy();
    expect(screen.getByText('learner@example.com')).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Offline audio' }).getAttribute('href')).toBe(
      '/app/offline'
    );
    expect(screen.getByRole('menuitem', { name: 'Sign out' })).toBeTruthy();
  });

  it('closes on Escape and returns focus to the Account button', () => {
    renderHeader();

    const trigger = screen.getByRole('button', { name: 'Account' });
    fireEvent.click(trigger);
    expect(screen.getByRole('menu')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
  });

  it('closes on outside pointerdown', () => {
    renderHeader();

    const trigger = screen.getByRole('button', { name: 'Account' });
    fireEvent.click(trigger);
    expect(screen.getByRole('menu')).toBeTruthy();

    fireEvent.pointerDown(document.body);

    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('closes when navigating to a menu link', () => {
    renderHeader();

    fireEvent.click(screen.getByRole('button', { name: 'Account' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Offline audio' }));

    expect(screen.queryByRole('menu')).toBeNull();
  });
});
