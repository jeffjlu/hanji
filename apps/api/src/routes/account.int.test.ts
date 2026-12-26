import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  findStoredEventsByUserId,
  findUserByEmail,
  findUserById,
  findUserCardStatesByUserId,
  insertReviewEvents,
} from '@hanji/db';
import {
  findSessionsByUserId,
  FIXTURE,
  id,
  id7,
  insertContentFixture,
  resetTables,
} from '@hanji/db/testing';
import { DELETE_ACCOUNT_CONFIRMATION, updateMeResponseSchema } from '@hanji/schemas';
import { createTestApp, type TestApp } from '../../test/app.js';
import { TestClient } from '../../test/test-client.js';

const ME_URL = '/api/v1/me';
const EXPORT_URL = '/api/v1/me/export.csv';
const SYNC_URL = '/api/v1/sync';
const DEVICE_ID = id(900);
const NOW = new Date('2026-03-01T12:00:00.000Z');
const PASSWORD = 'correct horse battery staple';

describe('account endpoints (/api/v1/me)', () => {
  let ctx: TestApp;
  let client: TestClient;
  let userId: string;

  beforeAll(async () => {
    ctx = await createTestApp({ now: () => NOW });
  });

  afterAll(async () => {
    await ctx.dispose();
  });

  beforeEach(async () => {
    await resetTables(ctx.sql);
    await insertContentFixture(ctx.db);

    client = new TestClient(ctx.app, ctx.config.WEB_ORIGIN);
    await client.registerAndLogin({
      email: 'learner@example.com',
      password: PASSWORD,
      inviteCode: ctx.config.REGISTRATION_CODE,
    });
    userId = (await findUserByEmail(ctx.db, 'learner@example.com'))!.id;
  });

  describe('PATCH /api/v1/me', () => {
    it('returns 401 when unauthenticated', async () => {
      const anonymous = new TestClient(ctx.app, ctx.config.WEB_ORIGIN);
      const res = await anonymous.request({
        method: 'PATCH',
        url: ME_URL,
        payload: { retention: 0.85 },
      });
      expect(res.statusCode).toBe(401);
    });

    it('persists validated settings and returns the updated user profile', async () => {
      const res = await client.request({
        method: 'PATCH',
        url: ME_URL,
        payload: { retention: 0.85, newPerDay: 15, timeZone: 'Asia/Tokyo' },
      });
      expect(res.statusCode).toBe(200);

      const body = updateMeResponseSchema.parse(res.json());
      expect(body).toEqual({
        id: userId,
        email: 'learner@example.com',
        settings: {
          retention: 0.85,
          newPerDay: 15,
          timeZone: 'Asia/Tokyo',
        },
      });

      const stored = await findUserById(ctx.db, userId);
      expect(stored?.retention).toBe(0.85);
      expect(stored?.newPerDay).toBe(15);
      expect(stored?.timeZone).toBe('Asia/Tokyo');
    });

    it('supports partial updates without overwriting omitted fields', async () => {
      await client.request({
        method: 'PATCH',
        url: ME_URL,
        payload: { retention: 0.82, newPerDay: 30, timeZone: 'America/New_York' },
      });

      const res = await client.request({
        method: 'PATCH',
        url: ME_URL,
        payload: { newPerDay: 10 },
      });
      expect(res.statusCode).toBe(200);

      const body = updateMeResponseSchema.parse(res.json());
      expect(body.settings).toEqual({
        retention: 0.82,
        newPerDay: 10,
        timeZone: 'America/New_York',
      });
    });

    it.each([
      { name: 'empty object', payload: {} },
      { name: 'retention below min', payload: { retention: 0.5 } },
      { name: 'retention above max', payload: { retention: 0.99 } },
      { name: 'negative newPerDay', payload: { newPerDay: -1 } },
      { name: 'fractional newPerDay', payload: { newPerDay: 12.5 } },
      { name: 'invalid timeZone', payload: { timeZone: 'Mars/Olympus' } },
    ])('rejects invalid payload ($name) with 400', async ({ payload }) => {
      const res = await client.request({
        method: 'PATCH',
        url: ME_URL,
        payload,
      });
      expect(res.statusCode).toBe(400);
      expect(res.headers['content-type']).toContain('application/problem+json');
    });
  });

  describe('DELETE /api/v1/me', () => {
    it('returns 401 when unauthenticated', async () => {
      const anonymous = new TestClient(ctx.app, ctx.config.WEB_ORIGIN);
      const res = await anonymous.request({
        method: 'DELETE',
        url: ME_URL,
        payload: { confirmation: DELETE_ACCOUNT_CONFIRMATION },
      });
      expect(res.statusCode).toBe(401);
    });

    it('rejects missing or wrong confirmation with 400 and preserves the user', async () => {
      const res = await client.request({
        method: 'DELETE',
        url: ME_URL,
        payload: { confirmation: 'delete' },
      });
      expect(res.statusCode).toBe(400);
      expect(await findUserById(ctx.db, userId)).toBeDefined();
    });

    it('deletes the user and every row across all user-scoped tables and invalidates the session', async () => {
      // Seed a second user to verify isolation.
      const otherClient = new TestClient(ctx.app, ctx.config.WEB_ORIGIN);
      await otherClient.registerAndLogin({
        email: 'other@example.com',
        password: PASSWORD,
        inviteCode: ctx.config.REGISTRATION_CODE,
      });
      const otherUserId = (await findUserByEmail(ctx.db, 'other@example.com'))!.id;

      // Sync review events for both users so review_event and user_card are populated.
      const event = {
        id: id7(1),
        cardId: FIXTURE.recognitionCardId,
        reviewedAt: '2026-03-01T11:00:00.000Z',
        tz: 'UTC',
        retention: 0.9,
        rating: 3,
        responseMs: 2500,
        correct: true,
        hintUsed: false,
      };
      const otherEvent = { ...event, id: id7(2) };

      expect(
        (
          await client.request({
            method: 'POST',
            url: SYNC_URL,
            payload: { deviceId: DEVICE_ID, sinceSeq: 0, events: [event] },
          })
        ).statusCode
      ).toBe(200);
      expect(
        (
          await otherClient.request({
            method: 'POST',
            url: SYNC_URL,
            payload: { deviceId: DEVICE_ID, sinceSeq: 0, events: [otherEvent] },
          })
        ).statusCode
      ).toBe(200);

      expect(await findStoredEventsByUserId(ctx.db, userId)).toHaveLength(1);
      expect(await findUserCardStatesByUserId(ctx.db, userId)).toHaveLength(1);
      expect(await findSessionsByUserId(ctx.db, userId)).toHaveLength(1);

      const deleteRes = await client.request({
        method: 'DELETE',
        url: ME_URL,
        payload: { confirmation: DELETE_ACCOUNT_CONFIRMATION },
      });
      expect(deleteRes.statusCode).toBe(204);

      const setCookie = deleteRes.headers['set-cookie'];
      const cookieHeader = Array.isArray(setCookie) ? setCookie.join('; ') : (setCookie ?? '');
      expect(cookieHeader.toLowerCase()).toContain('max-age=0');

      // Zero rows left for deleted user across all user-scoped tables.
      expect(await findUserById(ctx.db, userId)).toBeUndefined();
      expect(await findSessionsByUserId(ctx.db, userId)).toHaveLength(0);
      expect(await findStoredEventsByUserId(ctx.db, userId)).toHaveLength(0);
      expect(await findUserCardStatesByUserId(ctx.db, userId)).toHaveLength(0);

      // Session is invalidated.
      const meRes = await client.request({ method: 'GET', url: ME_URL });
      expect(meRes.statusCode).toBe(401);

      // Other user's data is untouched.
      expect(await findUserById(ctx.db, otherUserId)).toBeDefined();
      expect(await findSessionsByUserId(ctx.db, otherUserId)).toHaveLength(1);
      expect(await findStoredEventsByUserId(ctx.db, otherUserId)).toHaveLength(1);
      expect(await findUserCardStatesByUserId(ctx.db, otherUserId)).toHaveLength(1);
    });
  });

  describe('GET /api/v1/me/export.csv', () => {
    it('returns 401 when unauthenticated', async () => {
      const anonymous = new TestClient(ctx.app, ctx.config.WEB_ORIGIN);
      const res = await anonymous.request({ method: 'GET', url: EXPORT_URL });
      expect(res.statusCode).toBe(401);
    });

    it('streams RFC 4180 CSV with headers, review log, card states, and escaped formula characters', async () => {
      const syncRes = await client.request({
        method: 'POST',
        url: SYNC_URL,
        payload: {
          deviceId: DEVICE_ID,
          sinceSeq: 0,
          events: [
            {
              id: id7(10),
              cardId: FIXTURE.recognitionCardId,
              reviewedAt: '2026-03-01T11:00:00.000Z',
              tz: 'UTC',
              retention: 0.9,
              rating: 3,
              responseMs: 1800,
              correct: true,
              hintUsed: false,
            },
          ],
        },
      });
      expect(syncRes.statusCode).toBe(200);

      // Insert a row with a formula-like tz value directly to verify export escaping end to end.
      await insertReviewEvents(ctx.db, [
        {
          id: id7(11),
          userId,
          cardId: FIXTURE.recognitionCardId,
          deviceId: DEVICE_ID,
          reviewedAt: new Date('2026-03-01T11:05:00.000Z'),
          tz: '=CMD|calc!A0',
          retention: 0.9,
          rating: 3,
          responseMs: 1200,
          correct: true,
          hintUsed: false,
          userSeq: 2,
          localDay: '2026-03-01',
        },
      ]);

      const res = await client.request({ method: 'GET', url: EXPORT_URL });
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
      expect(res.headers['content-disposition']).toBe('attachment; filename="hanji-export.csv"');
      expect(res.headers['cache-control']).toBe('no-store');

      expect(res.body.endsWith('\r\n')).toBe(true);
      const lines = res.body.trimEnd().split('\r\n');
      expect(lines[0]).toContain('record_type,card_id,event_id');
      expect(lines).toHaveLength(4); // header + 2 review rows + 1 card_state row
      expect(lines[1]?.startsWith('review,')).toBe(true);
      expect(lines[2]).toContain("'=CMD|calc!A0");
      expect(lines[3]?.startsWith('card_state,')).toBe(true);
    });
  });
});
