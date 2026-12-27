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

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('SettingsPage', () => {
  beforeEach(() => {
    vi.mocked(identity.readIdentity).mockReturnValue(
      INITIAL_USER as ReturnType<typeof identity.readIdentity>
    );
    vi.mocked(store.wipeUserStorage).mockResolvedValue(undefined);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(INITIAL_USER)));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('hydrates live settings from GET /api/v1/me on mount and updates identity', async () => {
    const serverUser = {
      id: USER_ID,
      email: 'learner@example.com',
      settings: { retention: 0.85, newPerDay: 25, timeZone: 'UTC' },
    };
    vi.mocked(fetch).mockResolvedValue(jsonResponse(serverUser));

    renderSettings();

    await waitFor(() => {
      expect((screen.getByLabelText(/target retention/i) as HTMLInputElement).value).toBe('85');
    });
    expect((screen.getByLabelText(/new cards per day/i) as HTMLInputElement).value).toBe('25');
    expect(identity.writeIdentity).toHaveBeenCalledWith(serverUser);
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

  it('flags invalid newPerDay inline and disables Save settings', async () => {
    renderSettings();

    const input = screen.getByLabelText(/new cards per day/i);
    const saveButton = screen.getByRole('button', { name: 'Save settings' }) as HTMLButtonElement;

    fireEvent.change(input, { target: { value: '250' } });
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(await screen.findByText(/whole number between 0 and 200/i)).toBeTruthy();
    expect(saveButton.disabled).toBe(true);

    fireEvent.change(input, { target: { value: '5.5' } });
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(saveButton.disabled).toBe(true);
  });

  it('saves valid settings via PATCH /api/v1/me and updates identity', async () => {
    const updatedUser = {
      id: USER_ID,
      email: 'learner@example.com',
      settings: { retention: 0.85, newPerDay: 15, timeZone: 'America/Vancouver' },
    };
    vi.mocked(fetch).mockImplementation((_url, init) => {
      const method = (init as RequestInit | undefined)?.method ?? 'GET';
      return Promise.resolve(jsonResponse(method === 'PATCH' ? updatedUser : INITIAL_USER));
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

  it('re-enables Save settings when reverting back to the previous default after saving', async () => {
    const updatedUser = {
      id: USER_ID,
      email: 'learner@example.com',
      settings: { retention: 0.9, newPerDay: 15, timeZone: 'America/Vancouver' },
    };
    let currentUser = INITIAL_USER;
    vi.mocked(fetch).mockImplementation((_url, init) => {
      const method = (init as RequestInit | undefined)?.method ?? 'GET';
      if (method === 'PATCH') {
        currentUser = updatedUser;
      }
      return Promise.resolve(jsonResponse(currentUser));
    });

    renderSettings();

    const newPerDayInput = screen.getByLabelText(/new cards per day/i);
    const saveButton = screen.getByRole('button', { name: 'Save settings' }) as HTMLButtonElement;

    fireEvent.change(newPerDayInput, { target: { value: '15' } });
    fireEvent.click(saveButton);
    expect(await screen.findByText('Settings saved')).toBeTruthy();
    await waitFor(() => expect(saveButton.textContent).toBe('Save settings'));
    expect(saveButton.disabled).toBe(true);

    fireEvent.change(newPerDayInput, { target: { value: '10' } });
    expect(saveButton.disabled).toBe(false);
  });

  it('shows an error alert when PATCH /api/v1/me fails', async () => {
    vi.mocked(fetch).mockImplementation((_url, init) => {
      const method = (init as RequestInit | undefined)?.method ?? 'GET';
      if (method === 'PATCH') {
        return Promise.resolve(new Response('Server error', { status: 500 }));
      }
      return Promise.resolve(jsonResponse(INITIAL_USER));
    });

    renderSettings();

    fireEvent.change(screen.getByLabelText(/target retention/i), { target: { value: '85' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));

    expect((await screen.findByRole('alert')).textContent).toMatch(/500/);
    expect(identity.writeIdentity).not.toHaveBeenCalledWith(
      expect.objectContaining({
        settings: expect.objectContaining({ retention: 0.85 }),
      })
    );
  });

  it('downloads CSV export from GET /api/v1/me/export.csv', async () => {
    const createObjectURL = vi.fn().mockReturnValue('blob:mock-url');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }));

    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    vi.mocked(fetch).mockImplementation((url) => {
      if (url === '/api/v1/me/export.csv') {
        return Promise.resolve(
          new Response('id,kind\n1,review\n', {
            status: 200,
            headers: { 'Content-Type': 'text/csv' },
          })
        );
      }
      return Promise.resolve(jsonResponse(INITIAL_USER));
    });

    renderSettings();

    fireEvent.click(screen.getByRole('button', { name: 'Download CSV export' }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        '/api/v1/me/export.csv',
        expect.objectContaining({ method: 'GET' })
      );
      expect(clickSpy).toHaveBeenCalled();
    });
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');
    clickSpy.mockRestore();
  });

  it('shows an error alert when CSV export fails', async () => {
    vi.mocked(fetch).mockImplementation((url) => {
      if (url === '/api/v1/me/export.csv') {
        return Promise.resolve(new Response('Export failed', { status: 500 }));
      }
      return Promise.resolve(jsonResponse(INITIAL_USER));
    });

    renderSettings();

    fireEvent.click(screen.getByRole('button', { name: 'Download CSV export' }));

    expect((await screen.findByRole('alert')).textContent).toMatch(/500/);
  });

  it('guards account deletion until DELETE is typed, then wipes storage and redirects', async () => {
    vi.mocked(fetch).mockImplementation((_url, init) => {
      const method = (init as RequestInit | undefined)?.method ?? 'GET';
      if (method === 'DELETE') {
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return Promise.resolve(jsonResponse(INITIAL_USER));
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

  it('shows an error alert and does not wipe storage when DELETE /api/v1/me fails', async () => {
    vi.mocked(fetch).mockImplementation((_url, init) => {
      const method = (init as RequestInit | undefined)?.method ?? 'GET';
      if (method === 'DELETE') {
        return Promise.resolve(new Response('Delete failed', { status: 500 }));
      }
      return Promise.resolve(jsonResponse(INITIAL_USER));
    });

    renderSettings();

    fireEvent.change(screen.getByLabelText(/type DELETE to confirm/i), {
      target: { value: 'DELETE' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Delete account' }));

    expect((await screen.findByRole('alert')).textContent).toMatch(/500/);
    expect(store.wipeUserStorage).not.toHaveBeenCalled();
    expect(identity.clearIdentity).not.toHaveBeenCalled();
    expect(screen.queryByText('Landing screen')).toBeNull();
  });
});
