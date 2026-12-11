import { describe, expect, test } from 'vitest';
import { doSearch, searchItemIds } from '@pages/api/v1/search';
import { asSearchFilters, consistentPageCases } from './search-test-utils';

describe('searchItemIds', () => {
  test.concurrent.each(consistentPageCases)(
    '$description returns the same ids as doSearch, in the same order',
    async ({ query }) => {
      const filters = asSearchFilters(query);

      const [ids, full] = await Promise.all([
        searchItemIds(query.s, filters),
        doSearch(query.s, filters, false),
      ]);

      expect(ids).toEqual(full.content.map((item) => item.internal_id));
    },
    30_000
  );
});
