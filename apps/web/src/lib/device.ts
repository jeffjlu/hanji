const STORAGE_KEY = 'hanji.deviceId';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Used only when localStorage is unavailable (private mode, blocked storage). */
let memoryId: string | null = null;

/**
 * Returns this browser's device id, creating and storing it on first use.
 *
 * Phase 2 moves this into Dexie. Until then localStorage is enough: the server
 * only records the id on each event, it never trusts it for anything else.
 */
export function getDeviceId(): string {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored !== null && UUID_PATTERN.test(stored)) return stored;

    const created = crypto.randomUUID();
    localStorage.setItem(STORAGE_KEY, created);
    return created;
  } catch {
    memoryId ??= crypto.randomUUID();
    return memoryId;
  }
}
