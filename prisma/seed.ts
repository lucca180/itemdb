/* eslint-disable no-console */
/**
 * Prisma seed — local development
 *
 * Usage:
 *   yarn prisma db seed
 *
 * Environment variables:
 *   DATABASE_URL - MariaDB connection string (required)
 *
 * SQL dumps are read from the prisma/ folder in this order:
 *   items[_(timestamp)].sql
 *   itemcolor[_(timestamp)].sql
 *   itemprices[_(timestamp)].sql
 *
 * Only the most recent file is used when multiple matches exist for the same prefix.
 * Files can be plain .sql or gzip-compressed .sql.gz.
 * Timestamp is optional (e.g., items.sql or items_20240413.sql both work).
 */

import 'dotenv/config';
import { PrismaClient } from './generated/client.js';
import { createPrismaAdapter } from '../utils/mariadbAdapter.js';
import { spawn, spawnSync } from 'node:child_process';
import { readdirSync, createReadStream } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { URL } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const adapter = createPrismaAdapter(process.env.DATABASE_URL || '', {
  statementTimeout: false,
});
const prisma = new PrismaClient({ adapter } as any);

// ---------------------------------------------------------------------------
// Test + system users created on every seed run (upsert — safe to re-run)
// ---------------------------------------------------------------------------
// Backdated past the 7-day account-age gates (/tools/api, /public-data, /feedback/*).
const SEED_ACCOUNT_AGE_DAYS = 30;
const SYSTEM_USER_ID = 'UmY3BzWRSrhZDIlxzFUVxgRXjfi1';

const SEED_USERS = [
  {
    id: SYSTEM_USER_ID,
    email: 'system@itemdb.dev',
    username: 'itemdb_system',
    role: 'ADMIN' as const,
  },
  {
    id: 'dev-admin-00000000-0000-0000-0000-000000000001',
    email: 'admin@itemdb.dev',
    username: 'DevAdmin',
    role: 'ADMIN' as const,
  },
  {
    id: 'dev-user-000000-0000-0000-0000-000000000002',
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
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) throw new Error('DATABASE_URL is not set');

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

async function importDumps() {
  const dumpFiles = findDumpFiles();

  if (dumpFiles.length === 0) {
    console.log('\nNo dump files found in prisma/ — skipping import.');
    console.log(
      '  Expected filenames: items[_<timestamp>].sql, itemcolor[_<timestamp>].sql, itemprices[_<timestamp>].sql'
    );
    return;
  }

  console.log(`\nImporting ${dumpFiles.length} dump file(s)…`);

  for (const filePath of dumpFiles) {
    const fileName = filePath.split(/[\\/]/).pop();
    console.log(`  → ${fileName}`);
    await importDumpFile(filePath);
    console.log(`    ✔ done`);
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  try {
    await seedUsers();
    await importDumps();
    console.log('\nSeed complete.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
