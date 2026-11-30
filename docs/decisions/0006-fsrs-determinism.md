# 0006 — Deterministic FSRS replay

## Status
Accepted

## Context
The design depends on one function, `replayCard`, returning the same card state on the client and on the server from the same events. `ts-fsrs` has several inputs that could change a result without being part of the event: the current time, random fuzz, default parameters that change between releases, and the user's current settings. [0004](0004-fsrs.md) chose FSRS v6; this record covers how it is wrapped.

## Decision
- **Exact pin.** `ts-fsrs` is pinned to `6.0.0` with no range, so a default-parameter change in a newer release cannot silently alter every historical replay. Library-default parameters and learning steps are used.
- **No fuzz.** The scheduler is created with `enableFuzz: false`.
- **Settings travel with the event.** Each event carries the target retention and IANA time zone in force when the review happened, and replay uses those values per event. Replay takes no settings argument, so changing retention or travelling never rewrites history. The day an event belongs to is computed from its own time zone.
- **Sort order.** Replay removes duplicate ids, then sorts by review instant in epoch milliseconds (offsets differ, so strings do not compare), then by id. Two events with the same id and different contents throw.
- **No hidden inputs.** Core has an ESLint rule against `Date.now`, `Math.random` and `new Date()` with no argument. The runner takes its clock and id generator as arguments.
- **Golden fixture.** A checked-in sequence of about 20 events and its expected final state fails visibly if an upgrade changes scheduling.

## Rationale
Determinism is what makes client-first scheduling safe. If the server's replay could differ from the client's, the "server wins" rule would make cards jump after every sync.

## Consequences
- Upgrading `ts-fsrs` needs a new decision record, a deliberate golden-fixture update and a plan for existing users' cards.
- Property tests cover permutation, batching, duplication, late events, and changes of retention or time zone mid-log.
- A rating is stored in the event, so replay never depends on the median response time that produced it.
