import { describe, expect, it } from 'vitest';
import { type CardState } from '../fsrs/card-state.js';
import { CARD_STATE_FIELDS, mergeServerState, sameCardState } from './merge.js';

const clean = (lastSeq: number) => ({ lastSeq, dirty: false });
const dirty = (lastSeq: number) => ({ lastSeq, dirty: true });

describe('mergeServerState', () => {
  it.each([
    {
      name: 'no local row',
      local: undefined,
      incoming: 5,
      pending: false,
      expected: 'take-server',
    },
    {
      name: 'clean local, older than server',
      local: clean(2),
      incoming: 5,
      pending: false,
      expected: 'take-server',
    },
    {
      name: 'clean local, same sequence (idempotent)',
      local: clean(5),
      incoming: 5,
      pending: false,
      expected: 'take-server',
    },
    {
      name: 'clean local, newer than server (stale response)',
      local: clean(7),
      incoming: 5,
      pending: false,
      expected: 'keep-local',
    },
    {
      name: 'dirty with unsent events, server newer',
      local: dirty(2),
      incoming: 5,
      pending: true,
      expected: 'keep-local',
    },
    {
      name: 'dirty with unsent events, server older',
      local: dirty(7),
      incoming: 5,
      pending: true,
      expected: 'keep-local',
    },
    {
      name: 'dirty, events acknowledged, server newer',
      local: dirty(2),
      incoming: 5,
      pending: false,
      expected: 'take-server',
    },
    {
      name: 'dirty, events acknowledged, same sequence',
      local: dirty(5),
      incoming: 5,
      pending: false,
      expected: 'take-server',
    },
    {
      name: 'dirty, events acknowledged, local newer',
      local: dirty(7),
      incoming: 5,
      pending: false,
      expected: 'keep-local',
    },
    {
      name: 'local-only card (sequence 0) meets its first server state',
      local: dirty(0),
      incoming: 1,
      pending: false,
      expected: 'take-server',
    },
  ])('$name → $expected', ({ local, incoming, pending, expected }) => {
    expect(mergeServerState(local, { lastSeq: incoming }, pending)).toBe(expected);
  });
});

const base: CardState = {
  cardId: '9c6be017-63a3-4354-8e3f-ce287f5f2392',
  state: 'Review',
  due: '2026-03-04T05:06:07.000Z',
  stability: 2.5,
  difficulty: 6.25,
  reps: 7,
  lapses: 2,
  lastReview: '2026-02-01T08:09:10.000Z',
  correctReps: 5,
  firstReview: '2026-01-02T11:12:13.000Z',
  scheduledDays: 9,
  learningStep: 0,
};

describe('sameCardState', () => {
  it('is true for equal states, and ignores the sync sequence', () => {
    expect(sameCardState(base, { ...base })).toBe(true);
    expect(
      sameCardState({ ...base, lastSeq: 1 } as CardState, { ...base, lastSeq: 9 } as CardState)
    ).toBe(true);
  });

  it.each(CARD_STATE_FIELDS)('is false when %s differs', (field) => {
    const value = base[field];
    const changed = { ...base, [field]: typeof value === 'number' ? value + 1 : `${value}x` };
    expect(sameCardState(base, changed)).toBe(false);
  });

  it('lists every CardState field (adding one to the type must fail this test)', () => {
    expect([...CARD_STATE_FIELDS].sort()).toEqual(Object.keys(base).sort());
  });
});
