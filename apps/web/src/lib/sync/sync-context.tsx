import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { sync } from '@/lib/api/client';
import { useStore } from '@/lib/store/store-context';
import { createSyncManager, type SyncManager } from './sync-manager';

export const SyncContext = createContext<SyncManager | null>(null);
export const useSyncManager = () => useContext(SyncContext)!;
export const useOptionalSyncManager = () => useContext(SyncContext);

export function SyncProvider({ children }: { children: ReactNode }) {
  const store = useStore();
  const [manager] = useState(() => createSyncManager({ store, send: (r) => sync(r) }));
  useEffect(() => {
    manager.start();
    return () => manager.stop();
  }, [manager]);
  return <SyncContext.Provider value={manager}>{children}</SyncContext.Provider>;
}
