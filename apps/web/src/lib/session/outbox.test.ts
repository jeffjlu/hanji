import { describe, expect, it } from 'vitest';
import { createOutbox } from './outbox';
import { makeEvent } from '@/test/events';

describe('outbox', () => {
  it('lists pending events in the order they were added', () => {
    const outbox = createOutbox();
    const events = [makeEvent(1), makeEvent(2), makeEvent(3)];
    events.forEach((e) => outbox.add(e));
    expect(outbox.pending()).toEqual(events);
  });

  it('limits how many pending events it returns', () => {
    const outbox = createOutbox();
    [makeEvent(1), makeEvent(2), makeEvent(3)].forEach((e) => outbox.add(e));
    expect(outbox.pending(2)).toHaveLength(2);
  });

  it('refuses a second event with the same id', () => {
    const outbox = createOutbox();
    const event = makeEvent(1);
    outbox.add(event);
    expect(() => outbox.add(event)).toThrow(/already in the outbox/);
  });

  it('amends in place without adding a second event or changing the order', () => {
    const outbox = createOutbox();
    const first = makeEvent(1);
    const second = makeEvent(2);
    outbox.add(first);
    outbox.add(second);

    outbox.amend({ ...first, rating: 4 });

    expect(outbox.pending().map((e) => [e.id, e.rating])).toEqual([
      [first.id, 4],
      [second.id, 3],
    ]);
  });

  it('cannot amend an unknown or already synced event', () => {
    const outbox = createOutbox();
    const event = makeEvent(1);
    expect(() => outbox.amend(event)).toThrow(/not in the outbox/);

    outbox.add(event);
    outbox.markSynced([event.id]);
    expect(() => outbox.amend({ ...event, rating: 4 })).toThrow(/already synced/);
  });

  it('stops listing events once they are marked synced, and ignores unknown ids', () => {
    const outbox = createOutbox();
    const [a, b] = [makeEvent(1), makeEvent(2)];
    outbox.add(a);
    outbox.add(b);

    outbox.markSynced([a.id, 'not-an-event']);

    expect(outbox.pending()).toEqual([b]);
    expect(outbox.has(a.id)).toBe(true);
  });
});
