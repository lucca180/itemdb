import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { User } from '@types';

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
vi.mock('@utils/prisma', () => ({ default: prismaMock }));
vi.mock('@services/feedback/feedbackNotify', () => ({
  submitMailFeedback: submitMailFeedbackMock,
}));

import {
  ApiKeyError,
  MAX_API_KEYS,
  MIN_ACCOUNT_AGE_MS,
  canCreateApiKeys,
  createUserApiKey,
  deleteUserApiKey,
  getAPIKeys,
  requestUserApiKeyLimitIncrease,
} from '@services/ApiKeyService';

const makeUser = (overrides: Partial<User> = {}): User =>
  ({
    id: 'user-1',
    email: 'user@example.com',
    banned: false,
    createdAt: new Date(Date.now() - MIN_ACCOUNT_AGE_MS - 60_000).toISOString(),
    ...overrides,
  }) as User;

describe('ApiKeyService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('canCreateApiKeys enforces the 7-day account age minimum', () => {
    const oldAccount = new Date(Date.now() - MIN_ACCOUNT_AGE_MS - 1000);
    const newAccount = new Date(Date.now() - MIN_ACCOUNT_AGE_MS + 60_000);

    expect(canCreateApiKeys(oldAccount)).toBe(true);
    expect(canCreateApiKeys(newAccount)).toBe(false);
  });

  test('getAPIKeys returns serialized keys', async () => {
    const now = new Date('2026-06-01T12:00:00.000Z');
    prismaMock.apiKeys.findMany.mockResolvedValue([
      {
        key_id: 1,
        name: 'My App',
        description: 'Public tool',
        active: true,
        limit: 1000,
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const keys = await getAPIKeys('user-1');

    expect(keys).toEqual([
      {
        key_id: 1,
        name: 'My App',
        description: 'Public tool',
        active: true,
        limit: 1000,
        createdAt: now.toJSON(),
        updatedAt: now.toJSON(),
      },
    ]);
  });

  test('createUserApiKey rejects unauthorized, banned, young accounts, missing fields, and reached limits', async () => {
    await expect(
      createUserApiKey({ user: null, name: 'Test', description: 'Desc' })
    ).rejects.toMatchObject({ code: 'unauthorized', status: 401 });

    await expect(
      createUserApiKey({
        user: makeUser({ banned: true }),
        name: 'Test',
        description: 'Desc',
      })
    ).rejects.toMatchObject({ code: 'unauthorized', status: 401 });

    await expect(
      createUserApiKey({
        user: makeUser({ createdAt: new Date().toISOString() }),
        name: 'Test',
        description: 'Desc',
      })
    ).rejects.toMatchObject({ code: 'account-too-new', status: 403 });

    await expect(
      createUserApiKey({
        user: makeUser(),
        name: '   ',
        description: 'Desc',
      })
    ).rejects.toMatchObject({ code: 'missing-fields', status: 400 });

    prismaMock.apiKeys.count.mockResolvedValue(MAX_API_KEYS);
    await expect(
      createUserApiKey({
        user: makeUser(),
        name: 'Test',
        description: 'Desc',
      })
    ).rejects.toMatchObject({ code: 'limit-reached', status: 400 });
  });

  test('createUserApiKey creates and returns the one-time api_key', async () => {
    const now = new Date('2026-06-01T12:00:00.000Z');
    prismaMock.apiKeys.count.mockResolvedValue(1);
    prismaMock.apiKeys.create.mockImplementation(({ data }) =>
      Promise.resolve({
        key_id: 42,
        ...data,
        active: true,
        createdAt: now,
        updatedAt: now,
      })
    );

    const created = await createUserApiKey({
      user: makeUser(),
      name: '  Public Tool  ',
      description: '  Community tracker  ',
    });

    expect(created.key_id).toBe(42);
    expect(created.api_key).toMatch(/^[0-9a-f]{32}$/i);
    expect(created.name).toBe('Public Tool');
    expect(created.description).toBe('Community tracker');
    expect(created.limit).toBe(1000);
    expect(created.createdAt).toBe(now.toJSON());
  });

  test('deleteUserApiKey soft-deactivates only keys owned by the user', async () => {
    prismaMock.apiKeys.updateMany.mockResolvedValue({ count: 1 });

    await deleteUserApiKey({ user: makeUser(), key_id: 7 });

    expect(prismaMock.apiKeys.updateMany).toHaveBeenCalledWith({
      where: { key_id: 7, user_id: 'user-1' },
      data: { active: false },
    });

    await expect(deleteUserApiKey({ user: makeUser(), key_id: -1 })).rejects.toBeInstanceOf(
      ApiKeyError
    );
  });

  test('requestUserApiKeyLimitIncrease verifies ownership and sends mail feedback', async () => {
    prismaMock.apiKeys.findUnique.mockResolvedValue({ key_id: 7, user_id: 'other-user' });
    await expect(
      requestUserApiKeyLimitIncrease({
        user: makeUser(),
        key_id: 7,
        newLimit: 5000,
        justification: 'Public website',
        ip: '1.2.3.4',
      })
    ).rejects.toMatchObject({ code: 'not-found', status: 404 });

    prismaMock.apiKeys.findUnique.mockResolvedValue({ key_id: 7, user_id: 'user-1' });
    await requestUserApiKeyLimitIncrease({
      user: makeUser(),
      key_id: 7,
      newLimit: 5000,
      justification: 'Public website',
      ip: '1.2.3.4',
    });

    expect(submitMailFeedbackMock).toHaveBeenCalledWith(
      {
        content: {
          subject: 'API Limit Increase Request',
          message: 'Public website\n\nRequested new limit: 5000\nAPI Key ID: 7',
        },
        ip: '1.2.3.4',
        pageRef: '/tools/api',
      },
      '7',
      'user@example.com',
      0,
      'api-limit-increase'
    );
  });
});
