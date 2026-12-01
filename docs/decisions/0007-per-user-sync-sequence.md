# 0007 — Per-user sync sequence under a row lock

## Status
Accepted

## Context
Devices ask the server for "everything since my cursor". With a global identity column, two transactions can commit out of order. A client that read between the two commits would move its cursor past a row that was not yet visible, and never see it. Two devices syncing at once can also race each other.

## Decision
Each sync runs in one transaction. It first locks the user's row with `SELECT ... FOR UPDATE` (`lockUserById`), then gives the new events `user_seq = last_seq + 1, + 2, ...` in request order and stores the new `last_seq` on the user row. `(user_id, user_seq)` is unique. The sequence is the sync cursor: `serverSeq` is returned to the client and passed back as `sinceSeq`.

Card state carries the same cursor. After replay, a `user_card` row's `last_seq` is the highest `user_seq` among that card's events, so a late event (old `reviewed_at`, new `user_seq`) still reaches a client whose cursor is already ahead of its review time. `cardStates` returns every row with `last_seq > sinceSeq`.

## Rationale
- **Gap-free and ordered.** The lock serialises syncs for one user, so sequence numbers are consecutive and a cursor can never skip an uncommitted row.
- **Cheap.** Locks are per user, so users do not block each other.
- **Idempotent.** Ids already held by the user are reported as accepted and not inserted. An id held by another user is rejected as `invalid`.

## Consequences
- Two simultaneous syncs for one user queue behind each other. That suits a single-user learning tool; a user's own devices sync rarely.
- A failure after the insert rolls the whole transaction back: no events stored and `last_seq` unchanged. A test injects that failure.
- Requests carry at most 500 events, so the lock is held for a bounded time. The client loops until its outbox is empty.
