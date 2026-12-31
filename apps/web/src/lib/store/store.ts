import Dexie from 'dexie';
import { type ContentDownload, contentRepo, type ContentSnapshot } from './content-repo';
import { type TextDocDto, type UserCardState } from '@hanji/schemas';
import { HanjiDb, type MetaKey, type MetaValues } from './db';
import { userCardsRepo, type MergeResult, type ServerStates } from './user-cards-repo';
import { outboxRepo, type Outbox } from './outbox-repo';
import {
  cacheUnitAudioFiles,
  clearAllCachedAudio,
  collectUnitAudioUrls,
  isAudioUrlCached,
  measureCachedAudioUrls,
  removeUnitAudioFiles,
  type AudioUrlEntry,
  type UnitOfflineState,
} from '../audio/audio-cache';

const OFFLINE_META_PREFIX = 'offline_unit:';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LEGACY_DEVICE_KEY = 'hanji.deviceId'; // Phase 1's localStorage key
const DEFAULTS: Partial<MetaValues> = { sinceSeq: 0, persisted: null, divergences: 0 };

type OfflineUnitMeta = {
  status: 'ready' | 'error';
  cachedBytes?: number;
  cachedFiles?: number;
  error?: string;
};

export type Store = {
  readonly userId: string;
  /** False when IndexedDB was unavailable and data lives in memory only. */
  readonly durable: boolean;
  deviceId(): Promise<string>;
  getMeta<K extends MetaKey>(key: K): Promise<MetaValues[K] | undefined>;
  setMeta<K extends MetaKey>(key: K, value: MetaValues[K]): Promise<void>;
  replaceContent(download: ContentDownload): Promise<void>;
  readContent(): Promise<ContentSnapshot | undefined>;
  replaceTexts(texts: TextDocDto[]): Promise<void>;
  readTexts(): Promise<TextDocDto[]>;
  readText(id: string): Promise<TextDocDto | undefined>;
  readCardUnitIds(): Promise<Record<string, string>>;
  readUserCards(): Promise<UserCardState[]>;
  readSyncedUserCards(): Promise<UserCardState[] | undefined>;
  dirtyCardsWithoutPending(): Promise<string[]>;
  applyServerStates(response: ServerStates, options?: { fullPull?: boolean }): Promise<MergeResult>;
  getUnitAudioUrls(unitSlug: string): Promise<string[]>;
  getUnitOfflineState(unitSlug: string): Promise<UnitOfflineState>;
  downloadUnitOffline(
    unitSlug: string,
    onStateChange?: (state: UnitOfflineState) => void
  ): Promise<UnitOfflineState>;
  removeUnitOffline(unitSlug: string): Promise<UnitOfflineState>;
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

  const content = contentRepo(db);
  const outbox = outboxRepo(db);
  await ensureDeviceId(db);
  await outbox.recoverDrafts();

  const getUnitAudioUrls = async (unitSlug: string): Promise<string[]> => {
    const unit = await db.units.filter((u) => u.slug === unitSlug).first();
    if (!unit) return [];
    const cards = await db.cards.filter((c) => c.unitId === unit.id).toArray();
    const entries = cards
      .filter((card) => card.entry !== null)
      .map((card) => card.entry as AudioUrlEntry);
    return collectUnitAudioUrls(entries);
  };

  const getUnitOfflineState = async (unitSlug: string): Promise<UnitOfflineState> => {
    const urls = await getUnitAudioUrls(unitSlug);
    const { cachedFiles, cachedBytes } = await measureCachedAudioUrls(urls);
    const metaKey = `${OFFLINE_META_PREFIX}${unitSlug}` as MetaKey;
    const raw = (await db.meta.get(metaKey))?.value;
    let saved: OfflineUnitMeta | undefined;
    if (typeof raw === 'string') {
      try {
        saved = JSON.parse(raw) as OfflineUnitMeta;
      } catch {
        saved = undefined;
      }
    }

    if (saved?.status === 'error') {
      return {
        unitSlug,
        status: 'error',
        totalFiles: urls.length,
        cachedFiles,
        cachedBytes,
        error: typeof saved.error === 'string' ? saved.error : 'Download failed.',
      };
    }

    const status = urls.length > 0 && cachedFiles >= urls.length ? 'ready' : 'not_downloaded';

    return {
      unitSlug,
      status,
      totalFiles: urls.length,
      cachedFiles,
      cachedBytes,
      error: null,
    };
  };

  const downloadUnitOffline = async (
    unitSlug: string,
    onStateChange?: (state: UnitOfflineState) => void
  ): Promise<UnitOfflineState> => {
    const urls = await getUnitAudioUrls(unitSlug);
    const metaKey = `${OFFLINE_META_PREFIX}${unitSlug}` as MetaKey;

    const downloadingState: UnitOfflineState = {
      unitSlug,
      status: 'downloading',
      totalFiles: urls.length,
      cachedFiles: 0,
      cachedBytes: 0,
      error: null,
    };
    onStateChange?.(downloadingState);

    try {
      const result = await cacheUnitAudioFiles(
        urls,
        ({ cachedFiles, cachedBytes }: { cachedFiles: number; cachedBytes: number }) => {
          onStateChange?.({
            unitSlug,
            status: 'downloading',
            totalFiles: urls.length,
            cachedFiles,
            cachedBytes,
            error: null,
          });
        }
      );

      const readyState: UnitOfflineState = {
        unitSlug,
        status: 'ready',
        totalFiles: urls.length,
        cachedFiles: result.cachedFiles,
        cachedBytes: result.cachedBytes,
        error: null,
      };
      await db.meta.put({
        key: metaKey,
        value: JSON.stringify({
          status: 'ready',
          cachedBytes: result.cachedBytes,
          cachedFiles: result.cachedFiles,
        } satisfies OfflineUnitMeta),
      });
      onStateChange?.(readyState);
      return readyState;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to download audio for offline use.';
      const errorState: UnitOfflineState = {
        unitSlug,
        status: 'error',
        totalFiles: urls.length,
        cachedFiles: 0,
        cachedBytes: 0,
        error: message,
      };
      await db.meta.put({
        key: metaKey,
        value: JSON.stringify({ status: 'error', error: message } satisfies OfflineUnitMeta),
      });
      onStateChange?.(errorState);
      return errorState;
    }
  };

  const removeUnitOffline = async (unitSlug: string): Promise<UnitOfflineState> => {
    const urls = await getUnitAudioUrls(unitSlug);
    await removeUnitAudioFiles(urls);
    await db.meta.delete(`${OFFLINE_META_PREFIX}${unitSlug}` as MetaKey);

    return {
      unitSlug,
      status: 'not_downloaded',
      totalFiles: urls.length,
      cachedFiles: 0,
      cachedBytes: 0,
      error: null,
    };
  };

  return {
    userId,
    durable,
    ...content,
    ...userCardsRepo(db),
    outbox,
    async replaceTexts(texts) {
      await db.transaction('rw', db.texts, async () => {
        await db.texts.clear();
        if (texts.length > 0) {
          await db.texts.bulkPut(texts);
        }
      });
    },
    async readTexts() {
      return db.texts.toArray();
    },
    async readText(id) {
      return db.texts.get(id);
    },
    getUnitAudioUrls,
    getUnitOfflineState,
    downloadUnitOffline,
    removeUnitOffline,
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

export async function wipeUserStorage(userId: string): Promise<void> {
  if (!UUID.test(userId)) throw new Error('wipeUserStorage needs the signed-in user id (a UUID)');
  await Promise.all([Dexie.delete(`hanji-${userId}`), clearAllCachedAudio()]);
}

export async function canPlayAudioOffline(url: string): Promise<{
  ok: boolean;
  reason: 'offline_uncached' | null;
}> {
  if (typeof navigator !== 'undefined' && navigator.onLine) {
    return { ok: true, reason: null };
  }
  const cached = await isAudioUrlCached(url);
  if (cached) {
    return { ok: true, reason: null };
  }
  return { ok: false, reason: 'offline_uncached' };
}
