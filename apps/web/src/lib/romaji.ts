import { toRomaji } from 'wanakana';

export function stripOkuriganaDot(reading: string): string {
  return reading.replaceAll('.', '');
}

export function readingToRomaji(reading: string): string {
  return toRomaji(stripOkuriganaDot(reading).replaceAll('・', ' · '));
}

export function formatReadings(readings: string[]): { kana: string; romaji: string } | null {
  if (readings.length === 0) return null;
  const kana = stripOkuriganaDot(readings.join('、'));
  return { kana, romaji: toRomaji(kana) };
}
