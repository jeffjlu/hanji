export const AUDIO_CACHE_NAME = 'hanji-audio-v1';

export type UnitOfflineStatus = 'not_downloaded' | 'downloading' | 'ready' | 'error';

export interface UnitOfflineState {
  unitSlug: string;
  status: UnitOfflineStatus;
  totalFiles: number;
  cachedFiles: number;
  cachedBytes: number;
  error: string | null;
}

export interface AudioUrlEntry {
  audioUrl?: string | null;
  audioUrls?: Record<string, string> | null;
}

export function collectEntryAudioUrls(entry: AudioUrlEntry): string[] {
  const urls = new Set<string>();
  if (entry.audioUrl) {
    urls.add(entry.audioUrl);
  }
  if (entry.audioUrls) {
    for (const url of Object.values(entry.audioUrls)) {
      if (url) {
        urls.add(url);
      }
    }
  }
  return Array.from(urls).sort();
}

export function collectUnitAudioUrls(entries: AudioUrlEntry[]): string[] {
  const urls = new Set<string>();
  for (const entry of entries) {
    for (const url of collectEntryAudioUrls(entry)) {
      urls.add(url);
    }
  }
  return Array.from(urls).sort();
}

export function isCacheStorageSupported(): boolean {
  return typeof caches !== 'undefined' && typeof caches.open === 'function';
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export async function measureCachedAudioUrls(urls: string[]): Promise<{
  cachedFiles: number;
  cachedBytes: number;
}> {
  if (!isCacheStorageSupported() || urls.length === 0) {
    return { cachedFiles: 0, cachedBytes: 0 };
  }

  const cache = await caches.open(AUDIO_CACHE_NAME);
  let cachedFiles = 0;
  let cachedBytes = 0;

  for (const url of urls) {
    const match = await cache.match(url);
    if (!match) continue;
    cachedFiles += 1;
    const headerLength = match.headers.get('content-length');
    if (headerLength && Number.isFinite(Number(headerLength))) {
      cachedBytes += Number(headerLength);
    } else {
      const blob = await match.clone().blob();
      cachedBytes += blob.size;
    }
  }

  return { cachedFiles, cachedBytes };
}

export async function isAudioUrlCached(url: string): Promise<boolean> {
  if (!isCacheStorageSupported()) return false;
  const cache = await caches.open(AUDIO_CACHE_NAME);
  const match = await cache.match(url);
  return Boolean(match);
}

export async function cacheUnitAudioFiles(
  urls: string[],
  onProgress?: (progress: { cachedFiles: number; cachedBytes: number }) => void
): Promise<{ cachedFiles: number; cachedBytes: number }> {
  if (!isCacheStorageSupported()) {
    throw new Error('Offline audio storage is not supported in this browser.');
  }
  if (urls.length === 0) {
    return { cachedFiles: 0, cachedBytes: 0 };
  }

  const cache = await caches.open(AUDIO_CACHE_NAME);
  let cachedFiles = 0;
  let cachedBytes = 0;

  for (const url of urls) {
    const existing = await cache.match(url);
    if (existing) {
      cachedFiles += 1;
      const headerLength = existing.headers.get('content-length');
      if (headerLength && Number.isFinite(Number(headerLength))) {
        cachedBytes += Number(headerLength);
      } else {
        cachedBytes += (await existing.clone().blob()).size;
      }
      onProgress?.({ cachedFiles, cachedBytes });
      continue;
    }

    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Failed to download audio (${response.status}): ${url}`);
    }

    await cache.put(url, response.clone());
    const blob = await response.blob();
    cachedFiles += 1;
    cachedBytes += blob.size;
    onProgress?.({ cachedFiles, cachedBytes });
  }

  return { cachedFiles, cachedBytes };
}

export async function getCachedAudioBlobUrl(url: string): Promise<string | null> {
  if (!isCacheStorageSupported()) return null;
  const cache = await caches.open(AUDIO_CACHE_NAME);
  const match = await cache.match(url);
  if (!match) return null;
  const blob = await match.blob();
  return URL.createObjectURL(blob);
}

export async function removeUnitAudioFiles(urls: string[]): Promise<void> {
  if (!isCacheStorageSupported() || urls.length === 0) return;
  const cache = await caches.open(AUDIO_CACHE_NAME);
  for (const url of urls) {
    await cache.delete(url);
  }
}

export async function clearAllCachedAudio(): Promise<void> {
  if (!isCacheStorageSupported()) return;
  await caches.delete(AUDIO_CACHE_NAME);
}
