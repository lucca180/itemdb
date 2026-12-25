import { expect, test } from 'vitest';
import { consumeMagicToken, createMagicToken, MagicTokenError } from '@utils/auth/magicLink';

const EMAIL = 'user@example.com';
const create = () => createMagicToken(EMAIL, 'http://localhost');

test('a link works once', async () => {
  const token = await create();

  await expect(consumeMagicToken(token, EMAIL)).resolves.toBeUndefined();
  await expect(consumeMagicToken(token, EMAIL)).rejects.toThrow(MagicTokenError);
});

test('only one of several concurrent requests can use the link', async () => {
  const token = await create();
  const results = await Promise.allSettled(
    Array.from({ length: 5 }, () => consumeMagicToken(token, EMAIL))
  );

  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
});

test('a wrong email does not use up the link', async () => {
  const token = await create();

  await expect(consumeMagicToken(token, 'other@example.com')).rejects.toThrow(MagicTokenError);
  await expect(consumeMagicToken(token, EMAIL)).resolves.toBeUndefined();
});
