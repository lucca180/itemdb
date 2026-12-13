import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getList: vi.fn(),
  canSeeList: vi.fn(),
  findUnique: vi.fn(),
  findSlugRedirectTarget: vi.fn(),
  permanentRedirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
  notFound: vi.fn(() => {
    throw new Error('notFound');
  }),
}));

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ cacheLife: vi.fn(), cacheTag: vi.fn(), io: vi.fn() }));
vi.mock('next/navigation', () => ({
  notFound: mocks.notFound,
  permanentRedirect: mocks.permanentRedirect,
}));
vi.mock('@utils/auth/getServerCurrentUser', () => ({
  getServerCurrentUser: vi.fn(async () => ({ user: null })),
}));
vi.mock('@services/ListService', () => ({
  ListService: {
    initUser: vi.fn(() => ({ getList: mocks.getList })),
    canSeeList: mocks.canSeeList,
  },
}));
vi.mock('@utils/prisma', () => ({ default: { userList: { findUnique: mocks.findUnique } } }));
vi.mock('@utils/slugRedirect', () => ({ findSlugRedirectTarget: mocks.findSlugRedirectTarget }));
vi.mock('@pages/api/v1/lists/[username]/[list_id]/similar', () => ({ getSimilarLists: vi.fn() }));
vi.mock('@pages/api/v1/lists/match/[...usernames]', () => ({ getListMatchWithViewer: vi.fn() }));
vi.mock('@pages/api/v1/search/stats', () => ({ getSearchStats: vi.fn() }));
vi.mock('@services/ItemService', () => ({ ItemService: {} }));
vi.mock('@utils/goalCounter/stampGoalData', () => ({ toAvatarUrl: vi.fn() }));

import { getListCore } from '@app/[locale]/lists/[username]/[list_id]/loadListPage';

const target = (overrides: Record<string, unknown> = {}) => ({
  internal_id: 3,
  slug: 'stamp-album-new',
  official: true,
  user: { username: 'curator' },
  ...overrides,
});

describe('official list route with renamed slugs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getList.mockResolvedValue(null);
    mocks.findSlugRedirectTarget.mockResolvedValue(null);
    mocks.findUnique.mockResolvedValue(null);
    mocks.canSeeList.mockReturnValue(true);
  });

  test('an old official slug redirects to the current one', async () => {
    mocks.findSlugRedirectTarget.mockResolvedValue(3);
    mocks.findUnique.mockResolvedValue(target());

    await expect(getListCore('en', 'official', 'stamp-album')).rejects.toThrow(
      'redirect:/lists/official/stamp-album-new'
    );
    expect(mocks.findSlugRedirectTarget).toHaveBeenCalledWith('official_list', 'stamp-album');
  });

  test('a list that stopped being official redirects to its owner URL', async () => {
    mocks.findSlugRedirectTarget.mockResolvedValue(3);
    mocks.findUnique.mockResolvedValue(target({ official: false, slug: 'my-stamps' }));

    await expect(getListCore('en', 'official', 'stamp-album-2')).rejects.toThrow(
      'redirect:/lists/curator/my-stamps'
    );
  });

  test('a target the viewer cannot see is a 404', async () => {
    mocks.findSlugRedirectTarget.mockResolvedValue(3);
    mocks.findUnique.mockResolvedValue(target({ official: false }));
    mocks.canSeeList.mockReturnValue(false);

    await expect(getListCore('en', 'official', 'stamp-album-3')).rejects.toThrow('notFound');
  });

  test('a redirect to a deleted list is a 404', async () => {
    mocks.findSlugRedirectTarget.mockResolvedValue(3);

    await expect(getListCore('en', 'official', 'stamp-album-4')).rejects.toThrow('notFound');
  });

  test('user list URLs never look at the redirect table', async () => {
    await expect(getListCore('en', 'curator', 'old-name')).rejects.toThrow('notFound');
    expect(mocks.findSlugRedirectTarget).not.toHaveBeenCalled();
  });
});
