import { UTCDate } from '@date-fns/utc';
import type { LebronTrade, NCTradeItem, NCTradeReport } from '@types';

/**
 * Odd items whose official Neopets names contain parentheses, which conflict with
 * Lebron's `Full Item Name (value)` parser (see https://stylisher.club/guides/how-to-lebron#odd-items).
 */
const LEBRON_ODD_ITEM_NAMES: Record<string, string> = {
  'ultimate altador cup gear pack (2019)': 'Ultimate Altador Cup Gear Pack 2019',
  'ultimate altador cup gear pack (2022)': 'Ultimate Altador Cup Gear Pack 2022',
};

export function formatLebronItemName(name: string): string {
  const trimmed = name.trim();
  const mapped = LEBRON_ODD_ITEM_NAMES[trimmed.toLowerCase()];
  return mapped ?? trimmed;
}

/** Normalizes valid PV strings (trims, removes leading zeros, collapses equal bounds like `2-2` -> `2`). */
export function normalizeLebronPV(value: string): string {
  const trimmed = value.trim();
  if (!/^\d+(-\d+)?$/.test(trimmed)) return trimmed;
  const parts = trimmed.split('-').map((p) => Number(p));
  if (parts.length === 2 && parts[0] === parts[1]) {
    return String(parts[0]);
  }
  return parts.map(String).join('-');
}

export function formatLebronTradeSide(
  items: Array<Pick<NCTradeItem, 'itemName' | 'personalValue' | 'quantity'>>
): string {
  return items
    .map((item) => {
      const qtyPrefix = item.quantity > 1 ? `${item.quantity}x ` : '';
      const name = formatLebronItemName(item.itemName);
      const pv = normalizeLebronPV(item.personalValue) || '?';
      return `${qtyPrefix}${name} (${pv})`;
    })
    .join(' + ');
}

export function tradeReportToLebronTrade(report: NCTradeReport): LebronTrade {
  return {
    tradeDate: new UTCDate(report.date).getTime(),
    notes: report.notes,
    itemsSent: formatLebronTradeSide(report.offered),
    itemsReceived: formatLebronTradeSide(report.received),
  };
}
