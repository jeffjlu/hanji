import { eq, inArray } from 'drizzle-orm';
import { card, unit } from '../schema/content.js';
import { type Executor } from './executor.js';

export async function findExistingCardIds(executor: Executor, cardIds: string[]) {
  return cardIds.length
    ? await executor.select({ id: card.id }).from(card).where(inArray(card.id, cardIds))
    : [];
}

/**
 * Returns `{ cardId, kind, unitSlug }` for all cards, used by server-side progression.
 */
export async function listCardProgressionRefs(executor: Executor) {
  return executor
    .select({
      cardId: card.id,
      kind: card.kind,
      unitSlug: unit.slug,
    })
    .from(card)
    .innerJoin(unit, eq(card.unitId, unit.id));
}
