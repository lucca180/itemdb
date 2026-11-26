import { describe, expect, test } from 'vitest';
import { getMergedDuration, getSessionActiveIntervals, MAX_IDLE_GAP } from '@utils/restock';

const MIN = 60 * 1000;

describe('getSessionActiveIntervals', () => {
  test('keeps the whole session when refreshes are close together', () => {
    expect(getSessionActiveIntervals(0, 10 * MIN, [0, 2 * MIN, 6 * MIN, 10 * MIN])).toEqual([
      [0, 10 * MIN],
    ]);
  });

  test('leaves out gaps longer than 5 minutes', () => {
    expect(
      getSessionActiveIntervals(0, 60 * MIN, [0, 1 * MIN, 2 * MIN, 50 * MIN, 55 * MIN, 60 * MIN])
    ).toEqual([
      [0, 2 * MIN],
      [50 * MIN, 60 * MIN],
    ]);
  });

  test('a gap of exactly 5 minutes still counts', () => {
    expect(getSessionActiveIntervals(0, MAX_IDLE_GAP, [0, MAX_IDLE_GAP])).toEqual([
      [0, MAX_IDLE_GAP],
    ]);
  });

  test('a long session without refreshes counts as idle', () => {
    expect(getSessionActiveIntervals(0, 30 * MIN, [])).toEqual([]);
  });

  test('handles refreshes out of order', () => {
    expect(getSessionActiveIntervals(0, 4 * MIN, [3 * MIN, 1 * MIN])).toEqual([[0, 4 * MIN]]);
  });
});

describe('getMergedDuration', () => {
  test('returns 0 for no intervals', () => {
    expect(getMergedDuration([])).toBe(0);
  });

  test('sums intervals that do not overlap', () => {
    expect(
      getMergedDuration([
        [0, 10],
        [20, 30],
      ])
    ).toBe(20);
  });

  test('counts simultaneous tabs only once', () => {
    expect(
      getMergedDuration([
        [0, 100],
        [10, 50],
        [40, 120],
      ])
    ).toBe(120);
  });

  test('merges touching intervals and ignores input order', () => {
    expect(
      getMergedDuration([
        [30, 40],
        [0, 10],
        [10, 20],
      ])
    ).toBe(30);
  });

  test('ignores empty and negative intervals', () => {
    expect(
      getMergedDuration([
        [50, 40],
        [5, 5],
        [0, 10],
      ])
    ).toBe(10);
  });
});
