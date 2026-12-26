import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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

const USER_ID = '00000000-0000-4000-8000-000000000001';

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
    vi.mocked(identity.readIdentity).mockReturnValue({
      id: USER_ID,
      email: 'learner@example.com',
      settings: {
        retention: 0.9,
        newPerDay: 10,
        timeZone: 'America/Vancouver',
      },
    } as ReturnType<typeof identity.readIdentity>);
    vi.mocked(store.wipeUserStorage).mockResolvedValue(undefined);
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('rejects out-of-range retention without calling fetch', async () => {
    renderSettings();

    fireEvent.change(screen.getByLabelText(/target retention/i), { target: { value: '0.50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));

    expect((await screen.findByRole('alert')).textContent).toMatch(/0\.70.*0\.97/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('saves valid settings via PATCH /api/v1/me and updates identity', async () => {
    const updatedUser = {
      id: USER_ID,
      email: 'learner@example.com',
      settings: { retention: 0.85, newPerDay: 15, timeZone: 'UTC' },
    };
    vi.mocked(fetch).mockResolvedValue(
      new Response(JSON.stringify(updatedUser), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    renderSettings();

    fireEvent.change(screen.getByLabelText(/target retention/i), { target: { value: '0.85' } });
    fireEvent.change(screen.getByLabelText(/new cards per day/i), { target: { value: '15' } });
    fireEvent.change(screen.getByLabelText(/time zone/i), { target: { value: 'UTC' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));

    expect((await screen.findByRole('status')).textContent).toBe('Settings saved.');
    expect(fetch).toHaveBeenCalledWith(
      '/api/v1/me',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ retention: 0.85, newPerDay: 15, timeZone: 'UTC' }),
      })
    );
    expect(identity.writeIdentity).toHaveBeenCalledWith(updatedUser);
  });

  it('guards account deletion until DELETE is typed, then wipes storage and redirects', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 204 }));

    renderSettings();

    fireEvent.change(screen.getByLabelText(/type DELETE to confirm/i), { target: { value: 'no' } });
    fireEvent.click(screen.getByRole('button', { name: 'Delete account' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/type DELETE/i);
    expect(fetch).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/type DELETE to confirm/i), {
      target: { value: 'DELETE' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Delete account' }));

    await waitFor(() => expect(screen.getByText('Landing screen')).toBeTruthy());
    expect(fetch).toHaveBeenCalledWith('/api/v1/me', expect.objectContaining({ method: 'DELETE' }));
    expect(store.wipeUserStorage).toHaveBeenCalledWith(USER_ID);
    expect(identity.clearIdentity).toHaveBeenCalled();
  });
});
