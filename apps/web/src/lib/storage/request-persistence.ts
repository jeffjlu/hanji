import type { Store } from '@/lib/store';

type Persistable = Pick<StorageManager, 'persist'>;
const inFlight = new WeakMap<object, Promise<boolean | null>>();

/**
 * Asks the browser to keep this site's data, once. The answer (granted or
 * refused) goes to `meta.persisted`, and a stored answer is never asked again.
 * `null` means the question could not be asked (no API, or in-memory fallback store).
 */
export function requestPersistenceOnce(
  store: Pick<Store, 'durable' | 'getMeta' | 'setMeta'>,
  storage: Persistable | undefined = typeof navigator === 'undefined'
    ? undefined
    : navigator.storage
): Promise<boolean | null> {
  const running = inFlight.get(store);
  if (running) return running;
  const run = ask(store, storage).finally(() => inFlight.delete(store));
  inFlight.set(store, run);
  return run;
}

async function ask(
  store: Pick<Store, 'durable' | 'getMeta' | 'setMeta'>,
  storage: Persistable | undefined
): Promise<boolean | null> {
  if (!store.durable) return null; // an in-memory store forgets the answer on reload
  const known = await store.getMeta('persisted');
  if (known !== null && known !== undefined) return known;
  if (typeof storage?.persist !== 'function') return null;

  let granted = false;
  try {
    granted = await storage.persist();
  } catch {
    granted = false;
  }
  await store.setMeta('persisted', granted);
  return granted;
}
