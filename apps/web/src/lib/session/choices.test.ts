import { describe, expect, it } from 'vitest';
import type { CardDto } from '@hanji/schemas';
import {
  buildChoicePools,
  choicesFor,
  glossLabel,
  hintEliminated,
  type ChoiceSet,
} from './choices';

function makeWordCard(
  id: string,
  overrides: Partial<NonNullable<CardDto['entry']>> = {},
  kind: 'recognition' | 'production' = 'recognition',
  position = 1
): CardDto {
  return {
    id: `card-${kind}-${id}`,
    kind,
    position,
    entry: {
      id,
      script: overrides.script ?? id,
      reading: overrides.reading ?? id,
      gloss: overrides.gloss ?? [id],
      pos: overrides.pos ?? 'noun',
      freqRank: overrides.freqRank ?? position,
      audioUrl: null,
      audioUrls: {},
      noAudioReason: null,
    },
    kanji: null,
  };
}

function makeKanjiCard(
  id: string,
  overrides: Partial<NonNullable<CardDto['kanji']>> = {},
  position = 1
): CardDto {
  return {
    id: `card-kanji-${id}`,
    kind: 'kanji',
    position,
    entry: null,
    kanji: {
      id,
      glyph: overrides.glyph ?? id,
      onReadings: overrides.onReadings ?? [],
      kunReadings: overrides.kunReadings ?? [],
      gloss: overrides.gloss ?? [id],
      freqRank: overrides.freqRank ?? position,
    },
  };
}

describe('glossLabel', () => {
  it('joins glosses with a comma and space', () => {
    expect(glossLabel(['water'])).toBe('water');
    expect(glossLabel(['water', 'cold water', 'flood'])).toBe('water, cold water, flood');
  });
});

describe('buildChoicePools', () => {
  it('deduplicates word entries across cards and separates kanji', () => {
    const rec = makeWordCard('water', {
      script: '水',
      reading: 'みず',
      gloss: ['water'],
      freqRank: 1,
    });
    const prod = makeWordCard(
      'water',
      { script: '水', reading: 'みず', gloss: ['water'], freqRank: 1 },
      'production',
      2
    );
    const kanji = makeKanjiCard('k-water', { glyph: '水', gloss: ['water'], freqRank: 1 }, 3);

    const pools = buildChoicePools([rec, prod, kanji]);

    expect(pools.words).toHaveLength(1);
    expect(pools.words[0]).toMatchObject({
      id: 'water',
      script: '水',
      reading: 'みず',
      gloss: ['water'],
      pos: 'noun',
      freqRank: 1,
    });
    expect(pools.kanji).toHaveLength(1);
    expect(pools.kanji[0]).toMatchObject({
      id: 'k-water',
      gloss: ['water'],
      freqRank: 1,
    });
  });
});

describe('choicesFor', () => {
  it('returns null for production cards when pickReadings is false', () => {
    const target = makeWordCard(
      'water',
      { script: '水', reading: 'みず', gloss: ['water'], freqRank: 1 },
      'production'
    );
    const pools = buildChoicePools([target]);

    expect(choicesFor(target, pools, 1, false)).toBeNull();
  });

  it('returns reading options for production cards when pickReadings is true', () => {
    const target = makeWordCard(
      'water',
      { script: '水', reading: 'みず', gloss: ['water'], freqRank: 1 },
      'production'
    );
    const others = [
      makeWordCard(
        'fire',
        { script: '火', reading: 'ひ', gloss: ['fire'], freqRank: 2 },
        'production'
      ),
      makeWordCard(
        '山',
        { script: '山', reading: 'やま', gloss: ['mountain'], freqRank: 3 },
        'production'
      ),
      makeWordCard(
        '川',
        { script: '川', reading: 'かわ', gloss: ['river'], freqRank: 4 },
        'production'
      ),
    ];
    const pools = buildChoicePools([target, ...others]);

    const result = choicesFor(target, pools, 42, true);

    expect(result).not.toBeNull();
    expect(result!.correctId).toBe('water');
    expect(result!.options).toHaveLength(4);
    expect(result!.options.map((o) => o.label)).toEqual(
      expect.arrayContaining(['みず', 'ひ', 'やま', 'かわ'])
    );
  });

  it('returns meaning options for recognition and kanji cards', () => {
    const wordTarget = makeWordCard('water', { gloss: ['water', 'H2O'], freqRank: 1 });
    const wordOthers = [
      makeWordCard('fire', { gloss: ['fire'], freqRank: 2 }),
      makeWordCard('wind', { gloss: ['wind'], freqRank: 3 }),
      makeWordCard('earth', { gloss: ['earth'], freqRank: 4 }),
    ];
    const kanjiTarget = makeKanjiCard('k-1', { glyph: '水', gloss: ['water'], freqRank: 1 });
    const kanjiOthers = [
      makeKanjiCard('k-2', { glyph: '火', gloss: ['fire'], freqRank: 2 }),
      makeKanjiCard('k-3', { glyph: '木', gloss: ['tree'], freqRank: 3 }),
      makeKanjiCard('k-4', { glyph: '金', gloss: ['gold'], freqRank: 4 }),
    ];
    const pools = buildChoicePools([wordTarget, ...wordOthers, kanjiTarget, ...kanjiOthers]);

    const wordChoices = choicesFor(wordTarget, pools, 7, false);
    expect(wordChoices!.correctId).toBe('water');
    expect(wordChoices!.options.map((o) => o.label)).toContain('water, H2O');

    const kanjiChoices = choicesFor(kanjiTarget, pools, 7, false);
    expect(kanjiChoices!.correctId).toBe('k-1');
    expect(kanjiChoices!.options.map((o) => o.label)).toEqual(
      expect.arrayContaining(['water', 'fire', 'tree', 'gold'])
    );
  });

  it('is deterministic for the same seed', () => {
    const target = makeWordCard('w1', { gloss: ['one'], freqRank: 1 });
    const others = [
      makeWordCard('w2', { gloss: ['two'], freqRank: 2 }),
      makeWordCard('w3', { gloss: ['three'], freqRank: 3 }),
      makeWordCard('w4', { gloss: ['four'], freqRank: 4 }),
    ];
    const pools = buildChoicePools([target, ...others]);

    expect(choicesFor(target, pools, 123, false)).toEqual(choicesFor(target, pools, 123, false));
  });

  it('passes entry.script through so confusable kana are prioritized', () => {
    const makeKanaCard = (id: string, script: string, reading: string, rank: number) =>
      makeWordCard(id, { script, reading, gloss: [reading], pos: 'kana', freqRank: rank });

    const target = makeKanaCard('nu', 'ぬ', 'nu', 23);
    const me = makeKanaCard('me', 'め', 'me', 34);
    const fillers = [
      makeKanaCard('a', 'あ', 'a', 1),
      makeKanaCard('i', 'い', 'i', 2),
      makeKanaCard('u', 'う', 'u', 3),
      makeKanaCard('e', 'え', 'e', 4),
      makeKanaCard('o', 'お', 'o', 5),
    ];

    const pools = buildChoicePools([target, me, ...fillers]);
    const choices = choicesFor(target, pools, 1, false);

    expect(choices).not.toBeNull();
    expect(choices!.correctId).toBe('nu');
    expect(choices!.options.map((o) => o.id)).toContain('me');
  });

  it('returns null when a card has neither entry nor kanji', () => {
    const empty: CardDto = {
      id: 'card-empty',
      kind: 'recognition',
      position: 1,
      entry: null,
      kanji: null,
    };

    expect(choicesFor(empty, buildChoicePools([]), 1, false)).toBeNull();
  });
});

describe('hintEliminated', () => {
  it('removes the first two wrong options in display order', () => {
    const choices: ChoiceSet = {
      correctId: 'b',
      options: [
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B' },
        { id: 'c', label: 'C' },
        { id: 'd', label: 'D' },
      ],
    };

    expect([...hintEliminated(choices)]).toEqual(['a', 'c']);
  });
});
