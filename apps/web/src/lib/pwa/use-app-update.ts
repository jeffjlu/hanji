import { useSyncExternalStore } from 'react';
import { updates } from './update-controller';

export function useAppUpdate() {
  const state = useSyncExternalStore(updates.subscribe, updates.getState, updates.getState);
  return { ...state, applyUpdate: updates.applyUpdate };
}
