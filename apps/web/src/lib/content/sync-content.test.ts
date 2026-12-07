import { describe, expect, it, vi } from 'vitest';
import type { UnitContent } from '@/lib/api/client';
import { HanjiDb } from '@/lib/store/db';
import { openStore } from '@/lib/store';
import { kanjiCards, unitOf, userCardState } from '@/test/fixtures';
import { makeEvent } from '@/test/events';
import { ContentChangedError, syncContent } from './sync-content';

const NOW = new Date('2026-03-08T12:00:00.000Z');

const manifestOf = (version: string, contents: UnitContent[]) => ({
  contentVersion: version,
  units: contents.map(({ unit, cards }) => ({ ...unit, cardCount: cards.length })),
});

function fakeApi(version: string, contents: UnitContent[]) {
  return {
    getManifest: vi.fn(async () => manifestOf(version, contents)),
    getUnit: vi.fn(async (id: string) => contents.find((c) => c.unit.id === id)!),
  };
}

// Deliberately listed out of order: the manifest must be sorted by position.
const v1 = () => [unitOf(2, kanjiCards(2, 10)), unitOf(1, kanjiCards(3))];

describe('syncContent', () => {
  it('downloads every unit on first run, in unit then card order', async () => {
    const store = await openStore(crypto.randomUUID());
    const contents = v1();

    expect(await syncContent(store, fakeApi('v1', contents))).toBe('updated');

    const saved = await store.readContent();
    expect(saved?.version).toBe('v1');
    expect(saved?.units.map((u) => u.position)).toEqual([1, 2]);
    expect(saved?.cards.map((c) => c.id)).toEqual(
      [...contents[1]!.cards, ...contents[0]!.cards].map((c) => c.id)
    );
    expect(saved?.cards.every((c) => !('unitId' in c))).toBe(true);
  });

  it('makes one request and writes nothing when the version is unchanged', async () => {
    const store = await openStore(crypto.randomUUID());
    const api = fakeApi('v1', v1());
    await syncContent(store, api);
    api.getManifest.mockClear();
    api.getUnit.mockClear();
    const replace = vi.spyOn(store, 'replaceContent');

    expect(await syncContent(store, api)).toBe('unchanged');

    expect(api.getManifest).toHaveBeenCalledTimes(1);
    expect(api.getUnit).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it('applies a changed version and leaves the learner data deep-equal', async () => {
    const userId = crypto.randomUUID();
    const store = await openStore(userId);
    const contents = v1();
    await syncContent(store, fakeApi('v1', contents));

    // Learner data, written through a second handle on the same database.
    const raw = new HanjiDb(`hanji-${userId}`);
    const card = contents[1]!.cards[0]!;
    await raw.userCards.put({ ...userCardState(card, NOW), dirty: 1 });
    await raw.outbox.add({
      id: makeEvent(1).id,
      status: 'ready',
      cardId: card.id,
      event: makeEvent(1),
      createdAt: NOW.toISOString(),
    });
    await raw.rejected.put({
      id: makeEvent(2).id,
      event: makeEvent(2),
      reason: 'future',
      rejectedAt: NOW.toISOString(),
    });
    await store.setMeta('sinceSeq', 9);
    const learnerData = async () => ({
      userCards: await raw.userCards.toArray(),
      outbox: await raw.outbox.toArray(),
      rejected: await raw.rejected.toArray(),
      sinceSeq: await store.getMeta('sinceSeq'),
    });
    const before = await learnerData();

    const v2 = structuredClone(contents);
    v2[1]!.cards[0]!.kanji!.gloss = ['changed'];
    expect(await syncContent(store, fakeApi('v2', v2))).toBe('updated');

    expect((await store.readContent())?.cards[0]?.kanji?.gloss).toEqual(['changed']);
    expect(await learnerData()).toEqual(before);
  });

  it('keeps the old copy and version when a later unit fails to download', async () => {
    const store = await openStore(crypto.randomUUID());
    const contents = v1();
    await syncContent(store, fakeApi('v1', contents));

    const v2 = structuredClone(contents);
    const api = fakeApi('v2', v2);
    api.getUnit.mockImplementation(async (id: string) => {
      if (id === v2[0]!.unit.id) throw new Error('offline');
      return v2.find((c) => c.unit.id === id)!;
    });

    await expect(syncContent(store, api)).rejects.toThrow('offline');
    expect((await store.readContent())?.version).toBe('v1');
    expect(await store.getMeta('contentVersion')).toBe('v1');
  });

  it('refuses a download that does not match the manifest counts', async () => {
    const store = await openStore(crypto.randomUUID());
    const contents = v1();
    await syncContent(store, fakeApi('v1', contents));

    const api = fakeApi('v2', contents);
    const manifest = manifestOf('v2', contents);
    api.getManifest.mockResolvedValue({
      ...manifest,
      units: manifest.units.map((u) => ({ ...u, cardCount: u.cardCount + 1 })),
    });

    await expect(syncContent(store, api)).rejects.toBeInstanceOf(ContentChangedError);
    expect((await store.readContent())?.version).toBe('v1');
  });

  it('stores an empty copy when the server has no content, then reports unchanged', async () => {
    const store = await openStore(crypto.randomUUID());
    const api = fakeApi('', []);
    expect(await syncContent(store, api)).toBe('updated');
    expect(await store.readContent()).toEqual({ version: '', units: [], cards: [] });
    expect(await syncContent(store, api)).toBe('unchanged');
  });
});

describe('replaceContent', () => {
  it('is all or nothing', async () => {
    const store = await openStore(crypto.randomUUID());
    await store.replaceContent({ version: 'v1', units: [unitOf(1, kanjiCards(2))] });

    // The unit with no id fails after `clear()` has already run inside the transaction.
    const broken = {
      ...unitOf(2, kanjiCards(1, 10)),
      unit: { ...unitOf(2, []).unit, id: undefined as never },
    };
    await expect(
      store.replaceContent({ version: 'v2', units: [unitOf(1, kanjiCards(3)), broken] })
    ).rejects.toThrow();

    const kept = await store.readContent();
    expect(kept?.version).toBe('v1');
    expect(kept?.cards).toHaveLength(2);
  });
});
