import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { replayCard } from '@hanji/core';
import { createDb, card as cardTable, appUser } from '@hanji/db';
import { type ReviewEventIn } from '@hanji/schemas';
import { eq } from 'drizzle-orm';
import { syncForUser } from '../../apps/api/src/sync/sync-for-user.js';

const TOTAL_CARDS = 2_000;
const TOTAL_EVENTS = 100_000;
const SYNC_BATCH_SIZE = 500;
const SEED = 0x48414e4a; // "HANJ"
const BASE_MS = Date.parse('2025-01-01T00:00:00.000Z');
const RETENTIONS = [0.85, 0.9, 0.95] as const;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function deterministicUuid7(n: number): string {
  const hex = n.toString(16).padStart(12, '0');
  return `018f0000-0000-7000-8000-${hex}`;
}

function generateEvents(cardIds: string[]): { events: ReviewEventIn[]; checksum: string } {
  const rand = mulberry32(SEED);
  const events: ReviewEventIn[] = [];
  const hash = createHash('sha256');

  for (let i = 0; i < TOTAL_EVENTS; i++) {
    const cardId = cardIds[i % cardIds.length]!;
    const rating = (1 + Math.floor(rand() * 4)) as 1 | 2 | 3 | 4;
    const retention = RETENTIONS[Math.floor(rand() * RETENTIONS.length)]!;
    const reviewedAt = new Date(BASE_MS + i * 60_000).toISOString();
    const event: ReviewEventIn = {
      id: deterministicUuid7(i + 1),
      cardId,
      reviewedAt,
      tz: 'UTC',
      retention,
      rating,
      responseMs: 500 + Math.floor(rand() * 4500),
      correct: rating !== 1,
      hintUsed: false,
    };
    events.push(event);
    hash.update(`${event.id}:${event.cardId}:${event.rating}:${event.retention}\n`);
  }

  return { events, checksum: hash.digest('hex').slice(0, 16) };
}

async function main() {
  const databaseUrl = process.env['DATABASE_URL'];
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to run the replay benchmark');
  }

  const fakeCardIds = Array.from({ length: TOTAL_CARDS }, (_, i) =>
    deterministicUuid7(900_000 + i)
  );
  const { events, checksum } = generateEvents(fakeCardIds);

  const byCard = new Map<string, ReviewEventIn[]>();
  for (const e of events) {
    const list = byCard.get(e.cardId) ?? [];
    list.push(e);
    byCard.set(e.cardId, list);
  }

  // 1. Measure full in-memory replay (100k events / 2k cards)
  const perCardMs: number[] = [];
  const fullStart = performance.now();
  for (const cardEvents of byCard.values()) {
    const t0 = performance.now();
    await replayCard(cardEvents);
    perCardMs.push(performance.now() - t0);
  }
  const fullMs = performance.now() - fullStart;
  perCardMs.sort((a, b) => a - b);
  const avgCardMs = perCardMs.reduce((a, b) => a + b, 0) / perCardMs.length;
  const p95CardMs = perCardMs[Math.floor(perCardMs.length * 0.95)]!;

  console.log(`=== Hanji Replay Benchmark ===`);
  console.log(`Seed: ${SEED} | Checksum: ${checksum}`);
  console.log(
    `Dataset: ${TOTAL_EVENTS.toLocaleString()} events across ${TOTAL_CARDS.toLocaleString()} cards`
  );
  console.log(`Full replay: ${fullMs.toFixed(1)} ms`);
  console.log(`Per-card replay: avg ${avgCardMs.toFixed(3)} ms | p95 ${p95CardMs.toFixed(3)} ms`);

  // 2. Measure a 500-event syncForUser call against local Postgres
  const { db, sql } = createDb(databaseUrl);
  try {
    const existingCards = await db.select({ id: cardTable.id }).from(cardTable);
    if (existingCards.length === 0) {
      console.log('Skipping syncForUser DB benchmark (no cards seeded in database).');
      return;
    }

    const email = 'bench-replay@example.com';
    await db
      .insert(appUser)
      .values({ email, passwordHash: 'bench-not-a-real-hash' })
      .onConflictDoNothing({ target: appUser.email });
    const [user] = await db.select().from(appUser).where(eq(appUser.email, email));
    if (!user) throw new Error('Failed to create benchmark user');

    const now = new Date('2026-03-01T12:00:00.000Z');
    const batch: ReviewEventIn[] = Array.from({ length: SYNC_BATCH_SIZE }, (_, i) => ({
      id: deterministicUuid7(500_000 + i),
      cardId: existingCards[i % existingCards.length]!.id,
      reviewedAt: new Date(now.getTime() - (SYNC_BATCH_SIZE - i) * 60_000).toISOString(),
      tz: 'UTC',
      retention: 0.9,
      rating: ((i % 4) + 1) as 1 | 2 | 3 | 4,
      responseMs: 1200,
      correct: i % 4 !== 0,
      hintUsed: false,
    }));

    const syncStart = performance.now();
    await db.transaction((tx) =>
      syncForUser(tx, now, {
        userId: user.id,
        deviceId: deterministicUuid7(800_000),
        sinceSeq: 0,
        events: batch.map((event) => ({ event, at: new Date(event.reviewedAt) })),
      })
    );
    const syncMs = performance.now() - syncStart;
    console.log(`syncForUser (500 events, Postgres): ${syncMs.toFixed(1)} ms`);

    // Clean up benchmark user (cascades to review_event & user_card)
    await db.delete(appUser).where(eq(appUser.id, user.id));
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
