import {
  DynamicListSource,
  ItemData,
  ItemIntent,
  ItemV2For,
  SearchFilters,
  User,
  UserList,
  UserListLite,
} from '@types';
import { CheckAuth } from '@utils/googleCloud';
import prisma from '@utils/prisma';
import { NextApiRequest } from 'next';
import { syncDynamicList } from '../pages/api/v1/lists/[username]/[list_id]/dynamic';
import { createListSlug } from '../pages/api/v1/lists/[username]';
import { UserList as RawList } from '@prisma/generated/client';
import { doSearch, searchItemIds } from '@pages/api/v1/search';
import { sortListItems } from '@utils/utils';
import { sortListItemsV2 } from '@utils/item/v2';
import { getManyItems } from '../pages/api/v1/items/many';
import { ItemService } from '@services/ItemService';
import { defaultFilters } from '@utils/parseFilters';
import { fillCount, fillCounts, updateCount } from '@services/list/listCount';
import {
  applyDynamicItemChanges,
  deleteItemsByInternalId,
  getInvalidItemUpdate,
  hideItems,
  moveOrCopyItems,
  removeItems,
  updateItems,
  upsertItems,
  type DynamicItemChanges,
  type PutListItemInput,
} from '@services/list/listItemsWrite';
import {
  getDynamicListSource,
  hasAnyOfficialTag,
  parseOfficialTagQuery,
  rawToList,
  rawToListItems,
} from '@services/list/listMappers';
import {
  queryUserLists,
  queryUserListsLite,
  type GetUserListsLiteOptions,
  type GetUserListsOptions,
} from '@services/list/userListsQuery';
import { fetchListItemsV2, type FetchListItemsV2Result } from '@services/list/listItemsV2';
import { getItemLists } from '@services/list/itemListsQuery';
import { getListPriceHistory } from '@services/list/listPriceHistory';
import {
  createListContext,
  deleteListContext,
  getItemListContexts,
  getListContexts,
  reorderListContexts,
  updateListContext,
} from '@services/list/listContexts';

export { LIST_ITEMS_MAX_LIMIT } from '@services/list/listItemsV2';
import { adminListSeoWriteData, getListSeo } from '@services/list/listSeo';

export {
  getDynamicListSource,
  hasAnyOfficialTag,
  parseOfficialTagQuery,
  rawToList,
  rawToListItems,
  splitOfficialTag,
} from '@services/list/listMappers';
export type { LinkedListSourceRaw } from '@services/list/listMappers';
export {
  filterOfficialLists,
  filterTradeLists,
  isListSeriesActive,
  rankItemOfficialLists,
} from '@services/list/itemListsQuery';
export type { GetItemListsOptions, ItemListCollections } from '@services/list/itemListsQuery';
export type { PutListItemInput, DynamicItemChanges };
export { ListContextError } from '@services/list/listContexts';
export type {
  ListContextMutationResult,
  ListContextReorderResult,
} from '@services/list/listContexts';

export class ListService {
  user: User | null = null;

  static updateItems = updateItems;
  static getInvalidItemUpdate = getInvalidItemUpdate;
  static deleteItemsByInternalId = deleteItemsByInternalId;
  static moveOrCopyItems = moveOrCopyItems;
  static upsertItems = upsertItems;
  static hideItems = hideItems;
  static removeItems = removeItems;
  static applyDynamicItemChanges = applyDynamicItemChanges;
  static getListSeo = getListSeo;
  static adminListSeoWriteData = adminListSeoWriteData;
  /** Lists that hold one item (official and/or public trade lists); viewer-independent. */
  static getItemLists = getItemLists;
  /** Price history of an already-authorized list's visible NP items. */
  static getListPriceHistory = getListPriceHistory;
  /** Contexts of an already-authorized list. Hidden items only for the owner/admin. */
  static getListContexts = getListContexts;
  /** Contexts that include one item, per list id (item page official list cards). */
  static getItemListContexts = getItemListContexts;
  static createListContext = createListContext;
  static updateListContext = updateListContext;
  static deleteListContext = deleteListContext;
  /** Sets the order of every context of a list. */
  static reorderListContexts = reorderListContexts;

  static init() {
    return ListService.initUser(null);
  }

  static async initReq(request: NextApiRequest) {
    try {
      const user = (await CheckAuth(request)).user;
      return ListService.initUser(user);
    } catch (e) {
      return ListService.initUser(null);
    }
  }

  static async initUserOrToken(user_or_token: User | string | null) {
    let user = user_or_token as User | null;

    try {
      if (typeof user_or_token === 'string') {
        user = (await CheckAuth(null, user_or_token)).user;
      }
    } catch (e) {
      user = null;
    }

    return ListService.initUser(user);
  }

  static initUser(user: User | null) {
    const service = new ListService();
    service.user = user;
    return service;
  }

  async getList(params: GetListParams) {
    let { listId, listSlug, isOfficial, username, list_id_or_slug, skipSync } = params;

    isOfficial = isOfficial || username === 'official';

    if ((!listId && !listSlug && !list_id_or_slug) || !username) {
      throw new Error('Missing required parameters');
    }

    if (list_id_or_slug) {
      const res = toListIdAndSlug(list_id_or_slug);
      listId = res.listId;
      listSlug = res.listSlug;
    }

    const listRaw = await prisma.userList.findFirst({
      where: {
        internal_id: listId ? Number(listId) : undefined,
        slug: listSlug,
        official: isOfficial || undefined,
        user: {
          username: isOfficial ? undefined : username,
        },
      },
      include: {
        user: true,
      },
    });

    if (!listRaw || !ListService.canSeeList(listRaw, this.user)) return null;

    const didSync = !!(listRaw.dynamicType && !skipSync);
    if (didSync && (await syncDynamicList(listRaw.internal_id))) {
      // listRaw was read before the sync ran
      listRaw.lastSync = new Date();
    }

    listRaw.visibleItemCount = didSync
      ? await updateCount(listRaw.internal_id)
      : await fillCount(listRaw);

    if (!listRaw.slug) {
      const slug = await createListSlug(listRaw.name, listRaw.user_id, listRaw.official);
      await prisma.userList.update({
        where: {
          internal_id: listRaw.internal_id,
        },
        data: {
          slug: slug,
        },
      });

      listRaw.slug = slug;
    }

    const list: UserList = rawToList(listRaw, listRaw.user);
    return list;
  }

  /** What a user's dynamic list follows, as this viewer may see it. `list` is already authorized. */
  async getDynamicSource(list: UserList): Promise<DynamicListSource | null> {
    if (!list.dynamicType || list.official) return null;

    const listRaw = await prisma.userList.findUnique({
      where: { internal_id: list.internal_id },
      select: {
        official: true,
        user_id: true,
        dynamicType: true,
        dynamicQuery: true,
        linkedListId: true,
        linkedList: {
          select: {
            internal_id: true,
            name: true,
            slug: true,
            official: true,
            visibility: true,
            user_id: true,
            description: true,
            official_tag: true,
            user: { select: { username: true } },
          },
        },
      },
    });

    return listRaw ? getDynamicListSource(listRaw, this.user?.id) : null;
  }

  async getUserLists(params: GetUserListsParams) {
    return queryUserLists({
      ...params,
      viewerId: this.user?.id ?? null,
      fillItemCounts: fillCounts,
    });
  }

  async getUserListsLite(params: GetUserListsLiteParams): Promise<UserListLite[]> {
    return queryUserListsLite({
      ...params,
      viewerId: this.user?.id ?? null,
    });
  }

  /** `tag` accepts several comma-separated tags and returns lists matching any of them. */
  async getOfficialListsCat(tag: string, limit = 15) {
    const tags = parseOfficialTagQuery(tag);

    const lists = await this.getUserLists({
      username: 'official',
      limit: -1,
      officialTags: tags,
    });

    const filteredLists = lists
      .filter((list) => hasAnyOfficialTag(list, tags))
      .sort((a, b) => a.name.localeCompare(b.name));

    return filteredLists.splice(0, limit ?? 15);
  }

  static canSeeList(list: RawList, viewer: User | null) {
    if (list.visibility === 'public') return true;
    if (list.visibility === 'unlisted') return true;
    if (list.official) return true;
    if (viewer && list.user_id === viewer.id) return true;
    return false;
  }

  /** Contexts of a list as this viewer may see them (hidden items only for the owner/admin). */
  async getListContextsFor(list: UserList) {
    return getListContexts(list.internal_id, this.canViewHiddenListItems(list));
  }

  private canViewHiddenListItems(list: UserList): boolean {
    return !!(this.user && (this.user.id === list.owner.id || this.user.isAdmin));
  }

  /**
   * Whether a response with this list's items must stay out of shared caches (the CDN caches
   * `/api/*` by URL, ignoring cookies): private lists, and owner/admin views, which may
   * include hidden items.
   */
  isPrivateResponse(list: UserList): boolean {
    return list.visibility === 'private' || this.canViewHiddenListItems(list);
  }

  // overloaded function signatures
  async getListItems(
    params: GetListItemsParams & { asObject?: false; limit?: number }
  ): Promise<ItemData[] | null>;

  async getListItems(
    params: GetListItemsParams & { asObject: true; limit?: number }
  ): Promise<Record<string, ItemData> | null>;

  async getListItems(
    params: GetListItemsParams & { asObject: boolean; limit?: number }
  ): Promise<Record<string, ItemData> | ItemData[] | null>;

  async getListItems(params: GetListItemsParams & { asObject?: boolean; limit?: number }) {
    const list =
      params.list ?? (await this.getList({ ...params, skipSync: true } as GetListParams));
    if (!list || list.dynamicType === 'search') return null;

    const canViewHidden = this.canViewHiddenListItems(list);

    const filters = { ...defaultFilters, limit: params.limit ?? 100000 };

    const queryRes = await doSearch('', filters, false, list.internal_id, canViewHidden);

    if (!params.asObject) return queryRes.content;

    const itemMap: { [key: string]: any } = {};
    queryRes.content.forEach((item) => {
      itemMap[item.internal_id] = item;
    });

    return itemMap;
  }

  /**
   * ItemV2 items for a list (v2 `itemdata`). Mirrors {@link getListItems}:
   * resolves/authorizes the list, skips dynamic search lists, and decides
   * hidden-item authorization here — the caller only owns HTTP concerns. Returns
   * `null` when the list is missing or not visible. `includeHidden` is an opt-in
   * request flag, still gated to the owner/admin. Items are paginated (`page` is
   * 1-based, `limit` is the page size). The resolved `list` is returned so the
   * route can pick the right `Cache-Control`.
   */
  async getListItemsV2<I extends ItemIntent = 'card'>(
    params: GetListItemsParams & {
      intent?: I;
      asObject?: boolean;
      includeHidden?: boolean;
      fresh?: boolean;
      page: number;
      limit: number;
    }
  ): Promise<(FetchListItemsV2Result<I> & { list: UserList }) | null> {
    const list =
      params.list ?? (await this.getList({ ...params, skipSync: true } as GetListParams));
    if (!list || list.dynamicType === 'search') return null;

    // Opt-in flag, but hidden items are only ever exposed to the owner/admin.
    const includeHidden = !!params.includeHidden && this.canViewHiddenListItems(list);

    const result = await fetchListItemsV2(list, {
      includeHidden,
      intent: params.intent ?? ('card' as I),
      asObject: params.asObject ?? false,
      fresh: params.fresh ?? false,
      page: params.page,
      limit: params.limit,
    });

    return { ...result, list };
  }

  async getListItemInfo(params: GetListItemParams) {
    const { query, searchFilters } = params;
    const list =
      params.list ?? (await this.getList({ ...params, skipSync: true } as GetListParams));
    if (!list || list.dynamicType === 'search') return null;
    const canViewHidden = this.canViewHiddenListItems(list);

    const itemInfo = await ListService.fetchListItemInfo(list.internal_id);

    if (!query && Object.keys(searchFilters || {}).length === 0) {
      const result = itemInfo.filter((item) => !item.isHidden || canViewHidden);

      return result;
    }

    const itemIDs = new Set(
      await searchItemIds(query ?? '', searchFilters, list.internal_id, canViewHidden)
    );

    const result = itemInfo.filter(
      (item) => itemIDs.has(item.item_iid) && (!item.isHidden || canViewHidden)
    );

    return result;
  }

  /**
   * Every item row of an already-authorized list, without the viewer. For `'use cache'`
   * loaders, whose arguments become the cache key: the caller decides `includeHidden`
   * (owner/admin, same rule as `canViewHiddenListItems`). Returns `null` for search lists.
   */
  static async getAllListItemInfo(list: UserList, includeHidden: boolean) {
    if (list.dynamicType === 'search') return null;

    return ListService.getListItemRows(list.internal_id, includeHidden);
  }

  /**
   * Item rows of a list by id, for `'use cache'` loaders keyed by ids only. The caller has
   * already authorized the list and handled search lists (which have no rows of their own).
   */
  static async getListItemRows(listId: number, includeHidden: boolean) {
    const itemInfo = await ListService.fetchListItemInfo(listId);
    return itemInfo.filter((item) => includeHidden || !item.isHidden);
  }

  private static async fetchListItemInfo(listId: number) {
    const itemInfoRaw = await prisma.listItems.findMany({
      where: { list_id: listId },
    });

    return rawToListItems(itemInfoRaw);
  }

  /**
   * Used to preload list items for faster initial loading.
   * Does not return hidden items.
   **/
  preloadListItems = async (params: GetListItemsParams & { limit?: number }) => {
    const { limit = 30 } = params;

    const list =
      params.list ?? (await this.getList({ ...params, skipSync: true } as GetListParams));
    if (!list || list.dynamicType === 'search') return null;

    const itemInfoRaw = await prisma.listItems.findMany({
      where: { list_id: list.internal_id },
    });

    const itemInfo = rawToListItems(itemInfoRaw);

    // we're preloading so hidden items don't show in the first load
    const result = itemInfo.filter((item) => !item.isHidden || !item);
    const itemData = await getManyItems({ id: result.map((item) => item.item_iid.toString()) });

    const sortedItemInfo = result.sort((a, b) => {
      if (a.isHighlight && !b.isHighlight) return -1;
      if (!a.isHighlight && b.isHighlight) return 1;
      return sortListItems(a, b, list.sortBy, list.sortDir, itemData);
    });

    const finalResult = sortedItemInfo.splice(0, limit);

    const finalItemData: { [id: string]: ItemData } = {};
    finalResult.forEach((item) => {
      finalItemData[item.item_iid] = itemData[item.item_iid];
    });

    return { items: finalResult, itemData: finalItemData };
  };

  /**
   * ItemV2 preload for the list detail page. Same membership/sort rules as
   * {@link preloadListItems}, but payloads are `ItemV2For<'card'>`.
   **/
  preloadListItemsV2 = async (params: GetListItemsParams & { limit?: number }) => {
    const { limit = 30 } = params;

    const list =
      params.list ?? (await this.getList({ ...params, skipSync: true } as GetListParams));
    if (!list || list.dynamicType === 'search') return null;

    const itemInfoRaw = await prisma.listItems.findMany({
      where: { list_id: list.internal_id },
    });

    const itemInfo = rawToListItems(itemInfoRaw);

    // we're preloading so hidden items don't show in the first load
    const result = itemInfo.filter((item) => !item.isHidden || !item);
    const itemData = await ItemService.getManyItems(
      { type: 'id', data: result.map((item) => item.item_iid.toString()) },
      // RSC preload — never Redis; `/api/v2` owns item caching.
      { intent: 'card', cached: false, limit: result.length || 1 }
    );

    const sortedItemInfo = result.sort((a, b) => {
      if (a.isHighlight && !b.isHighlight) return -1;
      if (!a.isHighlight && b.isHighlight) return 1;
      return sortListItemsV2(a, b, list.sortBy, list.sortDir, itemData);
    });

    const finalResult = sortedItemInfo.splice(0, limit);

    const finalItemData: { [id: string]: ItemV2For<'card'> } = {};
    finalResult.forEach((item) => {
      const payload = itemData[item.item_iid];
      if (payload) finalItemData[item.item_iid] = payload;
    });

    return { items: finalResult, itemData: finalItemData };
  };
}

type GetListItemsParams = Partial<GetListParams> & {
  list?: UserList;
};

type GetListItemParams = Partial<GetListParams> & {
  list?: UserList;
  query?: string;
  searchFilters?: SearchFilters;
};

type GetListParams = {
  username: string;
  listId?: string | number;
  listSlug?: string;
  list_id_or_slug?: string | number;
  isOfficial?: boolean;
  skipSync?: boolean;
};

type GetUserListsParams = Omit<GetUserListsOptions, 'viewerId'>;
type GetUserListsLiteParams = Omit<GetUserListsLiteOptions, 'viewerId'>;

const toListIdAndSlug = (list_id_or_slug: string | number) => {
  if (typeof list_id_or_slug === 'number' || /^\d+$/.test(list_id_or_slug)) {
    return { listId: Number(list_id_or_slug), listSlug: undefined };
  } else {
    return { listId: undefined, listSlug: String(list_id_or_slug) };
  }
};
