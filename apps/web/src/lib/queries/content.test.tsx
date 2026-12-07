import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import * as api from '@/lib/api/client';
import { NetworkError } from '@/lib/api/errors';
import { openStore } from '@/lib/store';
import { StoreProvider } from '@/lib/store/store-context';
import { kanjiCards, unitOf } from '@/test/fixtures';
import { useContent } from './content';

vi.mock('@/lib/api/client', () => ({ getManifest: vi.fn(), getUnit: vi.fn() }));
const mocked = vi.mocked(api);
const unit = unitOf(1, kanjiCards(3));

const serve = () => {
  mocked.getManifest.mockResolvedValue({
    contentVersion: 'v1',
    units: [{ ...unit.unit, cardCount: 3 }],
  });
  mocked.getUnit.mockResolvedValue(unit);
};
const wrapperFor =
  (userId: string) =>
  ({ children }: { children: ReactNode }) => (
    <StoreProvider userId={userId}>{children}</StoreProvider>
  );

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

describe('useContent', () => {
  it('downloads and returns content on first use', async () => {
    serve();
    const { result } = renderHook(() => useContent(), { wrapper: wrapperFor(crypto.randomUUID()) });
    await waitFor(() => expect(result.current.data?.cards).toHaveLength(3));
    expect(result.current.isError).toBe(false);
  });

  it('keeps showing the local copy when the network is down', async () => {
    const userId = crypto.randomUUID();
    const seeded = await openStore(userId);
    await seeded.replaceContent({ version: 'v1', units: [unit] });
    seeded.close();
    mocked.getManifest.mockRejectedValue(new NetworkError());

    const { result } = renderHook(() => useContent(), { wrapper: wrapperFor(userId) });
    await waitFor(() => expect(mocked.getManifest).toHaveBeenCalledTimes(1));
    await act(async () => {});

    expect(result.current.data?.cards).toHaveLength(3);
    expect(result.current.isError).toBe(false);
  });

  it('asks the learner to connect when offline with no copy, and recovers on retry', async () => {
    mocked.getManifest.mockRejectedValue(new NetworkError());
    const { result } = renderHook(() => useContent(), { wrapper: wrapperFor(crypto.randomUUID()) });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.message).toBe('Connect once to download your lessons.');

    serve();
    act(() => result.current.refetch());
    await waitFor(() => expect(result.current.data?.cards).toHaveLength(3));
    expect(result.current.isError).toBe(false);
  });
});
