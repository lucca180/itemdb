import { RETIRED_LABELS } from '@utils/list/officialTaxonomy';
import type { OfficialCategoryConfig } from './types';

/** Lists of the Dailies category plus the Quests and Places that are also dailies. */

export const dailies = {
  slug: 'dailies',
  name: 'Neopets Dailies',
  tags: ['dailies'],
  listCategory: 'Dailies',
  // The past pools of the Quest Log are in the history of its own page.
  exclude: ['Quest Log', 'Retired Pools'],
  color: '#D663A6',
  image: 'https://images.neopets.com/images/frontpage/y7_day.gif',
  seoTitle: 'Neopets Dailies & Freebies: All Prize Lists | itemdb',
  description:
    "Prize lists for the Neopets dailies: Tombola, Giant Omelette, Coltzan's Shrine, the Wheels, the Snowager, Monthly Freebies and more.",
  intro: [
    'Not sure a daily is worth the click? Open its list to see everything it can give and how much each prize is worth.',
  ],
  layout: {
    type: 'groups',
    featured: { popular: 3 },
    groups: [
      { id: 'dailies', title: 'Dailies', match: { listCategory: 'Dailies' } },
      { id: 'quests', title: 'Quests', match: { listCategory: 'Quests' } },
      { id: 'places', title: 'Places', match: { listCategory: 'Places' } },
    ],
  },
  archive: { tags: RETIRED_LABELS },
} satisfies OfficialCategoryConfig;
