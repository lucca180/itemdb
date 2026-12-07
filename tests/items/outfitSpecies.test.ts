import { describe, expect, it } from 'vitest';
import { getOutfitSpeciesForWearable } from '@utils/item/outfitSpecies';

const item = (name: string, type = 'nc', internal_id = 10) => ({ name, type, internal_id });

describe('getOutfitSpeciesForWearable', () => {
  it('returns the species named in the item', () => {
    expect(getOutfitSpeciesForWearable(item('Aisha Lovely Dress'), ['aisha'])).toEqual(['aisha']);
  });

  it('ignores fitting species that are not in the name', () => {
    expect(getOutfitSpeciesForWearable(item('Aisha Lovely Dress'), ['aisha', 'usul'])).toEqual([
      'aisha',
    ]);
  });

  it('matches whole words, case-insensitively, and dedupes', () => {
    expect(
      getOutfitSpeciesForWearable(item('Lovely JubJub Hat'), ['JubJub', 'jubjub', 'uni'])
    ).toEqual(['jubjub']);
    expect(getOutfitSpeciesForWearable(item('Unicorn Hat'), ['uni'])).toEqual([]);
  });

  it('skips wearables that fit more than three species', () => {
    expect(
      getOutfitSpeciesForWearable(item('Aisha Lovely Dress'), ['aisha', 'usul', 'kau', 'ixi'])
    ).toEqual([]);
  });

  it('skips paint brushes and placeholder items', () => {
    expect(getOutfitSpeciesForWearable(item('Aisha Lovely Dress', 'pb'), ['aisha'])).toEqual([]);
    expect(getOutfitSpeciesForWearable(item('Aisha Lovely Dress', 'nc', -1), ['aisha'])).toEqual(
      []
    );
  });
});
