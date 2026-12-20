import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { reviewEventInSchema, type SyncRequest, type SyncResponse } from '@hanji/schemas';
import * as api from '@/lib/api/client';
import { downloadText } from '@/lib/download-text';
import { HanjiDb } from '@/lib/store/db';
import { StoreProvider } from '@/lib/store/store-context';
import { SyncProvider } from '@/lib/sync/sync-context';
import type { RejectReason } from '@/lib/sync/describe-rejected';
import { makeEvent } from '@/test/events';
import { RejectedBanner } from './RejectedBanner';

vi.mock('@/lib/api/client', () => ({ getManifest: vi.fn(), getUnit: vi.fn(), sync: vi.fn() }));
vi.mock('@/lib/download-text', () => ({ downloadText: vi.fn() }));
const mocked = vi.mocked(api);

const REGION = { name: "Reviews that weren't accepted" };

const ackAll = (r: SyncRequest): SyncResponse => ({
  accepted: r.events.map((e) => e.id),
  rejected: [],
  cardStates: [],
  serverSeq: r.events.length,
});

beforeEach(() => {
  vi.resetAllMocks();
  mocked.getManifest.mockResolvedValue({ contentVersion: '', units: [] });
  mocked.sync.mockImplementation(async (r) => ackAll(r));
});
afterEach(cleanup);

async function seed(reasons: RejectReason[]) {
  const userId = crypto.randomUUID();
  const raw = new HanjiDb(`hanji-${userId}`);
  await raw.rejected.bulkPut(
    reasons.map((reason, i) => {
      const event = makeEvent(i + 1);
      return { id: event.id, event, reason, rejectedAt: '2026-03-08T12:05:00.000Z' };
    })
  );
  return { userId, raw };
}

function renderBanner(userId: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <StoreProvider userId={userId}>
        <SyncProvider>
          <RejectedBanner />
        </SyncProvider>
      </StoreProvider>
    </QueryClientProvider>
  );
}

async function clickRetry() {
  const retry = (await screen.findByRole('button', { name: 'Retry' })) as HTMLButtonElement;
  await waitFor(() => expect(retry.disabled).toBe(false)); // a start-up sync may still be running
  fireEvent.click(retry);
}

describe('RejectedBanner copy', () => {
  it('explains a wrong device clock', async () => {
    const { userId } = await seed(['future', 'future', 'future']);
    renderBanner(userId);
    expect(
      await screen.findByText(
        "Your device clock looks wrong, so 3 reviews weren't accepted. Check the date and time, then retry."
      )
    ).toBeTruthy();
  });

  it('says other refusals could not be applied', async () => {
    const { userId } = await seed(['unknown_card', 'invalid']);
    renderBanner(userId);
    expect(await screen.findByText("2 reviews couldn't be applied.")).toBeTruthy();
  });

  it('shows nothing when no review was refused', async () => {
    renderBanner(crypto.randomUUID());
    await waitFor(() => expect(mocked.sync).toHaveBeenCalled());
    expect(screen.queryByRole('region', REGION)).toBeNull();
  });

  it('survives a reload until the reviews are resolved', async () => {
    const { userId } = await seed(['future']);
    renderBanner(userId);
    await screen.findByRole('region', REGION);
    cleanup();

    renderBanner(userId); // a fresh page load, same database
    expect(await screen.findByRole('region', REGION)).toBeTruthy();
  });
});

describe('RejectedBanner actions', () => {
  it('Retry sends the refused reviews again and clears the banner once accepted', async () => {
    const { userId, raw } = await seed(['future', 'future']);
    const ids = (await raw.rejected.toArray()).map((row) => row.id).sort();
    renderBanner(userId);

    await clickRetry();

    await waitFor(() => expect(screen.queryByRole('region', REGION)).toBeNull());
    await waitFor(() =>
      expect(mocked.sync.mock.calls.flatMap(([r]) => r.events.map((e) => e.id)).sort()).toEqual(ids)
    );
  });

  it('disables Retry while a sync is running', async () => {
    mocked.sync.mockReturnValue(new Promise(() => {})); // the start-up sync never finishes
    const { userId } = await seed(['future']);
    renderBanner(userId);

    const retry = (await screen.findByRole('button', { name: 'Retry' })) as HTMLButtonElement;
    await waitFor(() => expect(retry.disabled).toBe(true));
    expect((screen.getByRole('button', { name: 'Export' }) as HTMLButtonElement).disabled).toBe(
      false
    );
  });

  it('Export downloads JSON that re-parses, with the reason attached', async () => {
    const { userId } = await seed(['future', 'invalid']);
    renderBanner(userId);

    fireEvent.click(await screen.findByRole('button', { name: 'Export' }));

    await waitFor(() => expect(downloadText).toHaveBeenCalledTimes(1));
    const [filename, text] = vi.mocked(downloadText).mock.calls[0]!;
    expect(filename).toBe('hanji-rejected-reviews.json');
    const items = JSON.parse(text) as { reason: string }[];
    expect(items.map((i) => i.reason).sort()).toEqual(['future', 'invalid']);
    for (const item of items) expect(reviewEventInSchema.safeParse(item).success).toBe(true);
  });

  it('Dismiss asks first, keeps the reviews on Keep, and deletes them on confirm', async () => {
    const { userId, raw } = await seed(['future', 'future']);
    renderBanner(userId);
    const dismiss = await screen.findByRole('button', { name: 'Dismiss' });

    fireEvent.click(dismiss);
    expect(
      screen.getByText(/Delete 2 reviews from this device\? .*can't be recovered/)
    ).toBeTruthy();
    const keep = screen.getByRole('button', { name: 'Keep' });
    expect(document.activeElement).toBe(keep);
    expect(await raw.rejected.count()).toBe(2); // nothing deleted yet

    fireEvent.click(keep);
    expect(screen.queryByText(/Delete 2 reviews/)).toBeNull();
    expect(document.activeElement).toBe(dismiss);
    expect(await raw.rejected.count()).toBe(2);

    fireEvent.click(dismiss);
    fireEvent.click(screen.getByRole('button', { name: 'Delete from this device' }));

    await waitFor(() => expect(screen.queryByRole('region', REGION)).toBeNull());
    expect(await raw.rejected.count()).toBe(0);
  });
});
