import { describe, expect, it } from 'vitest';
import { progressSnapshotSchema } from './progress.js';
import { syncResponseSchema } from './sync.js';

const baseProgress = {
  xp: 120,
  level: 2,
  streak: 5,
  knownCount: 42,
  tripReadiness: 0.65,
};

function makeProgress(overrides: Record<string, unknown>) {
  return { ...baseProgress, ...overrides };
}

describe('progressSnapshotSchema', () => {
  const validCases = [
    { name: 'typical snapshot', input: baseProgress },
    {
      name: 'zeroed snapshot',
      input: { xp: 0, level: 0, streak: 0, knownCount: 0, tripReadiness: 0 },
    },
    {
      name: 'full trip readiness',
      input: makeProgress({ tripReadiness: 1 }),
    },
  ] as const;

  const invalidCases = [
    { name: 'negative xp', input: makeProgress({ xp: -1 }), path: 'xp' },
    { name: 'fractional xp', input: makeProgress({ xp: 10.5 }), path: 'xp' },
    { name: 'negative level', input: makeProgress({ level: -1 }), path: 'level' },
    { name: 'fractional level', input: makeProgress({ level: 1.2 }), path: 'level' },
    { name: 'negative streak', input: makeProgress({ streak: -1 }), path: 'streak' },
    { name: 'fractional streak', input: makeProgress({ streak: 2.5 }), path: 'streak' },
    { name: 'negative knownCount', input: makeProgress({ knownCount: -1 }), path: 'knownCount' },
    {
      name: 'fractional knownCount',
      input: makeProgress({ knownCount: 3.1 }),
      path: 'knownCount',
    },
    {
      name: 'tripReadiness below 0',
      input: makeProgress({ tripReadiness: -0.01 }),
      path: 'tripReadiness',
    },
    {
      name: 'tripReadiness above 1',
      input: makeProgress({ tripReadiness: 1.01 }),
      path: 'tripReadiness',
    },
  ] as const;

  it.each(validCases)('accepts $name', ({ input }) => {
    const result = progressSnapshotSchema.safeParse(input);
    expect(result.success).toBe(true);
    expect(result.data).toEqual(input);
  });

  it.each(invalidCases)('rejects $name', ({ input, path }) => {
    const result = progressSnapshotSchema.safeParse(input);
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path[0])).toContain(path);
  });

  it.each(Object.keys(baseProgress))('rejects when %s is missing', (key) => {
    const { [key]: _omitted, ...withoutField } = baseProgress as Record<string, unknown>;
    const result = progressSnapshotSchema.safeParse(withoutField);
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path[0])).toContain(key);
  });
});

describe('syncResponseSchema optional progress', () => {
  const baseResponse = {
    accepted: ['0192705a-3b36-7b7a-8f3e-4f3b2c1d8e9a'],
    rejected: [],
    cardStates: [],
    serverSeq: 1,
  };

  it('accepts Phase 1–3 payloads without progress', () => {
    const result = syncResponseSchema.safeParse(baseResponse);
    expect(result.success).toBe(true);
    expect(result.data?.progress).toBeUndefined();
  });

  it('accepts payloads with valid progress', () => {
    const result = syncResponseSchema.safeParse({ ...baseResponse, progress: baseProgress });
    expect(result.success).toBe(true);
    expect(result.data?.progress).toEqual(baseProgress);
  });

  it('rejects payloads with invalid progress', () => {
    const result = syncResponseSchema.safeParse({
      ...baseResponse,
      progress: makeProgress({ xp: -5 }),
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path[0])).toContain('progress');
  });
});
