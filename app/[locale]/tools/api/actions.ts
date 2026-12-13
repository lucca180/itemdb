'use server';

import { refresh } from 'next/cache';
import { getServerCurrentUser } from '@utils/auth/getServerCurrentUser';
import { ApiKeyError, createUserApiKey, deleteUserApiKey } from '@services/ApiKeyService';

export type CreateApiKeyResult =
  | { success: true; keyId: number; apiKey: string }
  | { success: false; error: string; status: number };

export async function createApiKey(input: {
  name: string;
  description: string;
}): Promise<CreateApiKeyResult> {
  try {
    const { user } = await getServerCurrentUser();
    const key = await createUserApiKey({
      user,
      name: input.name,
      description: input.description,
    });

    refresh();

    return {
      success: true,
      keyId: key.key_id,
      apiKey: key.api_key,
    };
  } catch (error) {
    if (error instanceof ApiKeyError) {
      return { success: false, error: error.message, status: error.status };
    }

    console.error(error);
    return {
      success: false,
      error: 'An error occurred while creating the API key.',
      status: 500,
    };
  }
}

export type DeleteApiKeyResult = { success: true } | { success: false; error: string };

export async function deleteApiKey(keyId: number): Promise<DeleteApiKeyResult> {
  try {
    const { user } = await getServerCurrentUser();
    await deleteUserApiKey({ user, key_id: keyId });

    refresh();

    return { success: true };
  } catch (error) {
    if (error instanceof ApiKeyError) {
      return { success: false, error: error.message };
    }

    console.error(error);
    return { success: false, error: 'An error occurred while deleting the API key.' };
  }
}
