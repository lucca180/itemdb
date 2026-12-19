/* eslint-disable no-console */
/**
 * One-command local environment bootstrap.
 *
 * Usage:
 *   yarn setup                # full local setup (env + Docker MariaDB + generate + migrate + seed)
 *   yarn setup --no-docker    # skip starting Docker (use your own local MariaDB)
 *   yarn setup --skip-seed    # skip prisma db seed
 */

import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { isLocalDatabaseUrl } from '../prisma/fixtures/devSeedTypes.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ENV_PATH = resolve(ROOT, '.env');
const ENV_DEFAULT_PATH = resolve(ROOT, '.env.default');

const args = new Set(process.argv.slice(2));
const noDocker = args.has('--no-docker');
const skipSeed = args.has('--skip-seed');

if (args.has('--help') || args.has('-h')) {
  console.log(`
Usage: yarn setup [OPTIONS]

Bootstraps a local itemdb environment:
  1. Copies .env.default → .env (if .env does not exist)
  2. Starts MariaDB 11 via docker compose (unless --no-docker)
  3. Runs yarn prisma generate
  4. Runs yarn prisma migrate deploy
  5. Runs yarn prisma db seed (unless --skip-seed)

Options:
  --no-docker   Skip docker compose (use an existing local MariaDB instance)
  --skip-seed   Skip seeding test users and starter catalog data
  -h, --help    Show this message
`);
  process.exit(0);
}

function run(command: string, commandArgs: string[], label: string) {
  console.log(`\n→ ${label}`);
  const result = spawnSync(command, commandArgs, {
    cwd: ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });

  if (result.error) {
    console.error(`Failed to run "${command}": ${result.error.message}`);
    process.exit(1);
  }

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function main() {
  // 1. Ensure .env exists
  if (!existsSync(ENV_PATH)) {
    if (!existsSync(ENV_DEFAULT_PATH)) {
      console.error('ERROR: .env.default not found.');
      process.exit(1);
    }
    copyFileSync(ENV_DEFAULT_PATH, ENV_PATH);
    console.log('✔ Created .env from .env.default');
  } else {
    console.log('✔ Found existing .env');
  }

  // 2. Load .env and guard against running local setup against a remote DB
  dotenv.config({ path: ENV_PATH });
  const dbUrl = process.env.DATABASE_URL || '';

  if (!dbUrl) {
    console.error('ERROR: DATABASE_URL is missing in .env.');
    process.exit(1);
  }

  if (!isLocalDatabaseUrl(dbUrl)) {
    console.error(
      'ERROR: DATABASE_URL in .env does not point to a local host (localhost / 127.0.0.1).\n' +
        'Refusing to run local setup (migrations + seed) against a remote database.'
    );
    process.exit(1);
  }

  // 3. Start MariaDB via Docker Compose
  if (!noDocker) {
    const dockerCheck = spawnSync('docker', ['compose', 'version'], {
      cwd: ROOT,
      stdio: 'ignore',
      shell: process.platform === 'win32',
    });
    if (dockerCheck.status !== 0) {
      console.error(
        'ERROR: Docker Compose is not available.\n' +
          'Install Docker, or start your own MariaDB (with lower_case_table_names=1) and re-run with `yarn setup --no-docker`.'
      );
      process.exit(1);
    }
    run('docker', ['compose', 'up', '-d', '--wait'], 'Starting MariaDB container (docker compose)');
  } else {
    console.log('↷ Skipping Docker (--no-docker)');
  }

  // 4. Generate Prisma client
  run('yarn', ['prisma', 'generate'], 'Generating Prisma client');

  // 5. Apply migrations
  run('yarn', ['prisma', 'migrate', 'deploy'], 'Applying database migrations');

  // 6. Seed database
  if (!skipSeed) {
    run('yarn', ['prisma', 'db', 'seed'], 'Seeding database');
  } else {
    console.log('↷ Skipping seed (--skip-seed)');
  }

  console.log('\n✔ Setup complete! Run `yarn dev` and open http://localhost:3000');
  console.log('  Local test accounts (magic link is printed to your terminal):');
  console.log('    • admin@itemdb.dev (ADMIN)');
  console.log('    • user@itemdb.dev  (USER)');
}

main();
