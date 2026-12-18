import { useSyncExternalStore } from 'react';
import { useSyncManager } from './sync-context';

export function useSyncStatus() {
  const manager = useSyncManager();
  return useSyncExternalStore(manager.subscribeStatus, manager.getStatus);
}
