import { useSyncExternalStore } from 'react';
import { useOptionalSyncManager, useSyncManager } from './sync-context';
import type { SyncStatus } from './sync-manager';

const noopSubscribe = () => () => {};
const nullSnapshot = () => null;

/** Live sync status. `getStatus` returns the same object until the manager publishes. */
export function useSyncStatus(): SyncStatus {
  const manager = useSyncManager();
  return useSyncExternalStore(manager.subscribeStatus, manager.getStatus, manager.getStatus);
}

/** Live sync status, or null when rendered outside `<SyncProvider>`. */
export function useOptionalSyncStatus(): SyncStatus | null {
  const manager = useOptionalSyncManager();
  return useSyncExternalStore(
    manager ? manager.subscribeStatus : noopSubscribe,
    manager ? manager.getStatus : nullSnapshot,
    manager ? manager.getStatus : nullSnapshot
  );
}
