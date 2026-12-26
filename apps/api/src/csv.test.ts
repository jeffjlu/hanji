import { describe, expect, it } from 'vitest';
import { escapeCsvCell, formatCsvRow } from './csv.js';

describe('escapeCsvCell', () => {
  it('returns empty string for null and undefined', () => {
    expect(escapeCsvCell(null)).toBe('');
    expect(escapeCsvCell(undefined)).toBe('');
  });

  it('formats dates as ISO-8601 strings', () => {
    const date = new Date('2026-03-01T12:00:00.000Z');
    expect(escapeCsvCell(date)).toBe('2026-03-01T12:00:00.000Z');
  });

  it('leaves plain strings, numbers, and booleans unquoted', () => {
    expect(escapeCsvCell('UTC')).toBe('UTC');
    expect(escapeCsvCell(0.9)).toBe('0.9');
    expect(escapeCsvCell(-1)).toBe('-1');
    expect(escapeCsvCell(true)).toBe('true');
    expect(escapeCsvCell(false)).toBe('false');
  });

  it.each([
    ['=SUM(A1:A2)', "'=SUM(A1:A2)"],
    ['+1+1', "'+1+1"],
    ['-1+1', "'-1+1"],
    ['@cmd', "'@cmd"],
    ['\tleading tab', "'\tleading tab"],
    ['\rleading cr', '"\'\rleading cr"'],
  ])('escapes formula prefix in %j', (input, expected) => {
    expect(escapeCsvCell(input)).toBe(expected);
  });

  it('quotes fields containing commas, quotes, or newlines per RFC 4180', () => {
    expect(escapeCsvCell('a,b')).toBe('"a,b"');
    expect(escapeCsvCell('a"b')).toBe('"a""b"');
    expect(escapeCsvCell('a\nb')).toBe('"a\nb"');
    expect(escapeCsvCell('=1,"2"\n3')).toBe('"\'=1,""2""\n3"');
  });
});

describe('formatCsvRow', () => {
  it('joins cells with commas and terminates with CRLF', () => {
    expect(formatCsvRow(['a', 1, null, 'b,c', '=SUM(A1)'])).toBe('a,1,,"b,c",\'=SUM(A1)\r\n');
  });
});
