import { describe, expect, test } from 'vitest';
import { getWishlistConfidence } from '@utils/trades/wishlistConfidence';
import { getWishlistPrices } from '@utils/trades/wishlistPrice';

const M = 1e6;

/** Price that the parser reads for `amount` units of an item and how much it is trusted. */
const read = (wishlist: string, amount = 1) => {
  const items = [{ item_iid: 100, name: 'Example Item', amount }];
  const expected = getWishlistPrices(wishlist, items, null, new Set());
  if (!('prices' in expected)) throw new Error(`the parser abstains: ${expected.abstain}`);

  return [getWishlistConfidence(wishlist, items, expected.prices), expected.prices[0]];
};

describe('getWishlistConfidence', () => {
  test.each([
    ['20m obo', 1, 20 * M],
    ['28M or 20mil + 2 cool neggs', 1, 28 * M],
    ['23m, or 19m + 1 cool negg', 1, 23 * M],
    ['80m. Neomail to auction.', 20, 4 * M],
    ['4.1m each', 20, 4_100_000],
  ])('trusts "%s" (%i units)', (wishlist, amount, price) => {
    expect(read(wishlist, amount)).toEqual(['safe', price]);
  });

  test.each([
    // the lowest value of a range
    ['~8-10m', 8 * M],
    ['Offers of 15-17mil.', 15 * M],
    ['Looking for 150m to 200m. Cool neggs are fine', 150 * M],
    // the pure value first
    ['150m pure or 180m cool neggs', 150 * M],
    ['55m Pure or 60M in ETS', 55 * M],
    // a package or its price in pure
    ['6 cool neggs and 2mil or 26m pure! Willing to drop slightly lower', 26 * M],
    ['20m + 2 cool negg , or 28 m to auction!', 28 * M],
    ['Looking for Faerie Paint Brush + 2m neopoints (or 3.4m pure)', 3.4 * M],
    // a total and its parts
    ['30m (20m pure + 2 Cool Neggs)', 30 * M],
    ['17m (4x cool neggs + 1m)', 17 * M],
    ['60m = 20m + 10 cool neggs here or nm to auctions/offers', 60 * M],
    // short, with a single value
    ['New charm! 12m or 3 cool neggs', 12 * M],
    ['25m online daily or 6 cool neggs', 25 * M],
    ['55M pure preferred or 15 cool neggs', 55 * M],
    ['140mil. pure/140mil. in Cool Neggs = Auto!! Neo-mail offers.', 140 * M],
    ['Make an offer. 17 million np auto.', 17 * M],
    ['125 Mil via Auction? :3', 125 * M],
    ['I prefer NP, looking for 85 million', 85 * M],
    // at least this much
    ['20m+', 20 * M],
    ['20mil+ :)', 20 * M],
    ['200m+, nm offers', 200 * M],
    ['2x attack pea or 800m+', 800 * M],
    // items with the value that the owner gives them
    ['10M + 5M ETS Items', 15 * M],
    ['20 million in NP and 40 million in items. Online all day', 60 * M],
    ['10M Pure + 5M in Equivalent Items (Stamps/Neggs/TCGs)', 15 * M],
    ['20m pure and 1.5m in items is auto', 21.5 * M],
  ])('is quite sure about "%s"', (wishlist, price) => {
    expect(read(wishlist)).toEqual(['high', price]);
  });

  test.each([
    ['80 available 3.4m pure each, mail to offer', 20, 3_400_000],
    ['3.4m pure each 85 available, mail to offer', 5, 3_400_000],
    ['Have 60 total, 5.8m each. NM me please (:', 30, 5_800_000],
    ['Selling 126 at 4.8mil each. Mail for auction', 1, 4_800_000],
    ['Open to Offers 80m+', 20, 4 * M],
  ])('is quite sure about "%s" (%i units)', (wishlist, amount, price) => {
    expect(read(wishlist, amount)).toEqual(['high', price]);
  });

  test.each([
    'Will consider offers of 95m+',
    '20m plus 5m worth of items please. r99s not in my gallery are also considered!',
    'Emptying the safe! All the rare toys will be for sale. ~ 110m (pure/cool negg)',
    'Purchased at 51m in stamps today :3 im a happy camper',
    'Last sold for 400M.',
    'JN says 8m',
    'Highest offer OVER 4.4 million points.',
    'More super neggs in auctions at 4.6m :)',
    'Around 30m. Looking for r99s not in my gallery please. =)',
    'First 50 million in pure and cool neggs',
    '81m or 10% lower than lowest',
  ])('is not sure about "%s"', (wishlist) => {
    expect(read(wishlist)[0]).toBe('medium');
  });

  test.each([
    // items without a value, or with one, on top of the price
    ['20m + a cool negggg', 1],
    ['20 mil and 2 cools. ...or a blue Tongi Bead !', 1],
    ['[20m + 2 Cool Neggs]', 1],
    ['10m pure, plus 4 cool or spiked neggs.', 1],
    ['Valuable itens plus 3.999.000np', 1],
    ['20M +. cool negg', 1],
    ['20m + ? cool negg, TRY', 1],
    ['20m+ rare cool neggs', 1],
    // the price of more units than the lot has
    ['have 56 super neggs only taking old bd items worth 191m or more or pure', 1],
    ['Selling 100 for 425m - Mail to Set up - Online Now', 15],
    ['82m mail for junk auction, have 900+ for sell at 4.1m each', 20],
    ['20m pure, 95 available, mail to offer', 4],
    // what a negg counts as
    ['30m in pure and cool neggs (count as 4m each). Online daily.', 1],
    ['24m in pure and cool neggs (4m each). Online daily.', 1],
    ['50 million, combo of pure and cool neggs valued at 4 million each.', 1],
    ['Auto: 20M Pure AND MPs + Zed Codestones or 1 Cool Negg valued up to 4m', 1],
    // only a part of the price, or what the owner pays
    ['25 mil, 20+ 5 mil in PB or neggs', 1],
    ['Taking offers. Looking for stamps ~50M and rest in NP/Cool Neggs', 1],
    ['Taking offers. Looking for 50-100M stamps and rest in NP/Cool Neggs.', 1],
    ['rod of supernova. will also offer 53m pure for the rod.', 13],
    ['Adding 15m pure for Alien Attack Pea. Nm to discuss =)', 1],
    // somebody else's price, or no price at all
    ['Pure NP works too. Similar backgrounds priced at 50m, but that seems a bit insane', 1],
    ['Current lowest on TP is 80 mil', 1],
    ['please message me about a trade, can come in below 20m', 1],
    ['Highest bid OVER 3.1 MILLION points.pls.', 1],
    ['200,000 NPS! Help me save 1,232,201 / 12,000,000', 1],
    ['Pile of Dung x 1000', 20],
  ])('distrusts "%s" (%i units)', (wishlist, amount) => {
    expect(read(wishlist, amount)[0]).toBe('low');
  });

  test('two rules at odds are not a high confidence', () => {
    expect(read('20m + 2 cool neggs OR 20 million + stamps I need')[0]).toBe('low');
  });

  test('people vote on the prices of lots with several slots', () => {
    const items = [{ item_iid: 100 }, { item_iid: 200 }, { item_iid: 300 }];
    expect(getWishlistConfidence('10m | 5m | nm', items, [10 * M, 5 * M, null])).toBe('high');

    const equal = [{ item_iid: 100 }, { item_iid: 100 }];
    expect(getWishlistConfidence('10m | 5m', equal, [10 * M, 5 * M])).toBe('high');
    expect(getWishlistConfidence('50m each', equal, [50 * M, 50 * M])).toBe('high');
    expect(getWishlistConfidence('50m + a negg', equal, [25 * M, 25 * M])).toBe('low');
  });

  test('stays fast on a hostile wishlist', () => {
    const items = [{ item_iid: 100, amount: 1 }];
    const start = performance.now();
    for (const text of [
      '1m ',
      '1m (',
      '1m = ',
      'and ',
      'pure ',
      'negg ',
      '1-',
      '1m or ',
      'x1 ',
      '1m pure or ',
      '1m+ ',
      '1m + 1m ',
      'have 5 ',
    ])
      getWishlistConfidence(text.repeat(1000), items, [1]);

    expect(performance.now() - start).toBeLessThan(2000);
  });
});
