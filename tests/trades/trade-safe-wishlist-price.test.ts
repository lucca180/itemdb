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
    ['400M in NP and/or Cool Neggs. Message to auction', 400e6],
    ['25M in pure + cool neggs, or NM to set up auction.', 25e6],
    ['70m in pure and cool neggs', 70e6],
    // the other amount repeats the price or needs items on top
    ['28M or 20mil + 2 cool neggs', 28e6],
    ['25m or 20m and cool negg', 25e6],
    ['400m or 100 Cool Negg or 3 Alien Attack Pea + 10m, firm', 400e6],
    ['80,000,000 (80m) - Open to fair offers', 80e6],
    ['13 M (10 M nps + item)', 13e6],
    ['30m or 20m + 2 Cool Neggs or 7 Cool Neggs or 30m in ETS.', 30e6],
    // the items come before the price
    ['7 cool neggs or 33mil', 33e6],
    ['Blue Tongi bead or 20 mil', 20e6],
    ['8 cool negg / 34m', 34e6],
    // the price comes after words that don't change it
    ['NM offers. 250 mil pure or a stamp', 250e6],
    ['Mail offers, at least 20m', 20e6],
    ['QS 15m', 15e6],
    ['res 150m', 150e6],
    // words that look like a doubt
    ['4.5 mil np or a stamp of equal value', 4.5e6],
    ['1B worth of battledome items not in my gallery', 1e9],
    ['58m, nm if someone goes lower than me on TP!', 58e6],
    ['3.4m each', 3.4e6],
    // number formats
    ['12,999,999NP', 12_999_999],
    ['1.325 mil', 1.325e6],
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
    '20mil. + Flip Phone',
    '20m+',
    'Snowager w/ 20m',
    'cool neggs and 20m',
    '4 cool neggs + 20m',
    '20m pure + cool neggs',
    // more than one value
    '20m pure or 30m in ETS',
    '20m or 15m',
    '28m or 20m + 2 cool neggs (4m each)',
    '14/15m',
    'at least the range of 6 or 7m',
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
    'This is 100 million on item data base',
    'lowest on TP or 20m',
    '5m less than the lowest',
    '2m under TP price',
    '100m saved so far',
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

  test.each([
    // pt-17: identical items share the total
    ['80m. Neomail to auction. Online daily.', 20, 4e6],
    ['14m', 3, 4_666_667],
    ['12m or 3 cool neggs', 3, 4e6],
    ['4.1m each', 20, 4.1e6],
    ['40m pure each or overpay in ets, mail offers', 8, 40e6],
    ['4mil ea', 3, 4e6],
  ])('reads "%s" for %i units', (wishlist, amount, price) => {
    expect(getSafeWishlistPrice(wishlist, amount)).toBe(price);
  });

  test.each([
    '45M a piece',
    '20m for one',
    '20m, price per unit',
    '20m. I also have more for 4m each',
    '4m each or 18m for 5',
    '7 cool neggs or 33mil',
  ])('leaves "%s" to people when there are 5 units', (wishlist) => {
    expect(getSafeWishlistPrice(wishlist, 5)).toBeNull();
  });

  test('stays fast on a hostile wishlist', () => {
    const start = performance.now();
    for (const text of ['.', '~ ', 'for ', '1', '1,', 'obo ', '1m or ', ' or ', '/ ', '1m + a or '])
      getSafeWishlistPrice(text.repeat(5000));
    getSafeWishlistPrice('9m or ' + '1m + a '.repeat(5000));

    expect(performance.now() - start).toBeLessThan(1000);
  });
});
