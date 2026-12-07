'use server';

import { loadPetStyleTradeSamples } from '@app/server/petStyles';
import type { PetStyleTradeSamples } from '@utils/petStyles/display';

/** Lebron trade reports for a style token, loaded when its trades panel opens. */
export async function loadPetStyleTrades(
  internalId: number,
  itemName: string
): Promise<PetStyleTradeSamples> {
  return loadPetStyleTradeSamples(internalId, itemName);
}
