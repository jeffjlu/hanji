# 0011 — Audio pipeline and per-unit offline caching

## Status
Accepted

## Context
Phase 3 adds two-voice Japanese pronunciation audio (`jf_alpha` and `jm_kumo`) and brings forward Phase 2's deferred per-unit offline audio downloads. All audio must stay within Artifact Registry's 0.5 GB free tier while still working offline on mobile browsers.

## Decision
- **Two-voice synthesis with short-utterance fallback.** Vocabulary uses Kokoro-82M (`jf_alpha`, `jm_kumo`) via `stage4_audio`. Single-mora `hiragana-basics` clips use pre-generated VOICEVOX Nemo clips mapped to the same `*_jf_alpha.ogg` and `*_jm_kumo.ogg` filenames under `apps/web/public/audio/`.
- **Static single-origin serving.** Audio files are written as `.ogg` assets under `apps/web/public/audio/` and served from the same origin as the app and `/api/v1/sync`.
- **Per-unit Cache Storage (`hanji-audio-v1`).** `apps/web/src/lib/audio/audio-cache.ts` manages audio downloads, byte accounting, and removal through the store layer with no direct Dexie access in React components.
- **Safe removal.** Removing a unit's offline audio deletes only that unit's URLs from `hanji-audio-v1` and its `offline_unit:<slug>` metadata row; `userCards` and `outbox` are never touched.
- **Offline playback feedback.** `canPlayAudioOffline(url)` checks `navigator.onLine` and Cache Storage so uncached clips show clear offline feedback instead of failing silently.

## Rationale
Per-unit Cache Storage keeps initial app load lightweight while letting learners download only the units they need for travel. Single-origin static serving avoids separate object-storage CORS setup.

## Consequences
- Every entry in `seed.json` must carry populated `audioUrl` / `audioUrls` or an explicit `noAudioReason`.
- Container image size (including `apps/web/public/audio/`) must be checked on releases to stay under Artifact Registry's 0.5 GB free tier.
- Account deletion in Phase 4 (`DELETE /me`) must clear both `hanji-<userId>` and `hanji-audio-v1`.