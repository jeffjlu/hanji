import type { PitchAccentPattern } from '@hanji/schemas';

const SMALL_KANA = new Set([
  'ぁ',
  'ぃ',
  'ぅ',
  'ぇ',
  'ぉ',
  'ゃ',
  'ゅ',
  'ょ',
  'ゎ',
  'ァ',
  'ィ',
  'ゥ',
  'ェ',
  'ォ',
  'ャ',
  'ュ',
  'ョ',
  'ヮ',
]);

export function splitMoras(reading: string): string[] {
  const moras: string[] = [];
  for (const ch of reading.replace(/\./g, '')) {
    if (SMALL_KANA.has(ch) && moras.length > 0) {
      moras[moras.length - 1] += ch;
    } else {
      moras.push(ch);
    }
  }
  return moras;
}

export function pitchContour(moraCount: number, downstep: number): boolean[] {
  if (moraCount <= 0) return [];
  if (downstep === 1) {
    return Array.from({ length: moraCount }, (_, i) => i === 0);
  }
  if (downstep === 0 || downstep >= moraCount) {
    return Array.from({ length: moraCount }, (_, i) => i > 0);
  }
  return Array.from({ length: moraCount }, (_, i) => i > 0 && i < downstep);
}

const PATTERN_LABELS: Record<PitchAccentPattern, string> = {
  heiban: 'Flat pitch',
  atamadaka: 'Head-high pitch',
  nakadaka: 'Middle-high pitch',
  odaka: 'Tail-high pitch',
};

export function formatPitchPatternLabel(
  pattern: PitchAccentPattern | null | undefined,
  downstep: number | null | undefined
): string | null {
  if (pattern && PATTERN_LABELS[pattern]) return PATTERN_LABELS[pattern];
  if (downstep === 0) return 'Flat pitch';
  if (downstep === 1) return 'Head-high pitch';
  return 'Middle-high pitch';
}

export function describePitchContour(reading: string, downstep: number): string {
  const moras = splitMoras(reading);
  if (moras.length === 0) return '';
  const first = moras[0]!;
  const last = moras[moras.length - 1]!;
  if (moras.length === 1) {
    return downstep === 1 ? `pitch drops after ${first}` : `pitch stays level on ${first}`;
  }
  if (downstep === 0) {
    return `pitch rises after ${first} and stays high`;
  }
  if (downstep === 1) {
    return `pitch starts high on ${first} and drops after ${first}`;
  }
  if (downstep >= moras.length) {
    return `pitch rises after ${first}, stays high through ${last}, and drops after the word`;
  }
  const dropMora = moras[downstep - 1]!;
  return `pitch rises after ${first} and drops after ${dropMora}`;
}
