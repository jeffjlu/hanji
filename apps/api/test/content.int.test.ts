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
import { manifestSchema, textDocDtoSchema, unitContentSchema } from '@hanji/schemas';
import { z } from 'zod';

const MANIFEST_URL = '/api/v1/content/manifest';
const TEXTS_URL = '/api/v1/content/texts';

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
    it('validates against manifestSchema, lists all units in position order, and pins the content version to the seed', async () => {
      const res = await client.request({ method: 'GET', url: MANIFEST_URL });
      expect(res.statusCode).toBe(200);

      const body = manifestSchema.parse(res.json());
      const seed = readSeedFile(DEFAULT_SEED_FILE);
      const rows = seedToRows(seed);
      expect(body.contentVersion).toBe(contentVersionHash(seed));

      const expectedUnits = [...rows.units].sort((a, b) => a.position - b.position);
      expect(body.units.map((u) => u.slug)).toEqual(expectedUnits.map((u) => u.slug));
      expect(body.units.map((u) => u.position)).toEqual(expectedUnits.map((u) => u.position));
      expect(body.units.map((u) => u.cardCount)).toEqual(
        expectedUnits.map((u) => rows.cards.filter((c) => c.unitId === u.id).length)
      );
    });
  });

  describe('unit', () => {
    it('validates against unitContentSchema and returns every card in position order with the right entry/kanji', async () => {
      const rows = seedToRows(readSeedFile(DEFAULT_SEED_FILE));

      const unitRow = rows.units.find((u) => u.slug === 'food-and-ordering')!;
      const res = await client.request({
        method: 'GET',
        url: `/api/v1/content/units/${unitRow.id}`,
      });
      expect(res.statusCode).toBe(200);

      const body = unitContentSchema.parse(res.json());
      expect(body.unit.id).toBe(unitRow.id);
      expect(body.unit.slug).toBe(unitRow.slug);
      expect(body.unit.position).toBe(unitRow.position);

      const expectedCards = rows.cards.filter((c) => c.unitId === body.unit.id);
      expect(body.cards.map((c) => c.position)).toEqual(positions(expectedCards.length));
      expect(body.cards.map((c) => c.id).sort()).toEqual(expectedCards.map((c) => c.id).sort());
      for (const card of body.cards) {
        const expected = expectedCards.find((c) => c.id === card.id)!;
        expect(card.kind).toBe(expected.kind);
        expect(card.position).toBe(expected.position);
        expect(card.entry?.id ?? null).toBe(expected.entryId);
        expect(card.kanji?.id ?? null).toBe(expected.kanjiId);
        expect((card.entry === null) !== (card.kanji === null)).toBe(true);
      }
    });

    it('returns 304 for a matching If-None-Match', async () => {
      const rows = seedToRows(readSeedFile(DEFAULT_SEED_FILE));
      const unitRow = rows.units.find((u) => u.slug === 'food-and-ordering')!;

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
      const unitRow = rows.units.find((u) => u.slug === 'food-and-ordering')!;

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

describe('GET /api/v1/content/texts and /api/v1/content/texts/:id', () => {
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
      const listRes = await anonymous.request({ method: 'GET', url: TEXTS_URL });
      expect(listRes.statusCode).toBe(401);

      const oneRes = await anonymous.request({
        method: 'GET',
        url: `${TEXTS_URL}/${id(1)}`,
      });
      expect(oneRes.statusCode).toBe(401);
    });

    it('returns 401 even when If-None-Match matches (auth runs before the 304 check)', async () => {
      const signedIn = await client.request({ method: 'GET', url: TEXTS_URL });
      expect(signedIn.statusCode).toBe(200);
      const etag = signedIn.headers['etag']!;

      const anonymous = new TestClient(ctx.app, ctx.config.WEB_ORIGIN);
      const res = await anonymous.request({
        method: 'GET',
        url: TEXTS_URL,
        headers: { 'if-none-match': etag },
      });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('texts list', () => {
    it('validates against z.array(textDocDtoSchema) and returns all seeded texts ordered by unitSlug then slug', async () => {
      const res = await client.request({ method: 'GET', url: TEXTS_URL });
      expect(res.statusCode).toBe(200);

      const body = z.array(textDocDtoSchema).parse(res.json());
      const rows = seedToRows(readSeedFile(DEFAULT_SEED_FILE));
      const expected = [...rows.texts].sort((a, b) =>
        a.unitSlug === b.unitSlug
          ? a.slug.localeCompare(b.slug)
          : a.unitSlug.localeCompare(b.unitSlug)
      );
      expect(body.map((t) => t.id)).toEqual(expected.map((t) => t.id));
      expect(body.map((t) => t.slug)).toEqual(expected.map((t) => t.slug));
    });
  });

  describe('single text', () => {
    it('validates against textDocDtoSchema and returns the matching text', async () => {
      const rows = seedToRows(readSeedFile(DEFAULT_SEED_FILE));
      const textRow = rows.texts[0]!;

      const res = await client.request({
        method: 'GET',
        url: `${TEXTS_URL}/${textRow.id}`,
      });
      expect(res.statusCode).toBe(200);

      const body = textDocDtoSchema.parse(res.json());
      expect(body.id).toBe(textRow.id);
      expect(body.slug).toBe(textRow.slug);
      expect(body.unitSlug).toBe(textRow.unitSlug);
    });

    it('returns 304 for a matching If-None-Match', async () => {
      const rows = seedToRows(readSeedFile(DEFAULT_SEED_FILE));
      const textRow = rows.texts[0]!;

      const first = await client.request({
        method: 'GET',
        url: `${TEXTS_URL}/${textRow.id}`,
      });
      expect(first.statusCode).toBe(200);
      const etag = first.headers['etag']!;

      const res = await client.request({
        method: 'GET',
        url: `${TEXTS_URL}/${textRow.id}`,
        headers: { 'if-none-match': etag },
      });
      expect(res.statusCode).toBe(304);
      expect(res.body).toBe('');
      expect(res.headers['etag']).toBe(etag);
      expect(res.headers['cache-control']).toBe('private, no-cache');
    });

    it('returns 200 with a new ETag after the seed is reloaded with a change', async () => {
      const rows = seedToRows(readSeedFile(DEFAULT_SEED_FILE));
      const textRow = rows.texts[0]!;

      const first = await client.request({
        method: 'GET',
        url: `${TEXTS_URL}/${textRow.id}`,
      });
      const oldEtag = first.headers['etag']!;

      const edited = editGloss(readSeedFile(DEFAULT_SEED_FILE), '水', ['water', 'cold water']);
      await loadSeed(ctx.db, edited);

      const res = await client.request({
        method: 'GET',
        url: `${TEXTS_URL}/${textRow.id}`,
        headers: { 'if-none-match': oldEtag },
      });
      expect(res.statusCode).toBe(200);
      expect(res.headers['etag']).toBe(`"${contentVersionHash(edited)}"`);
      expect(res.headers['etag']).not.toBe(oldEtag);
    });
  });

  describe('headers', () => {
    it('sets etag and cache-control on both routes', async () => {
      const listRes = await client.request({ method: 'GET', url: TEXTS_URL });
      const expectedEtag = `"${contentVersionHash(readSeedFile(DEFAULT_SEED_FILE))}"`;
      expect(listRes.headers['etag']).toBe(expectedEtag);
      expect(listRes.headers['cache-control']).toBe('private, no-cache');

      const body = z.array(textDocDtoSchema).parse(listRes.json());
      const oneRes = await client.request({
        method: 'GET',
        url: `${TEXTS_URL}/${body[0]!.id}`,
      });
      expect(oneRes.headers['etag']).toBe(expectedEtag);
      expect(oneRes.headers['cache-control']).toBe('private, no-cache');
    });
  });

  describe('bad id', () => {
    it('returns problem+json 400 for a non-UUID id with a field error', async () => {
      const res = await client.request({
        method: 'GET',
        url: `${TEXTS_URL}/not-a-uuid`,
      });
      expect(res.statusCode).toBe(400);
      expect(res.headers['content-type']).toContain('application/problem+json');
      expect(res.json().errors[0].field).toBe('id');
    });
  });

  describe('unknown id', () => {
    it('returns problem+json 404 for a valid UUID that is not a text', async () => {
      const res = await client.request({
        method: 'GET',
        url: `${TEXTS_URL}/${id(999)}`,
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

    it('returns an empty array with no etag', async () => {
      const res = await client.request({ method: 'GET', url: TEXTS_URL });
      expect(res.statusCode).toBe(200);
      expect(z.array(textDocDtoSchema).parse(res.json())).toEqual([]);
      expect(res.headers['etag']).toBeUndefined();
    });
  });
});
