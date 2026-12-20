import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { SyncContext } from '@/lib/sync/sync-context';
import type { SyncManager, SyncStatus } from '@/lib/sync/sync-manager';
import { SyncStatusChip, SyncStatusView } from './SyncStatusChip';

afterEach(cleanup);

const status = (o: Partial<SyncStatus>): SyncStatus => ({
  state: 'idle',
  pending: 0,
  rejectedCount: 0,
  lastSyncedAt: null,
  message: null,
  ...o,
});

describe('SyncStatusView', () => {
  it.each([
    { name: 'up to date', s: status({}), has: ['Up to date'], hasNot: ['to sync'] },
    { name: 'syncing', s: status({ state: 'syncing' }), has: ['Syncing'], hasNot: ['Up to date'] },
    { name: 'offline', s: status({ state: 'offline' }), has: ['Offline'], hasNot: ['to sync'] },
    {
      name: 'offline with reviews waiting',
      s: status({ state: 'offline', pending: 3 }),
      has: ['Offline', '3 to sync'],
      hasNot: ['Up to date'],
    },
    {
      name: 'idle with reviews waiting never claims to be up to date',
      s: status({ pending: 2 }),
      has: ['2 to sync'],
      hasNot: ['Up to date'],
    },
    {
      name: 'signed out',
      s: status({ state: 'signed-out' }),
      has: ['Sign in to sync'],
      hasNot: [],
    },
    {
      name: 'error, with its message for screen readers',
      s: status({ state: 'error', message: 'Server said no' }),
      has: ['Sync problem', 'Server said no'],
      hasNot: [],
    },
  ])('shows $name', ({ s, has, hasNot }) => {
    render(<SyncStatusView status={s} />);
    const text = screen.getByRole('status').textContent ?? '';
    for (const part of has) expect(text).toContain(part);
    for (const part of hasNot) expect(text).not.toContain(part);
  });

  it('is a polite status region that cannot take focus', () => {
    render(<SyncStatusView status={status({ state: 'offline', pending: 1 })} />);
    const chip = screen.getByRole('status');
    expect(chip.getAttribute('aria-live')).toBe('polite');
    expect(chip.getAttribute('tabindex')).toBeNull();
    expect(chip.querySelector('button, a, input, [tabindex]')).toBeNull();
  });

  it('shows the pending count in tabular numerals, on a 1px border', () => {
    render(<SyncStatusView status={status({ pending: 12 })} />);
    expect(screen.getByText('12 to sync').className).toContain('tabular-nums');
    expect(screen.getByRole('status').className).toMatch(/\bborder\b/);
  });
});

describe('SyncStatusChip', () => {
  function fakeManager(initial: SyncStatus) {
    let current = initial;
    const listeners = new Set<(s: SyncStatus) => void>();
    return {
      manager: {
        getStatus: () => current,
        subscribeStatus: (listener: (s: SyncStatus) => void) => {
          listeners.add(listener);
          return () => void listeners.delete(listener);
        },
      } as unknown as SyncManager,
      publish(next: SyncStatus) {
        current = next;
        listeners.forEach((l) => l(next));
      },
    };
  }

  it('follows the sync manager as its status changes', () => {
    const fake = fakeManager(status({ state: 'offline', pending: 2 }));
    render(
      <SyncContext.Provider value={fake.manager}>
        <SyncStatusChip />
      </SyncContext.Provider>
    );
    expect(screen.getByRole('status').textContent).toContain('Offline');

    act(() => fake.publish(status({ state: 'syncing', pending: 2 })));
    expect(screen.getByRole('status').textContent).toContain('Syncing');

    act(() => fake.publish(status({})));
    expect(screen.getByRole('status').textContent).toContain('Up to date');
  });
});
