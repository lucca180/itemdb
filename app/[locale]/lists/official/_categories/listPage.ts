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
 * is used only when it belongs to the list's category. The page of a label (Quest Log) wins over
 * the page of the category itself (Dailies); with more than one label page, none is used.
 */
export function getOfficialListPage(
  list: Pick<UserList, 'officialCategory' | 'officialTag'>
): ListPage | null {
  const names = officialNamesOf(list);
  if (!names.length) return null;
  const category = list.officialCategory;
  // Not classified yet: follow the first label.
  if (!category) return getPage(names[0]) ?? filterPage(names[0]);

  const pageInCategory = (name: string) => {
    const page = getPage(name);
    return page?.listCategory === category ? page : null;
  };

  const labelPages = new Map<string, ListPage>();
  for (const label of names.slice(1)) {
    const page = pageInCategory(label);
    if (page) labelPages.set(page.href, page);
  }
  if (labelPages.size > 1) return filterPage(category);
  const [labelPage] = labelPages.values();
  return labelPage ?? pageInCategory(category) ?? filterPage(category);
}
