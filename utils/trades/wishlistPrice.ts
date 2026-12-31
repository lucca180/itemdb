// Reads a Trading Post wishlist the way the trade pricing guidelines do and returns the
// price each lot slot should get (null = leave blank), or abstains when the wishlist is
// ambiguous. Pure: item names the wishlist may mention are passed in by the caller.

export const UNIT: Record<string, number> = {
  k: 1e3,
  m: 1e6,
  mil: 1e6,
  mils: 1e6,
  mill: 1e6,
  mills: 1e6,
  million: 1e6,
  millions: 1e6,
  millon: 1e6,
  mio: 1e6,
  mm: 1e6,
  b: 1e9,
  bn: 1e9,
  bil: 1e9,
  billion: 1e9,
};
export const UNIT_RE = 'k|millions|million|millon|mills|mill|mils|mil|mio|mm|m|billion|bil|bn|b';

// payment items and generic "something else" words; specific items come from knownItemNames
const ITEM_WORDS =
  /c\s*o?\s*o?l?\s*neggs?\b|\bs(uper\s*)?neggs?\b|\bneggs?\b|\bpbs?\b|paint\s*brush(es)?|\bcns?\b|\bbpbs?\b|\bets\b|\bhts\b|\bbaby\b|\bsomething\b|\bitems?\b|\bstuff\b|\bstamps?\b|\bplush(ie|y)s?\b|\bpotions?\b|\bmorph(ing)?s?\b|\bcodestones?\b|\bbooks?\b|\bpeas?\b|\bsaps?\b|\bcollectables?\b|\bdubloons?\b|\bpetpets?\b|\bnerkmids?\b|\bgoodie bags?\b|\bwearables?\b|\bfilters?\b|\bcharms?\b/i;

const MAX_NAME_WORDS = 6;
const MAX_NAME_TOKENS = 80;

export type WishlistLotItem = {
  item_iid?: number | null;
  name?: string | null;
  amount?: number | null;
};

export type WishlistPrices = { prices: (number | null)[]; reason: string } | { abstain: string };

const tokenize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9' -]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

/** Word sequences of the wishlist that could be an item name (to look up in Items). */
export const getWishlistNameCandidates = (wishlist: string) => {
  const tokens = tokenize(wishlist).slice(0, MAX_NAME_TOKENS);
  const out = new Set<string>();
  for (let n = 1; n <= MAX_NAME_WORDS; n++)
    for (let i = 0; i + n <= tokens.length; i++) {
      const gram = tokens.slice(i, i + n).join(' ');
      if (gram.length >= 4 && /[a-z]/.test(gram)) out.add(gram);
    }
  return [...out];
};

// "a TCG card from 2004", "10/25/2026": a bare year is not a price, unless the wishlist has
// nothing but price words ("2000 obo")
const YEAR_RE = new RegExp(
  `(?<![a-z\\d_.,#])(?:199\\d|20[0-2]\\d)(?![a-z\\d]|[.,]\\d|\\s*(?:${UNIT_RE}|nps?|neopoints)\\b)`,
  'g'
);
const ONLY_PRICE_WORDS =
  /^[^a-z]*(?:(?:nps?|neopoints|pure|obo|or|best|offer|firm|auto|each|ea|please|pls|plz)\b[^a-z]*)*$/;

const normalize = (wishlist: string) => {
  let l = ' ' + wishlist.toLowerCase().replace(/[ \t\r]+/g, ' ') + ' ';
  l = l.replace(/https?:\/\/\S+|\S+\.(com|net|org)\/\S*/g, ' '); // links carry ids
  if (!ONLY_PRICE_WORDS.test(l)) l = l.replace(YEAR_RE, ' ');
  l = l.replace(/(\d)(?=(?:bpbs?|pbs?|cns?|ets|hts|[cs]?neggs?)\b)/g, '$1 '); // 10bpb
  l = l.replace(/(\d)\s*(,|\.)\s*o{3}/g, '$1$2000'); // 135,ooo,ooo
  l = l.replace(/~?\s*-?ish\b/g, ''); // 60~ish mil
  l = l.replace(new RegExp(`(\\d),(\\d{1,2})(?!\\d)\\s*(?=(${UNIT_RE})\\b)`, 'g'), '$1.$2'); // 6,5m
  l = l.replace(/\b(\d{1,3})((?:\.\d{3}){2,})(?!\d)/g, (_, a, b) => a + b.replaceAll('.', ''));
  while (/\d,\d{3}(?!\d)/.test(l)) l = l.replace(/(\d),(\d{3})(?!\d)/, '$1$2');
  l = l.replace(/(\d+)\s*m\s*(\d{3})\s*k\b/g, (_, a, b) => `${Number(a) * 1000 + Number(b)}k`); // 1m800k
  // ranges take the lowest value: "25-30 mil", "100-120m"
  l = l.replace(
    new RegExp(
      `(\\d+(?:\\.\\d+)?)\\s*(${UNIT_RE})?\\s*(?:-|~|to)\\s*(\\d+(?:\\.\\d+)?)\\s*(${UNIT_RE})\\b`,
      'g'
    ),
    (_, a, u1, _b, u2) => `${a}${u1 ?? u2}`
  );
  return l;
};

// digits glued to letters are usernames or codes (boasurfer3008); bare numbers under 1000
// without a unit are ambiguous (pt-2)
const AMOUNT_RE = new RegExp(
  `(?<![a-z\\d_.,#])(\\d+(?:\\.\\d+)?)\\s*(?:(${UNIT_RE})(?![a-z])|(nps?|neopoints)(?![a-z])|(?![a-z\\d.]))`,
  'g'
);

const amounts = (l: string) => {
  const out: number[] = [];
  for (const m of l.matchAll(AMOUNT_RE)) {
    const n = parseFloat(m[1]);
    let v: number | null = null;
    if (m[2]) v = Math.round(n * UNIT[m[2]]);
    else if (m[3] || n >= 1000) v = Math.round(n);
    if (v != null && v >= 1) out.push(v);
  }
  return out;
};

const AMT = `\\d[\\d.,]*\\s*(?:${UNIT_RE})?\\s*(?:nps?|neopoints)?`;
// "700k lower than lowest", "5% below tp", "lowest on tp by 500k"
const RELATIVE_PHRASE = new RegExp(
  `${AMT}\\s*(?:lower|less|cheaper|below|under|off)\\b(?:\\s*than)?(?:\\s*the)?\\s*(?:lowest|tp|trading post|ssw|sw|jn|itemdb|market)?|` +
    `(?:lowest|cheapest|under(?:cut)?)\\b[^.\\d]{0,25}\\bby\\s*${AMT}|\\d+(?:\\.\\d+)?\\s*%[^.\\d]*`,
  'g'
);
// what the owner is saving for, not the price: "Saving for Zomutt (10/14m)", "trying to reach 100M"
const GOAL_WORDS = /\b(?:sav(?:e|ing)|goal|fund\w*|trying to|reach)\b/;
const GOAL_AMOUNT = new RegExp(
  `${AMT}\\s*\\/\\s*${AMT}|${AMT}\\s*more to go\\b|\\b(?:(?:trying|want|need|hoping) to (?:reach|earn|get to|save)|goal(?: is| of)?:?)\\s*(?:up\\s*)?(?:to\\s*)?${AMT}`,
  'g'
);
// "15,000,00 pure", "4000.000": a digit too few or too many, the value is a guess
const MALFORMED_NUMBER = /\d,\d{3},\d{1,2}(?!\d)|(?<![\d.,])\d{4,}\.\d{3}(?!\d)/;
/** Prices from here on are not stored (TradeItems.price), and are typos: "13,333,333 mil". */
const MAX_PRICE = 99_999_999_999;
const NEGATION = /\b(not|don'?t|do not|isn'?t|never|won'?t)\b[^.!?\d]{0,40}\d/;
const CONNECTOR = /\s*(?:\+|\bplus\b|\band\b|&|\bw\/)\s*/;
const ALTERNATIVE =
  /\bor\b|\/(?!\s*ea)|;|\||\n|\botherwise\b|\bif you(?:'d| would)? (?:prefer|rather)\b|\bwill (?:take|accept|do)\b|\bcan (?:take|do)\b/;
// "per lot" / "per trade" is the total, not a unit price
const EACH =
  /\bea(ch)?\b|\/ ?ea\b|\bper\b(?!\s*(?:the\s*)?(?:lot|trade|bundle|set|all|everything|whole)\b)|\bapiece\b|\bchac?un\b|\bchaqu'?un\b|\bcada\b|\bcu\b/;
// the whole wishlist is a price per unit: "50m each", "15Mil Each", "500k np/ea."
const ONLY_EACH = new RegExp(
  `^\\s*\\d[\\d.,]*\\s*(?:${UNIT_RE})?\\s*(?:nps?|neopoints)?\\s*\\/?\\s*(?:each|ea)[\\s.!]*$`,
  'i'
);
const PURE_AMOUNT = new RegExp(`\\d+(\\.\\d+)?\\s*(${UNIT_RE})?\\s*(nps?\\s*)?pure`, 'g');
// "60m pure + cool neggs": 60m in pure + neggs, or 60m pure plus neggs? A count ("+ 2 cool
// neggs", "+ a cool negg") makes it an addition
const PURE_PLUS_ITEM = new RegExp(
  `\\d(?:\\.\\d+)?\\s*(?:${UNIT_RE})\\.?\\s*(?:pure|nps?|neopoints)\\s*(?:\\+|\\bplus\\b|\\band\\b|&|\\bw\\/)(?!\\s*(?:\\d|an?\\b|one\\b))([^.!?;\\n]*)`
);
// an alternative that is a total in items ("20m in stamps", "30m worth of ets")
const ITEM_TOTAL = new RegExp(
  `^[\\s\\W]*\\d+(?:\\.\\d+)?\\s*(?:${UNIT_RE})\\s*(?:nps?\\s*)?(?:worth\\s*(?:of|in)?|in|of)\\s+[a-z]`
);
// "10m + 12 cool neggs please, accepting 1 cool negg = 6m": "=" binds only its own clause;
// "(17.5m + 5 cool neggs) itemdb = 45m": nor what's in brackets
const CLAUSE_END = /[,!?;:()[\]]|\.(?!\d)/;

// unsure: no np value, but maybe not blank either ("60m pure + cool neggs")
type Option = { value: number | null | 'ambiguous'; pure: boolean; unsure?: boolean };

const createItemMatcher = (knownItemNames: Set<string>) => (s: string) => {
  if (ITEM_WORDS.test(s)) return true;
  const tokens = tokenize(s);
  for (let n = 1; n <= MAX_NAME_WORDS; n++)
    for (let i = 0; i + n <= tokens.length; i++)
      if (knownItemNames.has(tokens.slice(i, i + n).join(' '))) return true;
  return false;
};

// one alternative of the wishlist ("20m + 2 cool neggs", "[38m] - 20m + 3 cn", ...)
const evalOption = (o: string, mentionsItem: (s: string) => boolean): Option | null => {
  const amts = amounts(o);
  const pure = /\bpure\b/.test(o);
  if (!amts.length) return mentionsItem(o) ? { value: null, pure } : null;

  // brackets: "[38m] - 20m + 3 cn" is the total; "invis pb (3mil)" is that item's value
  for (const b of o.matchAll(/[[(]([^\])]*)[\])]/g)) {
    const inner = b[1];
    const innerAmts = amounts(` ${inner} `);
    const outAmts = amounts(o.slice(0, b.index) + ' ' + o.slice(b.index + b[0].length));
    // "25m (20m + 1 cool negg)": breakdown of the outside total
    if (CONNECTOR.test(inner) && mentionsItem(inner) && outAmts.length === 1)
      return { value: outAmts[0], pure };
    if (innerAmts.length !== 1) continue;
    const others = outAmts.reduce((s, a) => s + a, 0);
    const afterItem = mentionsItem(o.slice(Math.max(0, b.index - 30), b.index));
    if (!afterItem && innerAmts[0] >= others) return { value: innerAmts[0], pure };
    if (afterItem && innerAmts[0] < others) return { value: others + innerAmts[0], pure };
    if (afterItem) return { value: 'ambiguous', pure };
  }

  // "20m + cool negg = 25m", "24.5m = 19.5m pure + 1 cool negg": the total of its breakdown
  const eq = o.split('=');
  if (eq.length === 2) {
    const before = eq[0].split(CLAUSE_END).at(-1) ?? '';
    const after = eq[1].split(CLAUSE_END)[0];
    for (const [total, breakdown] of [
      [after, before],
      [before, after],
    ]) {
      const totalAmts = amounts(` ${total} `);
      if (totalAmts.length !== 1 || mentionsItem(total)) continue;
      if (!CONNECTOR.test(breakdown) || !mentionsItem(breakdown)) continue;
      const parts = amounts(` ${breakdown} `);
      return { value: parts.every((p) => p < totalAmts[0]) ? totalAmts[0] : 'ambiguous', pure };
    }
  }

  // "80m in pure and cool negg": the amount is the total of a mixed payment
  const free = o.replace(PURE_AMOUNT, 'N');
  if ((/\bpure\b/.test(free) || /\bmix\b/.test(free)) && mentionsItem(free) && amts.length === 1)
    return { value: amts[0], pure };

  const pureItem = o.match(PURE_PLUS_ITEM);
  // "20m pure and any items worth 1m" declares the value: summed below
  if (pureItem && amts.length === 1 && mentionsItem(pureItem[1]))
    return { value: null, pure, unsure: true };

  // sum the parts (declared item values count, pt-9 blanks an item without value)
  let sum = 0;
  for (const part of o.split(CONNECTOR)) {
    const values = [...new Set(amounts(` ${part} `))];
    if (values.length > 1) return { value: 'ambiguous', pure };
    if (values.length) sum += values[0];
    else {
      const head = part.split(/[.!?\n]/)[0];
      if (head.trim().split(/\s+/).length <= 7 && mentionsItem(head)) return { value: null, pure };
    }
  }
  return { value: sum, pure };
};

const words = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((x) => x.length >= 4)
  );

// lot items the wishlist names ("Kacheek 100M is Auto"), by marker or by a word of their name
const namedLotItems = (l: string, items: WishlistLotItem[]) => {
  const lWords = words(l);
  return items.filter(
    (it, i) =>
      l.includes(`lotitem${i} `) || (it.name && [...words(it.name)].some((x) => lWords.has(x)))
  ).length;
};

const mapListToItems = (
  bars: string[],
  items: WishlistLotItem[],
  mentionsItem: (s: string) => boolean
): WishlistPrices => {
  const unitWords = new RegExp(`\\b(${UNIT_RE}|nps?|pure|each)\\b`, 'g');

  // -1: the part names something but no single lot item; null: the part has no names
  const target = bars.map((bar) => {
    const marker = bar.match(/lotitem(\d+)/);
    if (marker) return Number(marker[1]);
    const barWords = words(bar.replace(unitWords, ''));
    const hits = items
      .map((it, i) => (it.name && [...words(it.name)].some((x) => barWords.has(x)) ? i : -1))
      .filter((i) => i >= 0);
    if (hits.length === 1) return hits[0];
    return barWords.size ? -1 : null;
  });

  const byName = target.every((t) => t != null && t >= 0) && new Set(target).size === items.length;
  const bySlot = target.every((t) => t === null);
  if (!byName && !bySlot) return { abstain: 'list without a match' };

  const prices = items.map(() => null as number | null);
  bars.forEach((bar, k) => {
    const i = byName ? (target[k] as number) : k;
    const value = evalOption(bar.replace(/lotitem\d+/, ''), mentionsItem)?.value;
    const qty = EACH.test(bar) ? 1 : items[i].amount || 1;
    prices[i] = typeof value === 'number' ? Math.round(value / qty) : null;
  });

  return { prices, reason: byName ? 'list by item' : 'list by slot' };
};

const prepare = (wishlist: string, items: WishlistLotItem[]) => {
  let l = normalize(wishlist);
  // the lot's own items are not payment ("Baby Aisha Goodie Bag 250m")
  items.forEach((it, i) => {
    if (it.name) l = l.split(it.name.toLowerCase()).join(` lotitem${i} `);
  });
  return l;
};

/**
 * Expected price per lot slot (unit price, null = blank) according to the guidelines.
 * `knownItemNames`: lowercase names of tradeable items the wishlist mentions.
 */
export const getWishlistPrices = (
  wishlist: string,
  items: WishlistLotItem[],
  instantBuy: number | null | undefined,
  knownItemNames: Set<string>
): WishlistPrices => {
  if (!items.length) return { abstain: 'no items' };

  const allEqual = items.every((i) => i.item_iid === items[0].item_iid);
  if (instantBuy && allEqual) return { abstain: 'instant buy' };

  const mentionsItem = createItemMatcher(knownItemNames);
  const blank = (reason: string): WishlistPrices => ({ prices: items.map(() => null), reason });

  let l = prepare(wishlist, items);

  // pt-6: a mixed lot's total (wishlist or Instant Buy) is not split between its items. Not a
  // plain total: as many values as items (pt-16: "Maraquan 1.8m, Island 2.5m..."), "2b each",
  // or naming some of the items (pt-5: "Kacheek 100M is Auto")
  const mixedLotTotal = (reason: string): WishlistPrices => {
    const named = namedLotItems(l, items);
    return amounts(l).length >= items.length ||
      l.split('|').length === items.length ||
      EACH.test(l) ||
      (named > 0 && named < items.length)
      ? { abstain: 'mixed lot' }
      : blank(reason);
  };

  if (instantBuy) return mixedLotTotal('instant buy mixed lot');

  if (MALFORMED_NUMBER.test(wishlist)) return { abstain: 'malformed number' };
  if (!amounts(l).length) return blank('no np value');
  if (amounts(l).some((a) => a > MAX_PRICE)) return { abstain: 'malformed number' };
  if (GOAL_WORDS.test(l)) {
    l = l.replace(GOAL_AMOUNT, ' ');
    if (!amounts(l).length) return blank('goal, not a price');
  }
  l = l.replace(RELATIVE_PHRASE, ' ');
  if (!amounts(l).length) return blank('relative price');
  if (NEGATION.test(l)) return { abstain: 'negation' };

  // pt-14: "10m | 5m | nm | 10m"
  const bars = l.split('|');
  if (items.length > 1 && bars.length === items.length)
    return mapListToItems(bars, items, mentionsItem);

  // "each" only counts for the alternative it's in ("200m or 1 cool negg each")
  const options = l
    .split(ALTERNATIVE)
    .map((o) => {
      const option = evalOption(o, mentionsItem);
      const itemTotal = ITEM_TOTAL.test(o) && amounts(o).length === 1 && mentionsItem(o);
      return option && { ...option, each: EACH.test(o), itemTotal };
    })
    .filter((o): o is Option & { each: boolean; itemTotal: boolean } => !!o);

  const hasPureValue = options.some((o) => o.pure && typeof o.value === 'number');
  if (options.some((o) => o.value === 'ambiguous') && !hasPureValue)
    return { abstain: 'multiple values' };

  const valued = options.filter(
    (o): o is (typeof options)[number] & { value: number } => typeof o.value === 'number'
  );
  if (!valued.length)
    return options.some((o) => o.unsure)
      ? { abstain: 'pure plus items' }
      : blank('item payment without np value');

  let value: number;
  let sources = valued;
  const distinct = [...new Set(valued.map((o) => o.value))];
  if (distinct.length === 1) value = distinct[0];
  else {
    // the pure value first ("30m pure or 20m in ets" is 30m), else the lowest of the item
    // payment totals ("20m in stamps or 30m in ets" is 20m)
    const pureValues = [...new Set(valued.filter((o) => o.pure).map((o) => o.value))];
    if (pureValues.length === 1) value = pureValues[0];
    else if (!pureValues.length && allEqual && valued.every((o) => o.itemTotal && !o.each))
      value = Math.min(...distinct);
    else return { abstain: 'multiple values' };
    sources = valued.filter((o) => o.value === value);
  }

  if (value < 50) return blank('symbolic');

  if (!allEqual) {
    // pt-16: with anything else written, "each" may be about some of the items only
    if (ONLY_EACH.test(wishlist))
      return { prices: items.map(() => value), reason: 'each item of a mixed lot' };
    return mixedLotTotal('mixed lot total');
  }

  // pt-17: identical items share one total unless the price is per unit
  const qty = items.reduce((s, i) => s + (i.amount || 1), 0);
  const each = sources.every((o) => o.each);
  // unit price or total? "50m each or 50m", "28m or 7 cool neggs each" (each of both?)
  if (qty > 1 && !each && options.some((o) => o.each)) return { abstain: 'unit or total' };
  const unit = each ? value : Math.round(value / qty);
  return { prices: items.map(() => unit), reason: qty > 1 ? 'unit price' : 'single value' };
};

// blank answers trusted without a human check; list blanks ("nm | nm") are left to the queue
const CONFIRMED_BLANK_REASONS = new Set([
  'no np value',
  'item payment without np value',
  'symbolic',
  'relative price',
  'mixed lot total',
  'instant buy mixed lot',
]);

// "......7.5 mil" and ".9 mil" count, the "5" of "3.5" doesn't
const NUMBER_RE = /(?<![a-z\d_#]|\d[.,])\d+(?:[.,]\d+)*/g;
// what follows a number that is a price the parser couldn't read: "17.5 please", "12 obo"
const VALUE_AFTER =
  /^\s*(?:$|[^\sa-z]|(?:pure|obo|please|pls|plz|only|auto|firm|each|ea|or|for|n\w*p\w*|neo\w*|mil\w*|mi+|ml|nm|bil\w*)\b)/;
const GLUED_VALUE = new RegExp(`[a-z]\\d+(?:\\.\\d+)?\\s*(?:${UNIT_RE})\\b`); // quicksale13m
// an item payment that may be a mix, an alternative or a wish, not an addition (pt-9); or a
// total followed by its breakdown ("50m - 20m np + 6 cool neggs")
const PAYMENT_DOUBT = new RegExp(
  `\\b(?:in|if|open|also|like|p(?:er|re)f(?:er)?\\w*|mix(?:ed)?|combo|combination|equiv\\w*|worth|valued?|values?|total|lowest|cheapest|discount|free|saving|looking|willing|happy|negotiat\\w*|trad(?:e|ing)|accept\\w*|apprecia\\w*|around|min|consider\\w*|not)\\b|` +
    `\\bnps?\\s*(?:and|&|\\+)|\\d\\s*(?:${UNIT_RE})?\\s*(?:nps?|pure)?\\s*[-=~]\\s`
);
// a mixed lot total that comes with a free item, or prices some items (pt-5, pt-16)
const MIXED_DOUBT = /\b(?:free|bonus|included|separate\w*|for the|lowest)\b/;
const SENTENCE_END = /[.!?]+(?=\s|$)|\n/;

// every sentence with a value must name the item paid with it: "10m pure! check my gallery for
// UBs and other stuff" is 10m, the items are an ad
const paymentOutsideValue = (l: string, mentionsItem: (s: string) => boolean) =>
  l.split(SENTENCE_END).some((s) => amounts(` ${s} `).length && !mentionsItem(s));

// numbers the parser didn't read as NP ("39.5 pure", "120mi", "40+m"); item counts are fine
const hasUnreadNumber = (l: string) => {
  const read: [number, number][] = [];
  for (const m of l.matchAll(AMOUNT_RE)) {
    const n = parseFloat(m[1]);
    if (m[2] || m[3] || n >= 1000) read.push([m.index, m.index + m[0].length]);
  }

  for (const m of l.matchAll(NUMBER_RE)) {
    if (read.some(([a, b]) => m.index >= a && m.index < b)) continue;
    const after = l.slice(m.index + m[0].length);
    if (/[.,]/.test(m[0]) || VALUE_AFTER.test(after)) return true;
    // glued letters other than "2x" and ordinals ("22nd")
    if (/^[a-z]/.test(after) && !/^(?:x|st|nd|rd|th)\b/.test(after)) return true;
  }

  return GLUED_VALUE.test(l.replace(/lotitem\d+/g, ' '));
};

/**
 * Reason when the guidelines leave every slot of the lot blank with no room for doubt, so it
 * can skip the pricing queue. Null when anything is unclear: a human checks it.
 */
export const getConfirmedBlank = (
  wishlist: string,
  items: WishlistLotItem[],
  instantBuy: number | null | undefined,
  knownItemNames: Set<string>
): string | null => {
  const expected = getWishlistPrices(wishlist, items, instantBuy, knownItemNames);
  if (!('prices' in expected) || expected.prices.some((p) => p != null)) return null;

  const { reason } = expected;
  if (!CONFIRMED_BLANK_REASONS.has(reason)) return null;

  const l = prepare(wishlist, items);
  // before normalize turns "140m - 20m" into a range
  const raw = ` ${wishlist.toLowerCase()} `;
  if (hasUnreadNumber(l)) return null;
  if (
    reason === 'item payment without np value' &&
    (PAYMENT_DOUBT.test(l) ||
      PAYMENT_DOUBT.test(raw) ||
      paymentOutsideValue(l, createItemMatcher(knownItemNames)))
  )
    return null;
  // two items: the total is often for the obvious one (pt-5, "14M - BONUS ITEM INCLUDED")
  if (reason.includes('mixed lot') && (MIXED_DOUBT.test(l) || items.length === 2)) return null;
  // "16.5 np" is 16.5m, not a symbolic 17 NP
  if (reason === 'symbolic' && /\d\.\d/.test(l)) return null;
  // "120mil - 7mil below current tp price"
  if (reason === 'relative price' && amounts(raw).length > 1) return null;

  return reason;
};

/** True when every slot got the expected price (1 NP tolerance for rounding). */
export const wishlistPricesMatch = (sent: (number | null)[], expected: (number | null)[]) =>
  sent.length === expected.length &&
  sent.every((p, i) => {
    const e = expected[i];
    if (p == null || e == null) return p == e;
    return Math.abs(p - e) <= 1;
  });
