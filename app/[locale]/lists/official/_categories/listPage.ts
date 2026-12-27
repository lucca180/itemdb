import type { UserList } from '@types';
import { officialNamesOf, type OfficialListCategory } from '@utils/list/officialTaxonomy';
import { getOfficialCategoryByTag } from '.';

type ListPage = { name: string; href: string };

/** Event hubs outside `/lists/official`, by label. */
const HUB_PAGES: (ListPage & { listCategory: OfficialListCategory })[] = [
  { name: 'The Void Within', href: '/hub/the-void-within', listCategory: 'Plots' },
  { name: 'Faerie Festival', href: '/hub/faeriefestival', listCategory: 'Events' },
];

const getPage = (name: string) => {
  const hub = HUB_PAGES.find((page) => page.name.toLowerCase() === name.toLowerCase());
  if (hub) return hub;
  const guide = getOfficialCategoryByTag(name);
  if (!guide) return null;
  return {
    name: guide.name,
    href: `/lists/official/${guide.slug}`,
    listCategory: guide.listCategory,
  };
};

const filterPage = (name: string): ListPage => ({
  name,
  href: `/lists/official?cat=${encodeURIComponent(name)}`,
});

/**
 * Parent page of an official list, for its breadcrumb. The category decides: a guide page or hub
 * is used only when it belongs to the list's category and is the only one that does.
 */
export function getOfficialListPage(
  list: Pick<UserList, 'officialCategory' | 'officialTag'>
): ListPage | null {
  const names = officialNamesOf(list);
  if (!names.length) return null;
  // Not classified yet: follow the first label.
  if (!list.officialCategory) return getPage(names[0]) ?? filterPage(names[0]);

  const pages = new Map<string, ListPage>();
  for (const name of names) {
    const page = getPage(name);
    if (page?.listCategory === list.officialCategory) pages.set(page.href, page);
  }
  const [first] = pages.values();
  return first && pages.size === 1 ? first : filterPage(list.officialCategory);
}
