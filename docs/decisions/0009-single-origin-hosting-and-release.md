# 0009 — Single-origin hosting and release pipeline

## Status
Accepted

## Context
Phase 2 deploys Hanji as a live walking skeleton over HTTPS so the `httpOnly` session cookie, the service worker, and `/api/v1/sync` all share one origin with minimal operational overhead[cite: 2, 6].

## Decision
- **Single-origin serving.** `@fastify/static` serves `apps/web/dist` when `WEB_DIST` is set (development continues to use Vite's proxy). Hashed assets get immutable cache headers; `index.html`, `/sw.js`, and the manifest get `no-cache`. Non-`/api` HTML GET requests fall back to `index.html`, unknown `/api/*` routes return `application/problem+json` 404, and missing files with an extension return a plain 404[cite: 6].
- **Cloud Run + Neon Postgres 18.** The container runs on Google Cloud Run (`us-west1`) backed by Neon Postgres 18 (`AWS us-west-2`), using the direct connection string with `sslmode=verify-full` and `channel_binding=require` removed, stored in GCP Secret Manager as `hanji-database-url`.
- **`tsx` runtime.** Only `apps/web` is compiled (`apps/web/dist`). `apps/api` and `packages/*` run directly from TypeScript `src/` via `tsx` so workspace packages need no separate build step[cite: 6].
- **Idempotent release job.** `packages/db/src/migrate-cli.ts` runs migrations without `drizzle-kit`, and `docker/release.sh` runs migrate followed by `db:seed` as the `hanji-release` Cloud Run job before routing traffic[cite: 6].
- **Proxy and migration freeze.** `TRUST_PROXY` is a validated config option (off by default, hop count on Cloud Run) passed to Fastify[cite: 6]. Existing migrations are frozen after the first deployment and enforced by `scripts/check-migrations.ts`.
- **Backup restore and card verification.** Automatic backups plus the restore runbook (`docs/runbooks/restore.md`) and `pnpm db:verify-cards` (with `--rebuild` to repair derived `user_card` drift from `review_event`) are part of Phase 2 operations and repeated in Phase 6[cite: 3, 6].

## Rationale
Serving the built web app from Fastify eliminates CORS and cross-site cookie configuration, while running migrations and seeding in a separate idempotent release job keeps container startup fast and safe[cite: 2, 6].

## Consequences
- Revisit running the API with `tsx` only if cold-start time or memory usage becomes a problem[cite: 6].
- Every deploy runs read-only smoke checks (`scripts/smoke.ts` with `SMOKE_PWA=true`) against the candidate revision before routing traffic.
- All schema changes after the first deploy must be new additive migrations[cite: 2].