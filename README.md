# Hanji

[![CI](https://github.com/jeffjlu/hanji/actions/workflows/ci.yml/badge.svg)](https://github.com/jeffjlu/hanji/actions/workflows/ci.yml)

Hanji is an evidence-based Chinese and Japanese learning app for English-speaking adults preparing for a trip. It combines spaced retrieval practice (FSRS), frequency-ordered vocabulary, graded reading and listening input, and tone/pitch-accent ear training, with a game layer (XP, levels, a skill map) computed from measured memory strength. It's currently in early access; contact the owner for the invite code.

**Live app:** https://hanji-555109962021.us-west1.run.app/

## Status

Phase 4 delivers the pure progression engine (XP, levels, daily streaks, known-word count, and trip readiness), server-computed `progress` in `/sync`, Travel mode ordering, session summaries, `/app/stats` (known-word count, streak, and 30-day review forecast; word-count/day history and actual retention rate deferred to Phase 6), `/app/settings` (`PATCH /me`, `DELETE /me` with full local wipe), and `GET /me/export.csv`. The reader and pitch-accent ear training are later phases.

## Architecture

Hanji is a TypeScript monorepo (`apps/*`, `packages/*`) served from one origin. In production the Fastify API serves the built web app, so there's no CORS and no cross-site cookie problem. In development Vite runs the web app on `localhost:5173` and proxies `/api` to the API on `localhost:3000`, which is why `WEB_ORIGIN` is `http://localhost:5173` locally.

## Benchmarks

- **FSRS replay:** 100,000 events across 2,000 cards replay in `2526.8 ms` (`2.247 ms` per card p95); see [`docs/benchmarks/replay.md`](docs/benchmarks/replay.md).

## Quickstart

### Prerequisites

- Node.js 24 LTS (root `package.json` `engines: node >= 24.0.0`)
- pnpm 12 (root `package.json` `devEngines: pnpm >=12.0.0 <13.0.0`)
- Docker (for the local PostgreSQL database)

### Steps

```bash
git clone <repo> && cd hanji
pnpm install
cp .env.example .env
pnpm db:up
pnpm db:migrate
pnpm db:seed
pnpm dev
```

`pnpm db:seed` loads the hand-written starter set (about 30 cards). It is safe to run again: ids and the content version only change when the seed changes.

### What to expect

Open `http://localhost:5173` in your browser. The web app runs there and proxies API calls to `http://localhost:3000`. Register with the invite code from `.env` (`REGISTRATION_CODE`, default `local-invite-code`). The API health endpoint is at `http://localhost:3000/api/v1/health`.

## Known limits

- **No password reset or email verification:** Registration is invite-only via `REGISTRATION_CODE`.
- **Safari storage eviction:** On iOS/Safari, IndexedDB data may be evicted under storage pressure or inactivity.
- **No offline sign-out:** Signing in offline uses a cached identity; signing out requires a network connection.
- **iOS audio & offline verification (P3-12 pending):** `unlockAudio()`, silent-mode switch behaviour, home-screen PWA installation, and Airplane Mode unit audio playback have not yet been verified on a real iPhone.
- **Stats history deferred (P4-08):** Known-word count over time (word count/day history) and actual retention rate on `/app/stats` are deferred to Phase 6.

## Auth notes

Registration is invite-only: you need the `REGISTRATION_CODE` from `.env` to create an account. There is no password reset and no email verification — both are out of scope for Phase 0.

## Testing

```bash
pnpm test          # unit and web component tests (vitest)
pnpm test:coverage # same, with the 90% line-coverage gate on packages/core
```

Unit tests run without Docker. Integration tests (`**/*.int.test.ts`) spin up a throwaway PostgreSQL database per run using Testcontainers (`postgres:18-alpine`), so they need Docker. `pnpm test` runs unit and integration tests together.

End-to-end tests use Playwright:

```bash
pnpm e2e           # Playwright end-to-end tests
```

`e2e/prepare-db.ts` drops and recreates `hanji_e2e`, migrates it and runs `pnpm db:seed`. Playwright builds `apps/web/dist` and serves it from the API on `http://localhost:3000` (`NODE_ENV=test`, `WEB_DIST` set to the absolute path of `apps/web/dist`) so the service worker and `/api/v1/sync` share one origin. In CI, set `CI` and `E2E_DATABASE_URL` and the script skips Docker.

## Running the production image locally

```bash
docker build -t hanji:local .
docker run -d --name hanji-smoke --network host \
  -e DATABASE_URL=postgres://hanji:hanji_local_dev@localhost:5432/hanji \
  -e SESSION_SECRET=local-only-session-secret-at-least-32-characters \
  -e REGISTRATION_CODE=local-invite-code \
  -e WEB_ORIGIN=http://localhost:8080 \
  hanji:local
SMOKE_PWA=true node scripts/smoke.ts http://localhost:8080
docker rm -f hanji-smoke
```

## Local database

Hanji uses [PostgreSQL](https://www.postgresql.org/) 18 via Docker Compose.

### Start / stop / reset

Database container commands are listed in [Commands](#commands): `pnpm db:up`, `pnpm db:down`, and `pnpm db:reset`. `pnpm db:reset` runs `docker compose down -v && docker compose up -d`, so it leaves a brand-new empty database.

### Environment variables

Copy `.env.example` to `.env` and adjust as needed:

```bash
cp .env.example .env
```

The application reads these variables (via [`packages/db`](#database-tooling)):

| Variable | Example | Notes |
|----------|---------|-------|
| `DATABASE_URL` | `postgres://hanji:hanji_local_dev@localhost:5432/hanji` | Local Postgres connection URL. Format: `postgres://USER:PASSWORD@HOST:PORT/DATABASE`. Must match the `POSTGRES_*` values in `.env.example`. URL-encode special characters in the password. |
| `NODE_ENV` | `development` | One of `development`, `test`, `production`. |
| `SESSION_SECRET` | `change-me-local-dev-secret-at-least-32-chars` | At least 32 characters. Generate one with `openssl rand -base64 48`. |
| `WEB_ORIGIN` | `http://localhost:5173` | An origin with no path and no trailing slash. |
| `REGISTRATION_CODE` | `local-invite-code` | At least 8 characters. |
| `RATE_LIMIT_MAX` | `10` | Max requests allowed per rate-limit window for rate-limited routes. |
| `RATE_LIMIT_WINDOW_SECONDS` | `60` | Length of the rate-limit window in seconds. |

Missing or malformed values stop startup with a message naming the offending variable. Secret values are never logged.

### docker-compose

`docker-compose.yml` runs `postgres:18-alpine`, mounts a named volume (`postgres_data`), and includes a `pg_isready` healthcheck. The `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, and `POSTGRES_PORT` values are read from `.env` with safe local defaults.

## Workspace

- `packages/schemas` — shared Zod schemas (health, register, login, current-user)
- `packages/core` — shared domain logic
- `packages/db` — Drizzle ORM client factory, config loading, migrations
- `apps/api` — Fastify API
- `apps/web` — React frontend

### Database tooling

`packages/db` exports a Drizzle client factory (`createDb`) and a Zod-validated config module (`loadConfig`, `loadDbConfig`). Migration generation and execution use the same config:

```bash
# Generate a migration from schema changes
pnpm db:generate

# Apply pending migrations
pnpm db:migrate
```

## Commands

```bash
# Install dependencies
pnpm install

# Type-check every workspace project
pnpm typecheck

# Run all tests (unit, web, and integration)
pnpm test

# Run all tests with the 90% line-coverage gate on packages/core
pnpm test:coverage

# Lint the repository
pnpm lint

# Format all files with Prettier
pnpm format

# Check formatting without writing
pnpm format:check

# Build all packages
pnpm build

# Start both API and web dev servers
pnpm dev

# Run Playwright end-to-end tests
pnpm e2e

# Run the review-load simulation (writes docs/simulations/review-load.md)
pnpm sim:review-load

# Regenerate PWA icons from apps/web/public/favicon.svg
pnpm --filter @hanji/web generate-pwa-assets

# Database
# Start local PostgreSQL
pnpm db:up

# Stop local PostgreSQL (keeps the data volume)
pnpm db:down

# Stop and remove the data volume, then start a fresh empty database
pnpm db:reset

# Generate a migration from schema changes
pnpm db:generate

# Apply pending migrations
pnpm db:migrate

# Validate and load the starter content (idempotent; packages/db/seed/seed.json by default)
pnpm db:seed

# Validate and load a custom seed file (path relative to where you run pnpm)
pnpm db:seed -- path/to/seed.json

# Replay `review_event` rows and verify `user_card` matches (pass `-- --rebuild` to repair drift from `review_event`)
pnpm db:verify-cards

# Verification scripts
# Fail if any migration existing on <base-ref> was changed, renamed, or deleted
node scripts/check-migrations.ts <base-ref>

# Run read-only smoke checks against a running deployment (set SMOKE_PWA=true to also check /sw.js and /manifest.webmanifest)
node scripts/smoke.ts <base-url>
```
