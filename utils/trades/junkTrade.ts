import type { ItemData } from '@types';

const DAY = 24 * 60 * 60 * 1000;

export const JUNK_TRADE = {
  /** Items above this price are never junk. */
  MAX_PRICE: 100_000,
  /** Above this price, the price itself must also be recent. */
  RECENT_PRICE_ABOVE: 20_000,
  /** How recent the price and the last time the item was seen for sale must be. */
  MAX_DAYS: 30,
} as const;

type PricedItem = Pick<ItemData, 'price'>;

export const getJunkCutoff = (now = Date.now()) => new Date(now - JUNK_TRADE.MAX_DAYS * DAY);

/** Cheap item whose price can be trusted. It is only junk if it was also seen for sale recently. */
export const hasJunkPrice = ({ price }: PricedItem, cutoff: Date) => {
  if (!price.value || price.value > JUNK_TRADE.MAX_PRICE) return false;
  if (price.value <= JUNK_TRADE.RECENT_PRICE_ABOVE) return true;

  return !!price.addedAt && new Date(price.addedAt) >= cutoff;
};
