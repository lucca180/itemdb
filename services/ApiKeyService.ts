/**
 * Business logic for user API keys (listing, creation, soft deletion, and limit increase requests).
 */
import 'server-only';

import { randomUUID } from 'crypto';
import prisma from '@utils/prisma';
import { submitMailFeedback } from '@services/feedback/feedbackNotify';
import type { APIKeyData, User } from '@types';

export const MAX_API_KEYS = 3;
export const MIN_ACCOUNT_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const INACTIVE_KEY_RETENTION_MS = 24 * 60 * 60 * 1000;

export type ApiKeyErrorCode =
  'unauthorized' | 'account-too-new' | 'missing-fields' | 'limit-reached' | 'not-found';

export class ApiKeyError extends Error {
  code: ApiKeyErrorCode;
  status: number;

  constructor(code: ApiKeyErrorCode, message: string, status: number) {
    super(message);
    this.name = 'ApiKeyError';
    this.code = code;
    this.status = status;
  }
}

export const canCreateApiKeys = (createdAt: string | Date) => {
  return Date.now() - new Date(createdAt).getTime() >= MIN_ACCOUNT_AGE_MS;
};

const getVisibleKeysWhere = (userId: string) => ({
  user_id: userId,
  OR: [
    {
      active: true,
    },
    {
      updatedAt: {
        gte: new Date(Date.now() - INACTIVE_KEY_RETENTION_MS),
      },
    },
  ],
});

export const getAPIKeys = async (userId: string): Promise<APIKeyData[]> => {
  const apiKeys = await prisma.apiKeys.findMany({
    where: getVisibleKeysWhere(userId),
    omit: {
      api_key: true,
      lastUsedAt: true,
      lastIp: true,
      lastPath: true,
      requestCount: true,
      dataPoints24h: true,
    },
  });

  return apiKeys.map((key) => ({
    ...key,
    createdAt: key.createdAt.toJSON(),
    updatedAt: key.updatedAt.toJSON(),
  }));
};

export type CreatedAPIKeyData = APIKeyData & {
  api_key: string;
};

export async function createUserApiKey(params: {
  user: User | null;
  name: unknown;
  description: unknown;
}): Promise<CreatedAPIKeyData> {
  const { user, name, description } = params;

  if (!user || user.banned) {
    throw new ApiKeyError('unauthorized', 'Unauthorized', 401);
  }

  if (!canCreateApiKeys(user.createdAt)) {
    throw new ApiKeyError(
      'account-too-new',
      'Your account must be at least 7 days old to create API keys',
      403
    );
  }

  const normalizedName = typeof name === 'string' ? name.trim() : '';
  const normalizedDescription = typeof description === 'string' ? description.trim() : '';

  if (!normalizedName || !normalizedDescription) {
    throw new ApiKeyError(
      'missing-fields',
      'Please fill in both the name and description fields to create an API key.',
      400
    );
  }

  const userApiKeys = await prisma.apiKeys.count({
    where: getVisibleKeysWhere(user.id),
  });

  if (userApiKeys >= MAX_API_KEYS) {
    throw new ApiKeyError('limit-reached', 'API key limit reached', 400);
  }

  const apiKeyValue = randomUUID().replace(/-/g, '');

  const key = await prisma.apiKeys.create({
    data: {
      api_key: apiKeyValue,
      user_id: user.id,
      name: normalizedName,
      description: normalizedDescription,
      limit: 1000,
    },
  });

  return {
    key_id: key.key_id,
    api_key: key.api_key,
    name: key.name,
    description: key.description,
    active: key.active,
    limit: key.limit,
    createdAt: key.createdAt.toJSON(),
    updatedAt: key.updatedAt.toJSON(),
  };
}

export async function deleteUserApiKey(params: { user: User | null; key_id: unknown }) {
  const { user, key_id } = params;

  if (!user || user.banned) {
    throw new ApiKeyError('unauthorized', 'Unauthorized', 401);
  }

  const parsedKeyId = Number(key_id);
  if (!Number.isInteger(parsedKeyId) || parsedKeyId <= 0) {
    throw new ApiKeyError('not-found', 'API key not found', 404);
  }

  await prisma.apiKeys.updateMany({
    where: {
      key_id: parsedKeyId,
      user_id: user.id,
    },
    data: {
      active: false,
    },
  });
}

export async function requestUserApiKeyLimitIncrease(params: {
  user: User | null;
  key_id: unknown;
  newLimit: unknown;
  justification: unknown;
  ip?: string | null;
}) {
  const { user, key_id, newLimit, justification, ip } = params;

  if (!user || user.banned) {
    throw new ApiKeyError('unauthorized', 'Unauthorized', 401);
  }

  const parsedKeyId = Number(key_id);
  const parsedNewLimit = Number(newLimit);
  const normalizedJustification = typeof justification === 'string' ? justification.trim() : '';

  if (
    !Number.isInteger(parsedKeyId) ||
    parsedKeyId <= 0 ||
    !Number.isFinite(parsedNewLimit) ||
    parsedNewLimit <= 0 ||
    !normalizedJustification
  ) {
    throw new ApiKeyError('missing-fields', 'Missing fields', 400);
  }

  const apiKey = await prisma.apiKeys.findUnique({
    where: {
      key_id: parsedKeyId,
    },
    select: {
      key_id: true,
      user_id: true,
    },
  });

  if (!apiKey || apiKey.user_id !== user.id) {
    throw new ApiKeyError('not-found', 'API key not found', 404);
  }

  const feedbackData = {
    content: {
      subject: `API Limit Increase Request`,
      message:
        normalizedJustification +
        `\n\nRequested new limit: ${parsedNewLimit}\nAPI Key ID: ${parsedKeyId}`,
    },
    ip: ip || '',
    pageRef: `/tools/api`,
  };

  await submitMailFeedback(
    feedbackData,
    parsedKeyId.toString(),
    user.email,
    0,
    'api-limit-increase'
  );
}
