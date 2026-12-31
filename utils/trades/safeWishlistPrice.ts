// Second, much stricter reading of a wishlist: only answers when it opens with its price and
// nothing after it can change that value. Used to approve the wishlist parser prices without a
// vote, so when in doubt it returns null.
import { UNIT, UNIT_RE } from './wishlistPrice';

const NUMBER = '\\d{1,3}(?:,\\d{3})+|\\d+(?:[.,]\\d{1,2})?';
// "20,000,000", "20000000" or a number with a unit: "2000 np" and "14.5" are left to people
const AMOUNT = `(?:(\\d{1,3}(?:,\\d{3}){2,}|\\d{1,3}(?:\\.\\d{3}){2,}|\\d{7,11})|(${NUMBER})\\s*(${UNIT_RE}))(?![a-z\\d])(?![.,]\\d)`;

const INTRO =
  "(?:(?:looking|asking|hoping|seeking|around|about|at least|for|price|is|i'm|im|i am|just|only|obo|auto|autobuy|pure|np|quicksale|quick sale|open to offers?)\\b[\\s:,.!~-]*)*";
const PRICE_WORDS =
  '(?:(?:in\\s+)?(?:nps?|neopoints?|pure|obo|or best offers?|firm|auto|only|please|pls|plz)\\b[\\s.!]*)*';
const OPENING = new RegExp(`^[^a-z\\d]*${INTRO}[^a-z\\d]*${AMOUNT}\\s*${PRICE_WORDS}`);

// "20m + 2 cool neggs", "10m＋2 cool neggs", "20 M aaand... a brew", "1.5m with a nice item"
const ADDITION =
  /^\s*[)\]]?\s*(?:[+＋&]|\bplus\b|\bpus\b|\ba+nd+\b|\bw\/|\bwith\b|\badd|\bn\b|\bet\b|\by\b|-?\s*\d)/;
// ", cool neggs + pure" after a plain price may be a list of what is accepted or an addition
const COMMA_ADDITION = /^\s*,[^.!;]*\+/;
const OPEN_TO_OFFERS = /obo|best offer/;
const OTHER_VALUE = new RegExp(`${AMOUNT}|\\d\\s*(?:${UNIT_RE})\\b`);
// the amount may be a unit price, a goal, somebody else's price, damage dealt in battle...
const DOUBT =
  /\b(?:than|below|under|lower|less|over|worth|valued?|per|each|ea|for all|damage|dmg|done|goal|sav(?:e|ing)|bank|fund\w*|prize|guild|raffle|start\w*|bid\w*|min|minimum|lowest is|currently|was|were|seen|seeing|not|don'?t want|total|short|away|more to go|half|deposit|first|rest|remaining)\b/;
const ALTERNATIVE = /^\s*[,.!-]*\s*(?:or\b|\/)/;

const readAmount = (plain?: string, number?: string, unit?: string) => {
  if (plain) return Number(plain.replace(/[.,]/g, ''));

  // "1,500k" has a thousands separator, "6,5m" a decimal comma
  const value = /,\d{3}/.test(number!) ? number!.replaceAll(',', '') : number!.replace(',', '.');
  return Math.round(Number(value) * UNIT[unit!]);
};

/** The price the wishlist opens with, or null when anything else in it could change the value. */
export const getSafeWishlistPrice = (wishlist: string): number | null => {
  const l = wishlist.toLowerCase().replaceAll('’', "'").replace(/\s+/g, ' ').trim();

  const opening = l.match(OPENING);
  if (!opening) return null;

  const rest = l.slice(opening[0].length);
  if (ADDITION.test(rest) || OTHER_VALUE.test(rest) || DOUBT.test(rest)) return null;
  if (COMMA_ADDITION.test(rest) && !OPEN_TO_OFFERS.test(opening[0])) return null;
  // item counts only as another way to pay: "35m or 7 cool neggs", "50m / 10 neggs"
  if (/\d/.test(rest) && !ALTERNATIVE.test(rest)) return null;

  return readAmount(opening[1], opening[2], opening[3]);
};
