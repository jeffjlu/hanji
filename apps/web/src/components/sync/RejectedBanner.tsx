import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button } from '@/components/ui/Button';
import { downloadText } from '@/lib/download-text';
import { useStore } from '@/lib/store/store-context';
import { describeRejected, reviewNoun } from '@/lib/sync/describe-rejected';
import { useSyncManager } from '@/lib/sync/sync-context';
import { useSyncStatus } from '@/lib/sync/use-sync-status';

type Action = 'retry' | 'export' | 'dismiss';

const EXPORT_FILENAME = 'hanji-rejected-reviews.json';
const bar = 'rounded-sm bg-muted motion-safe:animate-pulse';

/**
 * Reviews the server refused. They live in the local `rejected` table, so this
 * survives reloads until the learner retries, or deletes them after confirming.
 */
export function RejectedBanner() {
  const store = useStore();
  const manager = useSyncManager();
  const { state } = useSyncStatus();
  const rows = useLiveQuery(() => store.outbox.listRejected(), [store]);

  const [busy, setBusy] = useState<Action | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dismissRef = useRef<HTMLButtonElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);

  // The safe choice gets focus when the confirmation opens.
  useEffect(() => {
    if (confirming) keepRef.current?.focus();
  }, [confirming]);

  if (rows === undefined) return <BannerSkeleton />;
  if (rows.length === 0) return null;

  const ids = rows.map((row) => row.id);
  const lines = describeRejected(rows.map((row) => row.reason));

  async function run(action: Action, work: () => Promise<unknown>) {
    setBusy(action);
    setError(null);
    try {
      await work();
      setConfirming(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(null);
    }
  }

  function cancelDismiss() {
    setConfirming(false);
    dismissRef.current?.focus();
  }

  return (
    <section aria-label="Reviews that weren't accepted" className="mt-8 border-y py-5">
      <div className="flex flex-col gap-2 text-sm leading-relaxed tabular-nums">
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap gap-3">
        <Button
          className="min-h-11 px-4"
          disabled={busy !== null || state === 'syncing'}
          onClick={() => void run('retry', () => manager.retryRejected(ids))}
        >
          Retry
        </Button>
        <Button
          variant="outline"
          className="min-h-11 px-4"
          disabled={busy !== null}
          onClick={() =>
            void run('export', async () =>
              downloadText(EXPORT_FILENAME, await manager.exportRejected())
            )
          }
        >
          Export
        </Button>
        <Button
          ref={dismissRef}
          variant="ghost"
          className="min-h-11 px-4"
          disabled={busy !== null}
          aria-expanded={confirming}
          aria-controls="rejected-confirm"
          onClick={() => setConfirming((open) => !open)}
        >
          Dismiss
        </Button>
      </div>

      {confirming && (
        <div id="rejected-confirm" className="mt-4 border-t pt-4">
          <p className="text-sm leading-relaxed tabular-nums">
            {`Delete ${rows.length} ${reviewNoun(rows.length)} from this device? The server never accepted them, so they can't be recovered.`}
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Button
              variant="destructive"
              className="min-h-11 px-4"
              disabled={busy !== null}
              onClick={() => void run('dismiss', () => manager.dismissRejected(ids))}
            >
              Delete from this device
            </Button>
            <Button
              ref={keepRef}
              variant="outline"
              className="min-h-11 px-4"
              disabled={busy !== null}
              onClick={cancelDismiss}
            >
              Keep
            </Button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}

/** Shown while the local database is read. Hidden from screen readers: it resolves in a moment. */
function BannerSkeleton() {
  return (
    <div aria-hidden="true" className="mt-8 border-y py-5">
      <div className={`${bar} h-4 w-4/5`} />
      <div className="mt-4 flex gap-3">
        <div className={`${bar} h-11 w-20`} />
        <div className={`${bar} h-11 w-20`} />
        <div className={`${bar} h-11 w-24`} />
      </div>
    </div>
  );
}
