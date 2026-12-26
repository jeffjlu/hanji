export type CsvValue = string | number | boolean | Date | null | undefined;

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;
const RFC4180_NEEDS_QUOTING_RE = /[",\r\n]/;

/**
 * Formats a single value as an RFC 4180 CSV cell with spreadsheet
 * formula-injection escaping.
 *
 * Leading `=`, `+`, `-`, `@`, `\t`, and `\r` characters on string values are
 * prefixed with a single quote so spreadsheet applications treat them as text.
 */
export function escapeCsvCell(value: CsvValue): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();

  const raw = typeof value === 'string' ? value : String(value);
  const safe = typeof value === 'string' && FORMULA_PREFIX_RE.test(raw) ? `'${raw}` : raw;

  if (RFC4180_NEEDS_QUOTING_RE.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

/**
 * Formats a row of values as an RFC 4180 CSV line terminated with CRLF.
 */
export function formatCsvRow(values: readonly CsvValue[]): string {
  return `${values.map(escapeCsvCell).join(',')}\r\n`;
}
