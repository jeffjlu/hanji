# 0013 — Account deletion and CSV export

## Status
Accepted

## Context
Phase 4 adds learner-controlled study preferences (`PATCH /me`), data portability (`GET /me/export.csv`), and permanent account deletion (`DELETE /me`). In Phase 2, sign-out intentionally kept the per-user Dexie database (`hanji-<userId>`) so unsent offline reviews survive. Account deletion must remove both server-side and device-side data completely.

## Decision
- **Validated account settings (`PATCH /me`).** Study preferences (`retention` bounded to `0.70–0.97`, `newPerDay`, `travelMode`, `timeZone`) are validated with shared Zod schemas in `packages/schemas` and persisted per user. Changes propagate into subsequent `buildSession` queues via the existing `newCardOrder` seam and settings inputs without mutating already-completed events.
- **Transactional account deletion (`DELETE /me`).** Deletion runs inside a Postgres transaction that removes the user and all associated rows (`review_event`, `user_card`, sessions, and related user-scoped tables) and clears the session cookie.
- **Full local wipe on delete.** `wipeUserStorage(userId)` in `@/lib/store` deletes the `hanji-<userId>` Dexie database and clears the `hanji-audio-v1` Cache Storage bucket. Normal sign-out continues to preserve `hanji-<userId>` so unsent outbox events are never lost.
- **RFC 4180 CSV export (`GET /me/export.csv`).** The API streams the learner's review log and card states as RFC 4180 CSV with formula-injection escaping for leading special characters.

## Rationale
Separating `wipeUserStorage` (account deletion) from normal sign-out preserves offline-first safety for returning learners while guaranteeing complete removal when an account is deleted. Streaming CSV with formula escaping provides safe, portable access to a learner's own study history.

## Consequences
- After `DELETE /me`, zero rows remain for that user in Postgres and neither `hanji-<userId>` nor `hanji-audio-v1` remains in browser storage.
- Integration tests must continue verifying full cascade/transactional cleanup across all user-scoped tables whenever new user tables are added.