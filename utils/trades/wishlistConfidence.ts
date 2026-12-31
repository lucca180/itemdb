// How much the price that the wishlist parser reads can be trusted. It decides what happens to it:
//   safe    approved without a vote
//   high    suggested, people vote on it
//   medium  not suggested, the lot goes to the pricing queue
//   low     same, and a price sent by somebody is voted even when the parser reads the same one:
//           both may have fallen for the same mistake
import {
  AMOUNT,
  ANY_AMOUNT,
  DOUBT,
  getSafeWishlistPrice,
  isPlainAlternative,
  normalizeWishlist,
  readAmount,
} from './safeWishlistPrice';
import { UNIT, UNIT_RE, type WishlistLotItem } from './wishlistPrice';

export type WishlistConfidence = 'safe' | 'high' | 'medium' | 'low';

const ITEMS = '(?:(?:cool|super|spiked) )*(?:neggs?|ets|items?|stamps?|books?|paint ?brush(?:es)?)';
const PURE = '(?:(?:in )?(?:nps?|pure|neopoints?)\\s*)*';
const PLUS = /\+|＋|&|\bplus\b|\band\b/;

// "have 56 super neggs", "selling 100 for 425m", "900+ for sale", "95 available"
const FOR_SALE = [
  /\b(?:have|selling|sell|got|bulk|for all)\s+(?:x\s?)?(\d{1,4})(?![\d.,]*\d|\s*(?:k|m|mil|mill|mills|million|millions|b|bil|billion)\b)/g,
  /(?<![\d.,])(\d{1,4})\+?\s*(?:x )?(?:for|available|more|left|in stock|pieces)\b/g,
];

const readAmounts = (text: string) =>
  [...text.matchAll(ANY_AMOUNT)].map((match) => readAmount(match[1], match[2], match[3]));

// --- high: rules with an exception to the plain price. Each one rewrites the wishlist without the
// exception, and what is left has to be a safe wishlist.

/** "8-10m" is 8m (pt-19). */
const RANGE = new RegExp(
  `(?<![\\d.,])(\\d+(?:\\.\\d+)?)\\s*(${UNIT_RE})?\\s*(?:-|–|to)\\s*(\\d+(?:\\.\\d+)?)\\s*(${UNIT_RE})(?![a-z\\d])`
);
const readRange = (l: string) => {
  const match = l.match(RANGE);
  if (!match) return null;

  const [range, from, fromUnit = match[4], to, toUnit] = match;
  if (Number(from) * UNIT[fromUnit] >= Number(to) * UNIT[toUnit]) return null;
  return l.replace(range, `${from}${fromUnit}`);
};

/** "30m (20m pure + 2 cool neggs)", "60m = 20m + 10 cool neggs": the total (pt-20). */
const BREAKDOWN = new RegExp(
  `^(.*?${AMOUNT}\\s*(?:nps?|pure)?)\\s*(?:\\(([^)]*)\\)|=\\s*(${AMOUNT}\\s*(?:nps?|pure)?\\s*(?:\\+|plus|and)\\s*\\d+\\s*${ITEMS}))`
);
const readTotal = (l: string) => {
  const match = l.match(BREAKDOWN);
  if (!match) return null;

  const total = readAmount(match[2], match[3], match[4]);
  const parts = match[5] ?? match[6];
  if (!PLUS.test(parts) || !readAmounts(parts).every((part) => part < total)) return null;
  return match[1] + l.slice(match[0].length);
};

/** "150m pure or 180m cool neggs" is 150m (pt-27). */
const PURE_FIRST = new RegExp(
  `^(.*?${AMOUNT}\\s*(?:nps? )?pure)[\\s.,]*(?:\\bor\\b|/)\\s*${AMOUNT}[\\s.]*(?:worth )?(?:in |of )?(?=${ITEMS})`
);
const readPureFirst = (l: string) => {
  const match = l.match(PURE_FIRST);
  if (!match) return null;

  const pure = readAmount(match[2], match[3], match[4]);
  if (readAmount(match[5], match[6], match[7]) < pure) return null;
  return `${match[1]} or ${l.slice(match[0].length)}`;
};

/** "20m+" is at least 20m (pt-19), unless items follow: "20m+ cool negg". */
const OPEN_PLUS = new RegExp(`(${AMOUNT}\\s*(?:nps?|pure)?)\\s*\\+(?!\\s*/?\\s*-)(.*)$`);
const readOpenPlus = (l: string) => {
  const match = l.match(OPEN_PLUS);
  if (!match) return null;

  const rest = match[5];
  const isAlternative = /^\s*(?:or\b|\/)/.test(rest);
  if (!isAlternative && (/^\s*[a-z\d]/.test(rest) || new RegExp(ITEMS).test(rest))) return null;
  return l.slice(0, match.index) + match[1] + rest;
};

/** "10m + 5m ETS" is 15m: the owner wrote what the items are worth (pt-23). */
const VALUED_ITEMS = new RegExp(
  `${AMOUNT}\\s*${PURE}(?:\\+|&|plus|and)\\s*${AMOUNT}\\s*(?:worth )?(?:in |of )?(?:equivalent |other )?${ITEMS}\\b`
);
const readValuedItems = (l: string) => {
  const match = l.match(VALUED_ITEMS);
  if (!match) return null;

  const total = readAmount(match[1], match[2], match[3]) + readAmount(match[4], match[5], match[6]);
  return l.replace(match[0], `${total / 1000}k`);
};

/** "80 available 3.4m pure each": how many are for sale doesn't change the price of each one. */
const EACH_PRICE = new RegExp(`${AMOUNT}\\s*${PURE}/?\\s*(?:each|ea)\\b`);
const isOnlyPriceEach = (l: string) => EACH_PRICE.test(l) && readAmounts(l).length === 1;
const readPriceEach = (l: string) =>
  isOnlyPriceEach(l)
    ? FOR_SALE.reduce((text, pattern) => text.replace(pattern, ' '), l).replace(
        /\b(?:of (?:these|them)|in total|total|sale|just)\b/g,
        ' '
      )
    : null;

/** "6 cool neggs and 2mil or 26m pure" is 26m (pt-25). */
const readPureAfterPackage = (l: string) => {
  const options = l.split(/,? \(?or /);
  const packages: string[] = [];
  while (options.length && (PLUS.test(options[0]) || !readAmounts(options[0]).length))
    packages.push(options.shift()!);

  const [price] = readAmounts(options[0] ?? '');
  if (!price || !packages.length || !packages.every(isPlainAlternative)) return null;
  if (!packages.flatMap(readAmounts).every((amount) => amount < price)) return null;
  return options.join(' or ');
};

const isHigh = (l: string, amount: number, price: number) =>
  [
    readRange,
    readTotal,
    readPureFirst,
    readOpenPlus,
    readValuedItems,
    readPriceEach,
    ...(amount === 1 ? [readPureAfterPackage] : []),
  ].some((rewrite) => {
    const text = rewrite(l);
    return text !== null && isSamePrice(getSafeWishlistPrice(text, amount), price);
  });

// --- low: wishlists that the parser is known to misread

const LOW = [
  // "20m + a cool negg", "20 mil and 2 cools"
  `${AMOUNT}\\s*${PURE}[)\\],]*\\s*(?:\\+(?!\\s*/?\\s*-)|＋|&|(?:plus|pus|with)\\b|w/|and (?:an?|any|some|\\d+|[a-z ]{0,25}?${ITEMS})\\b)`,
  // "2 cool neggs + 7 mil", "Valuable items plus 4m"
  `(?:[a-z)\\]]\\s*\\+|\\bplus|\\band)\\s*~?\\s*${AMOUNT}`,
  // "count as 4m each", "neggs (4m each)", "valued at 4 million each", "cool negg = 4.7m"
  `\\b(?:count|counts|valued?|consider|worth)\\b[^.!?]{0,25}${AMOUNT}\\s*(?:each|ea|per|in value|in trade)\\b`,
  `\\b(?:neggs?|items?|ets|stamps?)\\b[^\\w.!?]{0,3}(?:at |are |is |for )?[^\\w.!?]{0,3}${AMOUNT}\\s*(?:each|ea|per|a pop)\\b`,
  `\\bneggs?\\s*[=@]\\s*${AMOUNT}`,
  `\\bnegg\\b[^.!?]{0,15}\\b(?:valued|worth)\\b[^.!?]{0,10}${AMOUNT}`,
  // somebody else's price: "lowest on TP is 80 mil", "worth over 2mil", "can come in below 20m"
  `\\b(?:lowest|cheapest|only other|another|last ever|going for|started|starting|bid|worth over|below|under|less than|higher than)\\b[^.!?]{0,30}${AMOUNT}`,
  `${AMOUNT}\\s*(?:is )?(?:the )?(?:lowest|cheapest|less|lower|cheaper|below|under|off)\\b`,
  `\\b(?:similar\\b[^.!?]{0,30}|others? (?:are |is )?)(?:priced|listed|going)\\b[^.!?]{0,15}${AMOUNT}`,
  // what the owner pays, or only a part of the price: "will also offer 53m", "~50M and rest in NP"
  `\\b(?:(?:will|would) (?:also )?offer|(?:will|would|can|i'll) (?:also )?(?:add|pay|give)|adding) ${AMOUNT}`,
  `${AMOUNT}[^.!?]{0,20}\\band (?:the )?rest\\b`,
  `\\d\\s*\\+\\s*${AMOUNT}`,
  // not a price: "1mil damage", "help me save 12,000,000"
  '\\b(?:damage|dmg|prize|raffle|guild|goal|help me)\\b',
  // "pile of dung x 1000"
  '\\bx\\s?\\d{3,}\\b',
].map((pattern) => new RegExp(pattern));

const sellsAnotherAmount = (l: string, amount: number) =>
  FOR_SALE.some((pattern) => [...l.matchAll(pattern)].some((match) => Number(match[1]) !== amount));

// "20m in pure and cool neggs" is a total, not an addition (pt-21)
const MIXED_TOTAL = new RegExp(`\\bin (pure|nps?)\\s*(?:and|\\+|&)\\s+(?=${ITEMS}\\b)`, 'g');

const isLow = (wishlist: string, amount: number) => {
  // rules that are known to be right, even when the rest of the wishlist isn't clear
  const known = [readOpenPlus, readValuedItems].reduce((l, read) => read(l) ?? l, wishlist);
  const l = known.replace(MIXED_TOTAL, 'in $1 or ');
  return (
    LOW.some((pattern) => pattern.test(l)) || (!isOnlyPriceEach(l) && sellsAnotherAmount(l, amount))
  );
};

// --- between high and medium: a short wishlist with a single value is clear, a story isn't
const MAX_CLEAR_WORDS = 12;
const FOLLOWED_BY_MORE = new RegExp(`${AMOUNT}\\s*${PURE}(?:\\+|＋|&|(?:and|plus|with)\\b|\\d)`);
// "JN says 8m", "highest offer over 3m", "will beat TP by 15m", "33 to sell, 165m for them all"
const NOT_THE_PRICE =
  /\b(?:says|worth|valued|over|above|more than|beat|by|last offer|bought|purchased|sold|listed|again|minus|discount of|shop wiz|auctions? at|race|misprice|done|if|of these|of them|to sell|for all)\b/;
// "or 6 cool neggs" and ":3" are the only other numbers allowed
const HARMLESS_NUMBERS = /(?:\bor|\/)\s*\d+\s*x?\s*[a-z]|:3/g;

const isClear = (l: string) =>
  l.split(' ').length <= MAX_CLEAR_WORDS &&
  new Set(readAmounts(l)).size === 1 &&
  !FOLLOWED_BY_MORE.test(l) &&
  !NOT_THE_PRICE.test(l) &&
  !DOUBT.test(l) &&
  !/\d/.test(l.replace(ANY_AMOUNT, ' ').replace(HARMLESS_NUMBERS, ' '));

const isSamePrice = (a: number | null, b: number) => a !== null && Math.abs(a - b) <= 1;

/** Confidence in the prices (one per item) that the wishlist parser read for a lot. */
export const getWishlistConfidence = (
  wishlist: string,
  items: WishlistLotItem[],
  prices: (number | null)[]
): WishlistConfidence => {
  const [price] = prices;
  // "10m | 5m | nm": the parser only answers when each slot of the list has its own value
  if (
    prices.some((other) => other !== price) ||
    items.some((item) => item.item_iid !== items[0].item_iid)
  )
    return 'high';

  const l = normalizeWishlist(wishlist);
  const amount = items.reduce((sum, item) => sum + (item.amount || 1), 0);

  if (price !== null) {
    if (isSamePrice(getSafeWishlistPrice(l, amount), price))
      return items.length === 1 ? 'safe' : 'high';
    if (isHigh(l, amount, price)) return 'high';
  }

  if (isLow(l, amount)) return 'low';
  return items.length === 1 && isClear(l) ? 'high' : 'medium';
};
