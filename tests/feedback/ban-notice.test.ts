import { beforeEach, describe, expect, test, vi } from 'vitest';

const getServerCurrentUserMock = vi.hoisted(() => vi.fn());

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('@utils/auth/getServerCurrentUser', () => ({
  getServerCurrentUser: getServerCurrentUserMock,
}));

import { buildFeedbackProtectedPageProps } from '@app/[locale]/feedback/buildFeedbackProtectedPageProps';

const build = async (user: { xp: number; banned: boolean }) => {
  getServerCurrentUserMock.mockResolvedValue({ user: { role: 'USER', ...user } });
  return buildFeedbackProtectedPageProps('en', '/feedback/vote');
};

describe('ban notice on the feedback pages', () => {
  beforeEach(() => vi.clearAllMocks());

  test('tells a low xp ban apart from other bans', async () => {
    expect(await build({ xp: -1051, banned: true })).toMatchObject({
      banReason: 'low-xp',
      showLowXpWarning: false,
    });
    expect(await build({ xp: 0, banned: true })).toMatchObject({ banReason: 'account' });
  });

  test('is not shown to users who can still vote', async () => {
    expect(await build({ xp: -1000, banned: false })).toMatchObject({
      banReason: null,
      showLowXpWarning: true,
    });
    expect(await build({ xp: 50, banned: false })).toMatchObject({
      banReason: null,
      showLowXpWarning: false,
    });
  });
});
