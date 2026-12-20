import { describe, expect, it, vi } from 'vitest';
import { openStore } from '@/lib/store';
import { requestPersistenceOnce } from './request-persistence';

const newStore = () => openStore(crypto.randomUUID());

describe('requestPersistenceOnce', () => {
  it('asks once, stores the answer, and never asks again', async () => {
    const store = await newStore();
    const persist = vi.fn(async () => true);

    expect(await requestPersistenceOnce(store, { persist })).toBe(true);
    expect(await requestPersistenceOnce(store, { persist })).toBe(true);

    expect(persist).toHaveBeenCalledTimes(1);
    expect(await store.getMeta('persisted')).toBe(true);
  });

  it('stores a refusal and does not ask again', async () => {
    const store = await newStore();
    const persist = vi.fn(async () => false);
    await requestPersistenceOnce(store, { persist });
    await requestPersistenceOnce(store, { persist });
    expect(persist).toHaveBeenCalledTimes(1);
    expect(await store.getMeta('persisted')).toBe(false);
  });

  it('treats a rejected persist() as a refusal', async () => {
    const store = await newStore();
    const persist = vi.fn(async () => {
      throw new Error('denied');
    });
    expect(await requestPersistenceOnce(store, { persist })).toBe(false);
    expect(await store.getMeta('persisted')).toBe(false);
  });

  it('does nothing, and records nothing, when the browser has no persist()', async () => {
    const store = await newStore();
    expect(await requestPersistenceOnce(store, undefined)).toBeNull();
    expect(await store.getMeta('persisted')).toBeNull();
  });

  it('does nothing for the in-memory fallback store', async () => {
    const store = await newStore();
    const persist = vi.fn(async () => true);
    expect(await requestPersistenceOnce({ ...store, durable: false }, { persist })).toBeNull();
    expect(persist).not.toHaveBeenCalled();
  });

  it('shares one request between concurrent calls', async () => {
    const store = await newStore();
    const persist = vi.fn(async () => true);
    await Promise.all([
      requestPersistenceOnce(store, { persist }),
      requestPersistenceOnce(store, { persist }),
    ]);
    expect(persist).toHaveBeenCalledTimes(1);
  });
});
