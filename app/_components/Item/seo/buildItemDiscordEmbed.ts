import type { ItemData, ItemFindAt } from '@types';
import {
  DiscordActionRowComponent,
  DiscordButtonComponent,
  DiscordComponentEmbedPayload,
  DiscordEmbedComponent,
  hexToDiscordColor,
} from '@app/utils/discordComponentEmbed';
import { needsNPPrices } from '@app/_components/Item/itemPageGates';
import { truncateItemOgDescription } from '@app/_components/Item/seo/buildItemMetaDescription';
import { loadNCMallData } from '@app/_components/Item/loadUtils';
import { isMallDiscounted } from '@components/Items/NCMallCard';
import { getCachedTodayNST } from '@utils/getCachedNow';
import { capitalizeWords } from '@utils/item/itemInfo';
import { getRestockPrice } from '@utils/utils';

/** itemdb's Discord application emoji, used on the "View on itemdb" link button. */
const ITEMDB_EMOJI = { id: '1082484097856847872', name: 'itemdb' };

/**
 * Same icons/order as tarnumBot's `getItemButtons` (itemdbManager.ts). Unlike bot messages,
 * the component-embed validator requires `emoji.name` — the id still resolves the actual
 * image, so these placeholder names just need to be non-empty, not the emoji's real name.
 */
const FIND_AT_BUTTONS: { key: keyof ItemFindAt; emojiId: string; emojiName: string }[] = [
  { key: 'shopWizard', emojiId: '1088692135068446722', emojiName: 'shop_wizard' },
  { key: 'trading', emojiId: '1088692308033155102', emojiName: 'trading_post' },
  { key: 'auction', emojiId: '1088692277246963732', emojiName: 'auction' },
  { key: 'safetyDeposit', emojiId: '1088692508856430662', emojiName: 'safety_deposit_box' },
  { key: 'closet', emojiId: '1088692525822390352', emojiName: 'closet' },
  { key: 'restockShop', emojiId: '1088692470365302804', emojiName: 'restock_shop' },
];

/** Action rows hold at most 5 components. */
function chunkIntoRows(buttons: DiscordButtonComponent[]): DiscordActionRowComponent[] {
  const rows: DiscordActionRowComponent[] = [];
  for (let i = 0; i < buttons.length; i += 5) {
    rows.push({ type: 1, components: buttons.slice(i, i + 5) });
  }
  return rows;
}

const numberFormatter = new Intl.NumberFormat('en-US');

type PriceLines = { price: string | null; ncEstimate: string | null };

/**
 * Price prefers a live NC Mall price (with discount) over the NP price. If the item is
 * NC but isn't currently buyable in the mall, the NC value estimate (itemdb/Lebron) goes
 * in its own field instead, same distinction the item page's NCTradeValueBadge makes.
 */
async function buildPriceLines(item: ItemData): Promise<PriceLines> {
  if (item.isNC) {
    // Mall sales and discounts end at 23:59 NST: the NST day is enough to tell if they are on.
    const [ncMallData, now] = await Promise.all([
      loadNCMallData(item.internal_id),
      getCachedTodayNST(),
    ]);
    const isBuyable =
      !!ncMallData?.active && (!ncMallData.saleEnd || new Date(ncMallData.saleEnd).getTime() > now);

    if (ncMallData && isBuyable) {
      const price = isMallDiscounted(ncMallData, now)
        ? `~~${ncMallData.price} NC~~ **${ncMallData.discountPrice} NC**`
        : ncMallData.price > 0
          ? `${ncMallData.price} NC`
          : 'Free';
      return { price, ncEstimate: null };
    }

    if (item.ncValue) {
      const label = item.ncValue.source === 'lebron' ? 'Lebron Value' : 'itemdb Value';
      return { price: null, ncEstimate: `**${label}**: ${item.ncValue.range}` };
    }

    return { price: null, ncEstimate: null };
  }

  if (needsNPPrices(item) && item.price.value) {
    return { price: `${numberFormatter.format(item.price.value)} NP`, ncEstimate: null };
  }

  return { price: null, ncEstimate: null };
}

/** "Easy to Sell" / "Hard to Sell" only — a "Normal" status isn't worth a line in a compact preview. */
function saleStatusLine(item: ItemData): string | null {
  if (item.saleStatus?.status === 'ets') return '**Sale Status**: Easy to Sell';
  if (item.saleStatus?.status === 'hts') return '**Sale Status**: Hard to Sell';
  return null;
}

/** Same [min, max] range and "Restock Price" label as ItemRestockInfo.tsx, including live special-day discounts. */
function restockPriceLine(item: ItemData, now: number): string | null {
  if (!item.findAt?.restockShop) return null;
  const prices = getRestockPrice(item, false, now);
  if (!prices) return null;

  const [min, max] = prices;
  const range =
    min !== max
      ? `${numberFormatter.format(min)} - ${numberFormatter.format(max)} NP`
      : `${numberFormatter.format(min)} NP`;

  return `**Restock Price**: ${range}`;
}

/** Same DTI render + cache-busting hash used for the item's wearable Product JSON-LD (ItemBreadcrumb.tsx). */
function wearablePreviewUrl(item: ItemData): string | null {
  if (!item.isWearable) return null;
  const cacheHash = item.cacheHash ? `?hash=${item.cacheHash}` : '';
  return `https://itemdb.com.br/api/cache/preview/${item.image_id}.png${cacheHash}`;
}

/** Discord `<t:UNIX:D>` tag for the NP price's last-updated date, same field ItemCardBadge uses for staleness. */
function priceTimestampTag(item: ItemData): string | null {
  if (item.isNC || !item.price.addedAt) return null;
  const seconds = Math.floor(new Date(item.price.addedAt).getTime() / 1000);
  if (Number.isNaN(seconds)) return null;
  return `<t:${seconds}:D>`;
}

/** Same badges/order as the item page header (ItemHeader.tsx), rendered as inline-code chips. */
function tagChips(item: ItemData): string | null {
  const chips: string[] = [capitalizeWords(item.category ?? '???')];
  if (item.type === 'np') chips.push('NP');
  if (item.type === 'nc') chips.push('NC');
  if (item.type === 'pb') chips.push('PB');
  if (item.isWearable) chips.push('Wearable');
  if (item.isNeohome) chips.push('Neohome');
  if (item.isBD) chips.push('Battledome');
  if (item.useTypes.canEat === 'true') chips.push('Edible');
  if (item.useTypes.canRead === 'true') chips.push('Readable');
  if (item.useTypes.canPlay === 'true') chips.push('Playable');
  return chips.map((chip) => `\`${chip}\``).join(' ');
}

type BuildItemDiscordEmbedInput = {
  item: ItemData;
  canonical: string;
};

export async function buildItemDiscordEmbed({
  item,
  canonical,
}: BuildItemDiscordEmbedInput): Promise<DiscordComponentEmbedPayload> {
  const accent_color = hexToDiscordColor(item.color.hex);
  // Runs on every item page: a precise clock here would cap every item shell's lifetime.
  const [{ price, ncEstimate }, now] = await Promise.all([
    buildPriceLines(item),
    getCachedTodayNST(),
  ]);
  const descriptionLine = truncateItemOgDescription(item.description);
  const saleStatus = saleStatusLine(item);
  const restockPrice = restockPriceLine(item, now);
  const wearablePreview = wearablePreviewUrl(item);

  const findAtButtons: DiscordButtonComponent[] = FIND_AT_BUTTONS.filter(
    ({ key }) => item.findAt?.[key]
  ).map(({ key, emojiId, emojiName }) => ({
    type: 2,
    style: 5,
    url: item.findAt[key]!,
    emoji: { id: emojiId, name: emojiName },
  }));

  const itemdbButton: DiscordButtonComponent = {
    type: 2,
    style: 5,
    url: canonical,
    label: 'View on itemdb',
    emoji: ITEMDB_EMOJI,
  };

  const priceTimestamp = priceTimestampTag(item);
  const infoLines = [
    '',
    price ? `**Price:** ${price}${priceTimestamp ? ` ${priceTimestamp}` : ''}` : null,
    ncEstimate,
    saleStatus,
    restockPrice,
    item.comment ? `**Notes**: ${item.comment}` : null,
    tagChips(item),
  ].filter((line): line is string => !!line);

  const titleLine = `### [${item.name}${item.rarity ? ` (r${item.rarity})` : ''}](${canonical})`;

  const mainSectionTexts = [
    titleLine,
    descriptionLine ? `*${descriptionLine}*` : null,
    infoLines.length ? infoLines.join('\n') : null,
  ].filter((text): text is string => !!text);

  const components: DiscordEmbedComponent[] = [
    {
      type: 9,
      components: mainSectionTexts.map((content) => ({ type: 10 as const, content })),
      accessory: { type: 11, media: { url: item.image } },
    },
    { type: 14, spacing: 2 },
    ...(wearablePreview
      ? [
          { type: 10 as const, content: '**Item Preview**' },
          {
            type: 12 as const,
            items: [{ media: { url: wearablePreview }, description: item.name }],
          },
          { type: 10 as const, content: '-# Preview powered by Dress to Impress' },
        ]
      : []),
    ...chunkIntoRows([itemdbButton, ...findAtButtons]),
  ];

  return {
    component: {
      type: 17,
      ...(accent_color !== undefined ? { accent_color } : {}),
      components,
    },
  };
}
