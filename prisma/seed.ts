/* eslint-disable no-console */
/**
 * Prisma seed — local development
 *
 * Usage:
 *   yarn prisma db seed
 *   yarn prisma db seed -- --allow-remote   # override local-host safety guard
 *
 * Environment variables:
 *   DATABASE_URL - MariaDB connection string (required; must be local by default)
 *
 * Data sources:
 *   1. Manual SQL dumps placed in prisma/ (optional, imported first):
 *        items[_(timestamp)].sql[.gz]
 *        itemcolor[_(timestamp)].sql[.gz]
 *        itemprices[_(timestamp)].sql[.gz]
 *   2. Curated starter fixture bundled at prisma/fixtures/dev-seed.json.gz. It always runs, and
 *      after the dumps it puts back what they don't have (NC and expensive items, lists, drops…)
 *
 * Always seeds local dev users (`itemdb_system`, `DevAdmin`, `DevUser`) plus a small
 * synthetic personal list and sample trades so every main view works out of the box.
 */

import 'dotenv/config';
import { Prisma, PrismaClient } from './generated/client.js';
import { createPrismaAdapter } from '../utils/mariadbAdapter.js';
import { spawn, spawnSync } from 'node:child_process';
import { createReadStream, existsSync, readdirSync, readFileSync } from 'node:fs';
import { createGunzip, gunzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import {
  assertNoForbiddenKeys,
  isLocalDatabaseUrl,
  shiftFixtureDates,
  SYSTEM_USER_ID,
  type DevSeedFixture,
} from './fixtures/devSeedTypes.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURE_PATH = join(__dirname, 'fixtures', 'dev-seed.json.gz');

const dbUrl = process.env.DATABASE_URL || '';
const allowRemote =
  process.argv.includes('--allow-remote') || process.env.ALLOW_REMOTE_SEED === '1';

if (!dbUrl) {
  console.error('ERROR: DATABASE_URL is not set.');
  process.exit(1);
}

if (!allowRemote && !isLocalDatabaseUrl(dbUrl)) {
  console.error(
    'ERROR: Refusing to seed a non-local DATABASE_URL.\n' +
      'Set DATABASE_URL to localhost/127.0.0.1, or pass --allow-remote (or ALLOW_REMOTE_SEED=1) to override.'
  );
  process.exit(1);
}

const adapter = createPrismaAdapter(dbUrl, {
  statementTimeout: false,
});
const prisma = new PrismaClient({ adapter } as any);

// ---------------------------------------------------------------------------
// Test + system users created on every seed run (upsert — safe to re-run)
// ---------------------------------------------------------------------------
// Backdated past the 7-day account-age gates (/tools/api, /public-data, /feedback/*).
const SEED_ACCOUNT_AGE_DAYS = 30;
const DEV_ADMIN_ID = 'dev-admin-00000000-0000-0000-0000-000000000001';
const DEV_USER_ID = 'dev-user-000000-0000-0000-0000-000000000002';

const SEED_USERS = [
  {
    id: SYSTEM_USER_ID,
    email: 'system@itemdb.dev',
    username: 'itemdb_system',
    role: 'ADMIN' as const,
  },
  {
    id: DEV_ADMIN_ID,
    email: 'admin@itemdb.dev',
    username: 'DevAdmin',
    role: 'ADMIN' as const,
  },
  {
    id: DEV_USER_ID,
    email: 'user@itemdb.dev',
    username: 'DevUser',
    role: 'USER' as const,
  },
];

async function seedUsers() {
  console.log('Seeding users…');

  const now = new Date();
  const createdAt = new Date(now.getTime() - SEED_ACCOUNT_AGE_DAYS * 24 * 60 * 60 * 1000);

  for (const user of SEED_USERS) {
    await prisma.user.upsert({
      where: { id: user.id },
      update: { role: user.role },
      create: {
        id: user.id,
        email: user.email,
        username: user.username,
        role: user.role,
        last_login: now,
        createdAt,
      },
    });
    console.log(`  ✔ ${user.role.toLowerCase()} — ${user.email}`);
  }
}

// ---------------------------------------------------------------------------
// Dump import — read from prisma/ folder
// ---------------------------------------------------------------------------

const DUMP_PREFIXES = ['items', 'itemcolor', 'itemprices'] as const;
const DUMP_PATTERN = /^(items|itemcolor|itemprices)(_[^/\\]+)?\.sql(\.gz)?$/i;

function parseDatabaseUrl(url: string) {
  const parsed = new URL(url);
  return {
    host: parsed.hostname || 'localhost',
    port: parsed.port || '3306',
    user: parsed.username,
    password: parsed.password,
    database: parsed.pathname.replace(/^\//, ''),
  };
}

/**
 * Find the most recent dump file for each prefix in the prisma/ folder.
 * Returns an ordered list matching DUMP_PREFIXES, skipping any not found.
 */
function findDumpFiles(): string[] {
  const files = readdirSync(__dirname).filter((f) => DUMP_PATTERN.test(f));
  const result: string[] = [];

  for (const prefix of DUMP_PREFIXES) {
    const matches = files
      .filter((f) => {
        const lower = f.toLowerCase();
        return lower.startsWith(prefix + '.') || lower.startsWith(prefix + '_');
      })
      .sort() // lexicographic — timestamps sort correctly as-is
      .reverse();

    if (matches.length > 0) {
      result.push(join(__dirname, matches[0]));
    }
  }

  return result;
}

const DB_CONTAINER_NAME = process.env.DB_CONTAINER_NAME || 'itemdb-db';

function isDockerContainerRunning(name: string): boolean {
  const probe = spawnSync('docker', ['inspect', '-f', '{{.State.Running}}', name], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  return probe.status === 0 && probe.stdout.trim() === 'true';
}

async function importDumpFile(filePath: string) {
  const { host, port, user, password, database } = parseDatabaseUrl(dbUrl);
  const isGzip = filePath.endsWith('.gz');
  const isLocalHost = host === 'localhost' || host === '127.0.0.1';
  const useDocker = isLocalHost && isDockerContainerRunning(DB_CONTAINER_NAME);

  const [command, args] = useDocker
    ? [
        'docker',
        [
          'exec',
          '-i',
          DB_CONTAINER_NAME,
          'mariadb',
          `-u${user}`,
          `-p${password}`,
          '-h127.0.0.1',
          '-P3306',
          '--init-command=SET FOREIGN_KEY_CHECKS=0',
          database,
        ],
      ]
    : [
        'mariadb',
        [
          `-u${user}`,
          `-p${password}`,
          `-h${host}`,
          `-P${port}`,
          '--init-command=SET FOREIGN_KEY_CHECKS=0',
          database,
        ],
      ];

  const mariadb = spawn(command, args, { stdio: ['pipe', 'inherit', 'inherit'] });

  const fileStream = createReadStream(filePath);
  const sourceStream: NodeJS.ReadableStream = isGzip
    ? fileStream.pipe(createGunzip())
    : fileStream;

  sourceStream.pipe(mariadb.stdin);

  await new Promise<void>((resolve, reject) => {
    mariadb.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`mariadb exited with code ${code} while importing ${filePath}`));
    });
    mariadb.on('error', reject);
  });
}

// ---------------------------------------------------------------------------
// Curated dev fixture import — prisma/fixtures/dev-seed.json.gz
// ---------------------------------------------------------------------------

const toDate = (iso: string) => new Date(iso);
const toDateOrNull = (iso: string | null) => (iso ? new Date(iso) : null);
const toJson = (val: unknown): Prisma.InputJsonValue | typeof Prisma.JsonNull =>
  val === null || val === undefined ? Prisma.JsonNull : (val as Prisma.InputJsonValue);

async function importDevFixture() {
  if (!existsSync(FIXTURE_PATH)) {
    console.log('\nNo starter fixture at prisma/fixtures/dev-seed.json.gz.');
    console.log('  Generate it with `yarn seed:export`.');
    return;
  }

  console.log('\nImporting curated dev fixture (prisma/fixtures/dev-seed.json.gz)…');
  const raw = JSON.parse(gunzipSync(readFileSync(FIXTURE_PATH)).toString('utf8')) as DevSeedFixture;
  assertNoForbiddenKeys(raw);

  const fixture = shiftFixtureDates(raw);
  const t = fixture.tables;

  // 1. Items (insert with canonical_id = null first, then link canonical_id)
  if (t.items.length) {
    await prisma.items.createMany({
      skipDuplicates: true,
      data: t.items.map((row) => ({
        ...row,
        canonical_id: null,
        releaseDate: toDateOrNull(row.releaseDate),
        retiredDate: toDateOrNull(row.retiredDate),
        addedAt: toDate(row.addedAt),
        updatedAt: toDate(row.updatedAt),
      })),
    });

    const clones = t.items.filter((row) => row.canonical_id !== null);
    for (const clone of clones) {
      await prisma.items.updateMany({
        where: { internal_id: clone.internal_id, canonical_id: null },
        data: { canonical_id: clone.canonical_id },
      });
    }
    console.log(`  ✔ items (${t.items.length})`);
  }

  // Fixture price dates are shifted to look recent, so never mix them into the history of an item
  // that already has prices (e.g. from a dump)
  const pricedItems = await prisma.itemPrices.findMany({
    where: { item_iid: { in: t.items.map((row) => row.internal_id) } },
    distinct: ['item_iid'],
    select: { item_iid: true },
  });
  const pricedIds = new Set(pricedItems.map((row) => row.item_iid));
  const newPrices = t.itemPrices.filter((row) => !pricedIds.has(row.item_iid));

  // 2. Colors, prices, markers, stats & last seen
  if (t.itemColor.length) {
    await prisma.itemColor.createMany({ skipDuplicates: true, data: t.itemColor });
  }
  if (newPrices.length) {
    await prisma.itemPrices.createMany({
      skipDuplicates: true,
      data: newPrices.map((row) => ({
        ...row,
        addedAt: toDate(row.addedAt),
        processedAt: toDateOrNull(row.processedAt),
      })),
    });
  }
  if (t.manualPriceMarker.length) {
    await prisma.manualPriceMarker.createMany({
      skipDuplicates: true,
      data: t.manualPriceMarker.map((row) => ({
        ...row,
        startAt: toDate(row.startAt),
        endAt: toDateOrNull(row.endAt),
        createdAt: toDate(row.createdAt),
        updatedAt: toDate(row.updatedAt),
      })),
    });
  }
  if (t.manualPriceMarkerItem.length) {
    await prisma.manualPriceMarkerItem.createMany({
      skipDuplicates: true,
      data: t.manualPriceMarkerItem,
    });
  }
  if (t.saleStats.length) {
    await prisma.saleStats.createMany({
      skipDuplicates: true,
      data: t.saleStats.map((row) => ({
        ...row,
        addedAt: toDate(row.addedAt),
        checkedAt: toDateOrNull(row.checkedAt),
      })),
    });
  }
  if (t.lastSeen.length) {
    await prisma.lastSeen.createMany({
      skipDuplicates: true,
      data: t.lastSeen.map((row) => ({
        ...row,
        lastSeen: toDate(row.lastSeen),
      })),
    });
  }

  // 3. Effects, wearables, NC mall, values, drops & recipes
  if (t.itemEffect.length) {
    await prisma.itemEffect.createMany({
      skipDuplicates: true,
      data: t.itemEffect.map((row) => ({
        ...row,
        addedAt: toDate(row.addedAt),
        updatedAt: toDate(row.updatedAt),
      })),
    });
  }
  if (t.bdEffects.length) {
    await prisma.bdEffects.createMany({ skipDuplicates: true, data: t.bdEffects });
  }
  if (t.wearableData.length) {
    await prisma.wearableData.createMany({ skipDuplicates: true, data: t.wearableData });
  }
  if (t.ncMallData.length) {
    await prisma.ncMallData.createMany({
      skipDuplicates: true,
      data: t.ncMallData.map((row) => ({
        ...row,
        saleBegin: toDateOrNull(row.saleBegin),
        saleEnd: toDateOrNull(row.saleEnd),
        discountBegin: toDateOrNull(row.discountBegin),
        discountEnd: toDateOrNull(row.discountEnd),
        addedAt: toDate(row.addedAt),
        updatedAt: toDate(row.updatedAt),
      })),
    });
  }
  if (t.ncValues.length) {
    await prisma.ncValues.createMany({
      skipDuplicates: true,
      data: t.ncValues.map((row) => ({
        ...row,
        addedAt: toDate(row.addedAt),
        processedAt: toDateOrNull(row.processedAt),
        lastChangeCheck: toDateOrNull(row.lastChangeCheck),
        valueContext: toJson(row.valueContext),
      })),
    });
  }
  if (t.owlsPrice.length) {
    await prisma.owlsPrice.createMany({
      skipDuplicates: true,
      data: t.owlsPrice.map((row) => ({
        ...row,
        pricedAt: toDate(row.pricedAt),
        addedAt: toDate(row.addedAt),
        lastChecked: toDate(row.lastChecked),
      })),
    });
  }
  if (t.openableItems.length) {
    await prisma.openableItems.createMany({
      skipDuplicates: true,
      data: t.openableItems.map((row) => ({
        ...row,
        addedAt: toDate(row.addedAt),
      })),
    });
  }
  if (t.itemRecipes.length) {
    await prisma.itemRecipes.createMany({ skipDuplicates: true, data: t.itemRecipes });
  }
  if (t.itemIngredients.length) {
    await prisma.itemIngredients.createMany({ skipDuplicates: true, data: t.itemIngredients });
  }

  // 4. Official lists, contexts & avatar solutions
  if (t.userList.length) {
    await prisma.userList.createMany({
      skipDuplicates: true,
      data: t.userList.map((row) => ({
        ...row,
        dynamicQuery: toJson(row.dynamicQuery),
        createdAt: toDate(row.createdAt),
        updatedAt: toDate(row.updatedAt),
        lastSync: toDateOrNull(row.lastSync),
        seriesStart: toDateOrNull(row.seriesStart),
        seriesEnd: toDateOrNull(row.seriesEnd),
      })),
    });
    console.log(`  ✔ official lists (${t.userList.length})`);
  }
  if (t.listItems.length) {
    await prisma.listItems.createMany({
      skipDuplicates: true,
      data: t.listItems.map((row) => ({
        ...row,
        addedAt: toDate(row.addedAt),
        updatedAt: toDate(row.updatedAt),
        seriesStart: toDateOrNull(row.seriesStart),
        seriesEnd: toDateOrNull(row.seriesEnd),
      })),
    });
  }
  if (t.listContext.length) {
    await prisma.listContext.createMany({
      skipDuplicates: true,
      data: t.listContext.map((row) => ({
        ...row,
        createdAt: toDate(row.createdAt),
        updatedAt: toDate(row.updatedAt),
      })),
    });
  }
  if (t.listContextItem.length) {
    await prisma.listContextItem.createMany({ skipDuplicates: true, data: t.listContextItem });
  }
  if (t.avatarSolution.length) {
    await prisma.avatarSolution.createMany({
      skipDuplicates: true,
      data: t.avatarSolution.map((row) => ({
        ...row,
        releasedAt: toDateOrNull(row.releasedAt),
        updatedAt: toDate(row.updatedAt),
      })),
    });
  }

  // 5. Rainbow Pool, Pet Styles & Petpets
  if (t.petColor.length) {
    await prisma.petColor.createMany({
      skipDuplicates: true,
      data: t.petColor.map((row) => ({ ...row, addedAt: toDate(row.addedAt) })),
    });
  }
  if (t.colorSpecies.length) {
    await prisma.colorSpecies.createMany({
      skipDuplicates: true,
      data: t.colorSpecies.map((row) => ({ ...row, addedAt: toDate(row.addedAt) })),
    });
  }
  if (t.petStyle.length) {
    await prisma.petStyle.createMany({
      skipDuplicates: true,
      data: t.petStyle.map((row) => ({
        ...row,
        addedAt: toDate(row.addedAt),
        updatedAt: toDate(row.updatedAt),
      })),
    });
  }
  if (t.petStyleAvailability.length) {
    await prisma.petStyleAvailability.createMany({
      skipDuplicates: true,
      data: t.petStyleAvailability.map((row) => ({
        ...row,
        availableBegin: toDateOrNull(row.availableBegin),
        availableEnd: toDateOrNull(row.availableEnd),
        addedAt: toDate(row.addedAt),
        updatedAt: toDate(row.updatedAt),
      })),
    });
  }
  if (t.petpetSpecies.length) {
    await prisma.petpetSpecies.createMany({
      skipDuplicates: true,
      data: t.petpetSpecies.map((row) => ({
        ...row,
        addedAt: toDate(row.addedAt),
        updatedAt: toDate(row.updatedAt),
      })),
    });
  }
  if (t.petpetColorCatalog.length) {
    await prisma.petpetColorCatalog.createMany({
      skipDuplicates: true,
      data: t.petpetColorCatalog.map((row) => ({
        ...row,
        addedAt: toDate(row.addedAt),
        updatedAt: toDate(row.updatedAt),
      })),
    });
  }
  if (t.petpetColors.length) {
    await prisma.petpetColors.createMany({ skipDuplicates: true, data: t.petpetColors });
  }

  console.log('  ✔ related catalog tables imported');
}

// ---------------------------------------------------------------------------
// Synthetic user-facing data (100% fictional, never exported from production)
// ---------------------------------------------------------------------------

async function seedSyntheticDevData() {
  const sampleItems = await prisma.items.findMany({
    where: { type: 'np' },
    orderBy: { internal_id: 'asc' },
    take: 6,
    select: { internal_id: true },
  });

  if (!sampleItems.length) return;

  console.log('\nSeeding synthetic local dev data…');

  // 1. Personal list owned by DevUser
  const devList = await prisma.userList.upsert({
    where: {
      slug_user_id: {
        slug: 'dev-wishlist',
        user_id: DEV_USER_ID,
      },
    },
    update: {},
    create: {
      name: 'My Dev Wishlist',
      description: 'Sample personal list created by the local dev seed.',
      slug: 'dev-wishlist',
      user_id: DEV_USER_ID,
      official: false,
      visibility: 'public',
      purpose: 'seeking',
      visibleItemCount: sampleItems.length,
    },
  });

  await prisma.listItems.createMany({
    skipDuplicates: true,
    data: sampleItems.map((item, idx) => ({
      list_id: devList.internal_id,
      item_iid: item.internal_id,
      order: idx,
      amount: 1,
    })),
  });
  console.log(`  ✔ personal list — DevUser / dev-wishlist (${sampleItems.length} items)`);

  // 2. Synthetic Trading Post lots (fictional owners/wishlists, no real user data)
  const now = Date.now();
  const sampleTrades = [
    {
      trade_id: 900_000_001,
      owner: 'dev_trader_1',
      wishlist: 'Pure NP or OBO',
      item_iid: sampleItems[0].internal_id,
      price: '150000',
      daysAgo: 1,
    },
    {
      trade_id: 900_000_002,
      owner: 'dev_trader_2',
      wishlist: '250k pure, auto accept',
      item_iid: sampleItems[Math.min(1, sampleItems.length - 1)].internal_id,
      price: '250000',
      daysAgo: 2,
    },
    {
      trade_id: 900_000_003,
      owner: 'dev_trader_3',
      wishlist: 'Open to offers or baby paint brushes',
      item_iid: sampleItems[Math.min(2, sampleItems.length - 1)].internal_id,
      price: null,
      daysAgo: 3,
    },
  ];

  for (const t of sampleTrades) {
    const addedAt = new Date(now - t.daysAgo * 24 * 60 * 60 * 1000);
    await prisma.trades.upsert({
      where: { trade_id: t.trade_id },
      update: {},
      create: {
        trade_id: t.trade_id,
        owner: t.owner,
        wishlist: t.wishlist,
        addedAt,
        createdAt: addedAt,
        processed: true,
        priced: t.price !== null,
        itemsCount: 1,
        isAllItemsEqual: true,
      },
    });
    await prisma.tradeItems.createMany({
      skipDuplicates: true,
      data: [
        {
          trade_id: t.trade_id,
          order: 0,
          item_iid: t.item_iid,
          price: t.price,
          addedAt,
          amount: 1,
        },
      ],
    });
  }
  console.log(`  ✔ synthetic trades (${sampleTrades.length})`);
}

async function importData() {
  const dumpFiles = findDumpFiles();

  if (dumpFiles.length > 0) {
    console.log(`\nImporting ${dumpFiles.length} SQL dump file(s)…`);
    for (const filePath of dumpFiles) {
      const fileName = filePath.split(/[\\/]/).pop();
      console.log(`  → ${fileName}`);
      await importDumpFile(filePath);
      console.log('    ✔ done');
    }
  }

  await importDevFixture();
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  try {
    await seedUsers();
    await importData();
    await seedSyntheticDevData();
    console.log('\nSeed complete.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
