import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import Dexie from 'dexie';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '@/lib/api/client';
import { AUDIO_CACHE_NAME } from '@/lib/audio/audio-cache';
import { openStore } from '@/lib/store';
import { makeEvent } from '@/test/events';
import { kanjiCard, userCardState } from '@/test/fixtures';
import { currentUserQueryKey, useLogout } from './auth';

vi.mock('@/lib/api/client', () => ({
  getMe: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  register: vi.fn(),
}));

const mocked = vi.mocked(api);

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

describe('useLogout', () => {
  it('preserves hanji-<userId>, unsent outbox events, and the audio cache on sign-out', async () => {
    const buckets = new Map<string, Map<string, Response>>();
    vi.stubGlobal('caches', {
      async open(name: string) {
        if (!buckets.has(name)) buckets.set(name, new Map());
        const bucket = buckets.get(name)!;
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
        return buckets.delete(name);
      },
    });

    const audioCache = await caches.open(AUDIO_CACHE_NAME);
    await audioCache.put('/audio/jf_alpha/mizu.mp3', new Response('audio'));

    const userId = crypto.randomUUID();
    const card = kanjiCard(1);
    const event = makeEvent(1, { cardId: card.id });

    const store = await openStore(userId);
    await store.outbox.commit(event, userCardState(card, new Date(event.reviewedAt)));
    await store.outbox.finalize(event.id, 'kanji');
    store.close();

    mocked.logout.mockResolvedValue(undefined);

    const queryClient = new QueryClient();
    queryClient.setQueryData(currentUserQueryKey, { id: userId, email: 'learner@example.com' });

    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useLogout(), { wrapper });
    act(() => result.current.mutate());

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(queryClient.getQueryData(currentUserQueryKey)).toBeNull();
    expect(await Dexie.exists(`hanji-${userId}`)).toBe(true);
    expect(buckets.has(AUDIO_CACHE_NAME)).toBe(true);

    const reopened = await openStore(userId);
    expect(await reopened.outbox.pendingCount()).toBe(1);
    expect((await reopened.outbox.pending()).map((e) => e.id)).toEqual([event.id]);
    reopened.close();
  });
});
