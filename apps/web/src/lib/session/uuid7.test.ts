import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { uuidv7 } from './uuid7';

describe('uuidv7', () => {
  it('passes the same check the sync schema uses for event ids', () => {
    for (let i = 0; i < 50; i++) expect(z.uuidv7().safeParse(uuidv7()).success).toBe(true);
  });

  it('encodes the timestamp in the first 48 bits', () => {
    const id = uuidv7(1_700_000_000_000);
    expect(parseInt(id.replaceAll('-', '').slice(0, 12), 16)).toBe(1_700_000_000_000);
  });

  it('gives different ids for the same millisecond', () => {
    const ids = new Set(Array.from({ length: 200 }, () => uuidv7(1_700_000_000_000)));
    expect(ids.size).toBe(200);
  });
});
