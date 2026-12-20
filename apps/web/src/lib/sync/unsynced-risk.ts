export const STALE_UNSYNCED_MS = 24 * 60 * 60 * 1000;

/**
 * True when reviews have waited more than 24 hours and the browser has not
 * promised to keep this site's data. Browsers may clear data that isn't persistent.
 */
export function unsyncedAtRisk(input: {
  oldestPendingAt: string | null;
  persistent: boolean;
  now: Date;
}): boolean {
  if (input.persistent || input.oldestPendingAt === null) return false;
  return input.now.getTime() - Date.parse(input.oldestPendingAt) > STALE_UNSYNCED_MS;
}
