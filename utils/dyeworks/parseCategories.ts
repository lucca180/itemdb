export type DyeworksColorVariant = {
  item_id: number;
  /** Full item name as Neopets sends it, e.g. `Dyeworks Green: Elegant Mutant Cape`. */
  name: string;
  hex: string;
  image: string;
};

export type DyeworksSnapshotItem = {
  item_id: number;
  name: string;
  image: string;
  categoryId: number;
  categoryName: string;
  colors: DyeworksColorVariant[];
};

type RawColour = {
  oii?: number;
  name?: string;
  image?: string;
  hex?: string;
};

type RawItem = {
  oii?: number;
  name?: string;
  image?: string;
  colours?: RawColour[];
};

type RawCategory = {
  id?: number;
  name?: string;
  items?: RawItem[];
};

type RawDyeworksConfig = {
  categories?: RawCategory[];
};

/** Extract the `window.dyeworksConfig = {...}` JSON object from the Dyeworks HTML. */
export function extractDyeworksConfigJson(html: string): string {
  const match = html.match(/window\.dyeworksConfig\s*=\s*(\{)/);
  if (!match || match.index == null) {
    throw new Error('dyeworksConfig not found in dyeworks HTML');
  }

  const start = match.index + match[0].length - 1;
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < html.length; i++) {
    const ch = html[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }

    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return html.slice(start, i + 1);
    }
  }

  throw new Error('dyeworksConfig object is truncated');
}

export function parseDyeworksConfig(json: string): RawDyeworksConfig {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (e) {
    throw new Error(
      `failed to parse dyeworksConfig: ${e instanceof Error ? e.message : String(e)}`
    );
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('dyeworksConfig is not an object');
  }

  const config = parsed as RawDyeworksConfig;
  if (!Array.isArray(config.categories)) {
    throw new Error('dyeworksConfig.categories is not an array');
  }

  return config;
}

/** Flatten category → base items currently listed in Dyeworks. */
export function flattenDyeworksCategories(categories: RawCategory[]): DyeworksSnapshotItem[] {
  const items: DyeworksSnapshotItem[] = [];

  for (const category of categories) {
    const categoryId = Number(category?.id);
    const categoryName = category?.name ?? '';

    for (const item of category?.items ?? []) {
      const item_id = Number(item?.oii);
      if (!Number.isFinite(item_id) || !item?.name || !item?.image) continue;

      const colors: DyeworksColorVariant[] = [];
      for (const colour of item.colours ?? []) {
        const colourId = Number(colour?.oii);
        if (!Number.isFinite(colourId) || !colour?.name || !colour?.image) continue;
        colors.push({
          item_id: colourId,
          name: colour.name,
          hex: colour.hex ?? '',
          image: colour.image,
        });
      }

      items.push({
        item_id,
        name: item.name,
        image: item.image,
        categoryId: Number.isFinite(categoryId) ? categoryId : 0,
        categoryName,
        colors,
      });
    }
  }

  return items;
}

export function parseDyeworksHtml(html: string): DyeworksSnapshotItem[] {
  const config = parseDyeworksConfig(extractDyeworksConfigJson(html));
  return flattenDyeworksCategories(config.categories ?? []);
}

export type DyeworksListEntryKind = 'original' | 'color';

/** Flat list entry used for matching / list sync (base item or dye color variant). */
export type DyeworksListEntry = {
  item_id: number;
  name: string;
  image: string;
  kind: DyeworksListEntryKind;
};

/** Expand base items + their color variants into sync entries. */
export function expandDyeworksEntries(items: DyeworksSnapshotItem[]): DyeworksListEntry[] {
  const entries: DyeworksListEntry[] = [];

  for (const item of items) {
    entries.push({
      item_id: item.item_id,
      name: item.name,
      image: item.image,
      kind: 'original',
    });

    for (const color of item.colors) {
      entries.push({
        item_id: color.item_id,
        name: color.name,
        image: color.image,
        kind: 'color',
      });
    }
  }

  return entries;
}
