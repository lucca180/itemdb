import type { OfficialCategoryConfig } from './types';

export const festivalOfNeggs = {
  slug: 'festival-of-neggs',
  name: 'Festival of Neggs',
  tags: ['festival of neggs'],
  listCategory: 'Events',
  color: '#8FAA37',
  image: 'https://images.neopets.com/neopies/2010/finalists/byd32vcnx73a/03.jpg',
  description:
    'Discover the complete prize list from current and past Festival of Neggs Neopets events!',

  kicker: 'Yearly event',
  tagline: 'Prizes from every Festival of Neggs, newest edition first.',
  intro: [
    'The latest edition stays on top even after it ends, so you can still check what it gave out.',
    'Older editions are kept below, one row per year.',
  ],

  layout: {
    type: 'editions',
    // The NC events of each year come after the festival's own lists.
    editionOrder: ['festival-of-neggs-', 'festival-de-neggs-', 'premium-festival-of-neggs-'],
    // Same as the 2026 list dates; keep in sync if the event is extended.
    editionDates: { 2026: { start: '2026-03-30', end: '2026-04-15' } },
  },

  // FAQ + articles right after the latest edition.
  sections: ['featured', ['faq', 'related'], 'intro', 'main'],

  faq: [
    {
      q: 'Where are the prizes from older festivals?',
      a: 'Every past edition has its own list under "Past editions".',
    },
    {
      q: 'Can I help keep these lists updated?',
      a: 'Yes! Suggest missing items on any official list.',
    },
  ],
} satisfies OfficialCategoryConfig;

export const neopetsAnniversary = {
  slug: 'neopets-anniversary',
  name: 'Birthday Celebration',
  tags: ['birthday celebrations'],
  listCategory: 'Events',
  lists: { slugs: ['birthday-map'] },
  // Wheel of Celebration list color.
  color: '#8ED1FC',
  image: 'https://images.neopets.com/homepage/marquee/icons/woc_event_icon.png',
  // Update the birthday number every year.
  seoTitle: 'Neopets 27th Birthday Prizes & Past Celebrations | itemdb',
  // Mention the current year's activities (2026: Celebration Pass and Monoceraptor raid).
  description:
    'Every prize from the Neopets Birthday Celebration in one place: the Wheel of Celebration, the new Celebration Pass, the Monoceraptor raid and the treasure map.',

  kicker: 'Yearly event',
  tagline: 'Wheel spins, treasure hunts and more from every Neopets Birthday.',
  intro: [
    'Looking for a birthday prize? Start with the latest celebration, then check past years to see when an item was last available.',
  ],

  layout: {
    type: 'editions',
    editionOrder: [
      'wheel-of-celebration-',
      'free-celebration-pass',
      'paid-celebration-pass',
      'monoceraptor-raid',
      'birthday-map',
      'birthday-treasure-hunt-',
    ],
    // Wheel of Celebration opened Nov 10 (support.neopets.com); the Celebration Pass end isn't
    // announced. Only applies once a 2026 list exists.
    editionDates: { 2026: { start: '2026-11-10' } },
    // Move to the new year when the birthday comes around again.
    editionYears: { 'birthday-map': [2025, 2026], 'birthday-treasure-hunt-prizes': [2025, 2026] },
  },

  faq: [
    {
      q: 'When is the Neopets Birthday Celebration?',
      a: 'Neopets launched on November 15, 1999, so its birthday is celebrated in mid-November, with events running for a couple of weeks.',
    },
    {
      q: 'What is the Wheel of Celebration?',
      a: 'A limited-time wheel that runs during the birthday celebration. Each year it ran has its own prize list on this page.',
    },
    {
      q: 'Where can I find the birthday map pieces?',
      a: 'The Birthday Map list has every piece of the birthday treasure map. Prizes for completing it are in the Birthday Treasure Hunt Prizes list.',
    },
  ],
} satisfies OfficialCategoryConfig;

export const altadorCup = {
  slug: 'altador-cup',
  name: 'Altador Cup',
  tags: ['altador cup'],
  listCategory: 'Events',
  color: '#FFCC00',
  image: 'https://images.neopets.com/nt/nt_images/548_altadorcup_referee.gif',
  description:
    'Explore the Altador Cup lists and uncover the latest prizes from Neopets Altador Cup Event!',

  kicker: 'Yearly event',
  tagline: 'Every Altador Cup prize list, edition by edition.',
  intro: [
    'The latest edition and its side lists are on top. Lists that apply to every edition have their own row.',
  ],

  layout: {
    type: 'editions',
    evergreen: { slugs: ['altador-cup-sign-up-prizes'], title: 'Every edition' },
    editionOrder: ['altador-cup-', 'premium-altador-cup-', 'ac-staff-tournament-'],
  },

  faq: [
    {
      q: 'Where are the prizes from older Altador Cups?',
      a: 'Every past edition has its own row under "Past editions", including the staff tournament.',
    },
  ],
} satisfies OfficialCategoryConfig;

// Was `/lists/official/advent-calendar` (permanent redirect in next.config.ts).
export const winterStarlightCelebration = {
  slug: 'winter-starlight-celebration',
  name: 'Winter Starlight Celebration',
  tags: ['advent calendar', 'Winter Starlight Celebration'],
  listCategory: 'Events',
  // Stocking Stufftacular lists have their own label, not the celebration's, so they are picked by slug.
  lists: {
    slugPrefix: 'stocking-stufftacular-',
    slugs: [
      'snowager',
      'tdmbgpop',
      'tdmbgpop-random-prizes',
      'snow-faerie-quest',
      'snow-faerie-prizes',
      'snow-faerie-random-prizes',
    ],
  },
  // Blue from the image's stamp frame.
  color: '#1F54BA',
  image: 'https://images.neopets.com/neopies/y25/images/nominees/AdventPrize_buorta61mo/03.png',
  // Update the year (and the new activities) every edition.
  seoTitle:
    'Winter Starlight Celebration 2026 Prizes: Advent Calendar, Prize Pass & Gift Drive | itemdb',
  description:
    'Every prize from the Neopets Winter Starlight Celebration 2026: Advent Calendar, WSC Prize Pass, Gift Drive, Stocking Stufftacular and winter activities like the Snowager, TDMBGPOP and Snow Faerie quests.',

  layout: {
    type: 'editions',
    evergreen: {
      slugs: [
        'snowager',
        'tdmbgpop',
        'tdmbgpop-random-prizes',
        'snow-faerie-quest',
        'snow-faerie-prizes',
        'snow-faerie-random-prizes',
      ],
      title: 'Activities',
    },
    // `advent-calendar-` also matches the bonus lists; the name tie-break puts them after the main one.
    editionOrder: ['advent-calendar-', 'premium-advent-calendar-', 'stocking-stufftacular-'],
    editionDates: {
      2025: { start: '2025-12-01', end: '2025-12-31' },
      // Gift Drive and Prize Pass run until Jan 3 (support.neopets.com); the Advent Calendar ends Dec 31.
      2026: { start: '2026-12-01', end: '2027-01-03' },
    },
    // One bonus list covers both years; the slug has no standalone year.
    editionYears: { 'advent-calendar-bonus-20212022': [2021, 2022] },
  },

  kicker: 'Yearly event',
  tagline: 'A month of prizes, stockings and a very sleepy Snowager.',
  intro: [
    "Reina hosts the celebration every December, and she's been handing out prizes for a long time. Here's everything: each Advent Calendar door, her bonus prizes, the Stocking Stufftacular and the winter activities that get a boost during the month.",
  ],

  // FAQ + articles between the Activities row and the past editions.
  sections: ['featured', 'intro', 'evergreen', ['faq', 'related'], 'past'],

  // 2026 facts from support.neopets.com (Winter Starlight Celebration 2026 section). Review every year.
  faq: [
    {
      q: 'When does the Winter Starlight Celebration 2026 start and end?',
      a: 'The [Winter Starlight Celebration](https://www.neopets.com/winter/wintercelebration.phtml) runs from December 1 to 31, 2026, with its hub in Terror Mountain. The Gift Drive and the WSC Prize Pass stay open until 11:59 PM NST on January 3, 2027.',
    },
    {
      q: 'What prizes does the Neopets Advent Calendar 2026 give?',
      a: "One daily prize every day from December 1 to 31, like Neopoints, plushies and toys. Premium members also get a bonus gift every day. Both are in the [Advent Calendar 2026](/lists/official/advent-calendar-2026) list, and Reina's bonus prizes are in the [Advent Calendar Bonus 2026](/lists/official/advent-calendar-bonus-2026) list.",
    },
    {
      q: 'What happens if I miss a day of the Advent Calendar?',
      a: "That day's prize is gone for good, Premium included. The only way to avoid missing prizes is the [Advent Calendar Auto-Gifter](https://classic.support.neopets.com/hc/en-us/sections/41339983595533-Advent-Calendar-Auto-Gifter) from the NC Mall, which collects them for you.",
    },
    {
      q: 'What is the WSC Prize Pass? What are the Holly Jolly Track and Deck the Mountain Prize Pass?',
      a: 'New in 2026: on the [WSC Prize Pass](https://www.neopets.com/winter/wintercelebration.phtml#prizepass), earn Prize Pass Points to unlock reward tiers. The Holly Jolly Track is free and gives NP items. The Deck the Mountain Prize Pass is bought with Neocash, is not included with Premium, and adds more rewards, both NP and NC items. Buying it late still unlocks the rewards of every tier you already reached. Every reward is in the [Winter Starlight Celebration 2026 Prize Pass](/lists/official/winter-starlight-celebration-2026-prize-pass) list.',
    },
    {
      q: 'How do I earn WSC Prize Pass Points fast?',
      a: 'Points per activity: [Snow Faerie Quest](/lists/official/snow-faerie-quest) 30 (up to 10 a day); [TDMBGPOP](/lists/official/tdmbgpop), [Advent Calendar](/lists/official/advent-calendar-2026) and [Snowager](/lists/official/snowager) 10 each (once a day); each stocking hung at the [Stocking Stufftacular](/lists/official/stocking-stufftacular-2026) 20 (up to 5,000); each [Gift Drive](/lists/official/winter-starlight-gift-drive) donation 20 (no limit); each Terror Mountain Scratch Card 15 (no limit). Faerie Fragments also counts: 6 per power-up used (5 a day) and 500 once for completing 30 Match-3 levels.',
    },
    {
      q: 'What is the Gift Drive?',
      a: 'Complete up to 15 Daily Activities (they reset at midnight NST) to earn Donation Items, then donate them for Gift Points toward Personal Goals and Community Goals, each with its own prizes: see the [Winter Starlight Gift Drive](/lists/official/winter-starlight-gift-drive) list. Donate on the Gift Drive page: donating from your inventory sends the item to the Money Tree instead. No purchase is needed.',
    },
    {
      q: 'What is the Stocking Stufftacular and when are prizes given?',
      a: 'An NC Mall event: buy Stocking Packs (1, 5, 10, 25 or a double pack of 25) and hang your stockings by 11:59 PM NST on December 6 to get exclusive NC prizes daily from December 7 to 31: see the [Stocking Stufftacular 2026](/lists/official/stocking-stufftacular-2026) list. A hung stocking cannot be moved, and side accounts can take part too.',
    },
    {
      q: 'What does the Snowager Charmer do?',
      a: 'The [Snowager Charmer](https://classic.support.neopets.com/hc/en-us/sections/41339953941645-Snowager-Charmer) is an NC Mall item that gives two prizes on your next successful [Snowager](/lists/official/snowager) visit, or three for Premium members during the Winter Starlight Celebration. The extra prize is another roll at the Snowager Avatar with the same odds, not a boost to them. Main accounts only.',
    },
    {
      q: 'What other events happen during the Winter Starlight Celebration?',
      a: 'The Advent Calendar, Stocking Stufftacular, Gift of NC, Holiday Dream Neopet Giveaway, Gift Drive and WSC Prize Pass, plus the [Snowager](/lists/official/snowager), [Snow Faerie Quests](/lists/official/snow-faerie-quest) and [TDMBGPOP](/lists/official/tdmbgpop).',
    },
  ],
} satisfies OfficialCategoryConfig;
