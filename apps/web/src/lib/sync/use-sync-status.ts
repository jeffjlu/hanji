import { useSyncExternalStore } from 'react';
import { useSyncManager } from './sync-context';
import type { SyncStatus } from './sync-manager';

/** Live sync status. `getStatus` returns the same object until the manager publishes. */
export function useSyncStatus(): SyncStatus {
  const manager = useSyncManager();
  return useSyncExternalStore(manager.subscribeStatus, manager.getStatus, manager.getStatus);
}
