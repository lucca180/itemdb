import type { ItemData } from '@types';
import { isMME } from '@pages/api/v1/items/[id_name]/mme';
import { getCachedTodayNST } from '@utils/getCachedNow';
import { isPetDayCapsule } from '@utils/pet-utils';
import { shouldShowTradeLists } from '@utils/utils';

export async function needsTradeLists(item: ItemData) {
  return shouldShowTradeLists(item, await getCachedTodayNST());
}

export function needsNPPrices(item: ItemData) {
  const status = item.status?.toLowerCase();
  return !item.isNC && status !== 'no trade' && status !== 'unreleased';
}

export function needsNCTrade(item: ItemData) {
  return item.isNC;
}

export function needsNCMall(item: ItemData) {
  return item.isNC;
}

export function needsDrops(item: ItemData) {
  return item.useTypes.canOpen !== 'false';
}

export function needsPetpet(item: ItemData) {
  return !item.isNC && !item.isWearable && !item.isBD && !item.isNeohome;
}

export function needsRecipes(item: ItemData) {
  return !item.isNC;
}

export function needsDye(item: ItemData) {
  return item.isNC && item.isWearable;
}

export function needsMME(item: ItemData) {
  return isMME(item.name);
}

export function needsAuctionCard(item: ItemData) {
  if (item.isNC || item.status !== 'active' || !item.price.value) return false;
  const isInflated = item.price.inflated;
  const price = item.price.value;

  if (price >= 120_000_000) return false;

  return isInflated ? price > 2_000_000 : price > 5_000_000;
}

export function needsTradeCard(item: ItemData) {
  return !item.isNC && item.status === 'active' && !needsAuctionCard(item);
}

export function needsWearableData(item: ItemData) {
  return item.isWearable;
}

export function needsOutfitSection(item: ItemData) {
  return !item.isWearable && isPetDayCapsule(item.name) && item.useTypes.canOpen !== 'false';
}

export function needsLebronTradeHistory(item: ItemData) {
  return item.isNC && item.status?.toLowerCase() !== 'no trade';
}
