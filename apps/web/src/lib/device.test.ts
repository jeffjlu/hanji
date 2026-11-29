// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

beforeEach(() => {
  localStorage.clear();
  vi.resetModules(); // the module keeps an in-memory fallback id
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function load() {
  return (await import('./device')).getDeviceId;
}

describe('getDeviceId', () => {
  it('creates a UUID on first use and stores it', async () => {
    const getDeviceId = await load();
    const id = getDeviceId();
    expect(id).toMatch(UUID);
    expect(localStorage.getItem('hanji.deviceId')).toBe(id);
  });

  it('returns the same id on every call, and across reloads', async () => {
    const first = (await load())();
    vi.resetModules();
    const second = (await load())();
    expect(second).toBe(first);
  });

  it('replaces a stored value that is not a UUID', async () => {
    localStorage.setItem('hanji.deviceId', 'not-a-uuid');
    const id = (await load())();
    expect(id).toMatch(UUID);
    expect(localStorage.getItem('hanji.deviceId')).toBe(id);
  });

  it('falls back to a stable in-memory id when storage is unavailable', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage blocked');
    });
    const getDeviceId = await load();
    const id = getDeviceId();
    expect(id).toMatch(UUID);
    expect(getDeviceId()).toBe(id);
  });
});
