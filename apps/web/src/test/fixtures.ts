import type { CardDto, UserCardState } from '@hanji/schemas';
import type { UnitContent } from '@/lib/api/client';

export const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;

export const uuid = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

/** A kanji card. Kanji cards are never gated, so they suit count tests. */
export function kanjiCard(n: number, freqRank = n): CardDto {
  return {
    id: uuid(1000 + n),
    kind: 'kanji',
    position: n,
    entry: null,
    kanji: {
      id: uuid(5000 + n),
      glyph: String.fromCodePoint(0x4e00 + n),
      onReadings: ['スイ'],
      kunReadings: [],
      gloss: [`kanji ${n}`],
      freqRank,
    },
  };
}

export const kanjiCards = (count: number, start = 1) =>
  Array.from({ length: count }, (_, i) => kanjiCard(start + i));

/** A reviewed card. By default: due a day ago, first seen ten days ago. */
export function userCardState(
  card: CardDto,
  now: Date,
  overrides: Partial<UserCardState> = {}
): UserCardState {
  return {
    cardId: card.id,
    state: 'Review',
    due: new Date(now.getTime() - DAY).toISOString(),
    stability: 5,
    difficulty: 5,
    reps: 3,
    lapses: 0,
    lastReview: new Date(now.getTime() - 5 * DAY).toISOString(),
    lastSeq: 1,
    correctReps: 3,
    firstReview: new Date(now.getTime() - 10 * DAY).toISOString(),
    scheduledDays: 4,
    learningStep: 0,
    ...overrides,
  };
}

/** Cards that are overdue by a different number of minutes each. */
export function overdueStates(cards: CardDto[], now: Date): UserCardState[] {
  return cards.map((card, i) =>
    userCardState(card, now, {
      due: new Date(now.getTime() - (i + 1) * MINUTE).toISOString(),
      lastSeq: i + 1,
    })
  );
}

/** Cards first reviewed half an hour ago and not due for a day: "introduced today". */
export function introducedTodayStates(cards: CardDto[], now: Date): UserCardState[] {
  return cards.map((card, i) =>
    userCardState(card, now, {
      state: 'Learning',
      due: new Date(now.getTime() + DAY).toISOString(),
      firstReview: new Date(now.getTime() - 30 * MINUTE).toISOString(),
      lastReview: new Date(now.getTime() - 30 * MINUTE).toISOString(),
      reps: 1,
      correctReps: 1,
      lastSeq: i + 1,
    })
  );
}

export function unitOf(n: number, cards: CardDto[]): UnitContent {
  return {
    unit: { id: uuid(9000 + n), slug: `unit-${n}`, title: `Unit ${n}`, position: n },
    cards,
  };
}

const KANA = 'あいうえおかきくけこ';

/**
 * A word with a recognition card and a production card. Glosses and readings
 * are all different, so every other word is a valid distractor.
 */
export function wordCards(n: number): { recognition: CardDto; production: CardDto } {
  const entry = {
    id: uuid(6000 + n),
    script: `語${n}`,
    reading: `${KANA[n]}${KANA[n]}`,
    gloss: [`word ${n}`],
    pos: 'noun',
    freqRank: n,
  };
  return {
    recognition: { id: uuid(2000 + n), kind: 'recognition', position: n, entry, kanji: null },
    production: { id: uuid(3000 + n), kind: 'production', position: n, entry, kanji: null },
  };
}
