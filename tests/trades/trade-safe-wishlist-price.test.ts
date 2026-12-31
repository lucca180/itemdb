import { describe, expect, test } from 'vitest';
import { getSafeWishlistPrice } from '@utils/trades/safeWishlistPrice';

describe('getSafeWishlistPrice', () => {
  test.each([
    ['20m', 20e6],
    ['19,900,000 nps!:) can set up an auction', 19.9e6],
    ['19.000.000 pure', 19e6],
    ['16500000', 16.5e6],
    ['6,5m', 6.5e6],
    ['1,500k', 1.5e6],
    ['1.4B pure', 1.4e9],
    ['~65m obo ~ NM me', 65e6],
    ['Looking for around 40mil, feel free to nm an offer', 40e6],
    ['At least 14mil NP or rough equivalent, please Neomail offers.', 14e6],
    ['30m pure = Auto | Neomail your offer | Online daily!', 30e6],
    // pt-25: items are only another way to pay
    ['35m or 7 cool neggs', 35e6],
    ['45m, or 9x Cool Negg. Offer direct, or NM to auction :)', 45e6],
    ['80m/16 neggs', 80e6],
    ['25m or 100 cool negg or 3 alien attack pea', 25e6],
    // pt-20: a total that can be paid in a mix
    ['50m in pure/cool neggs', 50e6],
    ['17.8M obo, Cool Neggs + Pure or Neomail offers.', 17.8e6],
  ])('reads "%s"', (wishlist, price) => {
    expect(getSafeWishlistPrice(wishlist)).toBe(price);
  });

  test.each([
    // something is added to the price (pt-9)
    '20m + 2 cool neggs',
    '10m＋2 cool neggs',
    '20m pure + a Cool Negg = auto',
    '20 mil pus 4 cool neggs',
    '20m & 1 cool.negg',
    '20 M aaand...either a Draik Enhancement Brew or a Dark Shroom',
    '20M Pure AND???',
    '1.5 m with a nice item',
    '12m , 2 cool negg + 2m or Darigan items',
    // more than one value
    '28M or 20mil + 2 cool neggs',
    '20m pure or 30m in ETS',
    '25-30 mil',
    '45m obo - I consider cool negg 4m in trade value',
    // the value is not the price of the item
    'lowest on TP is 12m',
    'best offer quick sale. lowest on TP is 17m.',
    '100 for 480 mil , mail me',
    '4.9m each, 50 available',
    '1mil dmg done',
    '100m in bank, saving for a stamp',
    '81m or 10% lower than lowest',
    'Super Negg x4, or grab the one I have in auctions for 17.5M.',
    // no unit, or a malformed number
    '14.5',
    '174 np pure only',
    '500.000 np or the best offer',
    '15,000,00 pure',
    // no price
    '',
    '6 cool neggs',
    'NM offers',
  ])('leaves "%s" to people', (wishlist) => {
    expect(getSafeWishlistPrice(wishlist)).toBeNull();
  });

  test('stays fast on a hostile wishlist', () => {
    const start = performance.now();
    for (const text of ['.', '~ ', 'for ', '1', '1,', 'obo ', '1m or '])
      getSafeWishlistPrice(text.repeat(5000));

    expect(performance.now() - start).toBeLessThan(1000);
  });
});
