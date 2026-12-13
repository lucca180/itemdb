import type { Prisma, SlugRedirectKind } from '@prisma/generated/client';
import { itemSlugRedirectTag } from '@utils/appCacheTags';
import prisma from '@utils/prisma';
import { triggerAppRevalidation } from '@utils/triggerAppRevalidation';

type SlugRedirectDb = Pick<Prisma.TransactionClient, 'slugRedirect'>;

type SlugChange = {
  kind: SlugRedirectKind;
  targetId: number;
  /** The slug being left behind, or null when it was outside this kind's URL space. */
  oldSlug: string | null | undefined;
  /** The slug being taken, or null when it is outside this kind's URL space. */
  newSlug: string | null | undefined;
};

/**
 * Keeps old URLs working after a rename. Call it in the same transaction as the update.
 * The slug being taken stops redirecting (the current owner of a slug always wins), and the one
 * left behind now points at the target.
 *
 * @returns whether the new slug was a redirect. For items, pass it to `revalidateItemSlugRedirects`
 * after the transaction, so the cached redirect stops shadowing the item.
 */
export async function recordSlugChange(db: SlugRedirectDb, change: SlugChange): Promise<boolean> {
  const { kind, targetId, oldSlug, newSlug } = change;
  if (oldSlug === newSlug) return false;

  let claimed = false;
  if (newSlug) {
    const { count } = await db.slugRedirect.deleteMany({ where: { kind, oldSlug: newSlug } });
    claimed = count > 0;
  }

  if (oldSlug) {
    await db.slugRedirect.upsert({
      where: { kind_oldSlug: { kind, oldSlug } },
      create: { kind, oldSlug, targetId },
      update: { targetId },
    });
  }

  return claimed;
}

/** Expires the cached item redirects of these old slugs now (item route, `resolveItemSlug`). */
export async function revalidateItemSlugRedirects(slugs: string[]) {
  if (slugs.length === 0) return;

  await triggerAppRevalidation({ tags: slugs.map(itemSlugRedirectTag), immediate: true });
}

/**
 * New items that took the old slug of another item: drops those redirects and expires their
 * cached redirect, so the new item shows up at once. Only slugs an item really holds count
 * (`createMany` may skip rows).
 */
export async function claimItemSlugs(slugs: string[]) {
  if (slugs.length === 0) return;

  const redirects = await prisma.slugRedirect.findMany({
    where: { kind: 'item', oldSlug: { in: slugs } },
    select: { oldSlug: true },
  });
  if (redirects.length === 0) return;

  const taken = await prisma.items.findMany({
    where: { slug: { in: redirects.map((row) => row.oldSlug) } },
    select: { slug: true },
  });
  const claimed = taken.map((item) => item.slug).filter((slug): slug is string => !!slug);
  if (claimed.length === 0) return;

  await prisma.slugRedirect.deleteMany({ where: { kind: 'item', oldSlug: { in: claimed } } });
  await revalidateItemSlugRedirects(claimed);
}

/** Target id of an old slug. Only for slugs that matched nothing: a live slug always wins. */
export async function findSlugRedirectTarget(
  kind: SlugRedirectKind,
  slug: string
): Promise<number | null> {
  const row = await prisma.slugRedirect.findUnique({
    where: { kind_oldSlug: { kind, oldSlug: slug } },
    select: { targetId: true },
  });

  return row?.targetId ?? null;
}
