import { describe, expect, it } from 'vitest';
import {
  createRng,
  type MeaningItem,
  NUM_DISTRACTORS,
  pickMeaningChoices,
  pickReadingChoices,
  type ReadingItem,
} from '@hanji/core';
import { DEFAULT_SEED_FILE, readSeedFile } from './load.js';
import { seedToRows } from './rows.js';

const seed = readSeedFile(DEFAULT_SEED_FILE);
const rows = seedToRows(seed);

const EXPECTED_SCENARIOS = [
  'basics-and-greetings',
  'directions',
  'food-and-ordering',
  'health-and-emergencies',
  'lodging',
  'numbers-prices-time',
  'shopping-and-money',
  'transit',
];

describe('curated seed', () => {
  it('has hiragana-basics plus 8 scenario units with 40 entries each, 200 kanji, and 1282 cards', () => {
    expect(seed.units.map((u) => u.slug)).toEqual(['hiragana-basics', ...EXPECTED_SCENARIOS]);
    expect(seed.entries).toHaveLength(404);
    expect(seed.kanji).toHaveLength(200);
    expect(seed.cards).toHaveLength(1282);
    expect(seed.entries.filter((e) => e.unit === 'hiragana-basics')).toHaveLength(84);
    for (const slug of EXPECTED_SCENARIOS) {
      expect(seed.entries.filter((e) => e.unit === slug)).toHaveLength(40);
    }
    for (const e of seed.entries) {
      const kinds = seed.cards
        .filter((c) => c.entry === `${e.script}|${e.reading}`)
        .map((c) => c.kind);
      const hasAudio =
        Boolean(e.audioUrl) || Boolean(e.audioUrls && Object.values(e.audioUrls).some(Boolean));
      const baseKinds =
        e.unit === 'hiragana-basics' || e.pos === 'kana'
          ? ['recognition']
          : ['production', 'recognition'];
      const expectsListening = hasAudio && e.pos !== 'kana';
      const expectedKinds = (expectsListening ? [...baseKinds, 'listening'] : baseKinds).sort();
      expect(kinds.sort()).toEqual(expectedKinds);
    }
    expect(seed.cards.filter((c) => c.kind === 'kanji')).toHaveLength(200);
  });

  it('includes a katakana loanword with the long-vowel mark', () => {
    expect(seed.entries).toContainEqual(
      expect.objectContaining({ script: 'コーヒー', reading: 'コーヒー' })
    );
  });

  it('includes a word with a long vowel spelled in kana', () => {
    expect(seed.entries.some((e) => /[おこそとのほもよろごぞどぼぽょ]う/.test(e.reading))).toBe(
      true
    );
  });

  it('records valid source metadata for every entry and kanji', () => {
    const sourceIds = new Set(seed.sources.map((s) => s.id));
    expect(sourceIds.size).toBeGreaterThan(0);
    for (const row of [...seed.entries, ...seed.kanji]) {
      expect(sourceIds.has(row.source)).toBe(true);
    }
  });
});

describe('distractors (P1-06 rules)', () => {
  const words: ReadingItem[] = rows.entries.map((e) => ({
    id: e.id,
    gloss: e.gloss,
    freqRank: e.freqRank,
    pos: e.pos,
    reading: e.reading,
  }));
  const kanji: MeaningItem[] = rows.kanji.map((k) => ({
    id: k.id,
    gloss: k.gloss,
    freqRank: k.freqRank,
  }));
  const SEEDS = Array.from({ length: 5 }, (_, i) => i + 1);
  const overlaps = (a: MeaningItem, b: MeaningItem) =>
    a.gloss.some((g) => b.gloss.map((x) => x.toLowerCase()).includes(g.toLowerCase()));

  it('pickMeaningChoices returns four distinct, non-overlapping choices for every word and kanji', () => {
    for (const pool of [words, kanji] as const) {
      for (const target of pool) {
        for (const s of SEEDS) {
          const choices = pickMeaningChoices<MeaningItem>(target, pool, createRng(s));
          expect(choices).toHaveLength(NUM_DISTRACTORS + 1);
          expect(new Set(choices.map((c) => c.id)).size).toBe(NUM_DISTRACTORS + 1);
          expect(choices.map((c) => c.id)).toContain(target.id);
          const distractors = choices.filter((c) => c.id !== target.id);
          for (const d of distractors) {
            expect(overlaps(d, target)).toBe(false);
          }
          for (const [i, a] of distractors.entries()) {
            for (const b of distractors.slice(i + 1)) expect(overlaps(a, b)).toBe(false);
          }
        }
      }
    }
  });

  it('pickReadingChoices gives four distinct readings for every word', () => {
    for (const target of words) {
      for (const s of SEEDS) {
        const choices = pickReadingChoices(target, words, createRng(s));
        expect(choices).toHaveLength(NUM_DISTRACTORS + 1);
        expect(new Set(choices.map((c) => c.reading)).size).toBe(NUM_DISTRACTORS + 1);
      }
    }
  });
});
