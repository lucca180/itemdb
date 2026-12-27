'use server';

import { updateTag } from 'next/cache';
import { headers } from 'next/headers';
import { getClientIp } from '@utils/api/clientIp';
import type { SearchFilters, SearchStats, UserList } from '@types';
import { defaultFilters, getFiltersDiff } from '@utils/parseFilters';
import { listPageCacheTags } from '@utils/appCacheTags';
import {
  submitListSuggestion,
  SuggestionInputError,
  type ListSuggestionErrorCode,
  type SubmitListSuggestionResult,
} from '@services/ListSuggestionService';
import type { ListSuggestionSource } from '@utils/list/listSuggestionsConstants';
import { getServerCurrentUser } from '@utils/auth/getServerCurrentUser';
import { normalizeIP } from '@utils/api/api-utils';
import {
  getFilteredListItems,
  getListCore,
  getListCoreById,
  getListFullItems,
  getListStats,
} from './loadListPage';
import type { ListCore, ListItemsData } from './listPage';

/** Only the list's own tags: the save already expired the rest, and any visitor can call this. */
function invalidateListMutationCaches(core: ListCore) {
  const username = core.list.official ? 'official' : (core.list.owner.username ?? '');
  for (const tag of listPageCacheTags(username, core.list.internal_id)) {
    updateTag(tag);
  }
}

export async function loadListStats(
  locale: string,
  username: string,
  list_id: string
): Promise<SearchStats> {
  const core = await getListCore(locale, username, list_id);
  return getListStats(core);
}

export async function loadRemainingListItems(
  locale: string,
  username: string,
  list_id: string
): Promise<ListItemsData> {
  const core = await getListCore(locale, username, list_id);
  return getListFullItems(core);
}

export async function applyListFilters(
  locale: string,
  username: string,
  list_id: string,
  filters: SearchFilters
): Promise<ListItemsData> {
  const core = await getListCore(locale, username, list_id);
  const diff = getFiltersDiff(filters);
  const hasFilters = Object.keys(diff).length > 0;

  if (!hasFilters) {
    return getListFullItems(core);
  }

  return getFilteredListItems(core, { ...defaultFilters, ...diff });
}

/**
 * Re-reads the list after a save. Takes the `internal_id` (not the URL slug): renaming
 * the list changes its slug, and the old one no longer resolves.
 */
export async function refreshListData(
  username: string,
  listInternalId: number
): Promise<{ list: UserList; items: ListItemsData }> {
  const core = await getListCoreById(username, listInternalId);
  if (!core) throw new Error('List not found');

  invalidateListMutationCaches(core);
  const items = await getListFullItems(core);

  return { list: core.list, items };
}

/**
 * Submits a "missing item" suggestion for an official list (SuggestListItemModal).
 * Never throws for expected errors: returns `{ success: false, error }` so the modal can
 * show a translated message.
 */
export async function suggestMissingListItems(
  listId: number,
  itemIids: number[],
  note?: string,
  source?: ListSuggestionSource
): Promise<
  | ({ success: true } & SubmitListSuggestionResult)
  | { success: false; error: ListSuggestionErrorCode | 'unknown' }
> {
  try {
    const { user } = await getServerCurrentUser();
    const ip = getClientIp(await headers());

    const result = await submitListSuggestion({
      listId,
      itemIids,
      note,
      user,
      ip: ip ? normalizeIP(ip) : null,
      source,
    });

    return { success: true, ...result };
  } catch (error) {
    if (error instanceof SuggestionInputError) return { success: false, error: error.code };

    console.error(error);
    return { success: false, error: 'unknown' };
  }
}
