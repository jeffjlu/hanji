import type { ReviewEventIn } from '@hanji/schemas';
import { uuidv7 } from '@/lib/session/uuid7';

export const CARD_ID = '9c6be017-63a3-4354-8e3f-ce287f5f2392';

export function makeEvent(n: number, overrides: Partial<ReviewEventIn> = {}): ReviewEventIn {
  return {
    id: uuidv7(1_700_000_000_000 + n),
    cardId: CARD_ID,
    reviewedAt: '2026-03-08T12:00:00.000Z',
    tz: 'UTC',
    retention: 0.9,
    rating: 3,
    responseMs: 4000,
    correct: true,
    hintUsed: false,
    ...overrides,
  };
}
