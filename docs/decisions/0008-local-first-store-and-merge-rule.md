# 0008 — Local-first store and merge rule

## Status
Accepted

## Context
Phase 2 moves Hanji from an online-only core loop to an offline-capable PWA. Reviews, card states, content, and response-time history need to survive reloads and offline sessions without losing or duplicating reviews, and without allowing the client to overwrite authoritative server state[cite: 6].

## Decision
- **Per-user Dexie database.** Local storage uses one IndexedDB (Dexie) database per user (`hanji-<userId>`) with `units`, `cards`, `userCards`, `outbox`, `rejected`, `responseTimes`, and `meta` tables. The device id lives inside the store instead of `localStorage`, and sign-out keeps the database intact so unsent reviews survive[cite: 6].
- **Automatic content download.** All starter content is downloaded automatically in Phase 2. Per-unit "Make available offline" moves to Phase 3 alongside audio[cite: 6].
- **`draft` and `ready` outbox events.** Events are written to the outbox as `draft` alongside the updated card state when entering feedback, and promoted to `ready` on Continue or End session. Only `ready` events are flushed to `/api/v1/sync`, so "Easy" after a correct answer can amend the event durably before it is ever sent[cite: 6].
- **Server-wins merge with dirty-card exception.** The merge rule lives in `packages/core` (`src/sync/merge.ts`). A dirty card with unsent local events keeps its local state, and a local row with a newer `lastSeq` than the incoming one keeps its state; otherwise the server wins and clears `dirty`. A repair pull (`sinceSeq: 0`, no events) handles duplicates the server already held[cite: 1, 6].
- **Cached identity for offline sign-in.** After a successful `getMe`, login, or register, `{ id, email }` is cached under `hanji.identity` in `localStorage` so the app can open offline without a network call. Signing out requires a connection to clear the `httpOnly` cookie[cite: 6].
- **Stored response-time history.** Median response time for the slowness grading rule uses stored history in `responseTimes`, not just the current session[cite: 6].

## Rationale
Client-first scheduling keeps sessions instant and usable offline, while the dirty-card exception prevents an in-flight pull from rolling back unsent reviews. Keeping the merge rule in `packages/core` lets the API property tests prove convergence directly against the same logic the browser runs[cite: 1, 6].

## Consequences
- Components use `@/lib/store`, never Dexie tables directly[cite: 6].
- Two devices reviewing the same cards offline converge on the server's state after syncing[cite: 1, 6].
- Known limits: Safari may evict IndexedDB storage under pressure, and signing out requires a connection[cite: 2, 6].