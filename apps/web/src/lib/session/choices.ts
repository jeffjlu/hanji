import {
  createRng,
  pickMeaningChoices,
  pickReadingChoices,
  type MeaningItem,
  type ReadingItem,
} from '@hanji/core';
import type { CardDto } from '@hanji/schemas';

export type ChoiceOption = { id: string; label: string };
export type ChoiceSet = { options: ChoiceOption[]; correctId: string };

/** Every word and kanji in the loaded content: the pool distractors are drawn from. */
export type ChoicePools = { words: ReadingItem[]; kanji: MeaningItem[] };

export function buildChoicePools(cards: readonly CardDto[]): ChoicePools {
  const words = new Map<string, ReadingItem>();
  const kanji = new Map<string, MeaningItem>();
  for (const card of cards) {
    const { entry, kanji: k } = card;
    if (entry) {
      words.set(entry.id, {
        id: entry.id,
        gloss: entry.gloss,
        freqRank: entry.freqRank,
        pos: entry.pos,
        reading: entry.reading,
        script: entry.script,
      });
    }
    if (k) kanji.set(k.id, { id: k.id, gloss: k.gloss, freqRank: k.freqRank });
  }
  return { words: [...words.values()], kanji: [...kanji.values()] };
}

export const glossLabel = (gloss: readonly string[]) => gloss.join(', ');

/**
 * The shuffled options for a card, or null when the card is answered by typing.
 *
 * Recognition and kanji cards offer meanings. Production cards offer readings
 * when `pickReadings` is true (touch devices). The same seed always gives the
 * same options, so a re-render never reshuffles a card on screen.
 */
export function choicesFor(
  card: CardDto,
  pools: ChoicePools,
  seed: number,
  pickReadings: boolean
): ChoiceSet | null {
  const rng = createRng(seed);

  if (card.kind === 'production') {
    if (!pickReadings || !card.entry) return null;
    const { entry } = card;
    const target = pools.words.find((w) => w.id === entry.id) ?? {
      id: entry.id,
      gloss: entry.gloss,
      freqRank: entry.freqRank,
      pos: entry.pos,
      reading: entry.reading,
      script: entry.script,
    };
    const picked = pickReadingChoices(target, pools.words, rng);
    return {
      correctId: target.id,
      options: picked.map((item) => ({ id: item.id, label: item.reading })),
    };
  }

  if (card.entry) {
    const { entry } = card;
    const target = pools.words.find((w) => w.id === entry.id) ?? {
      id: entry.id,
      gloss: entry.gloss,
      freqRank: entry.freqRank,
      pos: entry.pos,
      reading: entry.reading,
      script: entry.script,
    };
    const picked = pickMeaningChoices<MeaningItem>(target, pools.words, rng);
    return {
      correctId: target.id,
      options: picked.map((item) => ({ id: item.id, label: glossLabel(item.gloss) })),
    };
  }

  if (card.kanji) {
    const { kanji } = card;
    const target = pools.kanji.find((k) => k.id === kanji.id) ?? {
      id: kanji.id,
      gloss: kanji.gloss,
      freqRank: kanji.freqRank,
    };
    const picked = pickMeaningChoices(target, pools.kanji, rng);
    return {
      correctId: target.id,
      options: picked.map((item) => ({ id: item.id, label: glossLabel(item.gloss) })),
    };
  }

  return null;
}

/** The two wrong options a hint takes away (the first two, in display order). */
export function hintEliminated(choices: ChoiceSet): ReadonlySet<string> {
  return new Set(
    choices.options
      .filter((option) => option.id !== choices.correctId)
      .slice(0, 2)
      .map((option) => option.id)
  );
}
