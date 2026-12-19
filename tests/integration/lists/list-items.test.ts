import { describe, expect, test } from 'vitest';
import { ListService } from '@services/ListService';
import type { UserList } from '@types';

/**
 * Real rows on purpose: hidden items are filtered by the raw search SQL, which the mocked
 * tests/lists/lists.test.ts can't cover. The list is passed in because `getList` may backfill
 * its slug or item count, and a test must never write to the database.
 */
const owner = { id: 'Ty0G4IOIm4dr3IYJpMx8bIFMs433', username: 'lucca' };
const list = { internal_id: 7470, dynamicType: null, owner } as unknown as UserList;

const hiddenItem = 5099;
const listCount = 6;

describe('List items from the database', () => {
  test('Guest does not get hidden items', async () => {
    const items = await ListService.init().getListItems({ list });

    expect(items?.length).toBe(listCount);
    expect(items?.find((i) => i.internal_id === hiddenItem)).toBeUndefined();
  });

  test('Respects limit', async () => {
    const items = await ListService.init().getListItems({ list, limit: 4 });

    expect(items?.length).toBe(4);
  });

  test('Owner gets hidden items', async () => {
    const items = await ListService.initUser(owner as any).getListItems({ list });

    expect(items?.length).toBe(listCount + 1);
    expect(items?.find((i) => i.internal_id === hiddenItem)).toBeDefined();
  });
});
