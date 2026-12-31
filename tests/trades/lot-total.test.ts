import { describe, expect, it } from 'vitest';
import { getLotTotal } from '@utils/trades/lotTotal';

describe('getLotTotal', () => {
  it('has no total for a single unit or an unpriced item', () => {
    expect(getLotTotal(4_000_000, 1)).toBeNull();
    expect(getLotTotal(null, 20)).toBeNull();
    expect(getLotTotal(undefined, 20)).toBeNull();
    expect(getLotTotal(0, 20)).toBeNull();
  });

  it('multiplies the price per unit by the amount', () => {
    expect(getLotTotal(4_000_000, 20)).toEqual({ value: 80_000_000, approximate: false });
    expect(getLotTotal(4_875_000, 4)).toEqual({ value: 19_500_000, approximate: false });
  });

  it.each([
    [4_666_667, 3, 14_000_000],
    [4_666_666, 3, 14_000_000],
    [1_667, 3, 5_000],
    [5_142_857, 14, 72_000_000],
  ])('recovers the round total from a rounded division (%i x %i)', (price, amount, value) => {
    expect(getLotTotal(price, amount)).toEqual({ value, approximate: true });
  });

  it.each([
    [150, 2, 300],
    [1, 2, 2],
    [999_999, 2, 1_999_998],
    [4_999_999, 20, 99_999_980],
  ])(
    'keeps the exact total when it is not a division leftover (%i x %i)',
    (price, amount, value) => {
      expect(getLotTotal(price, amount)).toEqual({ value, approximate: false });
    }
  );
});
