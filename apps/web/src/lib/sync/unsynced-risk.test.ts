import { describe, expect, it } from 'vitest';
import { STALE_UNSYNCED_MS, unsyncedAtRisk } from './unsynced-risk';

const NOW = new Date('2026-03-08T12:00:00.000Z');
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

describe('unsyncedAtRisk', () => {
  it.each([
    { name: 'nothing waiting', oldest: null, persistent: false, risk: false },
    {
      name: 'exactly 24 hours old',
      oldest: ago(STALE_UNSYNCED_MS),
      persistent: false,
      risk: false,
    },
    {
      name: '1 ms over 24 hours',
      oldest: ago(STALE_UNSYNCED_MS + 1),
      persistent: false,
      risk: true,
    },
    {
      name: 'old but storage is persistent',
      oldest: ago(STALE_UNSYNCED_MS * 5),
      persistent: true,
      risk: false,
    },
    { name: 'recent', oldest: ago(60_000), persistent: false, risk: false },
    { name: 'unreadable date', oldest: 'garbage', persistent: false, risk: false },
  ])('$name', ({ oldest, persistent, risk }) => {
    expect(unsyncedAtRisk({ oldestPendingAt: oldest, persistent, now: NOW })).toBe(risk);
  });
});
