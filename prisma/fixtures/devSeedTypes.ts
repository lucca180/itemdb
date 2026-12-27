export const DEV_SEED_SCHEMA_VERSION = 1;
export const SYSTEM_USER_ID = 'UmY3BzWRSrhZDIlxzFUVxgRXjfi1';

/**
 * Keys that must NEVER appear anywhere inside a committed dev-seed fixture.
 * Enforced recursively before writing the fixture to disk.
 */
export const FORBIDDEN_PII_KEYS = new Set([
  'email',
  'ip_address',
  'last_ip',
  'lastIp',
  'owner',
  'ownerHash',
  'neo_user',
  'secret',
  'api_key',
  'password',
  'reporter_id',
]);

export type SeedItemRow = {
  internal_id: number;
  item_id: number | null;
  name: string;
  description: string | null;
  image: string | null;
  image_id: string | null;
  category: string | null;
  rarity: number | null;
  weight: number | null;
  type: 'np' | 'nc' | 'pb';
  est_val: number | null;
  specialType: string | null;
  releaseDate: string | null;
  retiredDate: string | null;
  status: string | null;
  comment: string | null;
  slug: string | null;
  addedAt: string;
  updatedAt: string;
  isNC: boolean;
  isWearable: boolean;
  isNeohome: boolean;
  isBD: boolean;
  canRead: 'true' | 'unknown' | 'false';
  canEat: 'true' | 'unknown' | 'false';
  canPlay: 'true' | 'unknown' | 'false';
  canOpen: 'true' | 'unknown' | 'false';
  imgCacheOverride: string | null;
  flags: string | null;
  canonical_id: number | null;
};

export type SeedItemColorRow = {
  internal_id: number;
  image_id: string;
  image: string;
  lab_l: number;
  lab_a: number;
  lab_b: number;
  hsv_h: number;
  hsv_s: number;
  hsv_v: number;
  rgb_r: number;
  rgb_g: number;
  rgb_b: number;
  hex: string;
  type: string;
  population: number;
  isMaxPopulation: boolean;
  lab_cell: number | null;
};

export type SeedItemPriceRow = {
  internal_id: number;
  price: string;
  newPrice: string | null;
  addedAt: string;
  processedAt: string | null;
  isLatest: boolean | null;
  manual_check: string | null;
  noInflation_id: number | null;
  usedProcessIDs: string;
  item_iid: number | null;
  priceContext: string | null;
};

export type SeedManualPriceMarkerRow = {
  internal_id: number;
  badgeText: string | null;
  title: string | null;
  description: string | null;
  color: string;
  startAt: string;
  endAt: string | null;
  isPoint: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
};

export type SeedManualPriceMarkerItemRow = {
  internal_id: number;
  marker_id: number;
  item_iid: number;
};

export type SeedSaleStatsRow = {
  internal_id: number;
  item_iid: number;
  stats: 'ets' | 'regular' | 'hts' | 'unknown';
  totalItems: number;
  totalSold: number;
  daysPeriod: number;
  isLatest: boolean | null;
  addedAt: string;
  checkedAt: string | null;
};

export type SeedLastSeenRow = {
  internal_id: number;
  item_iid: number;
  type: string;
  lastSeen: string;
};

export type SeedItemEffectRow = {
  internal_id: number;
  item_iid: number;
  type: string;
  name: string;
  species: string | null;
  minVal: number | null;
  maxVal: number | null;
  strVal: string | null;
  text: string | null;
  isChance: boolean;
  speciesTarget: number | null;
  colorTarget: number | null;
  addedAt: string;
  updatedAt: string;
};

export type SeedBdEffectRow = {
  internal_id: number;
  item_iid: number;
  type: string;
  value: string;
};

export type SeedWearableDataRow = {
  internal_id: number;
  item_iid: number;
  item_id: number;
  zone_label: string;
  zone_plain_label: string;
  species_name: string;
  isCanonical: boolean;
};

export type SeedNcMallDataRow = {
  internal_id: number;
  item_iid: number;
  item_id: number;
  price: number;
  saleBegin: string | null;
  saleEnd: string | null;
  discountBegin: string | null;
  discountEnd: string | null;
  discountPrice: number | null;
  active: boolean | null;
  addedAt: string;
  updatedAt: string;
};

export type SeedNcValueRow = {
  value_id: number;
  item_iid: number;
  valueRange: string;
  minValue: number;
  maxValue: number;
  addedAt: string;
  processedAt: string | null;
  lastChangeCheck: string | null;
  valueContext: unknown;
  isLatest: boolean | null;
};

export type SeedOwlsPriceRow = {
  internal_id: number;
  value: string;
  valueMin: number;
  pricedAt: string;
  addedAt: string;
  lastChecked: string;
  item_iid: number;
  isLatest: boolean | null;
  isVolatile: boolean;
  source: string;
};

export type SeedOpenableItemRow = {
  internal_id: number;
  opening_id: string;
  item_iid: number;
  parent_iid: number | null;
  notes: string | null;
  limitedEdition: boolean;
  addedAt: string;
  isManual: boolean;
  prizePool: string | null;
};

export type SeedItemRecipeRow = {
  internal_id: number;
  result_iid: number;
  type: string;
};

export type SeedItemIngredientRow = {
  internal_id: number;
  item_iid: number;
  recipe_id: number;
};

export type SeedUserListRow = {
  internal_id: number;
  name: string;
  description: string | null;
  user_id: string;
  cover_url: string | null;
  official: boolean;
  createdAt: string;
  updatedAt: string;
  purpose: 'none' | 'seeking' | 'trading';
  visibility: 'public' | 'private' | 'unlisted';
  colorHex: string | null;
  sortBy: string;
  sortDir: string;
  order: number | null;
  dynamicQuery: unknown;
  dynamicType: 'addOnly' | 'removeOnly' | 'fullSync' | 'search' | null;
  linkedListId: number | null;
  lastSync: string | null;
  canBeLinked: boolean;
  official_tag: string | null;
  /** Missing in seeds exported before the column existed. */
  official_category?: string | null;
  listUserTag: string | null;
  slug: string | null;
  seriesType: 'listCreation' | 'itemAddition' | 'listDates' | null;
  seriesStart: string | null;
  seriesEnd: string | null;
  visibleItemCount: number | null;
  highlight: string | null;
  highlightText: string | null;
  seo_title: string | null;
  seo_description: string | null;
  groupByContext: boolean;
};

export type SeedListItemRow = {
  internal_id: number;
  list_id: number;
  item_iid: number;
  addedAt: string;
  updatedAt: string;
  capValue: number | null;
  amount: number;
  imported: boolean;
  order: number | null;
  isHighlight: boolean;
  isHidden: boolean;
  seriesStart: string | null;
  seriesEnd: string | null;
};

export type SeedListContextRow = {
  internal_id: number;
  list_id: number;
  badgeText: string;
  title: string | null;
  description: string | null;
  color: string;
  order: number;
  mode: 'both' | 'grouping' | 'badge';
  createdAt: string;
  updatedAt: string;
};

export type SeedListContextItemRow = {
  internal_id: number;
  context_id: number;
  listItem_id: number;
};

export type SeedAvatarSolutionRow = {
  internal_id: number;
  avy_id: string;
  name: string;
  image: string;
  releasedAt: string | null;
  updatedAt: string;
  list_id: number | null;
  item_iid: number | null;
  solution: string;
};

export type SeedPetColorRow = {
  id: number;
  name: string;
  fountainAvailable: boolean;
  labAvailable: boolean;
  addedAt: string;
};

export type SeedColorSpeciesRow = {
  internal_id: number;
  species_id: number;
  color_id: number;
  addedAt: string;
};

export type SeedPetStyleRow = {
  internal_id: number;
  item_iid: number;
  item_id: number;
  species_id: number | null;
  series: string;
  color_id: number | null;
  isPrismatic: boolean;
  prismaticVariant: string | null;
  needsReview: boolean;
  addedAt: string;
  updatedAt: string;
};

export type SeedPetStyleAvailabilityRow = {
  internal_id: number;
  style_id: number;
  availableBegin: string | null;
  availableEnd: string | null;
  active: boolean | null;
  addedAt: string;
  updatedAt: string;
};

export type SeedPetpetSpeciesRow = {
  internal_id: number;
  neo_id: number | null;
  map_id: number;
  name: string;
  addedAt: string;
  updatedAt: string;
};

export type SeedPetpetColorCatalogRow = {
  internal_id: number;
  neo_id: number | null;
  map_id: number;
  name: string;
  addedAt: string;
  updatedAt: string;
};

export type SeedPetpetColorsRow = {
  internal_id: number;
  color_id: number;
  petpet_id: number;
  item_iid: number;
  isUnpaintable: boolean;
  isCanonical: boolean | null;
};

export type DevSeedFixture = {
  schemaVersion: number;
  exportedAt: string;
  tables: {
    items: SeedItemRow[];
    itemColor: SeedItemColorRow[];
    itemPrices: SeedItemPriceRow[];
    manualPriceMarker: SeedManualPriceMarkerRow[];
    manualPriceMarkerItem: SeedManualPriceMarkerItemRow[];
    saleStats: SeedSaleStatsRow[];
    lastSeen: SeedLastSeenRow[];
    itemEffect: SeedItemEffectRow[];
    bdEffects: SeedBdEffectRow[];
    wearableData: SeedWearableDataRow[];
    ncMallData: SeedNcMallDataRow[];
    ncValues: SeedNcValueRow[];
    owlsPrice: SeedOwlsPriceRow[];
    openableItems: SeedOpenableItemRow[];
    itemRecipes: SeedItemRecipeRow[];
    itemIngredients: SeedItemIngredientRow[];
    userList: SeedUserListRow[];
    listItems: SeedListItemRow[];
    listContext: SeedListContextRow[];
    listContextItem: SeedListContextItemRow[];
    avatarSolution: SeedAvatarSolutionRow[];
    petColor: SeedPetColorRow[];
    colorSpecies: SeedColorSpeciesRow[];
    petStyle: SeedPetStyleRow[];
    petStyleAvailability: SeedPetStyleAvailabilityRow[];
    petpetSpecies: SeedPetpetSpeciesRow[];
    petpetColorCatalog: SeedPetpetColorCatalogRow[];
    petpetColors: SeedPetpetColorsRow[];
  };
};

/** Throws if any forbidden PII key appears anywhere in a fixture object. */
export function assertNoForbiddenKeys(value: unknown, path = 'root'): void {
  if (value === null || typeof value !== 'object') return;

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      assertNoForbiddenKeys(value[i], `${path}[${i}]`);
    }
    return;
  }

  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_PII_KEYS.has(key)) {
      throw new Error(`Forbidden PII key "${key}" found at ${path}.${key}`);
    }
    assertNoForbiddenKeys(nested, `${path}.${key}`);
  }
}

function shiftIso(iso: string | null, deltaMs: number): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  return new Date(ms + deltaMs).toISOString();
}

function shiftIsoRequired(iso: string, deltaMs: number): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  return new Date(ms + deltaMs).toISOString();
}

/**
 * Re-anchors time-sensitive timestamps relative to `now` so Home/Mall/RainbowPool cards
 * ("Latest Prices", "Leaving NC Mall", "Recently Released") stay populated as the fixture ages.
 */
export function shiftFixtureDates(fixture: DevSeedFixture, now = new Date()): DevSeedFixture {
  const exportedMs = Date.parse(fixture.exportedAt);
  if (Number.isNaN(exportedMs)) return fixture;

  const deltaMs = now.getTime() - exportedMs;
  if (deltaMs <= 0) return fixture;

  const RECENT_WINDOW_MS = 60 * 24 * 60 * 60 * 1000;
  const shiftIfRecent = (iso: string) => {
    const ms = Date.parse(iso);
    if (Number.isNaN(ms)) return iso;
    return exportedMs - ms <= RECENT_WINDOW_MS ? new Date(ms + deltaMs).toISOString() : iso;
  };

  return {
    ...fixture,
    tables: {
      ...fixture.tables,
      items: fixture.tables.items.map((row) => ({
        ...row,
        addedAt: shiftIfRecent(row.addedAt),
      })),
      itemPrices: fixture.tables.itemPrices.map((row) => ({
        ...row,
        addedAt: shiftIsoRequired(row.addedAt, deltaMs),
        processedAt: shiftIso(row.processedAt, deltaMs),
      })),
      manualPriceMarker: fixture.tables.manualPriceMarker.map((row) => ({
        ...row,
        startAt: shiftIsoRequired(row.startAt, deltaMs),
        endAt: shiftIso(row.endAt, deltaMs),
      })),
      saleStats: fixture.tables.saleStats.map((row) => ({
        ...row,
        addedAt: shiftIsoRequired(row.addedAt, deltaMs),
        checkedAt: shiftIso(row.checkedAt, deltaMs),
      })),
      lastSeen: fixture.tables.lastSeen.map((row) => ({
        ...row,
        lastSeen: shiftIsoRequired(row.lastSeen, deltaMs),
      })),
      ncMallData: fixture.tables.ncMallData.map((row) => ({
        ...row,
        saleBegin: shiftIso(row.saleBegin, deltaMs),
        saleEnd: shiftIso(row.saleEnd, deltaMs),
        discountBegin: shiftIso(row.discountBegin, deltaMs),
        discountEnd: shiftIso(row.discountEnd, deltaMs),
        addedAt: shiftIsoRequired(row.addedAt, deltaMs),
      })),
      ncValues: fixture.tables.ncValues.map((row) => ({
        ...row,
        addedAt: shiftIsoRequired(row.addedAt, deltaMs),
        processedAt: shiftIso(row.processedAt, deltaMs),
        lastChangeCheck: shiftIso(row.lastChangeCheck, deltaMs),
      })),
      owlsPrice: fixture.tables.owlsPrice.map((row) => ({
        ...row,
        pricedAt: shiftIsoRequired(row.pricedAt, deltaMs),
        addedAt: shiftIsoRequired(row.addedAt, deltaMs),
        lastChecked: shiftIsoRequired(row.lastChecked, deltaMs),
      })),
      colorSpecies: fixture.tables.colorSpecies.map((row) => ({
        ...row,
        addedAt: shiftIfRecent(row.addedAt),
      })),
      petStyleAvailability: fixture.tables.petStyleAvailability.map((row) => ({
        ...row,
        availableBegin: shiftIso(row.availableBegin, deltaMs),
        availableEnd: shiftIso(row.availableEnd, deltaMs),
        addedAt: shiftIsoRequired(row.addedAt, deltaMs),
      })),
    },
  };
}

const LOCAL_DB_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

/** Returns true only when `databaseUrl` points to a local database host. */
export function isLocalDatabaseUrl(databaseUrl: string): boolean {
  try {
    const parsed = new URL(databaseUrl);
    return LOCAL_DB_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}
