/**
 * Auto approves trade price feedbacks that follow the trade pricing guidelines: when the prices
 * sent match what the wishlist parser expects for every slot, no vote is needed. Anything else
 * (mismatch, ambiguous wishlist, Instant Buy...) stays in the vote queue. A price suggested by the
 * parser itself needs a safe wishlist, see `wishlistConfidence`.
 */
import 'server-only';

import * as Sentry from '@sentry/nextjs';
import prisma from '@utils/prisma';
import type { Feedbacks } from '@prisma/generated/client';
import type { FeedbackParsed, TradeData } from '@types';
import {
  getConfirmedBlank,
  getWishlistNameCandidates,
  getWishlistPrices,
  wishlistPricesMatch,
  type WishlistLotItem,
  type WishlistPrices,
} from '@utils/trades/wishlistPrice';
import { getWishlistConfidence, type WishlistConfidence } from '@utils/trades/wishlistConfidence';
import { commitFeedbackDecision } from '@services/feedback/feedbackCommit';

/** Bump when the parser rules change, so approvals can be traced to the rules that made them. */
export const TRADE_AUTO_APPROVE_VERSION = 5;

/** Same, for the safe wishlist rules that approve the prices suggested by the parser. */
export const TRADE_SAFE_PARSER_VERSION = 2;

/** Kill switch: TRADE_AUTO_APPROVE=off (+ restart) stops new auto approvals without a build. */
export const isTradeAutoApproveEnabled = () => process.env.TRADE_AUTO_APPROVE !== 'off';

type TradeFeedbackItem = Pick<TradeData['items'][number], 'item_iid' | 'amount' | 'price'> & {
  name?: string | null;
};

export type TradeFeedbackCheck = {
  match: boolean;
  sent: (number | null)[];
  expected: WishlistPrices;
  /** how much the expected prices can be trusted, null when there are none */
  confidence: WishlistConfidence | null;
};

const getConfidence = (wishlist: string, items: WishlistLotItem[], expected: WishlistPrices) =>
  'prices' in expected && expected.prices.some((price) => price != null)
    ? getWishlistConfidence(wishlist, items, expected.prices)
    : null;

// tradeable np items the wishlist mentions by name (payment items, "+ Hungry Fungus"...)
const findWishlistItemNames = async (wishlist: string) => {
  const candidates = getWishlistNameCandidates(wishlist);
  if (!candidates.length) return new Set<string>();

  const items = await prisma.items.findMany({
    where: {
      name: { in: candidates },
      type: 'np',
      OR: [{ status: null }, { status: { not: 'no trade' } }],
    },
    select: { name: true },
  });

  return new Set(items.map((i) => i.name.toLowerCase()));
};

// auto priced feedbacks store raw TradeItems (no names)
const withItemNames = async <T extends { item_iid?: number | null; name?: string | null }>(
  items: T[]
) => {
  const missing = items.filter((i) => !i.name && i.item_iid).map((i) => i.item_iid!);
  if (!missing.length) return items;

  const rows = await prisma.items.findMany({
    where: { internal_id: { in: missing } },
    select: { internal_id: true, name: true },
  });
  const names = new Map(rows.map((r) => [r.internal_id, r.name]));

  return items.map((i) => ({ ...i, name: i.name || (i.item_iid ? names.get(i.item_iid) : null) }));
};

/** Kill switch: TRADE_PARSER_SUGGEST=off (+ restart) stops suggestions priced by the parser. */
export const isTradeParserSuggestEnabled = () => process.env.TRADE_PARSER_SUGGEST !== 'off';

/** Kill switch: TRADE_SAFE_PARSER=off (+ restart) sends every parser suggestion to a vote. */
export const isTradeSafeParserEnabled = () => process.env.TRADE_SAFE_PARSER !== 'off';

/**
 * Prices the wishlist parser reads for the lot, one per entry of `trade.items`. Null when it
 * abstains, leaves every slot blank or isn't sure enough of them: people price those lots.
 */
export const getTradeParserPrices = async <
  T extends { order: number; item_iid?: number | null; amount?: number | null },
>(trade: {
  wishlist: string;
  instantBuy?: number | null;
  items: T[];
}) => {
  // "10m | 5m | nm" lists go by slot
  const sorted = [...trade.items].sort((a, b) => a.order - b.order);
  const items = await withItemNames(sorted);
  const knownItemNames = await findWishlistItemNames(trade.wishlist ?? '');
  const expected = getWishlistPrices(trade.wishlist ?? '', items, trade.instantBuy, knownItemNames);
  if (!('prices' in expected)) return null;

  const confidence = getConfidence(trade.wishlist ?? '', items, expected);
  if (confidence !== 'safe' && confidence !== 'high') return null;

  return trade.items.map((item) => expected.prices[sorted.indexOf(item)]);
};

/** Compares the prices of a trade price suggestion with what the guidelines expect. */
export const checkTradeFeedback = async (trade: {
  wishlist: string;
  instantBuy?: number | null;
  items: TradeFeedbackItem[];
}): Promise<TradeFeedbackCheck> => {
  const items = await withItemNames(trade.items);
  const sent = items.map((i) =>
    i.price != null && Number(i.price) > 0 ? Math.round(Number(i.price)) : null
  );

  const knownItemNames = await findWishlistItemNames(trade.wishlist ?? '');
  const expected = getWishlistPrices(trade.wishlist ?? '', items, trade.instantBuy, knownItemNames);
  const match = 'prices' in expected && wishlistPricesMatch(sent, expected.prices);
  const confidence = getConfidence(trade.wishlist ?? '', items, expected);

  return { match, sent, expected, confidence };
};

/** Kill switch: TRADE_BLANK_PREFILTER=off (+ restart) sends confirmed blank lots to the queue. */
export const isTradeBlankPrefilterEnabled = () => process.env.TRADE_BLANK_PREFILTER !== 'off';

/**
 * Reason when the guidelines surely leave every slot of the lot blank, so it can be closed
 * without going to the pricing queue. Null when a human should check it.
 */
export const getTradeConfirmedBlank = async (trade: {
  wishlist: string;
  instantBuy?: number | null;
  items: { item_iid?: number | null; amount?: number | null; name?: string | null }[];
}) => {
  const items = await withItemNames(trade.items);
  const knownItemNames = await findWishlistItemNames(trade.wishlist ?? '');
  return getConfirmedBlank(trade.wishlist ?? '', items, trade.instantBuy, knownItemNames);
};

const parseFeedback = (feedback: Feedbacks) => {
  const parsed = JSON.parse(feedback.json as string) as FeedbackParsed;
  const trade = parsed.content?.trade as TradeData | undefined;
  return { parsed, trade };
};

/**
 * Approves a pending tradePrice feedback when it follows the guidelines.
 * Returns true when it was approved here.
 */
export const autoApproveTradeFeedback = async (feedback_id: number, ip?: string | null) => {
  if (!isTradeAutoApproveEnabled()) return false;

  const feedback = await prisma.feedbacks.findUnique({
    where: { feedback_id },
    include: { vote: { select: { user_id: true, approve: true } } },
  });

  if (!feedback || feedback.processed || feedback.type !== 'tradePrice') return false;

  const { parsed, trade } = parseFeedback(feedback);
  if (!trade?.items?.length) return false;

  const isParserPrice = !!parsed.parser_price;
  if (isParserPrice && !isTradeSafeParserEnabled()) return false;

  const check = await checkTradeFeedback(trade);
  if (!check.match || !('prices' in check.expected)) return false;

  // The parser can't confirm its own price, so a stricter reading of the wishlist has to find the
  // same one. For the other prices, a match is enough unless the parser often misreads wishlists
  // like this one. The current price of the item doesn't matter: the lot gets what the owner
  // wrote, outliers are up to the price algorithm.
  if (isParserPrice ? check.confidence !== 'safe' : check.confidence === 'low') return false;

  const json = JSON.stringify({
    ...parsed,
    autoApprove: {
      by: isParserPrice ? 'safe-parser-price' : 'wishlist-parser',
      version: isParserPrice ? TRADE_SAFE_PARSER_VERSION : TRADE_AUTO_APPROVE_VERSION,
      reason: check.expected.reason,
    },
  });

  const decision = await commitFeedbackDecision(feedback, 'approve', { ip, json });
  if (decision !== 'approve') return false;

  const source = isParserPrice ? 'parser' : parsed.auto_ref ? 'auto' : 'user';
  Sentry.metrics.count('feedback.trade_auto_approve', 1, {
    attributes: { reason: check.expected.reason, source },
  });

  return true;
};
