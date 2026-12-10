/**
 * Restock Review 2026, stage 4: saves reviews.jsonl as one RestockWrapped row per user
 * (dateType '2026', the review JSON in sessionText). Dry-run by default: it only prints what it
 * would write. WRITES TO THE DATABASE with --apply.
 *
 *   yarn tsx scripts/restock-review-2026/save.ts [--apply] [--out=dir]
 */
import { DATE_TYPE, FILES, createPrisma, hasFlag, log, readJsonl } from './shared';
import type { BatchReview } from './build';

const prisma = createPrisma();
const BATCH = 50;
// 50 upserts against the remote database take ~5 s, past Prisma's 5 s default
const TRANSACTION_TIMEOUT_MS = 60_000;

async function main() {
  const rows = readJsonl<{ user_id: string; review: BatchReview }>(FILES.reviews);
  const sizes = rows.map((row) => JSON.stringify(row.review).length).sort((a, b) => a - b);
  log(
    `${rows.length} reviews, JSON size p50 ${sizes[Math.floor(sizes.length / 2)]} B, max ${sizes.at(-1)} B`
  );

  if (!hasFlag('apply')) {
    log(`dry-run: would upsert ${rows.length} RestockWrapped rows with dateType '${DATE_TYPE}'`);
    log('run again with --apply to write');
    return;
  }

  for (let i = 0; i < rows.length; i += BATCH) {
    const batch = rows.slice(i, i + BATCH);
    await prisma.$transaction(
      batch.map(({ user_id, review }) =>
        prisma.restockWrapped.upsert({
          where: { user_id_dateType: { user_id, dateType: DATE_TYPE } },
          update: { sessionText: JSON.stringify(review), processed_at: new Date() },
          create: { user_id, dateType: DATE_TYPE, sessionText: JSON.stringify(review) },
        })
      ),
      { timeout: TRANSACTION_TIMEOUT_MS }
    );
    log(`${Math.min(i + BATCH, rows.length)}/${rows.length} saved`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
