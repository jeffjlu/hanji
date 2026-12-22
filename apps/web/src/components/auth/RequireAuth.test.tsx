// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import * as api from '@/lib/api/client';
import { ApiError, NetworkError } from '@/lib/api/errors';
import { readIdentity, writeIdentity } from '@/lib/auth/identity';
import { renderHome } from '@/test/render';
import { RequireAuth } from './RequireAuth';
import { SignOut } from './SignOut';

vi.mock('@/lib/api/client', () => ({
  getMe: vi.fn(),
  getManifest: vi.fn(),
  getUnit: vi.fn(),
  sync: vi.fn(),
  logout: vi.fn(),
}));
const mocked = vi.mocked(api);
const user = { id: '00000000-0000-4000-8000-000000000001', email: 'a@example.com' };

function renderGuard() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/app']}>
        <Routes>
          <Route element={<RequireAuth />}>
            <Route path="/app" element={<p>Inside</p>} />
          </Route>
          <Route path="/login" element={<p>Sign in screen</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  mocked.getManifest.mockRejectedValue(new NetworkError());
  mocked.sync.mockRejectedValue(new NetworkError());
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('offline sign-in', () => {
  it('renders the app from the cached identity, without retrying', async () => {
    writeIdentity(user);
    mocked.getMe.mockRejectedValue(new NetworkError());
    renderGuard();
    expect(await screen.findByText('Inside')).toBeTruthy();
    expect(mocked.getMe).toHaveBeenCalledTimes(1);
  });

  it('redirects and forgets the identity on a 401', async () => {
    writeIdentity(user);
    mocked.getMe.mockRejectedValue(new ApiError(401, 'Unauthorized', {}));
    renderGuard();
    expect(await screen.findByText('Sign in screen')).toBeTruthy();
    expect(readIdentity()).toBeNull();
  });

  it('disables Sign out offline and says why', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    renderHome(<SignOut />);
    const button = (await screen.findByRole('button', { name: 'Sign out' })) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.getByText(/Connect to sign out/)).toBeTruthy();
  });

  it('keeps non-remembered identity in sessionStorage only', () => {
    writeIdentity(user, false);
    expect(localStorage.getItem('hanji.identity')).toBeNull();
    expect(readIdentity()).toEqual(user);

    // A refresh calling writeIdentity without a preference does not promote it.
    writeIdentity(user);
    expect(localStorage.getItem('hanji.identity')).toBeNull();
    expect(sessionStorage.getItem('hanji.identity')).not.toBeNull();
  });
});
