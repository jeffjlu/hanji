// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import * as api from '@/lib/api/client';
import LoginPage from './Login';

vi.mock('@/lib/api/client', () => ({
  login: vi.fn(),
}));

const mocked = vi.mocked(api);

function renderLogin() {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/app" element={<p>Today screen</p>} />
          <Route path="/register" element={<p>Register screen</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe('LoginPage', () => {
  it('defaults Remember me to checked and updates its hint when toggled', () => {
    renderLogin();
    const checkbox = screen.getByLabelText('Remember me') as HTMLInputElement;
    expect(checkbox.checked).toBe(true);
    expect(screen.getByText(/Stay signed in for 30 days/)).toBeTruthy();

    fireEvent.click(checkbox);
    expect(checkbox.checked).toBe(false);
    expect(screen.getByText(/signed out when you close this browser/)).toBeTruthy();
  });

  it('sends rememberMe=false and stores identity in sessionStorage when unchecked', async () => {
    const user = { id: '00000000-0000-4000-8000-000000000001', email: 'a@example.com' };
    mocked.login.mockResolvedValue(user);
    renderLogin();

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password12345' } });
    fireEvent.click(screen.getByLabelText('Remember me'));
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Today screen')).toBeTruthy();
    expect(mocked.login).toHaveBeenCalledWith({
      email: 'a@example.com',
      password: 'password12345',
      rememberMe: false,
    });
    expect(localStorage.getItem('hanji.identity')).toBeNull();
    expect(sessionStorage.getItem('hanji.identity')).not.toBeNull();
  });

  it('toggles password reset help when Forgot password? is clicked', async () => {
    renderLogin();
    const trigger = screen.getByRole('button', { name: 'Forgot password?' });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('region', { name: 'Password reset help' })).toBeNull();

    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const help = screen.getByRole('region', { name: 'Password reset help' });
    expect(help.textContent).toMatch(/Password reset isn’t available yet/);
    expect(help.textContent).toMatch(/invite code/);

    fireEvent.click(trigger);
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Password reset help' })).toBeNull();
    });
  });
});
