/**
 * INTERNAL MODULE — do not import this file directly. Go through `@services/ListService`
 * (enforced by `tests/lists/listItemsWrite.guard.test.ts`).
 */
import { startOfDay } from 'date-fns';
import { tz } from '@date-fns/tz';
import type { DynamicListSource, ListItemInfo, User, UserList, UserListLite } from '@types';
import type { ListItems, UserList as RawList, User as RawUser } from '@prisma/generated/client';
import { getChecklistImportPage, isStampsList } from '@utils/list/checklistImportPage';
import { hasOfficialName, officialNamesOf } from '@utils/list/officialTaxonomy';

export type ListOwnerRef = RawUser | User | RequiredUserFields;

/** Minimal row shape for picker/cache payloads (useLists). */
export type ListLiteRaw = Pick<
  RawList,
  'internal_id' | 'name' | 'purpose' | 'official' | 'dynamicType' | 'linkedListId' | 'updatedAt'
>;

type RequiredUserFields = {
  id: string;
  username: string;
  neo_user: string;
  last_login: string;
};

export type LinkedListSourceRaw = Pick<
  RawList,
  'internal_id' | 'name' | 'slug' | 'official' | 'visibility' | 'user_id'
> &
  // only used to point an official source's checklists to the Neopets page to import from
  Partial<Pick<RawList, 'description' | 'official_tag'>> & { user: { username: string | null } };

type DynamicListSourceInput = Pick<
  RawList,
  'official' | 'user_id' | 'dynamicType' | 'dynamicQuery' | 'linkedListId'
> & { linkedList?: LinkedListSourceRaw | null };

/**
 * Official lists keep their header as is, so they have no source to show.
 * An unlisted source is only revealed to whoever follows it: its link is otherwise a secret.
 * A search source only says it is one: `dynamicQuery` never reaches the client.
 */
export const getDynamicListSource = (
  listRaw: DynamicListSourceInput,
  viewerId: string | null | undefined
): DynamicListSource | null => {
  if (!listRaw.dynamicType || listRaw.official) return null;

  const { linkedList } = listRaw;

  if (listRaw.linkedListId && linkedList) {
    const canShow =
      linkedList.official ||
      linkedList.visibility === 'public' ||
      viewerId === linkedList.user_id ||
      (linkedList.visibility === 'unlisted' && viewerId === listRaw.user_id);

    if (!canShow) return { type: 'privateList' };

    const owner = linkedList.official ? 'official' : linkedList.user.username;
    const importPage = getChecklistImportPage({
      ...linkedList,
      isStamps: isStampsList(splitOfficialTag(linkedList.official_tag ?? null)),
    });

    return {
      type: 'list',
      name: linkedList.name,
      href: `/lists/${owner}/${linkedList.slug ?? linkedList.internal_id}`,
      ...(importPage && { importPage }),
    };
  }

  if (listRaw.dynamicQuery) return { type: 'search' };

  // `linkedListId` is `onDelete: SetNull`, and without a source the sync stops
  return { type: 'deleted' };
};

export const rawToList = (
  listRaw: RawList & { items?: ListItems[]; _count?: { items: number } },
  owner: ListOwnerRef,
  includeItems = false
): UserList => {
  const itemCount =
    listRaw.items !== undefined
      ? listRaw.items.filter((x) => !x.isHidden).length
      : (listRaw.visibleItemCount ?? listRaw._count?.items ?? -1);

  return {
    internal_id: listRaw.internal_id,
    name: listRaw.name,
    description: listRaw.description,
    coverURL: listRaw.cover_url,
    colorHex: listRaw.colorHex,
    purpose: listRaw.purpose,
    official: !!listRaw.official,
    visibility: listRaw.visibility,

    owner: {
      id: owner.id,
      username: owner.username,
      neopetsUser: (owner as RequiredUserFields).neo_user ?? (owner as User).neopetsUser,
      lastSeen: startOfDay((owner as RequiredUserFields).last_login ?? (owner as User).lastLogin, {
        in: tz('America/Los_Angeles'),
      }).toJSON(),
    },

    createdAt: listRaw.createdAt.toJSON(),
    updatedAt: listRaw.updatedAt.toJSON(),

    sortBy: listRaw.sortBy,
    sortDir: listRaw.sortDir,
    order: listRaw.order ?? 0,

    dynamicType: listRaw.dynamicType,
    lastSync: listRaw.lastSync?.toJSON() ?? null,
    linkedListId: listRaw.linkedListId ?? null,
    canBeLinked: !!(listRaw.official || listRaw.canBeLinked),

    officialCategory: listRaw.official_category ?? null,
    officialTag: splitOfficialTag(listRaw.official_tag),
    userTag: listRaw.listUserTag ?? null,

    itemCount,

    slug: listRaw.slug,
    seriesType: listRaw.seriesType,
    seriesStart: listRaw.seriesStart?.toJSON() ?? null,
    seriesEnd: listRaw.seriesEnd?.toJSON() ?? null,

    highlight: listRaw.highlight ?? null,
    highlightText: listRaw.highlightText ?? null,

    groupByContext: listRaw.groupByContext ?? false,

    itemInfo: !includeItems ? [] : rawToListItems(listRaw.items ?? []),
  };
};

export const rawToListLite = (listRaw: ListLiteRaw): UserListLite => ({
  internal_id: listRaw.internal_id,
  name: listRaw.name,
  purpose: listRaw.purpose,
  official: !!listRaw.official,
  dynamicType: listRaw.dynamicType,
  linkedListId: listRaw.linkedListId ?? null,
  updatedAt: listRaw.updatedAt.toJSON(),
});

export const rawToListItems = (items: ListItems[]): ListItemInfo[] => {
  return items.map((item) => ({
    internal_id: item.internal_id,
    list_id: item.list_id,
    item_iid: item.item_iid,
    addedAt: new Date(item.addedAt).toJSON(),
    updatedAt: new Date(item.updatedAt).toJSON(),
    amount: item.amount,
    capValue: item.capValue,
    imported: !!item.imported,
    order: item.order,
    isHighlight: !!item.isHighlight,
    isHidden: !!item.isHidden,
    seriesStart: item.seriesStart ? new Date(item.seriesStart).toJSON() : null,
    seriesEnd: item.seriesEnd ? new Date(item.seriesEnd).toJSON() : null,
  }));
};

export const splitOfficialTag = (officialTag: string | null) =>
  officialTag
    ?.split(',')
    .map((tag) => tag.trim())
    .filter(Boolean) ?? [];

/** Lowercased tags from a category query that may hold several comma-separated tags. */
export const parseOfficialTagQuery = (query: string) =>
  splitOfficialTag(query).map((tag) => tag.toLowerCase());

/**
 * True when any of `tags` (from parseOfficialTagQuery) is the category or a label of the list;
 * `'uncategorized'` matches lists with neither.
 */
export const hasAnyOfficialTag = (
  list: Pick<UserList, 'officialCategory' | 'officialTag'>,
  tags: string[]
) =>
  (tags.includes('uncategorized') && officialNamesOf(list).length === 0) ||
  hasOfficialName(list, ...tags);
