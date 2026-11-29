import { describe, expect, it } from 'vitest';
import { buildSession, MAX_OVERDUE_CARDS } from '@hanji/core';
import { summarizeHome } from './home-summary';
import {
  DAY,
  MINUTE,
  introducedTodayStates,
  kanjiCards,
  overdueStates,
  userCardState,
} from '@/test/fixtures';

const NOW = new Date('2026-03-08T12:00:00.000Z');
const base = { now: NOW, tz: 'UTC', newPerDay: 20 };

describe('summarizeHome', () => {
  it('offers every new card to a user with no history', () => {
    const summary = summarizeHome({ ...base, content: kanjiCards(8), userCards: [] });
    expect(summary.counts).toEqual({ due: 0, newCards: 8, introducedToday: 0 });
    expect(summary.canStart).toBe(true);
    expect(summary.notice).toBeNull();
    expect(summary.emptyReason).toBeNull();
  });

  it("reports exactly the counts core's session builder returns", () => {
    const content = kanjiCards(30);
    const userCards = [
      ...overdueStates(kanjiCards(3), NOW),
      ...introducedTodayStates(kanjiCards(4, 4), NOW),
    ];
    const direct = buildSession({ ...base, seed: 99, content, userCards });
    expect(summarizeHome({ ...base, content, userCards }).counts).toEqual(direct.counts);
  });

  it('limits new cards to the daily cap', () => {
    const summary = summarizeHome({
      ...base,
      newPerDay: 5,
      content: kanjiCards(30),
      userCards: [],
    });
    expect(summary.counts.newCards).toBe(5);
  });

  it('counts due reviews', () => {
    const cards = kanjiCards(3);
    const summary = summarizeHome({
      ...base,
      content: cards,
      userCards: overdueStates(cards, NOW),
    });
    expect(summary.counts.due).toBe(3);
  });

  describe('backlog guard', () => {
    it('still offers new cards at exactly 100 overdue', () => {
      const overdue = kanjiCards(MAX_OVERDUE_CARDS);
      const summary = summarizeHome({
        ...base,
        content: [...overdue, ...kanjiCards(3, 500)],
        userCards: overdueStates(overdue, NOW),
      });
      expect(summary.notice).toBeNull();
      expect(summary.counts.newCards).toBe(3);
    });

    it('holds back new cards at 101 overdue but still lets the learner start', () => {
      const overdue = kanjiCards(MAX_OVERDUE_CARDS + 1);
      const summary = summarizeHome({
        ...base,
        content: [...overdue, ...kanjiCards(3, 500)],
        userCards: overdueStates(overdue, NOW),
      });
      expect(summary.canStart).toBe(true);
      expect(summary.notice).toBe('backlog');
      expect(summary.counts).toMatchObject({ due: 101, newCards: 0 });
    });
  });

  describe('daily cap', () => {
    it('cannot start when the cap is spent and nothing is due', () => {
      const introduced = kanjiCards(5);
      const summary = summarizeHome({
        ...base,
        newPerDay: 5,
        content: [...introduced, ...kanjiCards(5, 100)],
        userCards: introducedTodayStates(introduced, NOW),
      });
      expect(summary.canStart).toBe(false);
      expect(summary.emptyReason).toBe('cap');
      expect(summary.counts.introducedToday).toBe(5);
    });

    it('can start, reviews only, when the cap is spent but reviews are due', () => {
      const introduced = kanjiCards(5);
      const dueCard = kanjiCards(1, 50);
      const summary = summarizeHome({
        ...base,
        newPerDay: 5,
        content: [...introduced, ...dueCard, ...kanjiCards(5, 100)],
        userCards: [...introducedTodayStates(introduced, NOW), ...overdueStates(dueCard, NOW)],
      });
      expect(summary.canStart).toBe(true);
      expect(summary.notice).toBe('cap');
    });
  });

  describe('nothing to do', () => {
    it('is caught up, with the next due time, when every card is scheduled ahead', () => {
      const cards = kanjiCards(2);
      const soon = new Date(NOW.getTime() + 3 * 60 * MINUTE);
      const later = new Date(NOW.getTime() + 2 * DAY);
      const summary = summarizeHome({
        ...base,
        content: cards,
        userCards: [
          userCardState(cards[0]!, NOW, { due: later.toISOString() }),
          userCardState(cards[1]!, NOW, { due: soon.toISOString() }),
        ],
      });
      expect(summary.canStart).toBe(false);
      expect(summary.emptyReason).toBe('caught-up');
      expect(summary.nextDue).toEqual(soon);
    });

    it('has no next due time when nothing is scheduled', () => {
      const summary = summarizeHome({ ...base, content: [], userCards: [] });
      expect(summary.nextDue).toBeNull();
    });

    it('reports missing content separately', () => {
      const summary = summarizeHome({ ...base, content: [], userCards: [] });
      expect(summary.canStart).toBe(false);
      expect(summary.emptyReason).toBe('no-content');
      expect(summary.counts).toEqual({ due: 0, newCards: 0, introducedToday: 0 });
    });
  });
});
