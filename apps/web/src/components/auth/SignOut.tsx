import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/Button';
import { useLogout } from '@/lib/queries/auth';
import { useOptionalStore } from '@/lib/store/store-context';
import { useOptionalSyncStatus } from '@/lib/sync/use-sync-status';

function subscribe(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

const unsynced = (n: number) =>
  n === 1
    ? '1 review hasn’t synced. It stays on this device and sends when you sign in again.'
    : `${n} reviews haven’t synced. They stay on this device and send when you sign in again.`;

/** Renders into a wrapping flex header: the button, then any message on its own row. */
export function SignOut({ menuItem = false }: { menuItem?: boolean } = {}) {
  const store = useOptionalStore();
  const logout = useLogout();
  const online = useSyncExternalStore(subscribe, () => navigator.onLine);
  const syncStatus = useOptionalSyncStatus();
  const offline = syncStatus?.state === 'offline' || !online;
  const [confirming, setConfirming] = useState<number | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const stay = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (confirming !== null) stay.current?.focus();
  }, [confirming]);

  async function start() {
    const pending = store ? await store.outbox.pendingCount().catch(() => 0) : 0;
    if (pending > 0) setConfirming(pending);
    else logout.mutate();
  }

  function cancel() {
    setConfirming(null);
    trigger.current?.focus();
  }

  return (
    <>
      <Button
        ref={trigger}
        role={menuItem ? 'menuitem' : undefined}
        variant="ghost"
        className={
          menuItem
            ? 'min-h-10 w-full cursor-pointer justify-start rounded-md px-3 text-sm font-normal disabled:cursor-not-allowed'
            : 'min-h-11 cursor-pointer px-3 disabled:cursor-not-allowed'
        }
        onClick={() => void start()}
        disabled={offline || logout.isPending}
        aria-describedby={offline ? 'sign-out-note' : undefined}
      >
        Sign out
      </Button>

      {offline && (
        <p
          id="sign-out-note"
          className={
            menuItem
              ? 'w-full px-3 py-1 text-left text-xs text-muted-foreground'
              : 'w-full text-right text-sm text-muted-foreground'
          }
        >
          You’re offline. Connect to sign out.
        </p>
      )}

      {!offline && logout.isError && (
        <p
          role="alert"
          className={
            menuItem
              ? 'w-full px-3 py-1 text-left text-xs text-destructive'
              : 'w-full text-right text-sm text-destructive'
          }
        >
          Couldn’t sign out. Try again.
        </p>
      )}

      {confirming !== null && !offline && (
        <div
          role="alertdialog"
          aria-labelledby="sign-out-confirm"
          className="w-full border-y py-4"
          onKeyDown={(event) => event.key === 'Escape' && cancel()}
        >
          <p id="sign-out-confirm" className="text-sm leading-relaxed tabular-nums">
            {unsynced(confirming)}
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Button
              className="min-h-11 px-4"
              disabled={logout.isPending}
              onClick={() => logout.mutate()}
            >
              Sign out
            </Button>
            <Button ref={stay} variant="outline" className="min-h-11 px-4" onClick={cancel}>
              Stay signed in
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
