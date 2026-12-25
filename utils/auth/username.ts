const USERNAME_REGEX = /^[a-zA-Z0-9_]+$/;

/** Compared without underscores and case, so `Neopets_Team` is also caught. */
const RESERVED_USERNAMES = new Set([
  // routes under /lists/<username>
  'official',
  'import',
  // staff roles
  'admin',
  'admins',
  'administrator',
  'mod',
  'mods',
  'moderator',
  'moderators',
  'staff',
  'support',
  'system',
  'root',
  // Neopets and partners
  'neopets',
  'neopetsteam',
  'theneopetsteam',
  'tnt',
  'magnetismotimes',
]);

/** Format shared by itemdb usernames and Neopets usernames. */
export const isValidUsername = (username: unknown): username is string =>
  typeof username === 'string' && USERNAME_REGEX.test(username);

/**
 * Names nobody can pick, to prevent impersonation: the list above and anything with "itemdb".
 * Only checked when a username is first set, so existing accounts keep theirs.
 */
export const isReservedUsername = (username: string): boolean => {
  const normalized = username.toLowerCase().replaceAll('_', '');
  return normalized.includes('itemdb') || RESERVED_USERNAMES.has(normalized);
};
