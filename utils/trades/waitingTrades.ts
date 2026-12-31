const MINUTE = 60 * 1000;

export const WAITING_TRADES = {
  /** The item queue runs every 5 minutes, so trying before that is a wasted query. */
  RETRY_AFTER: 5 * MINUTE,
  /** An item that takes longer than this is stuck in a manual check, or isn't a real item. */
  MAX_AGE: 30 * MINUTE,
  /** Together they cap the memory used by a request full of made up items. */
  MAX_TRADES: 500,
  MAX_LOT_LENGTH: 10_000,
} as const;

type WaitingTrade = {
  lot: any;
  ip: string | null | undefined;
  firstSeen: number;
  nextTry: number;
};

/**
 * Trades with an item we don't know yet: it is usually already in the item queue. Kept in memory,
 * so each worker retries its own trades and a deploy drops them.
 */
const waitingTrades = new Map<string, WaitingTrade>();

/** Keeps the trade for a later try. A trade that is already waiting keeps its first date. */
export const holdTrade = (lot: any, ip: WaitingTrade['ip'], now = Date.now()) => {
  const id = String(lot.tradeID);

  if (waitingTrades.has(id) || waitingTrades.size >= WAITING_TRADES.MAX_TRADES) return;
  // it would throw later, inside the request of somebody else
  if (typeof lot.wishList !== 'string') return;
  if (JSON.stringify(lot).length > WAITING_TRADES.MAX_LOT_LENGTH) return;

  waitingTrades.set(id, { lot, ip, firstSeen: now, nextTry: now + WAITING_TRADES.RETRY_AFTER });
};

/** Trades ready for another try. They keep waiting until `releaseTrade`, or until they get too old. */
export const getDueTrades = (now = Date.now()) => {
  const due: Pick<WaitingTrade, 'lot' | 'ip'>[] = [];

  for (const [id, trade] of waitingTrades) {
    if (now - trade.firstSeen > WAITING_TRADES.MAX_AGE) {
      waitingTrades.delete(id);
      continue;
    }

    if (now < trade.nextTry) continue;

    // set right away, so a parallel request doesn't take the same trade
    trade.nextTry = now + WAITING_TRADES.RETRY_AFTER;
    due.push({ lot: trade.lot, ip: trade.ip });
  }

  return due;
};

/** Every item of the trade is known now. */
export const releaseTrade = (tradeID: number | string) => waitingTrades.delete(String(tradeID));

export const clearWaitingTrades = () => waitingTrades.clear();
