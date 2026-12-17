import { type ContentDownload, contentRepo, type ContentSnapshot } from './content-repo';
import { type UserCardState } from '@hanji/schemas';
import { HanjiDb, type MetaKey, type MetaValues } from './db';
import { userCardsRepo, type MergeResult, type ServerStates } from './user-cards-repo';
import { outboxRepo, type Outbox } from './outbox-repo';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LEGACY_DEVICE_KEY = 'hanji.deviceId'; // Phase 1's localStorage key
const DEFAULTS: Partial<MetaValues> = { sinceSeq: 0, persisted: null, divergences: 0 };

export type Store = {
  readonly userId: string;
  /** False when IndexedDB was unavailable and data lives in memory only. */
  readonly durable: boolean;
  deviceId(): Promise<string>;
  getMeta<K extends MetaKey>(key: K): Promise<MetaValues[K] | undefined>;
  setMeta<K extends MetaKey>(key: K, value: MetaValues[K]): Promise<void>;
  replaceContent(download: ContentDownload): Promise<void>;
  readContent(): Promise<ContentSnapshot | undefined>;
  readUserCards(): Promise<UserCardState[]>;
  readSyncedUserCards(): Promise<UserCardState[] | undefined>;
  dirtyCardsWithoutPending(): Promise<string[]>;
  applyServerStates(response: ServerStates, options?: { fullPull?: boolean }): Promise<MergeResult>;
  close(): void;
  outbox: Outbox;
};

export async function openStore(userId: string): Promise<Store> {
  if (!UUID.test(userId)) throw new Error('openStore needs the signed-in user id (a UUID)');
  const name = `hanji-${userId}`;

  let db = new HanjiDb(name);
  let durable = true;
  try {
    await db.open();
  } catch {
    // Private mode or blocked storage: same code, in-memory IndexedDB.
    db.close();
    const { IDBFactory, IDBKeyRange } = await import('fake-indexeddb');
    db = new HanjiDb(name, { indexedDB: new IDBFactory(), IDBKeyRange });
    await db.open();
    durable = false;
  }

  const outbox = outboxRepo(db);
  await ensureDeviceId(db);
  await outbox.recoverDrafts(); // a draft left from a page load that no longer exists

  return {
    userId,
    durable,
    ...contentRepo(db),
    ...userCardsRepo(db),
    outbox,
    async deviceId() {
      return (await db.meta.get('deviceId'))!.value as string;
    },
    async getMeta(key) {
      const row = await db.meta.get(key);
      return (row?.value ?? DEFAULTS[key]) as never;
    },
    async setMeta(key, value) {
      await db.meta.put({ key, value });
    },
    close: () => db.close(),
  };
}

/** Runs in one transaction, so two tabs opening at once end up with the same id. */
async function ensureDeviceId(db: HanjiDb) {
  await db.transaction('rw', db.meta, async () => {
    if (await db.meta.get('deviceId')) return;
    let id: string | null = null;
    try {
      id = localStorage.getItem(LEGACY_DEVICE_KEY);
    } catch {
      /* storage blocked */
    }
    await db.meta.put({
      key: 'deviceId',
      value: id && UUID.test(id) ? id : crypto.randomUUID(),
    });
  });
}
