# 0012 — XP, streak, and trip-readiness model

## Status
Accepted

## Context
Phase 4 introduces progression (XP, levels, daily streaks, known-word count, and trip readiness) on top of the append-only `review_event` log and FSRS state from Phases 1–3. Two devices reviewing offline must converge on identical totals after syncing without trusting client-computed values.

## Decision
- **Pure progression engine in `packages/core`.** All XP, level, streak, known-count, and trip-readiness calculations live in `packages/core` and are computed deterministically from the authoritative `review_event` log and derived `user_card` states. The server never trusts client-sent progression fields.
- **Idempotent XP ledger.** XP is awarded only for due cards (preventing free-review farming), and a small amount for new cards, and is keyed deterministically by event ID so replaying the same event batch never double-counts XP.
- **Time-zone-aware streaks.** Daily streak continuity uses the `timeZone` recorded on each `review_event` at the moment the review occurred.
- **Retrievability-based known count and trip readiness.** `knownCount` evaluates current FSRS retrievability against the configured threshold, so elapsed time without review can drop `knownCount`. `tripReadiness` aggregates mastery across the curated travel scenarios from `seed.json`.
- **Optional `/sync` contract extension.** `SyncResponse` carries an optional `progress` snapshot so existing Phase 1–3 clients and payloads remain valid while updated clients persist the latest server snapshot locally in Dexie `meta`.
- **P4-08 deferral.** Known-word count over time (daily history) and actual retention rate are deferred from Phase 4 `/app/stats` to Phase 6; Phase 4 ships current known count, current streak, and the 30-day review forecast computed from `userCards` due timestamps.

## Rationale
Computing progression purely in `packages/core` from the append-only event log keeps server and client totals consistent, preserves replay idempotency across offline devices, and avoids adding mutable progression columns that can drift from the review history.

## Consequences
- Replaying events during `/sync` produces identical `progress` values without double-counting XP.
- Known-word count over time and actual retention rate remain tracked for Phase 6 once historical event reads are exposed to the stats layer.
- `packages/core` must stay at or above 90% line coverage as progression rules evolve.