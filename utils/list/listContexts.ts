/**
 * List contexts: limits and request shapes shared by the API and the list UI.
 */
import type { ListContext, ListItemInfo } from '@types';
import type { SeriesDatesChange } from '@utils/list/seriesDates';

/** Shown in item card corners and list card footers, so kept short (column is VarChar(191)). */
export const MAX_LIST_CONTEXT_BADGE_LENGTH = 40;
/** `ListContext.title` is `@db.VarChar(191)`. */
export const MAX_LIST_CONTEXT_TITLE_LENGTH = 191;
/** Client-side guidance only; `description` is `@db.Text`. */
export const MAX_LIST_CONTEXT_DESCRIPTION_LENGTH = 2000;
export const MAX_LIST_CONTEXTS = 100;
/** hex (#rgb / #rrggbb / #rrggbbaa), within the `@db.VarChar(9)` column. */
export const LIST_CONTEXT_COLOR_PATTERN = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

/**
 * Where a context shows. `grouping`: only groups items (no item card corner). `badge`: only the
 * item card corner (no group). The contexts modal and the item page footer show every mode.
 */
export const LIST_CONTEXT_MODES = ['both', 'grouping', 'badge'] as const;
export type ListContextMode = (typeof LIST_CONTEXT_MODES)[number];

/** Shown in context filter chips (and their popover). */
export const contextShowsBadge = (context: { mode: ListContextMode }) =>
  context.mode !== 'grouping';
/** Gets its own group when the list is grouped by context. */
export const contextGroupsItems = (context: { mode: ListContextMode }) => context.mode !== 'badge';

/** Indexes contexts by `Items.internal_id`, keeping the list's context order. */
export function groupContextsByItem(contexts: ListContext[]) {
  const byIid = new Map<number, ListContext[]>();
  for (const context of contexts) {
    for (const iid of context.itemIids) {
      const current = byIid.get(iid);
      if (current) current.push(context);
      else byIid.set(iid, [context]);
    }
  }
  return byIid;
}

export type ListContextFields = {
  badgeText: string;
  title: string | null;
  description: string | null;
  color: string;
  mode: ListContextMode;
  /** `Items.internal_id` of items already in the list. Replaces the context's items. */
  itemIids: number[];
};

/** One-off change to the series dates of the context's items; contexts don't store dates. */
export type ListContextSeriesDates = SeriesDatesChange;

export type ListContextCreateRequest = Partial<ListContextFields> & {
  seriesDates?: ListContextSeriesDates;
};
export type ListContextUpdateRequest = ListContextCreateRequest;

/** List items whose series dates changed with the context. */
export type ListContextItemDates = Pick<ListItemInfo, 'internal_id' | 'seriesStart' | 'seriesEnd'>;

/** Create/update response. */
export type ListContextSaveResponse = ListContext & {
  itemDates: ListContextItemDates[];
  /** True when creating the list's first context enabled `groupByContext` by default. */
  groupByContextEnabled?: boolean;
};
