import { describe, expect, it } from 'vitest';
import { describeSync } from './describe-sync';
import type { SyncStatus } from './sync-manager';

const status = (o: Partial<SyncStatus>): SyncStatus => ({
  state: 'idle',
  pending: 0,
  rejectedCount: 0,
  lastSyncedAt: null,
  message: null,
  ...o,
});

describe('describeSync', () => {
  it.each([
    { name: 'idle, nothing waiting', s: status({}), label: 'Up to date', pending: 0, detail: null },
    {
      name: 'idle, reviews waiting',
      s: status({ pending: 3 }),
      label: null,
      pending: 3,
      detail: null,
    },
    {
      name: 'syncing',
      s: status({ state: 'syncing' }),
      label: 'Syncing',
      pending: 0,
      detail: null,
    },
    {
      name: 'offline',
      s: status({ state: 'offline' }),
      label: 'Offline',
      pending: 0,
      detail: null,
    },
    {
      name: 'offline, reviews waiting',
      s: status({ state: 'offline', pending: 2 }),
      label: 'Offline',
      pending: 2,
      detail: null,
    },
    {
      name: 'signed out',
      s: status({ state: 'signed-out' }),
      label: 'Sign in to sync',
      pending: 0,
      detail: null,
    },
    {
      name: 'error',
      s: status({ state: 'error', message: 'Server said no' }),
      label: 'Sync problem',
      pending: 0,
      detail: 'Server said no',
    },
  ])('$name', ({ s, label, pending, detail }) => {
    expect(describeSync(s)).toEqual({ label, pending, detail });
  });
});
