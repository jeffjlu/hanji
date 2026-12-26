import { currentUserResponseSchema, type CurrentUserResponse } from '@hanji/schemas';

/** Outside the per-user database, which needs the id to open. Not a credential. */
const KEY = 'hanji.identity';

function readFrom(storage: Storage): CurrentUserResponse | null {
  try {
    const parsed = currentUserResponseSchema.safeParse(JSON.parse(storage.getItem(KEY) ?? 'null'));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function readIdentity(): CurrentUserResponse | null {
  return readFrom(localStorage) ?? readFrom(sessionStorage);
}

/**
 * When `persistent` is omitted, keeps the current storage location so a
 * background `/me` refresh never upgrades a non-remembered session to localStorage.
 */
export function writeIdentity(
  { id, email, settings }: CurrentUserResponse,
  persistent?: boolean
): void {
  const usePersistent =
    persistent ?? (readFrom(sessionStorage) === null || readFrom(localStorage) !== null);
  const value = JSON.stringify(settings ? { id, email, settings } : { id, email });
  try {
    if (usePersistent) {
      localStorage.setItem(KEY, value);
      sessionStorage.removeItem(KEY);
    } else {
      sessionStorage.setItem(KEY, value);
      localStorage.removeItem(KEY);
    }
  } catch {
    /* storage blocked: offline sign-in is unavailable */
  }
}

export function clearIdentity(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* storage blocked */
  }
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* storage blocked */
  }
}
