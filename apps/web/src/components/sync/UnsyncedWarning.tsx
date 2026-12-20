import { useLiveQuery } from 'dexie-react-hooks';
import { useStore } from '@/lib/store/store-context';
import { unsyncedAtRisk } from '@/lib/sync/unsynced-risk';
import { useTick } from '@/lib/useTick';

/**
 * Reviews unsent for over a day, in a browser that has not promised to keep
 * this site's data: it may clear them, so say so.
 */
export function UnsyncedWarning() {
  const store = useStore();
  useTick(60_000); // re-check the age once a minute
  const info = useLiveQuery(
    async () => ({
      oldest: await store.outbox.oldestPendingAt(),
      persisted: await store.getMeta('persisted'),
    }),
    [store]
  );

  if (!info) return null;
  const persistent = store.durable && info.persisted === true;
  if (!unsyncedAtRisk({ oldestPendingAt: info.oldest, persistent, now: new Date() })) return null;

  return (
    <p className="mt-8 border-y py-4 text-sm leading-relaxed">
      Some reviews have been waiting to sync for over a day. This browser may clear data it hasn't
      marked as persistent, so connect soon to save them to your account.
    </p>
  );
}
