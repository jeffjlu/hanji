import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  contentVersionHash,
  DEFAULT_SEED_FILE,
  loadSeed,
  readSeedFile,
  seedToRows,
  type Seed,
  unit,
} from '@hanji/db';
import { id, resetTables } from '@hanji/db/testing';
import { createTestApp, type TestApp } from './app.js';
import { TestClient } from './test-client.js';
import { manifestSchema, unitContentSchema } from '@hanji/schemas';

const MANIFEST_URL = '/api/v1/content/manifest';

const TEST_EMAIL = 'a@example.com';
const TEST_PASSWORD = 'correct horse battery staple';

/** Mirrors the gloss edit helper in packages/db/test/seed.int.test.ts. */
const editGloss = (base: Seed, script: string, gloss: string[]): Seed => {
  const edited = structuredClone(base);
  edited.entries.find((e) => e.script === script)!.gloss = gloss;
  return edited;
};

const positions = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe('GET /api/v1/content/manifest and /api/v1/content/units/:id', () => {
  let ctx: TestApp;
  let client: TestClient;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.dispose();
  });

  beforeEach(async () => {
    await resetTables(ctx.sql);
    await loadSeed(ctx.db, readSeedFile(DEFAULT_SEED_FILE));

    client = new TestClient(ctx.app, ctx.config.WEB_ORIGIN);
    await client.registerAndLogin({
      email: TEST_EMAIL,
      password: TEST_PASSWORD,
      inviteCode: ctx.config.REGISTRATION_CODE,
    });
  });

  describe('signed out', () => {
    it('returns 401 for both routes', async () => {
      const anonymous = new TestClient(ctx.app, ctx.config.WEB_ORIGIN);
      const manifestRes = await anonymous.request({ method: 'GET', url: MANIFEST_URL });
      expect(manifestRes.statusCode).toBe(401);

      const unitRes = await anonymous.request({
        method: 'GET',
        url: `/api/v1/content/units/${id(1)}`,
      });
      expect(unitRes.statusCode).toBe(401);
    });

    it('returns 401 even when If-None-Match matches (auth runs before the 304 check)', async () => {
      const signedIn = await client.request({ method: 'GET', url: MANIFEST_URL });
      expect(signedIn.statusCode).toBe(200);
      const etag = signedIn.headers['etag']!;

      const anonymous = new TestClient(ctx.app, ctx.config.WEB_ORIGIN);
      const res = await anonymous.request({
        method: 'GET',
        url: MANIFEST_URL,
        headers: { 'if-none-match': etag },
      });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('manifest', () => {
    it('validates against manifestSchema, lists both units in position order, and pins the content version to the seed', async () => {
      const res = await client.request({ method: 'GET', url: MANIFEST_URL });
      expect(res.statusCode).toBe(200);

      const body = manifestSchema.parse(res.json());
      expect(body.contentVersion).toBe(contentVersionHash(readSeedFile(DEFAULT_SEED_FILE)));

      expect(body.units.map((u) => u.slug)).toEqual([
        'hiragana-basics',
        'food-and-drink',
        'food-kanji',
      ]);
      expect(body.units.map((u) => u.position)).toEqual([0, 1, 2]);
      expect(body.units.map((u) => u.cardCount)).toEqual([46, 24, 6]);
    });
  });

  describe('unit', () => {
    it('validates against unitContentSchema and returns every card in position order with the right entry/kanji', async () => {
      const rows = seedToRows(readSeedFile(DEFAULT_SEED_FILE));

      const foodAndDrinkRow = rows.units.find((u) => u.slug === 'food-and-drink')!;
      const res = await client.request({
        method: 'GET',
        url: `/api/v1/content/units/${foodAndDrinkRow.id}`,
      });
      expect(res.statusCode).toBe(200);

      const body = unitContentSchema.parse(res.json());
      expect(body.unit.id).toBe(foodAndDrinkRow.id);
      expect(body.unit.slug).toBe('food-and-drink');
      expect(body.unit.position).toBe(1);

      const expectedCards = rows.cards.filter((c) => c.unitId === body.unit.id);
      expect(body.cards.map((c) => c.position)).toEqual(positions(24));
      expect(body.cards.map((c) => c.id).sort()).toEqual(expectedCards.map((c) => c.id).sort());
      for (const card of body.cards) {
        const expected = expectedCards.find((c) => c.id === card.id)!;
        expect(card.kind).toBe(expected.kind);
        expect(card.position).toBe(expected.position);
        expect(card.entry?.id ?? null).toBe(expected.entryId);
        expect(card.kanji?.id ?? null).toBe(expected.kanjiId);
        expect((card.entry === null) !== (card.kanji === null)).toBe(true);
      }

      const foodKanjiRow = rows.units.find((u) => u.slug === 'food-kanji')!;
      const res2 = await client.request({
        method: 'GET',
        url: `/api/v1/content/units/${foodKanjiRow.id}`,
      });
      expect(res2.statusCode).toBe(200);

      const body2 = unitContentSchema.parse(res2.json());
      const expectedKanjiCards = rows.cards.filter((c) => c.unitId === body2.unit.id);
      expect(body2.cards).toHaveLength(6);
      expect(body2.cards.map((c) => c.position)).toEqual(positions(6));
      expect(body2.cards.map((c) => c.id).sort()).toEqual(
        expectedKanjiCards.map((c) => c.id).sort()
      );
      for (const card of body2.cards) {
        const expected = expectedKanjiCards.find((c) => c.id === card.id)!;
        expect(card.kanji?.id).toBe(expected.kanjiId);
        expect(card.entry).toBeNull();
      }
    });

    it('returns 304 for a matching If-None-Match', async () => {
      const rows = seedToRows(readSeedFile(DEFAULT_SEED_FILE));
      const unitRow = rows.units.find((u) => u.slug === 'food-and-drink')!;

      const first = await client.request({
        method: 'GET',
        url: `/api/v1/content/units/${unitRow.id}`,
      });
      expect(first.statusCode).toBe(200);
      const etag = first.headers['etag']!;

      const res = await client.request({
        method: 'GET',
        url: `/api/v1/content/units/${unitRow.id}`,
        headers: { 'if-none-match': etag },
      });
      expect(res.statusCode).toBe(304);
      expect(res.body).toBe('');
      expect(res.headers['etag']).toBe(etag);
      expect(res.headers['cache-control']).toBe('private, no-cache');
    });

    it('returns 200 with a new ETag after the seed is reloaded with a change', async () => {
      const rows = seedToRows(readSeedFile(DEFAULT_SEED_FILE));
      const unitRow = rows.units.find((u) => u.slug === 'food-and-drink')!;

      const first = await client.request({
        method: 'GET',
        url: `/api/v1/content/units/${unitRow.id}`,
      });
      const oldEtag = first.headers['etag']!;

      const edited = editGloss(readSeedFile(DEFAULT_SEED_FILE), '水', ['water', 'cold water']);
      await loadSeed(ctx.db, edited);

      const res = await client.request({
        method: 'GET',
        url: `/api/v1/content/units/${unitRow.id}`,
        headers: { 'if-none-match': oldEtag },
      });
      expect(res.statusCode).toBe(200);
      expect(res.headers['etag']).toBe(`"${contentVersionHash(edited)}"`);
      expect(res.headers['etag']).not.toBe(oldEtag);
    });

    it('returns 200 with cards: [] for a unit with no cards', async () => {
      await ctx.db.insert(unit).values({
        id: id(900),
        slug: 'empty',
        title: 'Empty',
        position: 99,
      });

      const manifestRes = await client.request({ method: 'GET', url: MANIFEST_URL });
      const emptyUnit = (manifestRes.json().units as { slug: string; cardCount: number }[]).find(
        (u) => u.slug === 'empty'
      );
      expect(emptyUnit?.cardCount).toBe(0);

      const res = await client.request({
        method: 'GET',
        url: `/api/v1/content/units/${id(900)}`,
      });
      expect(res.statusCode).toBe(200);
      const body = unitContentSchema.parse(res.json());
      expect(body.unit.id).toBe(id(900));
      expect(body.cards).toEqual([]);
    });
  });

  describe('headers', () => {
    it('sets etag and cache-control on both routes', async () => {
      const manifestRes = await client.request({ method: 'GET', url: MANIFEST_URL });
      const expectedEtag = `"${contentVersionHash(readSeedFile(DEFAULT_SEED_FILE))}"`;
      expect(manifestRes.headers['etag']).toBe(expectedEtag);
      expect(manifestRes.headers['cache-control']).toBe('private, no-cache');

      const body = manifestSchema.parse(manifestRes.json());
      const unitRes = await client.request({
        method: 'GET',
        url: `/api/v1/content/units/${body.units[0]!.id}`,
      });
      expect(unitRes.headers['etag']).toBe(expectedEtag);
      expect(unitRes.headers['cache-control']).toBe('private, no-cache');
    });
  });

  describe('304', () => {
    it('returns 304 with an empty body and repeats ETag/cache-control headers', async () => {
      const manifestRes = await client.request({ method: 'GET', url: MANIFEST_URL });
      const etag = manifestRes.headers['etag']!;

      const exact = await client.request({
        method: 'GET',
        url: MANIFEST_URL,
        headers: { 'if-none-match': etag },
      });
      expect(exact.statusCode).toBe(304);
      expect(exact.body).toBe('');
      expect(exact.headers['etag']).toBe(etag);
      expect(exact.headers['cache-control']).toBe('private, no-cache');

      const weak = await client.request({
        method: 'GET',
        url: MANIFEST_URL,
        headers: { 'if-none-match': `W/${etag}` },
      });
      expect(weak.statusCode).toBe(304);

      const list = await client.request({
        method: 'GET',
        url: MANIFEST_URL,
        headers: { 'if-none-match': `"x", ${etag}` },
      });
      expect(list.statusCode).toBe(304);
    });
  });

  describe('stale ETag', () => {
    it('returns 200 with a new ETag after the seed is reloaded with a change', async () => {
      const first = await client.request({ method: 'GET', url: MANIFEST_URL });
      const oldEtag = first.headers['etag']!;

      const edited = editGloss(readSeedFile(DEFAULT_SEED_FILE), '水', ['water', 'cold water']);
      await loadSeed(ctx.db, edited);

      const res = await client.request({
        method: 'GET',
        url: MANIFEST_URL,
        headers: { 'if-none-match': oldEtag },
      });
      expect(res.statusCode).toBe(200);
      expect(res.headers['etag']).toBe(`"${contentVersionHash(edited)}"`);
      expect(res.headers['etag']).not.toBe(oldEtag);
      const body = manifestSchema.parse(res.json());
      expect(body.contentVersion).toBe(contentVersionHash(edited));
    });
  });

  describe('bad id', () => {
    it('returns problem+json 400 for a non-UUID id with a field error', async () => {
      const res = await client.request({
        method: 'GET',
        url: '/api/v1/content/units/not-a-uuid',
      });
      expect(res.statusCode).toBe(400);
      expect(res.headers['content-type']).toContain('application/problem+json');
      expect(res.json().errors[0].field).toBe('id');
    });
  });

  describe('unknown id', () => {
    it('returns problem+json 404 for a valid UUID that is not a unit', async () => {
      const res = await client.request({
        method: 'GET',
        url: `/api/v1/content/units/${id(999)}`,
      });
      expect(res.statusCode).toBe(404);
      expect(res.headers['content-type']).toContain('application/problem+json');
    });
  });

  describe('with no content loaded', () => {
    beforeEach(async () => {
      await resetTables(ctx.sql);
      client = new TestClient(ctx.app, ctx.config.WEB_ORIGIN);
      await client.registerAndLogin({
        email: TEST_EMAIL,
        password: TEST_PASSWORD,
        inviteCode: ctx.config.REGISTRATION_CODE,
      });
    });

    it('returns an empty manifest with no etag', async () => {
      const res = await client.request({ method: 'GET', url: MANIFEST_URL });
      expect(res.statusCode).toBe(200);
      const body = manifestSchema.parse(res.json());
      expect(body.contentVersion).toBe('');
      expect(body.units).toEqual([]);
      expect(res.headers['etag']).toBeUndefined();
    });
  });
});
