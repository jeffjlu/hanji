import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  applyReview,
  buildSchedulers,
  dedupeAndSort,
  mergeServerState,
  replayCard,
  sameCardState,
  type CardState,
} from '@hanji/core';
import { findStoredEventsByUserId, findUserByEmail, findUserById } from '@hanji/db';
import { FIXTURE, id, id7, insertContentFixture, resetTables } from '@hanji/db/testing';
import { type ReviewEventIn, type UserCardState } from '@hanji/schemas';
import { createTestApp, type TestApp } from './app.js';
import { TestClient } from './test-client.js';

const SYNC_URL = '/api/v1/sync';
const NOW = new Date('2026-03-01T12:00:00.000Z');
const CARD_IDS = [FIXTURE.recognitionCardId, FIXTURE.productionCardId] as const;
const RETENTIONS = [0.8, 0.9, 0.95, 0.97] as const;
const TIMEZONES = ['UTC', 'Asia/Tokyo', 'America/New_York', 'Pacific/Auckland'] as const;

const NUM_RUNS = Number(process.env['FC_NUM_RUNS'] ?? 25);
const SEED = process.env['FC_SEED'] ? Number(process.env['FC_SEED']) : Date.now();

const pgToIso = (value: string) =>
  new Date(value.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00')).toISOString();

function normalizeUserCardRow(row: Record<string, unknown>): CardState & { lastSeq: number } {
  return {
    cardId: row['card_id'] as string,
    state: row['state'] as CardState['state'],
    due: pgToIso(row['due'] as string),
    stability: row['stability'] as number,
    difficulty: row['difficulty'] as number,
    reps: row['reps'] as number,
    lapses: row['lapses'] as number,
    lastReview: pgToIso(row['last_review'] as string),
    lastSeq: row['last_seq'] as number,
    correctReps: row['correct_reps'] as number,
    firstReview: pgToIso(row['first_review'] as string),
    scheduledDays: row['scheduled_days'] as number,
    learningStep: row['learning_step'] as number,
  };
}

function eventSetArb(): fc.Arbitrary<ReviewEventIn[]> {
  return fc
    .array(
      fc.record({
        cardIdx: fc.integer({ min: 0, max: CARD_IDS.length - 1 }),
        // Spread events across 30 days ending before NOW
        offsetMs: fc.integer({ min: 0, max: 30 * 24 * 60 * 60_000 }),
        tz: fc.constantFrom(...TIMEZONES),
        retention: fc.constantFrom(...RETENTIONS),
        rating: fc.constantFrom(1, 2, 3, 4) as fc.Arbitrary<1 | 2 | 3 | 4>,
        responseMs: fc.integer({ min: 100, max: 30_000 }),
        hintUsed: fc.boolean(),
      }),
      { minLength: 1, maxLength: 18 }
    )
    .map((items) =>
      items.map((item, i) => ({
        id: id7(i + 1),
        cardId: CARD_IDS[item.cardIdx]!,
        reviewedAt: new Date(NOW.getTime() - item.offsetMs).toISOString(),
        tz: item.tz,
        retention: item.retention,
        rating: item.rating,
        responseMs: item.responseMs,
        correct: item.rating !== 1,
        hintUsed: item.hintUsed,
      }))
    );
}

function splitIntoBatches<T>(items: T[], cuts: number[]): T[][] {
  if (items.length === 0) return [];
  const sortedCuts = [...new Set(cuts.map((c) => Math.max(1, Math.min(items.length - 1, c))))].sort(
    (a, b) => a - b
  );
  const batches: T[][] = [];
  let start = 0;
  for (const cut of sortedCuts) {
    if (cut > start) {
      batches.push(items.slice(start, cut));
      start = cut;
    }
  }
  batches.push(items.slice(start));
  return batches;
}

class InMemoryDevice {
  sinceSeq = 0;
  cardStates = new Map<string, UserCardState & { dirty: boolean }>();
  pending: ReviewEventIn[] = [];

  constructor(readonly deviceId: string) {}

  async recordLocal(event: ReviewEventIn) {
    this.pending.push(event);
    const getScheduler = await buildSchedulers([event.retention]);
    const current = this.cardStates.get(event.cardId);
    const next = applyReview(current ?? null, event, getScheduler);
    this.cardStates.set(event.cardId, {
      ...next,
      lastSeq: current?.lastSeq ?? 0,
      dirty: true,
    });
  }

  applySyncResponse(ackIds: string[], incoming: UserCardState[], serverSeq: number) {
    const ackSet = new Set(ackIds);
    this.pending = this.pending.filter((e) => !ackSet.has(e.id));

    for (const serverCard of incoming) {
      const local = this.cardStates.get(serverCard.cardId);
      const hasPendingEvents = this.pending.some((e) => e.cardId === serverCard.cardId);
      const decision = mergeServerState(
        local ? { lastSeq: local.lastSeq, dirty: local.dirty } : undefined,
        { lastSeq: serverCard.lastSeq },
        hasPendingEvents
      );
      if (decision === 'take-server') {
        this.cardStates.set(serverCard.cardId, { ...serverCard, dirty: false });
      }
    }
    this.sinceSeq = serverSeq;
  }
}

describe('POST /api/v1/sync property tests', () => {
  let ctx: TestApp;
  let client: TestClient;
  let userId: string;

  beforeAll(async () => {
    console.info(`[sync.property] seed=${SEED} numRuns=${NUM_RUNS}`);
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
      email: 'prop@example.com',
      password: 'correct horse battery staple',
      inviteCode: ctx.config.REGISTRATION_CODE,
    });
    userId = (await findUserByEmail(ctx.db, 'prop@example.com'))!.id;
  });

  const sync = async (deviceId: string, events: ReviewEventIn[], sinceSeq = 0) => {
    const res = await client.request({
      method: 'POST',
      url: SYNC_URL,
      body: { deviceId, sinceSeq, events },
    });
    expect(res.statusCode).toBe(200);
    return res.json() as {
      accepted: string[];
      rejected: Array<{ id: string; reason: string }>;
      cardStates: UserCardState[];
      serverSeq: number;
    };
  };

  const getServerCards = async () => {
    const rows = await ctx.sql`SELECT * FROM user_card WHERE user_id = ${userId}`;
    return new Map(
      rows.map((r) => {
        const card = normalizeUserCardRow(r);
        return [card.cardId, card] as const;
      })
    );
  };

  const resetUserState = async () => {
    await ctx.sql`DELETE FROM review_event WHERE user_id = ${userId}`;
    await ctx.sql`DELETE FROM user_card WHERE user_id = ${userId}`;
    await ctx.sql`UPDATE app_user SET last_seq = 0 WHERE id = ${userId}`;
  };

  it('converges to replayCard with gapless user_seq under random order, batching, and resends', async () => {
    await fc.assert(
      fc.asyncProperty(
        eventSetArb(),
        fc.array(fc.integer({ min: 0, max: 18 }), { maxLength: 6 }),
        fc.array(fc.integer({ min: 0, max: 17 }), { maxLength: 4 }),
        async (events, cuts, resendIndices) => {
          await resetUserState();

          const shuffled = [...events].reverse();
          const withResends = [
            ...shuffled,
            ...resendIndices.map((idx) => events[idx % events.length]!),
          ];
          const batches = splitIntoBatches(withResends, cuts);

          for (const batch of batches) {
            await sync(id(801), batch, 0);
          }

          const stored = await findStoredEventsByUserId(ctx.db, userId);
          expect(stored).toHaveLength(events.length);
          expect(stored.map((e) => e.userSeq)).toEqual(
            Array.from({ length: events.length }, (_, i) => i + 1)
          );
          expect((await findUserById(ctx.db, userId))!.lastSeq).toBe(events.length);

          const serverCards = await getServerCards();
          const byCard = new Map<string, ReviewEventIn[]>();
          for (const e of events) {
            const list = byCard.get(e.cardId) ?? [];
            list.push(e);
            byCard.set(e.cardId, list);
          }

          expect(serverCards.size).toBe(byCard.size);
          for (const [cardId, cardEvents] of byCard) {
            const expected = (await replayCard(cardEvents))!;
            expect(sameCardState(serverCards.get(cardId)!, expected)).toBe(true);
          }
        }
      ),
      { numRuns: NUM_RUNS, seed: SEED }
    );
  }, 60_000);

  it('matches folding sorted events with applyReview on a single device', async () => {
    await fc.assert(
      fc.asyncProperty(eventSetArb(), async (events) => {
        await resetUserState();

        await sync(id(801), events, 0);
        const serverCards = await getServerCards();

        const getScheduler = await buildSchedulers(events.map((e) => e.retention));
        const local = new Map<string, CardState>();
        for (const event of dedupeAndSort(events)) {
          local.set(
            event.cardId,
            applyReview(local.get(event.cardId) ?? null, event, getScheduler)
          );
        }

        expect(serverCards.size).toBe(local.size);
        for (const [cardId, localState] of local) {
          expect(sameCardState(serverCards.get(cardId)!, localState)).toBe(true);
        }
      }),
      { numRuns: NUM_RUNS, seed: SEED }
    );
  }, 60_000);

  it('converges across two devices with independent sinceSeq cursors and mergeServerState', async () => {
    await fc.assert(
      fc.asyncProperty(
        eventSetArb(),
        fc.array(fc.boolean(), { minLength: 1, maxLength: 18 }),
        async (events, assignment) => {
          await resetUserState();

          const deviceA = new InMemoryDevice(id(801));
          const deviceB = new InMemoryDevice(id(802));

          const sortedEvents = dedupeAndSort(events);
          for (let i = 0; i < sortedEvents.length; i++) {
            const event = sortedEvents[i]!;
            const toA = assignment[i % assignment.length]!;
            if (toA) {
              await deviceA.recordLocal(event);
            } else {
              await deviceB.recordLocal(event);
            }
          }

          // Interleaved syncs using each device's own sinceSeq cursor
          const resA1 = await sync(deviceA.deviceId, deviceA.pending, deviceA.sinceSeq);
          deviceA.applySyncResponse(resA1.accepted, resA1.cardStates, resA1.serverSeq);

          const resB1 = await sync(deviceB.deviceId, deviceB.pending, deviceB.sinceSeq);
          deviceB.applySyncResponse(resB1.accepted, resB1.cardStates, resB1.serverSeq);

          // Final catch-up sync for both devices
          const resA2 = await sync(deviceA.deviceId, deviceA.pending, deviceA.sinceSeq);
          deviceA.applySyncResponse(resA2.accepted, resA2.cardStates, resA2.serverSeq);

          const resB2 = await sync(deviceB.deviceId, deviceB.pending, deviceB.sinceSeq);
          deviceB.applySyncResponse(resB2.accepted, resB2.cardStates, resB2.serverSeq);

          const serverCards = await getServerCards();
          expect(deviceA.cardStates.size).toBe(serverCards.size);
          expect(deviceB.cardStates.size).toBe(serverCards.size);

          for (const [cardId, serverCard] of serverCards) {
            expect(sameCardState(deviceA.cardStates.get(cardId)!, serverCard)).toBe(true);
            expect(sameCardState(deviceB.cardStates.get(cardId)!, serverCard)).toBe(true);
          }
        }
      ),
      { numRuns: NUM_RUNS, seed: SEED }
    );
  }, 60_000);
});
