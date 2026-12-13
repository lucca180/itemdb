import 'server-only';

import { cache } from 'react';
import { cacheLife, cacheTag, io } from 'next/cache';
import { notFound, permanentRedirect } from 'next/navigation';
import { getSimilarLists } from '@pages/api/v1/lists/[username]/[list_id]/similar';
import { getListMatchWithViewer } from '@pages/api/v1/lists/match/[...usernames]';
import { getSearchStats } from '@pages/api/v1/search/stats';
import { ItemService } from '@services/ItemService';
import { ListService } from '@services/ListService';
import type {
  ItemV2For,
  ListAvatar,
  ListContext,
  ListItemInfo,
  SearchFilters,
  SearchStats,
  UserList,
} from '@types';
import { goalCounterAlbumTag, listItemsTag } from '@utils/appCacheTags';
import prisma from '@utils/prisma';
import { toAvatarUrl } from '@utils/goalCounter/stampGoalData';
import { getServerCurrentUser } from '@utils/auth/getServerCurrentUser';
import { withLocalePrefix, type AppLocale } from '@utils/locales';
import { findSlugRedirectTarget } from '@utils/slugRedirect';
import {
  getSortedListItemInfo,
  LIST_FULL_SERVER_LOAD_THRESHOLD,
  LIST_PRELOAD_LIMIT,
  type ListCore,
  type ListItemsData,
} from './listPage';

async function resolveListCore(
  locale: string,
  username: string,
  list_id: string
): Promise<ListCore> {
  const { user: viewer } = await getServerCurrentUser();
  // `getServerCurrentUser` only suspends for signed-in visitors. `getList` is an uncached
  // Prisma read (reads the clock) that may also sync/write, so it must wait for the
  // request instead of running in prerenders and runtime prefetches.
  await io();
  const listService = ListService.initUser(viewer);

  const isNum = /^\d+$/.test(list_id);
  const parsedId = !isNum ? undefined : parseInt(list_id, 10);
  const slug = isNum ? undefined : list_id;

  const list = await listService.getList({
    username,
    listId: parsedId,
    listSlug: slug,
  });

  const appLocale = locale as AppLocale;

  if (!list) {
    const movedPath =
      username === 'official' && slug ? await findRenamedOfficialListPath(slug, viewer) : null;
    if (movedPath) permanentRedirect(withLocalePrefix(movedPath, appLocale));
    notFound();
  }

  if (list.dynamicType === 'search') {
    permanentRedirect(withLocalePrefix(`/search?list_id=${list.internal_id}`, appLocale));
  }

  if (parsedId && list.slug) {
    let actualUsername = username;
    if (list.official) actualUsername = 'official';
    permanentRedirect(withLocalePrefix(`/lists/${actualUsername}/${list.slug}`, appLocale));
  }

  if (list.official && username !== 'official') {
    permanentRedirect(
      withLocalePrefix(`/lists/official/${list.slug ?? list.internal_id}`, appLocale)
    );
  }

  return toListCore(list, viewer);
}

/**
 * Current path of an official list that was renamed (or stopped being official), from an old
 * `/lists/official/<slug>`. Null when there is no redirect, the target was deleted, or the viewer
 * can't see it.
 */
async function findRenamedOfficialListPath(
  oldSlug: string,
  viewer: ListCore['viewer']
): Promise<string | null> {
  const targetId = await findSlugRedirectTarget('official_list', oldSlug);
  if (!targetId) return null;

  const target = await prisma.userList.findUnique({
    where: { internal_id: targetId },
    include: { user: { select: { username: true } } },
  });
  if (!target?.slug || !ListService.canSeeList(target, viewer)) return null;

  const owner = target.official ? 'official' : target.user.username;
  return owner ? `/lists/${owner}/${target.slug}` : null;
}

function toListCore(list: UserList, viewer: ListCore['viewer']): ListCore {
  const isOwner = !!(viewer && viewer.id === list.owner.id);
  const canEdit = !!(viewer && (viewer.id === list.owner.id || viewer.isAdmin));

  return { list, canEdit, isOwner, viewer };
}

export const getListCore = cache(resolveListCore);

/**
 * Resolves the list by `internal_id` for server actions, skipping the page's
 * not-found/redirect handling. Saving a new name changes the slug, so the
 * slug in the URL can't be used to re-read the list after a save.
 */
export async function getListCoreById(
  username: string,
  listInternalId: number
): Promise<ListCore | null> {
  const { user: viewer } = await getServerCurrentUser();
  const listService = ListService.initUser(viewer);

  const list = await listService.getList({
    username,
    listId: listInternalId,
    isOfficial: username === 'official',
  });

  return list ? toListCore(list, viewer) : null;
}

function buildListItemsData(
  itemInfo: ListItemInfo[],
  items: Record<string, ItemV2For<'card'>>,
  list: UserList
): ListItemsData {
  const { itemMap, infoIds } = getSortedListItemInfo(itemInfo, list, items);

  return { itemMap, infoIds, itemInfo, items };
}

function emptyListItemsData(): ListItemsData {
  return { itemMap: {}, infoIds: [], itemInfo: [], items: {} };
}

/**
 * Card payloads for list rows — Prisma only, no Redis item/id cache.
 * (HTTP `/api/v2/...` owns Redis caching; RSC loaders stay uncached.)
 */
async function fetchCardItemsByIids(
  itemInfo: ListItemInfo[]
): Promise<Record<string, ItemV2For<'card'>>> {
  if (itemInfo.length === 0) return {};

  const ids = [...new Set(itemInfo.map((row) => String(row.item_iid)))];
  return ItemService.getManyItems(
    { type: 'id', data: ids },
    { intent: 'card', cached: false, limit: ids.length }
  );
}

/**
 * `'use cache'` loaders below take the list (+ a hidden-items flag), never `ListCore`:
 * every argument becomes part of the shared Redis key, so passing `viewer` would store
 * user data (email) in keys and duplicate multi-MB entries per viewer.
 */
async function fetchListPreload(list: UserList): Promise<ListItemsData> {
  'use cache';
  const username = list.official ? 'official' : (list.owner.username ?? '');
  cacheTag(listItemsTag(username, list.internal_id, 'preload'));
  cacheLife('homeSection');

  // Preload never includes hidden items, so it does not depend on the viewer.
  const preloadData = await ListService.init().preloadListItemsV2({
    list,
    limit: LIST_PRELOAD_LIMIT,
  });

  if (!preloadData) return emptyListItemsData();

  return buildListItemsData(preloadData.items, preloadData.itemData, list);
}

export const getListPreload = cache((core: ListCore) => fetchListPreload(core.list));

/** Owner/admin see hidden items — same rule as `ListService.canViewHiddenListItems`. */
function canViewHiddenItems(core: ListCore): boolean {
  return core.isOwner || !!core.viewer?.isAdmin;
}

/**
 * The list's own item rows, without cards. Keyed by ids, not by the list: every argument is part
 * of the shared Redis key, and the list object (`updatedAt`, `itemCount`) would turn each edit
 * into a new entry. Cards and sorting stay out of the entry (see `loadListFullItems`).
 */
async function fetchListItemRows(
  username: string,
  listId: number,
  includeHidden: boolean
): Promise<ListItemInfo[]> {
  'use cache';
  cacheTag(listItemsTag(username, listId, includeHidden ? 'full-owner' : 'full'));
  cacheLife('homeSection');

  return ListService.getListItemRows(listId, includeHidden);
}

/**
 * Every item of the list. The rows come from `fetchListItemRows` (`'use cache'`) up to
 * `LIST_FULL_SERVER_LOAD_THRESHOLD` items; larger lists (tier 3, loaded by server action) read
 * them from the DB, since reading a big entry from the shared Redis cache blocks the event loop.
 * Cards are always read fresh, and the sort runs on every request.
 */
async function loadListFullItems(
  list: UserList,
  includeHidden: boolean,
  useCachedRows: boolean
): Promise<ListItemsData> {
  // The list was already authorized for this viewer in `resolveListCore`.
  if (list.dynamicType === 'search') return emptyListItemsData();

  const username = list.official ? 'official' : (list.owner.username ?? '');
  const itemInfoData = useCachedRows
    ? await fetchListItemRows(username, list.internal_id, includeHidden)
    : await ListService.getListItemRows(list.internal_id, includeHidden);

  const items = await fetchCardItemsByIids(itemInfoData);
  return buildListItemsData(itemInfoData, items, list);
}

export const getListFullItems = cache((core: ListCore) =>
  loadListFullItems(
    core.list,
    canViewHiddenItems(core),
    (core.list.itemCount ?? 0) <= LIST_FULL_SERVER_LOAD_THRESHOLD
  )
);

async function fetchListContexts(list: UserList, includeHidden: boolean): Promise<ListContext[]> {
  'use cache';
  const username = list.official ? 'official' : (list.owner.username ?? '');
  // context mutations revalidate every list-items tag of the list
  cacheTag(listItemsTag(username, list.internal_id, includeHidden ? 'full-owner' : 'full'));
  cacheLife('homeSection');

  return ListService.getListContexts(list.internal_id, includeHidden);
}

/**
 * Contexts of the list; hidden items only for the owner/admin. Official lists only for now:
 * other lists show no contexts.
 */
export const getListContexts = cache(async (core: ListCore): Promise<ListContext[]> =>
  core.list.official ? fetchListContexts(core.list, canViewHiddenItems(core)) : []
);

/**
 * Avatars linked to an official list (AvatarSolution.list_id). Avatars rarely change; the avatar
 * sync (/api/v1/avatars) revalidates `goalCounterAlbumTag` of every list it touches.
 */
async function loadListAvatars(listId: number): Promise<ListAvatar[]> {
  'use cache';
  cacheLife('days');
  cacheTag(goalCounterAlbumTag(listId));

  const avatars = await prisma.avatarSolution.findMany({
    where: { list_id: listId },
    orderBy: { internal_id: 'asc' },
    select: { name: true, image: true, solution: true },
  });

  return avatars.map((avy) => ({
    name: avy.name,
    img: toAvatarUrl(avy.image),
    solution: avy.solution,
  }));
}

export function getListAvatars(list: UserList): Promise<ListAvatar[]> {
  if (!list.official) return Promise.resolve([]);
  return loadListAvatars(list.internal_id);
}

export async function getListMatches(core: ListCore): Promise<ListItemInfo[]> {
  const { list, viewer, isOwner } = core;
  if (!viewer || list.purpose === 'none' || isOwner) return [];

  const seeker = list.purpose === 'seeking' ? list.owner.username! : (viewer.username ?? '');
  const offerer = list.purpose === 'trading' ? list.owner.username! : (viewer.username ?? '');

  try {
    return (await getListMatchWithViewer(
      seeker,
      offerer,
      viewer,
      list.internal_id
    )) as ListItemInfo[];
  } catch {
    return [];
  }
}

export async function getSimilarListsForList(list: UserList): Promise<UserList[]> {
  if (!list.official) return [];
  return getSimilarLists(list, 3);
}

/** Depends on the viewer (private sources), so it stays out of `core.list`, a `'use cache'` key. */
export function getListDynamicSource(core: ListCore) {
  return ListService.initUser(core.viewer).getDynamicSource(core.list);
}

export async function getListStats(core: ListCore) {
  const { list, viewer, isOwner } = core;

  return getSearchStats('', {
    list: {
      id: list.internal_id,
      includeHidden: isOwner || !!viewer?.isAdmin,
    },
  }) as Promise<SearchStats>;
}

export async function getFilteredListItems(
  core: ListCore,
  filters: SearchFilters
): Promise<ListItemsData> {
  const { list, viewer } = core;
  const username = list.official ? 'official' : (list.owner.username ?? '');
  const listService = ListService.initUser(viewer);

  const itemInfoData = await listService.getListItemInfo({
    list,
    username,
    list_id_or_slug: list.internal_id,
    searchFilters: { ...filters, limit: 100000 },
  });

  if (!itemInfoData) return emptyListItemsData();

  const items = await fetchCardItemsByIids(itemInfoData);
  return buildListItemsData(itemInfoData, items, list);
}
