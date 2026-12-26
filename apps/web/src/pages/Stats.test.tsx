import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { useHomeProgress } from '@/lib/queries/home-progress';
import { useStudyData } from '@/lib/queries/study-data';
import StatsPage from './Stats';

vi.mock('@/lib/queries/home-progress', () => ({
  useHomeProgress: vi.fn(),
}));

vi.mock('@/lib/queries/study-data', () => ({
  useStudyData: vi.fn(),
}));

vi.mock('@/components/layout/AppHeader', () => ({
  AppHeader: () => <header>Header</header>,
}));

vi.mock('@/components/StorageNotice', () => ({
  StorageNotice: () => null,
}));

const mockUseHomeProgress = vi.mocked(useHomeProgress);
const mockUseStudyData = vi.mocked(useStudyData);

function renderStats() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <StatsPage />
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

describe('StatsPage', () => {
  it('shows a loading skeleton while data is pending', () => {
    mockUseHomeProgress.mockReturnValue({ status: 'pending' });
    mockUseStudyData.mockReturnValue({ status: 'pending' });

    renderStats();

    expect(document.title).toBe('Stats | Hanji');
    expect(screen.getByRole('status').textContent).toContain('Loading stats');
  });

  it('shows an empty state with a link to start a session when nothing is scheduled', () => {
    mockUseHomeProgress.mockReturnValue({
      status: 'ready',
      overview: {
        knownCount: 0,
        streak: 0,
        level: 1,
        tripReadiness: {
          percent: 0,
          known: 0,
          total: 840,
          ratio: 0,
          byUnit: [],
          projectedDate: null,
        },
      },
    } as unknown as ReturnType<typeof useHomeProgress>);
    mockUseStudyData.mockReturnValue({
      status: 'ready',
      userCards: [],
    } as unknown as ReturnType<typeof useStudyData>);

    renderStats();

    expect(screen.getByText('Nothing scheduled in the next 30 days.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Start a session' }).getAttribute('href')).toBe(
      '/app/session'
    );
    expect(screen.getByText('0 scheduled')).toBeTruthy();
  });

  it('renders stat explanations, level progress, streak wording, and interactive forecast', () => {
    const now = new Date();
    const dueToday = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 12, 0, 0)
    ).toISOString();
    const dueIn5Days = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 5, 12, 0, 0)
    ).toISOString();

    mockUseHomeProgress.mockReturnValue({
      status: 'ready',
      overview: {
        knownCount: 42,
        streak: 2,
        level: 1,
        tripReadiness: {
          percent: 18,
          known: 151,
          total: 840,
          ratio: 0.18,
          byUnit: [],
          projectedDate: null,
        },
      },
    } as unknown as ReturnType<typeof useHomeProgress>);
    mockUseStudyData.mockReturnValue({
      status: 'ready',
      userCards: [
        { state: 'Review', due: dueToday },
        { state: 'Review', due: dueIn5Days },
        { state: 'New', due: dueToday },
      ],
    } as unknown as ReturnType<typeof useStudyData>);

    renderStats();

    expect(screen.getByText('42')).toBeTruthy();
    const knownHint = screen.getByRole('button', { name: 'Likely to remember' });
    fireEvent.focus(knownHint);
    expect(screen.getByRole('tooltip').textContent).toBe(
      'Cards in review that should last at least 21 days, with 80% or higher estimated recall.'
    );
    expect(screen.getByText('2 days')).toBeTruthy();
    expect(screen.getByText('18 more known cards to level 2')).toBeTruthy();
    expect(screen.getByText('18%')).toBeTruthy();
    expect(screen.getByText('Across 8 travel-scenario units')).toBeTruthy();
    expect(screen.getByText('2 scheduled')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Back to Today' })).toBeNull();

    const chart = screen.getByRole('group', { name: /Bar chart of scheduled reviews/ });
    const bars = Array.from(chart.querySelectorAll('button'));
    expect(bars).toHaveLength(30);
    expect(bars.filter((bar) => bar.tabIndex === 0)).toHaveLength(1);
    expect(bars[0]?.tabIndex).toBe(0);

    fireEvent.focus(bars[0]!);
    expect(screen.getByText('Today: 1 review')).toBeTruthy();

    fireEvent.keyDown(bars[0]!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(bars[1]);
    expect(bars[1]?.tabIndex).toBe(0);
    expect(bars[0]?.tabIndex).toBe(-1);

    fireEvent.keyDown(bars[1]!, { key: 'End' });
    expect(document.activeElement).toBe(bars[29]);

    fireEvent.keyDown(bars[29]!, { key: 'Home' });
    expect(document.activeElement).toBe(bars[0]);

    expect(
      screen.getByRole('table', { name: 'Scheduled reviews for the next 30 days' })
    ).toBeTruthy();
  });

  it('shows an error alert with retry when study data fails to load', () => {
    const retry = vi.fn();
    mockUseHomeProgress.mockReturnValue({ status: 'pending' });
    mockUseStudyData.mockReturnValue({
      status: 'error',
      message: 'Connect once to download your progress.',
      retry,
    });

    renderStats();

    expect(screen.getByRole('alert').textContent).toContain(
      'Connect once to download your progress.'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('clamps overdue cards into Today, excludes cards beyond 29 days, and shows Max level', () => {
    const now = new Date();
    const overdue = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 3, 12, 0, 0)
    ).toISOString();
    const dueIn30Days = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 30, 12, 0, 0)
    ).toISOString();

    mockUseHomeProgress.mockReturnValue({
      status: 'ready',
      overview: {
        knownCount: 10000,
        streak: 1,
        level: 30,
        tripReadiness: {
          percent: 100,
          known: 840,
          total: 840,
          ratio: 1,
          byUnit: [],
          projectedDate: null,
        },
      },
    } as unknown as ReturnType<typeof useHomeProgress>);
    mockUseStudyData.mockReturnValue({
      status: 'ready',
      userCards: [
        { state: 'Review', due: overdue },
        { state: 'Review', due: dueIn30Days },
      ],
    } as unknown as ReturnType<typeof useStudyData>);

    renderStats();

    expect(screen.getByText('1 day')).toBeTruthy();
    expect(screen.getByText('Max level')).toBeTruthy();
    expect(screen.getByText('1 scheduled')).toBeTruthy();
    const chart = screen.getByRole('group', { name: /Bar chart of scheduled reviews/ });
    const bars = Array.from(chart.querySelectorAll('button'));
    fireEvent.focus(bars[0]!);
    expect(screen.getByText('Today: 1 review')).toBeTruthy();
  });
});
