import { format } from 'date-fns';
import type { ItemData, NCTradeItem, NCTradeReport, NCValue } from '@types';
import { formatLebronTradeSide, normalizeLebronPV } from '@utils/item/ncTrades';

export const NC_TRADE_NOTES_MAX_LENGTH = 150;
export const NC_TRADE_SIDE_MAX_LENGTH = 400;
export const DRAFT_STORAGE_KEY = 'itemdb:nc-report:draft:v1';
export const FAILED_STORAGE_KEY = 'itemdb:nc-report:failed:v1';

export type TradeSide = 'offered' | 'received';

export type PVSuggestionChip = {
  value: string;
  /** When `kind === 'lebron'`, UI formats with `Owls.lebron-caps-chip`. */
  kind: 'lebron' | 'literal';
  label: string;
  primary?: boolean;
};

/** Slim projection of ItemData kept in state & localStorage (only what UI + API need). */
export type StoredItemRef = {
  internal_id: number;
  name: string;
  image: string;
  slug: string | null;
  ncValue: NCValue | null;
};

export type ReportTradeItem = {
  id: string;
  item?: StoredItemRef | null;
  itemName: string;
  personalValue: string;
  quantity: number;
  /** Optional Lebron range for this specific item (never auto-fills PV). */
  suggestedValue?: string;
  /** Item-specific strong suggestion chips (never generic fallbacks). */
  pvSuggestions?: PVSuggestionChip[];
  /** Short category badge for staples or volatile items. */
  tag?: string;
};

export type SavedDraft = {
  offered: ReportTradeItem[];
  received: ReportTradeItem[];
  date: string;
  notes: string;
  updatedAt: string;
};

export type FailedTradeRecord = {
  id: string;
  offered: ReportTradeItem[];
  received: ReportTradeItem[];
  date: string;
  notes: string;
  failedAt: string;
  summary: string;
};

export type StaplePreset = {
  key: string;
  shortLabel: string;
  itemName: string;
  icon: 'giftbox' | 'nc';
  /** When true, resolve real item image/id/slug from DB (skip generic GBCs and Custom). */
  useDbItem?: boolean;
  suggestions: PVSuggestionChip[];
};

export const NC_STAPLES: StaplePreset[] = [
  {
    key: 'gbc',
    shortLabel: 'GBC',
    itemName: 'Gift Box Mystery Capsule',
    icon: 'giftbox',
    useDbItem: false,
    suggestions: [{ value: '1', kind: 'literal', label: '1', primary: true }],
  },
  {
    key: 'bfgbc',
    shortLabel: 'BFGBC',
    itemName: 'Black Friday Gift Box Mystery Capsule',
    icon: 'giftbox',
    useDbItem: false,
    suggestions: [{ value: '2', kind: 'literal', label: '2', primary: true }],
  },
  {
    key: 'dyeworks',
    shortLabel: 'Dyeworks',
    itemName: 'Dyeworks Hue Brew Potion',
    icon: 'nc',
    useDbItem: true,
    suggestions: [{ value: '1', kind: 'literal', label: '1', primary: true }],
  },
  {
    key: 'fqc',
    shortLabel: 'FQC',
    itemName: 'Faerie Quest Fortune Cookie',
    icon: 'nc',
    useDbItem: true,
    suggestions: [{ value: '1', kind: 'literal', label: '1', primary: true }],
  },
  {
    key: 'upcycle',
    shortLabel: 'Upcycle',
    itemName: 'NC Upcycle Fortune Cookie',
    icon: 'nc',
    useDbItem: true,
    suggestions: [{ value: '1', kind: 'literal', label: '1', primary: true }],
  },
  {
    key: 'sss',
    shortLabel: 'SSS',
    itemName: 'Styling Studio Supplies',
    icon: 'nc',
    useDbItem: true,
    suggestions: [{ value: '3', kind: 'literal', label: '3', primary: true }],
  },
  {
    key: 'dsss',
    shortLabel: 'DSSS',
    itemName: 'Deluxe Styling Studio Supplies',
    icon: 'nc',
    useDbItem: true,
    suggestions: [],
  },
];

let idCounter = 0;
export function nextReportItemId(prefix = 'item'): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`;
}

export function getTodayDateString(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

export function getYesterdayDateString(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return format(d, 'yyyy-MM-dd');
}

export type PVErrorCode = 'required' | 'format' | 'min' | 'inverted';

export function getPVErrorCode(value: string): PVErrorCode | null {
  const trimmed = value.trim();
  if (!trimmed) return 'required';
  if (!/^\d+(-\d+)?$/.test(trimmed)) return 'format';
  const parts = trimmed.split('-').map(Number);
  if (parts.some((n) => Number.isNaN(n))) return 'format';
  if (parts.some((n) => n < 1)) return 'min';
  if (parts.length === 2 && parts[0] > parts[1]) return 'inverted';
  return null;
}

export function isValidPV(value: string): boolean {
  return getPVErrorCode(value) === null;
}

export function parsePVRange(value: string): [number, number] | null {
  if (!isValidPV(value)) return null;
  const parts = value.trim().split('-').map(Number);
  return [parts[0], parts[parts.length - 1]];
}

/**
 * Builds strong, item-specific PV suggestion chips (never generic fallback chips).
 * Only returns chips when the item has a known Lebron range.
 */
export function buildLebronPVSuggestions(range?: string | null): PVSuggestionChip[] {
  if (!range) return [];
  const trimmed = range.trim();
  const parsed = parsePVRange(trimmed);
  if (!parsed) return [];

  const [min, max] = parsed;
  if (min === max) {
    return [{ value: String(min), kind: 'lebron', label: String(min), primary: true }];
  }

  return [
    { value: `${min}-${max}`, kind: 'lebron', label: `${min}-${max}`, primary: true },
    { value: String(min), kind: 'literal', label: String(min) },
    { value: String(max), kind: 'literal', label: String(max) },
  ];
}

export function getItemPVSuggestions(item: ReportTradeItem): PVSuggestionChip[] {
  if (item.pvSuggestions && item.pvSuggestions.length > 0) {
    return item.pvSuggestions;
  }
  const range = item.item?.ncValue?.range ?? item.suggestedValue;
  return buildLebronPVSuggestions(range);
}

export function summarizeSideCaps(items: ReportTradeItem[]) {
  let min = 0;
  let max = 0;
  let missingCount = 0;
  let invalidCount = 0;
  let totalQty = 0;

  for (const item of items) {
    const qty = Math.max(1, Number(item.quantity) || 1);
    totalQty += qty;
    const trimmed = item.personalValue.trim();
    if (!trimmed) {
      missingCount += 1;
      continue;
    }
    const parsed = parsePVRange(trimmed);
    if (!parsed) {
      invalidCount += 1;
      continue;
    }
    min += parsed[0] * qty;
    max += parsed[1] * qty;
  }

  const label =
    items.length === 0
      ? '0 caps'
      : min === max
        ? `${min} ${min === 1 ? 'cap' : 'caps'}`
        : `${min}–${max} caps`;

  return { min, max, label, missingCount, invalidCount, totalQty };
}

export type BalanceStatus =
  | { key: 'waiting'; colorPalette: 'gray' }
  | { key: 'fill-pv'; colorPalette: 'gray' }
  | { key: 'balanced'; colorPalette: 'green' }
  | { key: 'small-gap'; colorPalette: 'yellow' }
  | { key: 'gap'; gap: number; colorPalette: 'yellow' };

export function getBalanceStatus(
  offered: ReturnType<typeof summarizeSideCaps>,
  received: ReturnType<typeof summarizeSideCaps>
): BalanceStatus {
  if (offered.totalQty === 0 || received.totalQty === 0) {
    return { key: 'waiting', colorPalette: 'gray' };
  }
  if (
    offered.missingCount > 0 ||
    received.missingCount > 0 ||
    offered.invalidCount > 0 ||
    received.invalidCount > 0
  ) {
    return { key: 'fill-pv', colorPalette: 'gray' };
  }

  const overlaps = offered.min <= received.max && received.min <= offered.max;
  if (overlaps) {
    return { key: 'balanced', colorPalette: 'green' };
  }

  const gap = offered.max < received.min ? received.min - offered.max : offered.min - received.max;

  if (gap <= 1) {
    return { key: 'small-gap', colorPalette: 'yellow' };
  }

  return { key: 'gap', gap, colorPalette: 'yellow' };
}

export function toStoredItemRef(item: ItemData): StoredItemRef {
  return {
    internal_id: item.internal_id,
    name: item.name,
    image: item.image,
    slug: item.slug,
    ncValue: item.ncValue,
  };
}

/** Always creates an item with empty PV (`''`) so users explicitly choose or type their PV. */
export function createReportItemFromSearch(result: ItemData | string): ReportTradeItem {
  if (typeof result === 'string') {
    return {
      id: nextReportItemId('custom'),
      item: undefined,
      itemName: result.trim(),
      personalValue: '',
      quantity: 1,
    };
  }

  const range = result.ncValue?.range;
  const suggestions = buildLebronPVSuggestions(range);
  return {
    id: nextReportItemId('item'),
    item: toStoredItemRef(result),
    itemName: result.name,
    personalValue: '',
    quantity: 1,
    suggestedValue: range,
    pvSuggestions: suggestions.length > 0 ? suggestions : undefined,
    tag: result.ncValue?.isVolatile ? 'volatile' : undefined,
  };
}

/** Always creates a staple item with empty PV (`''`) and strong item-specific suggestion chips. */
export function createReportItemFromStaple(
  staple: StaplePreset,
  dbItem?: StoredItemRef | null
): ReportTradeItem {
  const dbSuggestions = buildLebronPVSuggestions(dbItem?.ncValue?.range);
  const resolvedSuggestions = dbSuggestions.length > 0 ? dbSuggestions : staple.suggestions;

  return {
    id: nextReportItemId(staple.key),
    item: dbItem ?? undefined,
    itemName: dbItem?.name ?? staple.itemName,
    personalValue: '',
    quantity: 1,
    suggestedValue: dbItem?.ncValue?.range ?? staple.suggestions[0]?.value,
    pvSuggestions: resolvedSuggestions.length > 0 ? resolvedSuggestions : undefined,
    tag: dbItem?.ncValue?.isVolatile ? 'volatile' : staple.key,
  };
}

export function upsertReportItem(
  list: ReportTradeItem[],
  incoming: ReportTradeItem
): ReportTradeItem[] {
  const existingIdx = list.findIndex(
    (entry) => entry.itemName.toLowerCase() === incoming.itemName.toLowerCase()
  );
  if (existingIdx >= 0) {
    const next = [...list];
    next[existingIdx] = {
      ...next[existingIdx],
      quantity: (Number(next[existingIdx].quantity) || 1) + (Number(incoming.quantity) || 1),
    };
    return next;
  }
  return [...list, incoming];
}

export function formatLebronSide(
  items: Array<Pick<NCTradeItem, 'itemName' | 'personalValue' | 'quantity'>>
): string {
  return formatLebronTradeSide(items);
}

export function toApiTradePayload(input: {
  offered: ReportTradeItem[];
  received: ReportTradeItem[];
  notes: string;
  date: string;
}): NCTradeReport {
  const mapItem = (entry: ReportTradeItem): NCTradeItem => ({
    item: (entry.item ?? undefined) as ItemData | undefined,
    itemName: entry.itemName,
    personalValue: normalizeLebronPV(entry.personalValue),
    quantity: Math.max(1, Number(entry.quantity) || 1),
  });

  return {
    offered: input.offered.map(mapItem),
    received: input.received.map(mapItem),
    notes: input.notes.trim().slice(0, NC_TRADE_NOTES_MAX_LENGTH),
    date: input.date || getTodayDateString(),
  };
}

// ---------- LocalStorage persistence helpers ---------- //

export function loadSavedDraft(): SavedDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedDraft;
    if (!Array.isArray(parsed.offered) || !Array.isArray(parsed.received)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveDraftToStorage(draft: SavedDraft | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!draft) {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function loadFailedReports(): FailedTradeRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(FAILED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FailedTradeRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveFailedReports(records: FailedTradeRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    if (records.length === 0) {
      window.localStorage.removeItem(FAILED_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(FAILED_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}
