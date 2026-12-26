import Dexie from 'dexie';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { AUDIO_CACHE_NAME } from '@/lib/audio/audio-cache';
import { makeEvent } from '@/test/events';
import { kanjiCard, userCardState } from '@/test/fixtures';
import { SCHEMA_V1 } from './db';
import { openStore, wipeUserStorage } from './store';

const newUser = () => crypto.randomUUID();
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

function createMemoryCaches() {
  const buckets = new Map<string, Map<string, Response>>();

  const cachesMock = {
    async open(name: string) {
      if (!buckets.has(name)) buckets.set(name, new Map());
      const bucket = buckets.get(name)!;
      return {
        async match(request: string) {
          return bucket.get(request)?.clone();
        },
        async put(request: string, response: Response) {
          bucket.set(request, response.clone());
        },
        async delete(request: string) {
          return bucket.delete(request);
        },
      };
    },
    async delete(name: string) {
      return buckets.delete(name);
    },
    async has(name: string) {
      return buckets.has(name);
    },
  };

  return { cachesMock, buckets };
}

describe('openStore', () => {
  it('keeps data across reopen', async () => {
    const user = newUser();
    const a = await openStore(user);
    await a.setMeta('sinceSeq', 7);
    a.close();
    expect(await (await openStore(user)).getMeta('sinceSeq')).toBe(7);
  });

  it('gives a second user an empty store, and the first gets theirs back', async () => {
    const [u1, u2] = [newUser(), newUser()];
    const a = await openStore(u1);
    await a.setMeta('sinceSeq', 7);
    expect(await (await openStore(u2)).getMeta('sinceSeq')).toBe(0);
    expect(await a.getMeta('sinceSeq')).toBe(7);
  });

  it('seeds the device id from the Phase 1 key, and keeps it stable', async () => {
    const legacy = crypto.randomUUID();
    localStorage.setItem('hanji.deviceId', legacy);
    const user = newUser();
    expect(await (await openStore(user)).deviceId()).toBe(legacy);
    localStorage.clear();
    expect(await (await openStore(user)).deviceId()).toBe(legacy);
  });

  it('gives concurrent opens the same device id', async () => {
    const user = newUser();
    const [a, b] = await Promise.all([openStore(user), openStore(user)]);
    expect(await a.deviceId()).toBe(await b.deviceId());
  });

  it('falls back to memory when IndexedDB cannot open', async () => {
    vi.spyOn(Dexie.prototype, 'open').mockRejectedValueOnce(new Error('blocked'));
    const store = await openStore(newUser());
    expect(store.durable).toBe(false);
    await store.setMeta('sinceSeq', 3);
    expect(await store.getMeta('sinceSeq')).toBe(3);
  });

  it('rejects an id that is not a UUID', async () => {
    await expect(openStore('../evil')).rejects.toThrow(/UUID/);
  });

  it('persists progress snapshot and user settings in meta across reopen', async () => {
    const user = newUser();
    const progress = {
      xp: 120,
      level: 3,
      streak: 5,
      knownCount: 42,
      tripReadiness: 0.35,
    };
    const settings = {
      retention: 0.92,
      newPerDay: 15,
      timeZone: 'America/Denver',
    };

    const a = await openStore(user);
    await a.setMeta('progress', progress);
    await a.setMeta('settings', settings);
    a.close();

    const b = await openStore(user);
    expect(await b.getMeta('progress')).toEqual(progress);
    expect(await b.getMeta('settings')).toEqual(settings);
    b.close();
  });
});

describe('wipeUserStorage', () => {
  it('deletes the user Dexie database and clears the audio cache bucket', async () => {
    const { cachesMock, buckets } = createMemoryCaches();
    vi.stubGlobal('caches', cachesMock);

    const audioCache = await caches.open(AUDIO_CACHE_NAME);
    await audioCache.put('/audio/jf_alpha/mizu.mp3', new Response('audio'));
    const otherCache = await caches.open('other-cache-v1');
    await otherCache.put('/keep.txt', new Response('keep'));

    const user = newUser();
    const otherUser = newUser();
    const card = kanjiCard(1);
    const event = makeEvent(1, { cardId: card.id });

    const store = await openStore(user);
    await store.setMeta('sinceSeq', 12);
    await store.outbox.commit(event, userCardState(card, new Date(event.reviewedAt)));
    await store.outbox.finalize(event.id, 'kanji');
    store.close();

    const otherStore = await openStore(otherUser);
    await otherStore.setMeta('sinceSeq', 5);
    otherStore.close();

    await wipeUserStorage(user);

    expect(await Dexie.exists(`hanji-${user}`)).toBe(false);
    expect(buckets.has(AUDIO_CACHE_NAME)).toBe(false);
    expect(buckets.has('other-cache-v1')).toBe(true);
    expect(await Dexie.exists(`hanji-${otherUser}`)).toBe(true);

    const reopened = await openStore(user);
    expect(await reopened.getMeta('sinceSeq')).toBe(0);
    expect(await reopened.outbox.pendingCount()).toBe(0);
    reopened.close();
  });

  it('rejects an id that is not a UUID', async () => {
    await expect(wipeUserStorage('../evil')).rejects.toThrow(/UUID/);
  });

  it('succeeds when Cache Storage is unavailable', async () => {
    vi.stubGlobal('caches', undefined);
    const user = newUser();
    const store = await openStore(user);
    await store.setMeta('sinceSeq', 4);
    store.close();

    await expect(wipeUserStorage(user)).resolves.toBeUndefined();
    expect(await Dexie.exists(`hanji-${user}`)).toBe(false);
  });
});

describe('schema migration', () => {
  it('keeps every row when a later version adds an index', async () => {
    const name = `migrate-${crypto.randomUUID()}`;

    const v1 = new Dexie(name);
    v1.version(1).stores(SCHEMA_V1);
    await v1.table('userCards').put({ cardId: 'c1', dirty: 1, due: 'x', lastSeq: 0 });
    v1.close();

    const v2 = new Dexie(name); // a test-only version 2
    v2.version(1).stores(SCHEMA_V1);
    v2.version(2).stores({ ...SCHEMA_V1, userCards: 'cardId, dirty, due, lastSeq' });
    expect(await v2.table('userCards').toArray()).toHaveLength(1);
    expect(await v2.table('userCards').where('lastSeq').equals(0).count()).toBe(1);
  });
});
