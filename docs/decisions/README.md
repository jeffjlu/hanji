# Decision log

Architecture and product decision records for Hanji, written in the team's own words.

Each record is numbered `NNNN-slug.md` and explains one choice, the alternatives considered, and why the option was taken. Decision records are added as the project progresses.

## Records

- `0001-monorepo-typescript.md` — TypeScript monorepo (accepted)
- `0002-auth-and-single-origin.md` — session design, invite-only registration, Origin check, single-origin deployment (accepted)
- `0003-postgres-18.md` — PostgreSQL 18 for the local database (accepted)
- `0004-fsrs.md` — FSRS v6 (ts-fsrs 6.0.0) (accepted)
- `0005-event-sourced-review-log.md` — append-only review log as the source of truth (accepted)
- `0006-fsrs-determinism.md` — exact pin, no fuzz, per-event retention and time zone, sort order, golden fixture (accepted)
- `0007-per-user-sync-sequence.md` — per-user sequence under a row lock (accepted)
- `0008-local-first-store-and-merge-rule.md` — per-user Dexie store, draft/ready outbox, server-wins merge with dirty-card exception (accepted)
- `0009-single-origin-hosting-and-release.md` — Cloud Run + Neon Postgres 18, tsx runtime, idempotent release job (accepted)
- `0010-datasets-licences-and-tts.md` — MIT vs CC BY-SA 4.0 split, JMdict/KANJIDIC2/SudachiPy licences, Kokoro-82M TTS with VOICEVOX Nemo fallback (accepted)
- `0011-audio-pipeline-and-audio-caching.md` — Kokoro-82M + VOICEVOX Nemo fallback, static single-origin .ogg audio, per-unit `hanji-audio-v1` Cache Storage (accepted)
- `0012-xp-streak-and-readiness.md` — XP only for due and new cards, daily streak by timezone, trip readiness by  (accepted)
- `0013-account-deletion-and-export.md` — full data wipe on account deletion, RFC 4180 CSV export (accepted)
- `0014-pitch-accent-data-and-v1-scope.md` — Kanjium pitch-accent table only (CC BY-SA 4.0) (accepted)