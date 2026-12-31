export type CoverageToken = {
  surface: string;
  reading?: string;
  gloss?: string;
  entryId?: string | null;
  entry?: string | null;
  excludeFromCoverage?: boolean;
};

export type CoverageSentence = {
  tokens: readonly CoverageToken[];
};

export type CoverageTextInput = {
  sentences: readonly CoverageSentence[];
};

export type TextCoverage = {
  knownWordCount: number;
  totalRunningWords: number;
  totalUniqueWords: number;
  uniqueKnownCount: number;
  newWordCount: number;
  coverageRatio: number;
  coveragePercent: number;
};

export type ReadingDifficultyBand = 'easy' | 'target' | 'stretch';

export type ReadingDifficulty = {
  band: ReadingDifficultyBand;
  label: string;
};

function tokenKey(token: CoverageToken): string {
  return token.entryId ?? token.entry ?? (token.surface || token.reading || '');
}

function isTokenKnown(token: CoverageToken, knownIds: ReadonlySet<string>): boolean {
  if (token.entryId && knownIds.has(token.entryId)) return true;
  if (token.entry && knownIds.has(token.entry)) return true;
  return false;
}

export function computeTextCoverage(
  text: CoverageTextInput,
  knownCardIds: Iterable<string>,
  _retrievabilityThreshold?: number
): TextCoverage {
  const knownIds = knownCardIds instanceof Set ? knownCardIds : new Set(knownCardIds);

  let totalRunningWords = 0;
  let knownWordCount = 0;
  const uniqueKnown = new Set<string>();
  const uniqueUnknown = new Set<string>();

  for (const sentence of text.sentences) {
    for (const token of sentence.tokens) {
      if (token.excludeFromCoverage === true) continue;

      totalRunningWords += 1;
      const key = tokenKey(token);

      if (isTokenKnown(token, knownIds)) {
        knownWordCount += 1;
        uniqueKnown.add(key);
      } else {
        uniqueUnknown.add(key);
      }
    }
  }

  const uniqueKnownCount = uniqueKnown.size;
  const newWordCount = uniqueUnknown.size;
  const totalUniqueWords = uniqueKnownCount + newWordCount;
  const coverageRatio = totalRunningWords === 0 ? 0 : knownWordCount / totalRunningWords;
  const coveragePercent = Math.round(coverageRatio * 100);

  return {
    knownWordCount,
    totalRunningWords,
    totalUniqueWords,
    uniqueKnownCount,
    newWordCount,
    coverageRatio,
    coveragePercent,
  };
}

export function classifyReadingDifficulty(
  coverage: Pick<TextCoverage, 'coveragePercent' | 'newWordCount'>
): ReadingDifficulty {
  const count = coverage.newWordCount;
  const wordLabel = count === 1 ? '1 new word' : `${count} new words`;

  if (coverage.coveragePercent < 95) {
    return {
      band: 'stretch',
      label: `${wordLabel} · stretch read`,
    };
  }

  if (coverage.coveragePercent > 98) {
    return {
      band: 'easy',
      label: wordLabel,
    };
  }

  return {
    band: 'target',
    label: wordLabel,
  };
}
