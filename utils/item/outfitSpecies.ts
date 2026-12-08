/** Most species a wearable may fit and still count as species-exclusive clothes. */
export const OUTFIT_MAX_SPECIES = 3;

/**
 * Species whose `/hub/outfits/[species]` page lists this wearable. Mirrors `getSpeciesOutfits`:
 * not a paint brush, fits at most {@link OUTFIT_MAX_SPECIES} species, and the species name is a
 * word of the item name.
 */
export function getOutfitSpeciesForWearable(
  item: { name: string; type: string | null; internal_id: number },
  speciesNames: readonly string[]
): string[] {
  if (item.type === 'pb' || item.internal_id <= 0) return [];

  const species = [...new Set(speciesNames.map((name) => name.toLowerCase()).filter(Boolean))];
  if (species.length === 0 || species.length > OUTFIT_MAX_SPECIES) return [];

  return species.filter((name) => new RegExp(`\\b${escapeRegExp(name)}\\b`, 'i').test(item.name));
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
