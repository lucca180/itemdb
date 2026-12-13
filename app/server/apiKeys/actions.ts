'use server';

import { headers } from 'next/headers';
import { getClientIp } from '@utils/api/clientIp';
import { getServerCurrentUser } from '@utils/auth/getServerCurrentUser';
import { ApiKeyError, requestUserApiKeyLimitIncrease } from '@services/ApiKeyService';

export type RequestApiLimitIncreaseResult = { success: true } | { success: false; error: string };

export async function requestApiLimitIncrease(input: {
  key_id: number;
  newLimit: number;
  justification: string;
}): Promise<RequestApiLimitIncreaseResult> {
  try {
    const { user } = await getServerCurrentUser();
    const ip = getClientIp(await headers());

    await requestUserApiKeyLimitIncrease({
      user,
      key_id: input.key_id,
      newLimit: input.newLimit,
      justification: input.justification,
      ip,
    });

    return { success: true };
  } catch (error) {
    if (error instanceof ApiKeyError) {
      return { success: false, error: error.message };
    }

    console.error(error);
    return { success: false, error: 'Internal Server Error' };
  }
}
