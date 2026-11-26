import { describe, expect, test } from 'vitest';
import { getBestPercentile } from '@components/Hubs/RestockReview/mockData';

describe('getBestPercentile', () => {
  test('picks the metric where the user did best', () => {
    expect(getBestPercentile({ reaction: 40, hours: 81, shops: 64 })).toEqual({
      metric: 'hours',
      pct: 81,
    });
  });

  test('ties go to reaction, then hours, then shops', () => {
    expect(getBestPercentile({ reaction: 70, hours: 70, shops: 70 })?.metric).toBe('reaction');
    expect(getBestPercentile({ reaction: 10, hours: 70, shops: 70 })?.metric).toBe('hours');
  });

  test('the median still counts as a highlight', () => {
    expect(getBestPercentile({ reaction: 50, hours: 20, shops: 10 })).toEqual({
      metric: 'reaction',
      pct: 50,
    });
  });

  test('returns null when every metric is below the median', () => {
    expect(getBestPercentile({ reaction: 49, hours: 30, shops: 12 })).toBeNull();
  });
});
