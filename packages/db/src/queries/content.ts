import { asc, count, eq } from 'drizzle-orm';
import { card, entry, kanji, textDoc, unit } from '../schema/content.js';
import { type Executor } from './executor.js';

/** Units in position order, each with its card count. */
export async function listUnitsWithCardCounts(executor: Executor) {
  return executor
    .select({
      id: unit.id,
      slug: unit.slug,
      title: unit.title,
      position: unit.position,
      cardCount: count(card.id),
    })
    .from(unit)
    .leftJoin(card, eq(card.unitId, unit.id))
    .groupBy(unit.id)
    .orderBy(asc(unit.position));
}

export async function findUnitById(executor: Executor, unitId: string) {
  const [row] = await executor
    .select({ id: unit.id, slug: unit.slug, title: unit.title, position: unit.position })
    .from(unit)
    .where(eq(unit.id, unitId));
  return row ?? null;
}

/** A unit's cards in position order, each with its entry or kanji (the other is null). */
export async function listUnitCards(executor: Executor, unitId: string) {
  return executor
    .select({ card, entry, kanji })
    .from(card)
    .leftJoin(entry, eq(card.entryId, entry.id))
    .leftJoin(kanji, eq(card.kanjiId, kanji.id))
    .where(eq(card.unitId, unitId))
    .orderBy(asc(card.position));
}

/** All graded reader texts ordered by unitSlug then slug. */
export async function listTexts(executor: Executor) {
  return executor.select().from(textDoc).orderBy(asc(textDoc.unitSlug), asc(textDoc.slug));
}

/** A single graded reader text by id, or null if not found. */
export async function findTextById(executor: Executor, textId: string) {
  const [row] = await executor.select().from(textDoc).where(eq(textDoc.id, textId));
  return row ?? null;
}
