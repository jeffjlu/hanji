import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AUDIO_CACHE_NAME,
  cacheUnitAudioFiles,
  collectUnitAudioUrls,
  formatBytes,
  measureCachedAudioUrls,
  removeUnitAudioFiles,
} from './audio-cache';

function createMemoryCaches() {
  const store = new Map<string, Map<string, Response>>();

  const cachesMock = {
    async open(name: string) {
      if (!store.has(name)) {
        store.set(name, new Map());
      }
      const bucket = store.get(name)!;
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
      return store.delete(name);
    },
  };

  return { cachesMock, store };
}

describe('audioCache', () => {
  let memory: ReturnType<typeof createMemoryCaches>;

  beforeEach(() => {
    memory = createMemoryCaches();
    vi.stubGlobal('caches', memory.cachesMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('collects unique sorted audio URLs from entries', () => {
    const urls = collectUnitAudioUrls([
      {
        audioUrl: '/audio/jf_alpha/mizu.mp3',
        audioUrls: {
          jf_alpha: '/audio/jf_alpha/mizu.mp3',
          jm_kumo: '/audio/jm_kumo/mizu.mp3',
        },
      },
      {
        audioUrl: null,
        audioUrls: {
          jf_alpha: '/audio/jf_alpha/cha.mp3',
        },
      },
    ]);

    expect(urls).toEqual([
      '/audio/jf_alpha/cha.mp3',
      '/audio/jf_alpha/mizu.mp3',
      '/audio/jm_kumo/mizu.mp3',
    ]);
  });

  it('caches, measures, and removes unit audio files', async () => {
    const payload = new Uint8Array([1, 2, 3, 4]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(payload, { status: 200 }))
    );

    const urls = ['/audio/jf_alpha/mizu.mp3', '/audio/jm_kumo/mizu.mp3'];
    const result = await cacheUnitAudioFiles(urls);
    expect(result).toEqual({ cachedFiles: 2, cachedBytes: 8 });

    const measured = await measureCachedAudioUrls(urls);
    expect(measured).toEqual({ cachedFiles: 2, cachedBytes: 8 });

    await removeUnitAudioFiles(urls.slice(0, 1));
    const afterRemove = await measureCachedAudioUrls(urls);
    expect(afterRemove).toEqual({ cachedFiles: 1, cachedBytes: 4 });
    expect(memory.store.get(AUDIO_CACHE_NAME)?.size).toBe(1);
  });

  it('formats byte sizes cleanly', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(2 * 1024 * 1024)).toBe('2.0 MB');
  });
});
