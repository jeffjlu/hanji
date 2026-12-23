import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDatabase, resetTables } from '../src/testing/db.js';
import { createUser } from '../src/queries/users.js';
import { insertReviewEvents } from '../src/queries/review-events.js';
import { reviewEvent, userCard } from '../src/schema/index.js';
import { DEFAULT_SEED_FILE, loadSeed, readSeedFile } from '../src/seed/index.js';
import { verifyCards } from '../src/verify-cards.js';

describe('verifyCards', () => {
  let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
  let db: typeof testDatabase.db;
  let cardId: string;
  let userId: string;

  beforeAll(async () => {
    testDatabase = await createTestDatabase();
    db = testDatabase.db;
  });

  afterAll(async () => {
    await testDatabase.dispose();
  });

  beforeEach(async () => {
    await resetTables(testDatabase.sql);
    const seed = readSeedFile(DEFAULT_SEED_FILE);
    await loadSeed(db, seed);

    const cards = await db.query.card.findMany({ limit: 1 });
    cardId = cards[0]!.id;

    const created = await createUser(db, {
      email: 'verify@example.com',
      passwordHash: 'hash',
    });
    if (!created.success) throw new Error('failed to create test user');
    userId = created.user.id;

    await insertReviewEvents(db, [
      {
        id: '01900000-0000-7000-8000-000000000001',
        userId,
        cardId,
        deviceId: '01900000-0000-7000-8000-000000000002',
        reviewedAt: new Date('2026-10-01T12:00:00.000Z'),
        tz: 'America/Vancouver',
        retention: 0.9,
        rating: 3,
        responseMs: 1200,
        correct: true,
        hintUsed: false,
        userSeq: 1,
        localDay: '2026-10-01',
      },
    ]);
  });

  it('detects missing user_card, rebuilds cleanly, and is idempotent', async () => {
    const eventsBefore = await db.select().from(reviewEvent);

    const initial = await verifyCards(db);
    expect(initial.drifts).toHaveLength(1);
    expect(initial.drifts[0]!.kind).toBe('missing');

    const rebuilt = await verifyCards(db, { rebuild: true });
    expect(rebuilt.rebuilt).toBe(true);

    const clean = await verifyCards(db);
    expect(clean.drifts).toHaveLength(0);

    // Rebuild a second time and confirm review_event is untouched.
    await verifyCards(db, { rebuild: true });
    const afterSecond = await verifyCards(db);
    expect(afterSecond.drifts).toHaveLength(0);
    expect(await db.select().from(reviewEvent)).toEqual(eventsBefore);
  });

  it('detects a tampered user_card row', async () => {
    await verifyCards(db, { rebuild: true });

    await db.update(userCard).set({ reps: 999 }).where(eq(userCard.userId, userId));

    const check = await verifyCards(db);
    expect(check.drifts).toHaveLength(1);
    expect(check.drifts[0]).toMatchObject({
      kind: 'mismatch',
      userId,
      cardId,
      fields: ['reps'],
    });
  });
});
