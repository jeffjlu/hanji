import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SettingsPage from './Settings';
import * as identity from '@/lib/auth/identity';
import * as store from '@/lib/store';

vi.mock('@/lib/auth/identity', () => ({
  readIdentity: vi.fn(),
  writeIdentity: vi.fn(),
  clearIdentity: vi.fn(),
}));

vi.mock('@/lib/store', () => ({
  wipeUserStorage: vi.fn(),
}));

vi.mock('@/lib/sync/use-sync-status', () => ({
  useSyncStatus: () => ({ state: 'idle' }),
  useOptionalSyncStatus: () => ({ state: 'idle' }),
}));

const mockStore = {
  outbox: { pendingCount: vi.fn().mockResolvedValue(0) },
};

vi.mock('@/lib/store/store-context', () => ({
  useStore: () => mockStore,
  useStoreContext: () => ({ status: 'ready', store: mockStore }),
  useOptionalStore: () => mockStore,
}));

const USER_ID = '00000000-0000-4000-8000-000000000001';
const INITIAL_USER = {
  id: USER_ID,
  email: 'learner@example.com',
  settings: {
    retention: 0.9,
    newPerDay: 10,
    timeZone: 'America/Vancouver',
  },
};

function renderSettings() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/app/settings']}>
        <Routes>
          <Route path="/app/settings" element={<SettingsPage />} />
          <Route path="/" element={<p>Landing screen</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('SettingsPage', () => {
  beforeEach(() => {
    vi.mocked(identity.readIdentity).mockReturnValue(
      INITIAL_USER as ReturnType<typeof identity.readIdentity>
    );
    vi.mocked(store.wipeUserStorage).mockResolvedValue(undefined);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(INITIAL_USER), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('rejects out-of-range retention without calling PATCH /api/v1/me', async () => {
    renderSettings();

    const input = screen.getByLabelText(/target retention/i);
    fireEvent.change(input, { target: { value: '50' } });
    fireEvent.submit(input.closest('form')!);

    expect((await screen.findByRole('alert')).textContent).toMatch(/70%.*97%/);
    expect(fetch).not.toHaveBeenCalledWith(
      '/api/v1/me',
      expect.objectContaining({ method: 'PATCH' })
    );
  });

  it('saves valid settings via PATCH /api/v1/me and updates identity', async () => {
    const updatedUser = {
      id: USER_ID,
      email: 'learner@example.com',
      settings: { retention: 0.85, newPerDay: 15, timeZone: 'America/Vancouver' },
    };
    vi.mocked(fetch).mockImplementation((_url, init) => {
      const method = (init as RequestInit | undefined)?.method ?? 'GET';
      const payload = method === 'PATCH' ? updatedUser : INITIAL_USER;
      return Promise.resolve(
        new Response(JSON.stringify(payload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );
    });

    renderSettings();

    fireEvent.change(screen.getByLabelText(/target retention/i), { target: { value: '85' } });
    fireEvent.change(screen.getByLabelText(/new cards per day/i), { target: { value: '15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));

    expect(await screen.findByText('Settings saved')).toBeTruthy();
    expect(fetch).toHaveBeenCalledWith(
      '/api/v1/me',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({
          retention: 0.85,
          newPerDay: 15,
          timeZone: 'America/Vancouver',
        }),
      })
    );
    expect(identity.writeIdentity).toHaveBeenCalledWith(updatedUser);
  });

  it('guards account deletion until DELETE is typed, then wipes storage and redirects', async () => {
    vi.mocked(fetch).mockImplementation((_url, init) => {
      const method = (init as RequestInit | undefined)?.method ?? 'GET';
      if (method === 'DELETE') {
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return Promise.resolve(
        new Response(JSON.stringify(INITIAL_USER), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );
    });

    renderSettings();

    const deleteButton = screen.getByRole('button', {
      name: 'Delete account',
    }) as HTMLButtonElement;
    expect(deleteButton.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText(/type DELETE to confirm/i), { target: { value: 'no' } });
    expect(deleteButton.disabled).toBe(true);
    expect(fetch).not.toHaveBeenCalledWith(
      '/api/v1/me',
      expect.objectContaining({ method: 'DELETE' })
    );

    fireEvent.change(screen.getByLabelText(/type DELETE to confirm/i), {
      target: { value: 'DELETE' },
    });
    expect(deleteButton.disabled).toBe(false);
    fireEvent.click(deleteButton);

    await waitFor(() => expect(screen.getByText('Landing screen')).toBeTruthy());
    expect(fetch).toHaveBeenCalledWith('/api/v1/me', expect.objectContaining({ method: 'DELETE' }));
    expect(store.wipeUserStorage).toHaveBeenCalledWith(USER_ID);
    expect(identity.clearIdentity).toHaveBeenCalled();
  });
});
