# End-to-end tests

Playwright tests that run against real API and web servers and a clean, seeded database.

- `specs/auth.spec.ts`: register, reload, sign out, sign in.
- `specs/session.spec.ts`: register, complete a review session (one card answered wrong so it returns), check the Home counts after a reload, and pull the card states from `/sync`.

`pnpm e2e` runs `prepare-db.ts` (recreates `hanji_e2e`, migrates, runs `pnpm db:seed`) and then Playwright. Traces and screenshots are saved on failure. In CI, `CI` and `E2E_DATABASE_URL` point it at the Postgres service and Docker is skipped.

The session test reads `packages/db/seed/seed.json` as its answer key, so it follows the seed if the seed changes.
