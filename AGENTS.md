# Agent Instructions for Hanji

## Commands

### Install dependencies
```bash
pnpm install
```

### Run all tests
```bash
pnpm test
```

### Run tests with the core coverage gate
```bash
pnpm test:coverage
```
`packages/core` must stay at or above 90% line coverage.

### Run linting
```bash
pnpm lint
```

### Run type checking
```bash
pnpm typecheck
```

### Build all packages
```bash
pnpm build
```

### Database commands
```bash
# Start local PostgreSQL
pnpm db:up

# Stop local PostgreSQL
pnpm db:down

# Reset database (drops all data)
pnpm db:reset

# Generate migration from schema changes
pnpm db:generate

# Apply migrations
pnpm db:migrate

# Validate and load content (idempotent; packages/db/seed/seed.json by default)
pnpm db:seed
# Load another seed file (path relative to where you run pnpm)
pnpm db:seed -- path/to/seed.json

# Replay review_event and verify user_card matches (pass -- --rebuild to repair drift)
pnpm db:verify-cards
```

### Development
```bash
# Start both API and web dev servers
pnpm dev
```

### End-to-end tests
```bash
pnpm e2e
```
`e2e/prepare-db.ts` drops and recreates `hanji_e2e`, migrates it and runs `pnpm db:seed`. In CI, set `CI` and `E2E_DATABASE_URL` and the script skips Docker.

### Formatting
```bash
# Format all files with Prettier
pnpm format

# Check formatting without writing
pnpm format:check
```

## Conventions

- **Monorepo**: pnpm workspaces with `apps/*`, `packages/*`, `tools/*`
- **Language**: TypeScript 6.x, Node.js 24 LTS
- **Package scope**: `@hanji/*` (e.g., `@hanji/core`, `@hanji/schemas`, `@hanji/db`, `@hanji/api`, `@hanji/web`)
- **Shared config**: Root `tsconfig.json` extended by all packages
- **Linting**: ESLint 9 with TypeScript ESLint, Prettier for formatting
- **Testing**: Vitest for unit/integration, Playwright for e2e
- **Database**: PostgreSQL 18, Drizzle ORM, migrations in `packages/db/migrations`
- **API**: Fastify with Zod validation (no generated OpenAPI; one origin serves app + API)
- **Web**: Vite, React 19, React Router, Tailwind CSS v4, shadcn/ui
- **Auth**: Email/password, Argon2id, server-side sessions, httpOnly SameSite=Lax cookies, Origin check on state-changing requests (no CSRF tokens)
- **Offline-first**: Dexie (IndexedDB) for local storage, Workbox for PWA

## Git

- Commit messages follow Conventional Commits
- Branch protection requires CI to pass before merge

## Phase 1 conventions

- All scheduling and progression logic lives in `packages/core`. Apps call it; they never compute due dates, caps or ratings.
- Core must not read the clock or randomness. Pass an instant, an id generator or a seeded RNG in.
- `review_event` is append-only; derived state is replayed from it. The server never trusts client-computed card state. See `docs/decisions/0005`, `0006` and `0007`.
- The review outbox (`apps/web/src/lib/session`) is in memory in Phase 1. Easy amends the event of a card still in feedback, so a flusher must never send that event.
- Decision records are numbered in order; check `docs/decisions/README.md` for the next number.

## Phase 2 conventions

- Components use `@/lib/store`, never Dexie tables.
- Local storage is one Dexie database per user (`hanji-<userId>`) with `meta` and `responseTimes` tables; sign-out keeps the database.
- Outbox events have `draft` and `ready` states; only `ready` events are sent to `/api/v1/sync`.
- Server states win on pull except for cards with unsent local reviews (`packages/core/src/sync/merge.ts`).
- `apps/api` and `packages/*` run from TypeScript `src/` via `tsx` in production; only `apps/web` is compiled (`apps/web/dist`).
- Existing migrations are frozen; `node scripts/check-migrations.ts <base-ref>` rejects edits/renames/deletes.

## Phase 3 conventions

- Always run Python tools via `uv run` (never raw `ruff` or `pytest`).
- The pipeline test directory is `test/` (not `tests/`).

```bash
cd tools/content-pipeline
uv run ruff check src test
uv run ruff format --check src test
uv run pytest
uv run hanji-pipeline --input-dir data/raw --output ../../packages/db/seed/seed.json --audio-dir ../../apps/web/public/audio
```

## Phase 4 conventions

- Progression math (XP, level, streak, known count, trip readiness) lives in packages/core and is computed from the append-only review_event log and user_card states; the server never trusts client-computed progression fields.
- SyncResponse.progress is optional for backwards compatibility with Phase 1–3 payloads.
- Account settings (retention 0.70–0.97, newPerDay, travelMode, timeZone) are validated via packages/schemas and applied in buildSession via newCardOrder and user settings.
- wipeUserStorage(userId) in @/lib/store deletes hanji-<userId> and clears hanji-audio-v1 on account deletion (DELETE /me). Normal sign-out keeps hanji-<userId>.
- GET /me/export.csv streams RFC 4180 CSV with formula-injection escaping.