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

### First-time setup

**1. Clone the repo and install dependencies**

```bash
git clone https://github.com/lucca180/itemdb.git
cd itemdb
yarn
```

**2. Configure environment variables**

```bash
cp .env.default .env
```

The defaults in `.env` work out of the box with the Docker database. No changes are needed for a basic local setup. See [.env.default](.env.default) for optional features (image uploads, Redis, email, etc.).

**3. Start the database**

```bash
docker compose up -d
```

This starts a MariaDB 11 container (`itemdb-db`) on `localhost:3306` with `lower_case_table_names=1` (required if you run MariaDB outside Docker).

**4. Generate Prisma client and run migrations**

```bash
yarn prisma generate
yarn prisma migrate deploy
```

> If you are developing schema changes locally, `yarn prisma migrate dev` also works with the default Docker setup.

**5. Seed the database**

The seed script creates local test users and optionally imports item data dumps.

```bash
yarn prisma db seed
```

To also import item data, download the dumps from the [Public Data](https://itemdb.com.br/public-data) page and place them inside the `prisma/` folder. The seed will automatically detect and import `.sql` or `.sql.gz` files in this order:

```
prisma/items[_<timestamp>].sql[.gz]
prisma/itemcolor[_<timestamp>].sql[.gz]
prisma/itemprices[_<timestamp>].sql[.gz]
```

The database must be running when the seed executes.

**6. Start the app**

```bash
yarn dev
```

Your local copy of itemdb will be available at [http://localhost:3000](http://localhost:3000).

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
- **Data** (API, public data dumps and list exports): [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). See our [Terms of Use](https://itemdb.com.br/terms).
- Neopets content and third-party data belong to their respective owners.
