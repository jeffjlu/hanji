import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { sync } from '@/lib/api/client';
import { applySyncResponse } from '@/lib/queries/card-states';
import { useStore } from '@/lib/store/store-context';
import { createSyncManager, type SyncManager } from './sync-manager';

const SyncContext = createContext<SyncManager | null>(null);
export const useSyncManager = () => useContext(SyncContext)!;

export function SyncProvider({ children }: { children: ReactNode }) {
  const store = useStore();
  const queryClient = useQueryClient();
  const [manager] = useState(() => createSyncManager({ store, send: (r) => sync(r) }));
  useEffect(() => {
    const off = manager.subscribeResponses((r) => applySyncResponse(queryClient, r));
    manager.start();
    return () => {
      off();
      manager.stop();
    };
  }, [manager, queryClient]);
  return <SyncContext.Provider value={manager}>{children}</SyncContext.Provider>;
}
