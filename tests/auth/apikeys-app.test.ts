import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { User } from '@types';

const redirectMock = vi.hoisted(() =>
  vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  })
);
const notFoundMock = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  })
);
const refreshMock = vi.hoisted(() => vi.fn());
const headersMock = vi.hoisted(() => vi.fn());
const getServerCurrentUserMock = vi.hoisted(() => vi.fn());
const getFormatterMock = vi.hoisted(() => vi.fn());

const prismaMock = vi.hoisted(() => ({
  apiKeys: {
    findMany: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
    updateMany: vi.fn(),
    findUnique: vi.fn(),
  },
}));
const submitMailFeedbackMock = vi.hoisted(() => vi.fn());

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  redirect: redirectMock,
  notFound: notFoundMock,
}));
vi.mock('next/cache', () => ({
  refresh: refreshMock,
}));
vi.mock('next/headers', () => ({
  headers: headersMock,
}));
vi.mock('next-intl/server', () => ({
  getFormatter: getFormatterMock,
}));
vi.mock('@utils/auth/getServerCurrentUser', () => ({
  getServerCurrentUser: getServerCurrentUserMock,
}));
vi.mock('@utils/prisma', () => ({ default: prismaMock }));
vi.mock('@services/feedback/feedbackNotify', () => ({
  submitMailFeedback: submitMailFeedbackMock,
}));

import { buildApiKeysPageProps } from '@app/[locale]/tools/api/buildApiKeysPageProps';
import { createApiKey, deleteApiKey } from '@app/[locale]/tools/api/actions';
import { requestApiLimitIncrease } from '@app/server/apiKeys/actions';
import { MIN_ACCOUNT_AGE_MS } from '@services/ApiKeyService';

const makeUser = (overrides: Partial<User> = {}): User =>
  ({
    id: 'user-1',
    email: 'user@example.com',
    banned: false,
    createdAt: new Date(Date.now() - MIN_ACCOUNT_AGE_MS - 60_000).toISOString(),
    ...overrides,
  }) as User;

describe('/tools/api App Router server props and actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getFormatterMock.mockResolvedValue({
      dateTime: (date: Date) => `fmt:${date.toISOString().slice(0, 10)}`,
    });
    headersMock.mockResolvedValue(new Headers({ 'cf-connecting-ip': '203.0.113.10' }));
  });

  test('buildApiKeysPageProps redirects unauthenticated users with localized return URL', async () => {
    getServerCurrentUserMock.mockResolvedValue({ user: null, refreshedSessionCookie: null });

    await expect(buildApiKeysPageProps('en')).rejects.toThrow(
      'NEXT_REDIRECT:/login?redirect=%2Ftools%2Fapi'
    );
    await expect(buildApiKeysPageProps('pt')).rejects.toThrow(
      'NEXT_REDIRECT:/pt/login?redirect=%2Fpt%2Ftools%2Fapi'
    );
  });

  test('buildApiKeysPageProps triggers notFound for banned users', async () => {
    getServerCurrentUserMock.mockResolvedValue({
      user: makeUser({ banned: true }),
      refreshedSessionCookie: null,
    });

    await expect(buildApiKeysPageProps('en')).rejects.toThrow('NEXT_NOT_FOUND');
  });

  test('buildApiKeysPageProps loads keys and formats createdAt on the server', async () => {
    const createdAt = new Date('2026-06-15T10:00:00.000Z');
    getServerCurrentUserMock.mockResolvedValue({
      user: makeUser(),
      refreshedSessionCookie: null,
    });
    prismaMock.apiKeys.findMany.mockResolvedValue([
      {
        key_id: 1,
        name: 'Active Key',
        description: 'Live app',
        active: true,
        limit: 1000,
        createdAt,
        updatedAt: createdAt,
      },
      {
        key_id: 2,
        name: 'Old Key',
        description: 'Deleted recently',
        active: false,
        limit: 1000,
        createdAt,
        updatedAt: createdAt,
      },
    ]);

    const props = await buildApiKeysPageProps('pt');

    expect(props.canCreateKeys).toBe(true);
    expect(props.activeKeysCount).toBe(1);
    expect(props.apiKeys).toHaveLength(2);
    expect(props.apiKeys[0].createdAtFormatted).toBe('fmt:2026-06-15');
  });

  test('createApiKey creates a key, calls refresh(), and returns the one-time secret', async () => {
    const now = new Date('2026-06-15T10:00:00.000Z');
    getServerCurrentUserMock.mockResolvedValue({ user: makeUser(), refreshedSessionCookie: null });
    prismaMock.apiKeys.count.mockResolvedValue(0);
    prismaMock.apiKeys.create.mockImplementation(({ data }) =>
      Promise.resolve({
        key_id: 10,
        ...data,
        active: true,
        createdAt: now,
        updatedAt: now,
      })
    );

    const res = await createApiKey({ name: 'Site', description: 'Community tool' });

    expect(res).toMatchObject({ success: true, keyId: 10 });
    expect(res.success && res.apiKey).toMatch(/^[0-9a-f]{32}$/i);
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  test('createApiKey returns structured error without refreshing on validation failure', async () => {
    getServerCurrentUserMock.mockResolvedValue({
      user: makeUser({ createdAt: new Date().toISOString() }),
      refreshedSessionCookie: null,
    });

    const res = await createApiKey({ name: 'Site', description: 'Community tool' });

    expect(res).toEqual({
      success: false,
      error: 'Your account must be at least 7 days old to create API keys',
      status: 403,
    });
    expect(refreshMock).not.toHaveBeenCalled();
  });

  test('deleteApiKey soft-deactivates key and calls refresh()', async () => {
    getServerCurrentUserMock.mockResolvedValue({ user: makeUser(), refreshedSessionCookie: null });
    prismaMock.apiKeys.updateMany.mockResolvedValue({ count: 1 });

    const res = await deleteApiKey(10);

    expect(res).toEqual({ success: true });
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  test('requestApiLimitIncrease submits feedback with client IP from headers', async () => {
    getServerCurrentUserMock.mockResolvedValue({ user: makeUser(), refreshedSessionCookie: null });
    prismaMock.apiKeys.findUnique.mockResolvedValue({ key_id: 10, user_id: 'user-1' });

    const res = await requestApiLimitIncrease({
      key_id: 10,
      newLimit: 5000,
      justification: 'Open source community app',
    });

    expect(res).toEqual({ success: true });
    expect(submitMailFeedbackMock).toHaveBeenCalledTimes(1);
    expect(submitMailFeedbackMock.mock.calls[0][0].ip).toBe('203.0.113.10');
  });
});
