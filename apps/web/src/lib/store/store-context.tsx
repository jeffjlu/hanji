import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { getManifest, getUnit } from '@/lib/api/client';
import { syncContent } from '@/lib/content/sync-content';
import { openStore, type Store } from './index';

export type ContentSync = {
  status: 'syncing' | 'idle' | 'failed';
  error: Error | null;
  retry: () => void;
};
type StoreContextValue = { store: Store; contentSync: ContentSync };

const StoreContext = createContext<StoreContextValue | null>(null);

export function useStoreContext(): StoreContextValue {
  const value = useContext(StoreContext);
  if (!value) throw new Error('Render this inside <StoreProvider>');
  return value;
}
export const useStore = () => useStoreContext().store;
export const useOptionalStore = (): Store | null => useContext(StoreContext)?.store ?? null;

/** Always render with key={userId}, so a different user gets a fresh store. */
export function StoreProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [store, setStore] = useState<Store | null>(null);
  const [openError, setOpenError] = useState<Error | null>(null);

  useEffect(() => {
    let cancelled = false;
    let opened: Store | null = null;
    openStore(userId).then(
      (s) => {
        if (cancelled) s.close();
        else {
          opened = s;
          setStore(s);
        }
      },
      (e: unknown) => {
        if (!cancelled)
          setOpenError(e instanceof Error ? e : new Error('Could not open local storage.'));
      }
    );
    return () => {
      cancelled = true;
      opened?.close();
    };
  }, [userId]);

  if (openError) {
    return (
      <div role="alert" className="mx-auto mt-10 max-w-xl border-t px-6 pt-8">
        <p className="text-base">We couldn't open your study data on this device.</p>
        <p className="mt-1 text-sm text-muted-foreground">{openError.message}</p>
        <button
          type="button"
          className="mt-6 min-h-11 rounded-lg border px-4 text-sm font-medium focus-visible:ring-3 focus-visible:ring-ring/50"
          onClick={() => window.location.reload()}
        >
          Try again
        </button>
      </div>
    );
  }
  if (!store)
    return (
      <p role="status" className="p-6 text-sm text-muted-foreground">
        Opening your study data…
      </p>
    );
  return <Ready store={store}>{children}</Ready>;
}

function Ready({ store, children }: { store: Store; children: ReactNode }) {
  const [sync, setSync] = useState<{ status: ContentSync['status']; error: Error | null }>({
    status: 'syncing',
    error: null,
  });
  const inFlight = useRef(false);

  const run = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSync({ status: 'syncing', error: null });
    try {
      await syncContent(store, { getManifest, getUnit });
      setSync({ status: 'idle', error: null });
    } catch (e) {
      setSync({
        status: 'failed',
        error: e instanceof Error ? e : new Error('Could not download lessons.'),
      });
    } finally {
      inFlight.current = false;
    }
  }, [store]);

  // App start and sign-in (both mount this), and again whenever the connection returns.
  useEffect(() => {
    void run();
    window.addEventListener('online', run);
    return () => window.removeEventListener('online', run);
  }, [run]);

  const value = useMemo(
    () => ({ store, contentSync: { ...sync, retry: () => void run() } }),
    [store, sync, run]
  );
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}
