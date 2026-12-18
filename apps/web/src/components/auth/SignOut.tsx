import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/Button';
import { useLogout } from '@/lib/queries/auth';
import { useStore } from '@/lib/store/store-context';
import { useSyncStatus } from '@/lib/sync/use-sync-status';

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
export function SignOut() {
  const store = useStore();
  const logout = useLogout();
  const online = useSyncExternalStore(subscribe, () => navigator.onLine);
  const offline = useSyncStatus().state === 'offline' || !online;
  const [confirming, setConfirming] = useState<number | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const stay = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (confirming !== null) stay.current?.focus();
  }, [confirming]);

  async function start() {
    // If the count can't be read, sign out: nothing on the device is deleted either way.
    const pending = await store.outbox.pendingCount().catch(() => 0);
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
        variant="ghost"
        className="min-h-11 px-3"
        onClick={() => void start()}
        disabled={offline || logout.isPending}
        aria-describedby={offline ? 'sign-out-note' : undefined}
      >
        Sign out
      </Button>

      {offline && (
        <p id="sign-out-note" className="w-full text-right text-sm text-muted-foreground">
          You’re offline. Connect to sign out.
        </p>
      )}

      {!offline && logout.isError && (
        <p role="alert" className="w-full text-right text-sm text-destructive">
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
