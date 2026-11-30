# 0005 — Event-sourced review log

## Status
Accepted

## Context
Every review changes a card's schedule. The app has to give the same card state on a phone and on the server, accept reviews that were made hours or days earlier, and never lose one. The two obvious designs are to store each card's current state and overwrite it on every review, or to store every review and derive the state from them.

## Decision
`review_event` is the source of truth. It is append-only: a trigger (migration `0002`) rejects `UPDATE`, and no update helper is exported. `DELETE` stays allowed because `DELETE /me` must cascade. `user_card` is derived by replaying a card's events with `replayCard` in `@hanji/core`, and it can be rebuilt at any time. The server never trusts card state computed by the client; it replays the events and its result wins.

## Rationale
- **Late and repeated events are safe.** A review that arrives late is inserted and its card is replayed in full, so the order events arrive in does not matter. Re-sending a batch changes nothing, because the server drops ids it already holds.
- **One function decides the state.** Client and server both call core, so there is no second implementation to drift.
- **Derived data can be fixed.** A bug in scheduling or a change of algorithm is fixed by replaying the log. An overwritten state could not be repaired.
- **The log is the user's history.** It is what an FSRS optimiser and the CSV export need.

## Consequences
- Replay cost grows with a card's review count. Only affected cards are replayed on each sync, and the plan's replay benchmark will measure it.
- The log cannot be regenerated, so it is the one thing that must be backed up.
- Fields that are derived from history but not stored in FSRS state (`correct_reps`, `first_review`) are computed during replay.
- Easy is chosen after the answer, so the web app amends the event it just wrote while the card is still in feedback. The outbox must not flush an event whose card is still in feedback. Phase 1 only syncs at session end, so this holds today; Phase 2's Dexie outbox has to keep the rule.
