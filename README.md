# itemdb - Neopets Open-Source item database

[itemdb](https://itemdb.com.br/) is an open-source database of Neopets items, prices, lists, and tools.

## Tech Stack

- **Framework:** [Next.js 16](https://nextjs.org/) (React 19, TypeScript)
- **UI:** [Chakra UI v3](https://chakra-ui.com/)
- **Database & ORM:** [MariaDB 11](https://mariadb.org/) with [Prisma 7](https://www.prisma.io/docs)
- **Cache & Rate Limiting:** [Redis](https://redis.io/)
- **Edge & Storage:** [Cloudflare](https://www.cloudflare.com/) (CDN & R2)

## Infrastructure

itemdb runs behind Cloudflare (proxy, CDN, and R2 object storage) across two VPS instances — an **App VPS** running Nginx, Redis, and a blue/green PM2 cluster of Next.js workers, and a **Database VPS** hosting MariaDB 11 and Umami analytics.

```mermaid
flowchart LR
    Clients["Clients (Web · Userscripts · API)"]

    subgraph Cloudflare["Cloudflare"]
        CDN["Proxy & CDN"]
        R2[("R2 Storage (Assets · Backups)")]
    end

    subgraph AppVPS["App VPS"]
        Nginx["Nginx (Reverse Proxy)"]
        Next["Next.js · PM2 Cluster (Blue / Green)"]
        Redis[("Redis (Cache · Rate Limit)")]
    end

    subgraph DataVPS["Database VPS"]
        MariaDB[("MariaDB 11")]
        Umami["Umami (Analytics)"]
    end

    Clients --> CDN
    Clients -.->|"cdn.itemdb.com.br"| R2
    CDN --> Nginx
    Nginx --> Next
    R2 <-->|"Assets"| Next
    Next --> Redis
    Next --> MariaDB
    Next -.-> Umami
```

## Running Locally

### Prerequisites

- [Docker](https://docs.docker.com/get-docker/) (for the database)
- Node.js 24+ (see [.nvmrc](.nvmrc))
- Yarn 4 (`corepack enable`)

### Quick start

```bash
git clone https://github.com/lucca180/itemdb.git
cd itemdb
yarn
yarn setup
yarn dev
```

`yarn setup` creates `.env` from `.env.default`, starts the MariaDB 11 Docker container, generates the Prisma client, applies migrations, and seeds local test accounts plus a curated starter catalog (`prisma/fixtures/dev-seed.json.gz`). Pass `--no-docker` if you prefer running your own MariaDB instance (`lower_case_table_names=1` is required).

Your local copy of itemdb will be available at [http://localhost:3000](http://localhost:3000).

### Manual setup (step by step)

<details>
<summary>Run each step individually</summary>

1. `yarn`
2. `cp .env.default .env` — see [.env.default](.env.default) for optional features (R2, Redis, email, WordPress, Sentry).
3. `docker compose up -d` — starts MariaDB 11 (`itemdb-db`) on `localhost:3306` with `lower_case_table_names=1`.
4. `yarn prisma generate && yarn prisma migrate deploy` (use `yarn prisma migrate dev` if you are creating schema migrations).
5. `yarn prisma db seed` — seeds test users, starter catalog data, and a sample wishlist/trades.
6. `yarn dev`

</details>

### Optional: importing larger Public Data dumps

By default, `yarn prisma db seed` loads the curated starter fixture bundled in `prisma/fixtures/dev-seed.json.gz`. If you want a larger item catalog, download the dumps from the [Public Data](https://itemdb.com.br/public-data) page and place them in `prisma/`:

```
prisma/items[_<timestamp>].sql[.gz]
prisma/itemcolor[_<timestamp>].sql[.gz]
prisma/itemprices[_<timestamp>].sql[.gz]
```

Then re-run `yarn prisma db seed` (or `yarn setup`). The seed imports the dumps first and then the starter fixture, which puts back what the dumps don't have (NC and expensive items, official lists, drops, etc.).

### Test accounts

After seeding, two accounts are available — use the magic-link login flow (the link is printed to your terminal):

| Email | Role |
|---|---|
| `admin@itemdb.dev` | ADMIN |
| `user@itemdb.dev` | USER |

### Accessing the database directly

```bash
# MariaDB CLI inside the container
docker exec -it itemdb-db mariadb -u db_user -pdb_pass itemdb

# Or connect any GUI client (TablePlus, DBeaver, etc.) to:
# Host: localhost  Port: 3306  User: db_user  Password: db_pass  Database: itemdb
```

If you want to test something that isn't disclosed here you can reach us via [Feedback](https://itemdb.com.br/feedback)

## License

- **Source code**: [AGPL-3.0](LICENSE). If you run a modified version as a website or service, you must offer its source code to your users. Code published before December 9, 2026 also remains available under [MPL-2.0](https://www.mozilla.org/en-US/MPL/2.0/).
- **Data** (API, public data dumps, list exports and the sample data in `prisma/fixtures/`): [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). See our [Terms of Use](https://itemdb.com.br/terms).
- Neopets content and third-party data belong to their respective owners.
