import { describe, expect, it } from 'vitest';
import {
  classifyReadingDifficulty,
  computeTextCoverage,
  type CoverageTextInput,
} from './coverage.js';

describe('computeTextCoverage', () => {
  it('skips tokens flagged with excludeFromCoverage from numerator and denominator', () => {
    const text: CoverageTextInput = {
      sentences: [
        {
          tokens: [
            { surface: '駅', reading: 'えき', entryId: 'entry-station' },
            { surface: 'で', reading: 'で', excludeFromCoverage: true },
            { surface: '電車', reading: 'でんしゃ', entryId: 'entry-train' },
            { surface: 'に', reading: 'に', excludeFromCoverage: true },
            { surface: '乗る', reading: 'のる', entryId: 'entry-ride' },
            { surface: '。', reading: '。', excludeFromCoverage: true },
          ],
        },
      ],
    };

    const result = computeTextCoverage(text, ['entry-station', 'entry-train']);

    expect(result).toEqual({
      knownWordCount: 2,
      totalRunningWords: 3,
      totalUniqueWords: 3,
      uniqueKnownCount: 2,
      newWordCount: 1,
      coverageRatio: 2 / 3,
      coveragePercent: 67,
    });
  });

  it('tracks running words separately from unique known and unknown words', () => {
    const text: CoverageTextInput = {
      sentences: [
        {
          tokens: [
            { surface: '水', reading: 'みず', entry: '水|みず' },
            { surface: 'と', reading: 'と', excludeFromCoverage: true },
            { surface: '水', reading: 'みず', entry: '水|みず' },
            { surface: 'お茶', reading: 'おちゃ', entry: 'お茶|おちゃ' },
          ],
        },
      ],
    };

    const result = computeTextCoverage(text, ['水|みず']);

    expect(result.totalRunningWords).toBe(3);
    expect(result.knownWordCount).toBe(2);
    expect(result.uniqueKnownCount).toBe(1);
    expect(result.newWordCount).toBe(1);
    expect(result.totalUniqueWords).toBe(2);
  });

  it('matches Stage 6 coverage fixture within one word', () => {
    const stage6Fixture = {
      sentences: [
        {
          tokens: [
            { surface: 'ホテル', reading: 'ホテル', entry: 'ホテル|ホテル' },
            { surface: 'の', reading: 'の', excludeFromCoverage: true },
            { surface: 'ロビー', reading: 'ロビー', entry: 'ロビー|ロビー' },
            { surface: 'で', reading: 'で', excludeFromCoverage: true },
            { surface: 'フロント', reading: 'フロント', entry: 'フロント|フロント' },
            { surface: 'へ', reading: 'へ', excludeFromCoverage: true },
            { surface: '行きます', reading: 'いきます', entry: '行く|いく' },
            { surface: '。', reading: '。', excludeFromCoverage: true },
          ],
        },
      ],
      pipelineCoverage: {
        totalTokens: 4,
        knownTokens: 3,
        uniqueKnownCount: 3,
        uniqueUnknownCount: 1,
      },
    };

    const result = computeTextCoverage(stage6Fixture, [
      'ホテル|ホテル',
      'ロビー|ロビー',
      'フロント|フロント',
    ]);

    expect(
      Math.abs(result.totalRunningWords - stage6Fixture.pipelineCoverage.totalTokens)
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(result.knownWordCount - stage6Fixture.pipelineCoverage.knownTokens)
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(result.newWordCount - stage6Fixture.pipelineCoverage.uniqueUnknownCount)
    ).toBeLessThanOrEqual(1);
  });
});

describe('classifyReadingDifficulty', () => {
  it.each([
    { coveragePercent: 97, newWordCount: 3, band: 'target', label: '3 new words' },
    { coveragePercent: 95, newWordCount: 5, band: 'target', label: '5 new words' },
    {
      coveragePercent: 88,
      newWordCount: 14,
      band: 'stretch',
      label: '14 new words · stretch read',
    },
    { coveragePercent: 99, newWordCount: 1, band: 'easy', label: '1 new word' },
  ])(
    'classifies $coveragePercent% / $newWordCount new words',
    ({ coveragePercent, newWordCount, band, label }) => {
      expect(classifyReadingDifficulty({ coveragePercent, newWordCount })).toEqual({ band, label });
    }
  );
});
