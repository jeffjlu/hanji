import Dexie from 'dexie';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { SCHEMA_V1 } from './db';
import { openStore } from './store';

const newUser = () => crypto.randomUUID();
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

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
