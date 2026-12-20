import type { SyncStatus } from './sync-manager';

export type SyncSummary = {
  /** Null when the only thing to say is how many reviews are waiting. */
  label: string | null;
  pending: number;
  /** Extra detail for screen readers only (a failed sync's message). */
  detail: string | null;
};

/** The chip's wording. Pure, so every state is unit-tested without a DOM. */
export function describeSync(status: SyncStatus): SyncSummary {
  const { state, pending, message } = status;
  switch (state) {
    case 'offline':
      return { label: 'Offline', pending, detail: null };
    case 'syncing':
      return { label: 'Syncing', pending, detail: null };
    case 'signed-out':
      return { label: 'Sign in to sync', pending, detail: null };
    case 'error':
      return { label: 'Sync problem', pending, detail: message };
    case 'idle':
      return { label: pending > 0 ? null : 'Up to date', pending, detail: null };
  }
}
