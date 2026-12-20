import { describeSync } from '@/lib/sync/describe-sync';
import type { SyncStatus } from '@/lib/sync/sync-manager';
import { useSyncStatus } from '@/lib/sync/use-sync-status';

/**
 * Offline, Syncing, Up to date, Sign in to sync or Sync problem, plus "N to sync".
 * Text on a neutral 1px border, never colour alone. A polite status region that
 * is not interactive, so it can never take focus.
 */
export function SyncStatusView({ status }: { status: SyncStatus }) {
  const { label, pending, detail } = describeSync(status);
  const attention = status.state === 'error' || status.state === 'signed-out';

  return (
    <span
      role="status"
      aria-live="polite"
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-sm whitespace-nowrap ${
        attention ? 'text-foreground' : 'text-muted-foreground'
      }`}
    >
      <span className="sr-only">Sync status: </span>
      {label && <span>{label}</span>}
      {label && pending > 0 && <span aria-hidden="true">·</span>}
      {pending > 0 && <span className="tabular-nums">{pending} to sync</span>}
      {detail && <span className="sr-only">. {detail}</span>}
    </span>
  );
}

export function SyncStatusChip() {
  return <SyncStatusView status={useSyncStatus()} />;
}
