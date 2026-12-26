import { useLiveQuery } from 'dexie-react-hooks';
import type { ProgressSnapshot } from '@hanji/schemas';
import { useStore } from '@/lib/store/store-context';

export type CachedProgress = {
  /** True once the initial IndexedDB read has settled. */
  loaded: boolean;
  progress: ProgressSnapshot | undefined;
};

/**
 * Reads the server-computed progression snapshot cached by P4-06 in Dexie
 * `meta` under `'progress'`. Updates live whenever a sync writes new progress.
 */
export function useCachedProgress(): CachedProgress {
  const store = useStore();
  const result = useLiveQuery(async () => {
    const progress = await store.getMeta('progress');
    return { progress };
  }, [store]);

  if (!result) return { loaded: false, progress: undefined };
  return { loaded: true, progress: result.progress };
}
