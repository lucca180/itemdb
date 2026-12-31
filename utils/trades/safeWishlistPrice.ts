// Second, much stricter reading of a wishlist: only answers when its price is clear and nothing
// around it can change that value. Used to approve the wishlist parser prices without a vote, so
// when in doubt it returns null.
import { UNIT, UNIT_RE } from './wishlistPrice';

// "1,500", "1.325 mil", "14.5" (a dot before three digits is only a decimal in millions or more)
const NUMBER = '\\d{1,3}(?:,\\d{3})+(?!\\.\\d)|\\d+\\.\\d{3}(?=\\s*[mb])|\\d+(?:[.,]\\d{1,2})?';
// "20,000,000", "20000000NP" or a number with a unit: "2000 np" and "14.5" are left to people
export const AMOUNT = `(?:(\\d{1,3}(?:,\\d{3}){2,}|\\d{1,3}(?:\\.\\d{3}){2,}|\\d{7,11})(?=nps?\\b|[^a-z\\d]|$)|(${NUMBER})\\s*(${UNIT_RE})(?![a-z\\d]))(?![.,]\\d)`;
export const ANY_AMOUNT = new RegExp(AMOUNT, 'g');
const SHORT_AMOUNT = new RegExp(`\\d\\s*(?:${UNIT_RE})\\b`);

// words that may come before the price without changing it: "NM offers. 250 mil", "QS 15m"
const INTRO =
  "(?:(?:looking|asking|hoping|seeking|around|about|approx|approximately|roughly|at least|at|for|price|is|i'm|im|i am|just|only|obo|(?:or )?best offers?|auto|autobuy|instant buy|pure|nps?|qs|(?:super )?(?:quicksale|quick sale)|super offer|res|reserved|open to offers?|offers?|of|nm|neomail|mail|me|to|auctions?|please|pls|online|daily|hmm)\\b[\\s:;,.!~=()/&-]*)*";
const PRICE_WORDS =
  '(?:(?:in\\s+)?(?:nps?|neopoints?|pure|obo|or best offers?|firm|auto|only|please|pls|plz)\\b[\\s.!]*)*';
const OPENING = new RegExp(`^[^a-z\\d]*${INTRO}[^a-z\\d]*${AMOUNT}\\s*${PRICE_WORDS}`);

// "20m + 2 cool neggs", "10m＋2 cool neggs", "20 M aaand... a brew", "1.5m with a nice item"
const ADDITION =
  /^[\s)\].,!]*(?:[+＋&]|\bplus\b|\bpus\b|\ba+nd+\b|\bw\/|\bwith\b|\badd|\bn\b|\bet\b|\by\b|-?\s*\d)/;
// ", cool neggs + pure" after a plain price may be a list of what is accepted or an addition
const COMMA_ADDITION = /^\s*,(?!\s*or\b)[^.!;]*\+/;
const OPEN_TO_OFFERS = /obo|best offer/;
// "20m in pure + cool neggs" is a total that can be paid in a mix, not an addition (pt-22)
const PAID_IN_PURE = /\bin\s+(?:pure|nps?)\s*$/;
const MIX =
  /^\s*(?:and\s*\/\s*or|and|\+|&)\s+(?=(?:(?:cool|super|spiked) )*(?:neggs?|ets|items?)\b)/;

// the amount may be a goal, somebody else's price, damage dealt in battle...
export const DOUBT =
  /%|\b(?:for all|damage|dmg|goal|saved|bank|prize for|grand prize|guild|raffle|start\w*|bid\w*|lowest is|currently|was|were|seen|seeing|short|away|more to go|half|deposit|first|rest|remaining|for \d)\b/;
// "5m less than the lowest"
const RELATIVE = /^\s*(?:less|lower|cheaper|below|under|over|above|more|off)\b/;
const ALTERNATIVE = /^\s*[,.!-]*\s*(?:or\b|\/)/;

const EACH = /^\s*\/?\s*(?:each|ea)\b/;
const PER_UNIT = /\b(?:each|ea|per|piece|apiece|unit|one|single)\b/;

export const readAmount = (plain?: string, number?: string, unit?: string) => {
  if (plain) return Number(plain.replace(/[.,]/g, ''));

  // "1,500k" has a thousands separator, "6,5m" a decimal comma
  const value = /,\d{3}/.test(number!) ? number!.replaceAll(',', '') : number!.replace(',', '.');
  return Math.round(Number(value) * UNIT[unit!]);
};

export const normalizeWishlist = (wishlist: string) =>
  wishlist.toLowerCase().replaceAll('’', "'").replace(/\s+/g, ' ').trim();

/** One short phrase; "14/15m" is a range, "w/ 20m" and "neggs and/or 20m" may be additions. */
export const isPlainAlternative = (items: string) =>
  items.length <= 80 &&
  !/[|]|\+\s?\/|[.!?] [a-z]/.test(items) &&
  !/(?:\d|\bw|\band|\+)\s*$/.test(items) &&
  !DOUBT.test(items) &&
  !/\b(?:lowest|cheapest|tp|trading post|price)\b/.test(items);

/** "7 cool neggs or 35m": drops the items, which are only another way to pay (pt-25). */
const skipLeadingItems = (l: string) => {
  const parts = l.split(/,? or |\s?\/\s?/);
  const index = parts.findIndex((part) => SHORT_AMOUNT.test(part) || /\d{4}|\d,\d{3}/.test(part));
  if (index <= 0 || !isPlainAlternative(parts.slice(0, index).join(' '))) return null;

  return parts.slice(index).join(' or ');
};

/**
 * Takes the other amounts out of what follows the price, or null when one of them competes with
 * it. They are fine when they repeat the price, "80,000,000 (80m)", or when it is a smaller amount
 * that needs items on top, "28m or 20m + 2 cool neggs".
 */
const dropAlternativeAmounts = (rest: string, price: number) => {
  if (!SHORT_AMOUNT.test(rest) && rest.search(ANY_AMOUNT) < 0) return rest;
  if (
    !/^\s*[,.!-]*\s*(?:or\b|\/|\()/.test(rest) ||
    /=(?!\s*auto)|@/.test(rest) ||
    PER_UNIT.test(rest)
  )
    return null;

  for (const match of rest.matchAll(ANY_AMOUNT)) {
    const amount = readAmount(match[1], match[2], match[3]);
    const before = rest.slice(0, match.index);
    const after = rest.slice(match.index + match[0].length);
    const hasItemsOnTop =
      /^\s*(?:nps?|pure)?\s*(?:\+|\bplus\b|&|\band\b)\s*\S/.test(after) ||
      /(?:\+|\bplus\b|&|\band\b)\s*$/.test(before);

    if (amount !== price && !(amount < price && hasItemsOnTop)) return null;
  }

  const withoutAmounts = rest.replace(ANY_AMOUNT, ' ');
  return SHORT_AMOUNT.test(withoutAmounts) ? null : withoutAmounts;
};

/**
 * The price per unit in the wishlist, or null when anything else in it could change the value.
 * `amount` is how many units of the item the lot has: they share the price unless it says "each".
 */
export const getSafeWishlistPrice = (wishlist: string, amount = 1): number | null => {
  const l = normalizeWishlist(wishlist);

  let text: string | null = l;
  let opening = l.match(OPENING);
  if (!opening && amount === 1) {
    text = skipLeadingItems(l);
    opening = text?.match(OPENING) ?? null;
  }
  if (!text || !opening) return null;

  const price = readAmount(opening[1], opening[2], opening[3]);
  let rest: string | null = text.slice(opening[0].length);
  if (PAID_IN_PURE.test(opening[0])) rest = rest.replace(MIX, ' or ');
  if (ADDITION.test(rest)) return null;

  rest = dropAlternativeAmounts(rest, price);
  if (rest === null || DOUBT.test(rest) || RELATIVE.test(rest)) return null;
  if (COMMA_ADDITION.test(rest) && !OPEN_TO_OFFERS.test(opening[0])) return null;
  // item counts only as another way to pay: "35m or 7 cool neggs", "50m / 10 neggs"
  if (/\d/.test(rest) && !ALTERNATIVE.test(rest)) return null;

  if (amount === 1 || EACH.test(rest)) return price;
  return PER_UNIT.test(l) ? null : Math.round(price / amount);
};
