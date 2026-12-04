import prisma from '@utils/prisma';
import { slugify } from '@utils/utils';

/** `base` if it is not taken, else the lowest free `base-2`, `base-3`... */
export const pickFreeSlug = (base: string, taken: ReadonlySet<string>) => {
  if (!taken.has(base)) return base;

  let suffix = 2;
  while (taken.has(`${base}-${suffix}`)) suffix++;

  return `${base}-${suffix}`;
};

type CreateItemSlugOptions = {
  /** The item being renamed: its current slug is free for itself. */
  excludeId?: number;
  /** Slugs already handed out but not in the DB yet (e.g. earlier items of the same batch). */
  reserved?: Iterable<string>;
};

/**
 * First free `Items.slug` for `name`: the slug itself, else the lowest free `-2`, `-3`...
 * Names that already end in a number (`Foo 2` → `foo-2`) just count as taken slugs.
 */
export const createItemSlug = async (name: string, options: CreateItemSlugOptions = {}) => {
  const { excludeId, reserved } = options;
  const base = slugify(name);

  const items = await prisma.items.findMany({
    where: {
      slug: { startsWith: base },
      ...(excludeId !== undefined ? { NOT: { internal_id: excludeId } } : {}),
    },
    select: { slug: true },
  });

  const taken = new Set<string>(reserved);
  for (const { slug } of items) if (slug) taken.add(slug);

  return pickFreeSlug(base, taken);
};
