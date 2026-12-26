import { describe, expect, it } from 'vitest';
import { computeLevel, levelThreshold } from './level.js';

describe('levelThreshold', () => {
  it('computes 50 * 1.2^(n - 1)', () => {
    expect(levelThreshold(1)).toBe(50);
    expect(levelThreshold(2)).toBeCloseTo(60, 10);
    expect(levelThreshold(3)).toBeCloseTo(72, 10);
    expect(levelThreshold(14)).toBeCloseTo(50 * 1.2 ** 13, 6);
    expect(levelThreshold(30)).toBeCloseTo(9890.6, 0);
  });

  it('throws for levels below 1', () => {
    expect(() => levelThreshold(0)).toThrow();
  });
});

describe('computeLevel', () => {
  it('starts at level 1 when known equivalents are below 60', () => {
    const zero = computeLevel(0);
    expect(zero.level).toBe(1);
    expect(zero.currentLevelThreshold).toBe(0);
    expect(zero.nextLevelThreshold).toBeCloseTo(60, 10);
    expect(zero.progressToNext).toBe(0);

    const thirty = computeLevel(30);
    expect(thirty.level).toBe(1);
    expect(thirty.progressToNext).toBeCloseTo(0.5, 10);
  });

  it('advances at exact threshold boundaries and falls when equivalents drop', () => {
    const level2 = computeLevel(60);
    expect(level2.level).toBe(2);
    expect(level2.progressToNext).toBeCloseTo(0, 10);

    const justBelow = computeLevel(59.5);
    expect(justBelow.level).toBe(1);

    const level3 = computeLevel(72);
    expect(level3.level).toBe(3);
  });

  it('caps at level 30', () => {
    const max = computeLevel(15_000);
    expect(max.level).toBe(30);
    expect(max.nextLevelThreshold).toBeNull();
    expect(max.progressToNext).toBe(1);
  });
});
