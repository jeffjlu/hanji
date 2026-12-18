import { useLiveQuery } from 'dexie-react-hooks';
import type { UserCardState } from '@hanji/schemas';
import { useStore } from '@/lib/store/store-context';
import { useSyncManager } from '@/lib/sync/sync-context';
import { useSyncStatus } from '@/lib/sync/use-sync-status';
import { useContent, type ContentMap } from './content';

export type StudyData =
  | { status: 'pending' }
  | { status: 'error'; message: string; retry: () => void }
  | { status: 'ready'; content: ContentMap; userCards: UserCardState[] };

/** Content and card states, read live from the device. The network only fills the store. */
export function useStudyData(): StudyData {
  const store = useStore();
  const content = useContent();
  const manager = useSyncManager();
  const sync = useSyncStatus();
  const local = useLiveQuery(
    async () => ({ userCards: await store.readSyncedUserCards() }),
    [store]
  );

  if (content.data && local?.userCards) {
    return { status: 'ready', content: content.data, userCards: local.userCards };
  }

  const retry = () => {
    content.refetch();
    void manager.syncNow('manual');
  };

  if (content.isError) {
    return { status: 'error', message: content.error?.message ?? 'Something went wrong.', retry };
  }

  // Never synced and can't now: showing every card as new would be wrong.
  const stuck = ['offline', 'error', 'signed-out'].includes(sync.state);
  if (local && !local.userCards && stuck) {
    const message =
      sync.state === 'offline'
        ? 'Connect once to download your progress.'
        : (sync.message ?? 'Something went wrong.');
    return { status: 'error', message, retry };
  }

  return { status: 'pending' };
}
