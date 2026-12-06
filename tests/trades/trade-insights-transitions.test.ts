import { describe, expect, it } from 'vitest';
import type { InsightsResponse } from '@types';
import {
  getTradeInsightTransitions,
  isBuyable,
  isEventActive,
  isStudioActive,
} from '@app/_components/Item/NCTrade/ncTradeInsightsUtils';

const insights = {
  releases: [
    {
      active: true,
      saleBegin: '2026-11-01T07:00:00.000Z',
      saleEnd: '2026-12-10T07:59:00.000Z',
      discountPrice: 100,
      discountEnd: '2026-12-05T07:59:00.000Z',
    },
    { active: true, saleBegin: '2026-11-01T07:00:00.000Z', saleEnd: null, discountEnd: null },
  ],
  ncEvents: [
    // The item's own window wins over the list's
    {
      name: 'Event',
      slug: 'event',
      seriesStart: '2026-12-01T18:00:00.000Z',
      seriesEnd: '2026-12-08T18:00:00.000Z',
      itemInfo: [{ seriesStart: '2026-12-04T18:00:00.000Z', seriesEnd: null }],
    },
  ],
  petStyleAvailability: [
    { style_id: 1, active: true, availableBegin: null, availableEnd: '2026-12-10T07:59:00.000Z' },
  ],
} as unknown as InsightsResponse;

describe('getTradeInsightTransitions', () => {
  const transitions = getTradeInsightTransitions(insights);

  it('lists every sale end, discount end, event start/end and Studio end, sorted and deduped', () => {
    expect(transitions.map((time) => new Date(time).toISOString())).toEqual([
      '2026-12-04T18:00:00.000Z',
      '2026-12-05T07:59:00.000Z',
      '2026-12-08T18:00:00.000Z',
      '2026-12-10T07:59:00.000Z',
    ]);
  });

  it('starts itemAddition items without their own dates at addedAt', () => {
    const dyeworks = {
      name: 'Dyeworks',
      slug: 'dyeworks',
      seriesType: 'itemAddition',
      seriesStart: null,
      seriesEnd: null,
      itemInfo: [{ seriesStart: null, seriesEnd: null, addedAt: '2026-12-04T19:25:50.056Z' }],
    } as unknown as InsightsResponse['ncEvents'][number];

    expect(isEventActive(dyeworks, Date.parse('2026-12-04T19:00:00.000Z'))).toBe(false);
    expect(isEventActive(dyeworks, Date.parse('2026-12-05T00:00:00.000Z'))).toBe(true);
    expect(
      getTradeInsightTransitions({
        releases: [],
        ncEvents: [dyeworks],
      } as unknown as InsightsResponse)
    ).toEqual([Date.parse('2026-12-04T19:25:50.056Z')]);
  });

  it('covers every flip: the checks agree anywhere between two transitions', () => {
    const [mall] = insights.releases;
    const [event] = insights.ncEvents;
    const [studio] = insights.petStyleAvailability;
    // Same check as `isMallDiscounted` (NCMallCard.tsx, which can't load outside Next)
    const isDiscounted = (now: number) =>
      !!mall.discountPrice && new Date(mall.discountEnd ?? 0).getTime() > now;
    const state = (now: number) =>
      [
        isBuyable(mall, now),
        isDiscounted(now),
        isEventActive(event, now),
        isStudioActive(studio, now),
      ].join();

    const bounds = [
      Date.parse('2026-11-20T00:00:00.000Z'),
      ...transitions,
      Date.parse('2027-01-01'),
    ];
    for (let i = 0; i < bounds.length - 1; i++) {
      const from = bounds[i];
      const to = bounds[i + 1];
      // Checks flip at the transition itself (`> now` / `<= now`), so sample the half-open range
      const at = from === bounds[0] ? from : from + 1;
      expect(state(to - 1), `between ${i} and ${i + 1}`).toBe(state(at));
    }
  });
});
