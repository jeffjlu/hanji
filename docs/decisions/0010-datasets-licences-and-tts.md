# 0010 — Datasets, licences, and TTS engine

## Status
Accepted

## Context
Phase 3 replaces the hand-written Phase 1 placeholder seed with real Japanese dictionary data, a frequency ordering, and offline-generated pronunciation audio. Before downloading or redistributing third-party content, Hanji needs a documented licence split between application code and derived data, a confirmed free/open-source TTS engine for two-voice static audio, and a `sources` metadata shape compatible with `packages/db`'s `seedSchema` and the future `/credits` page.

## Decision
- **Licence separation.** Application code stays under a permissive licence (**MIT**). Derived content data generated from share-alike sources lives in its own directory with its own **CC BY-SA 4.0** `LICENSE` file so obligations stay cleanly separated.
- **Dictionary and kanji data.** Use EDRDG's **JMdict_e** (English-only glosses) and **KANJIDIC2** under **CC BY-SA 4.0** (optionally **KRADFILE / RADKFILE** under the same EDRDG statement). **Kanjium** (CC BY-SA 4.0) is deferred to Phase 5 pitch accent and requires verifying its bundled sub-components before redistribution.
- **Frequency list.** Use **JMdict `nf` bands** as the v1 frequency rank because they ship with JMdict_e and add no new licence. Known weakness: newspaper-biased frequency.
- **Build-time tokenizer.** Use **SudachiPy** (**Apache-2.0**) offline in the Python pipeline; nothing ships to the browser.
- **TTS engine (two-voice static audio).** Use **Kokoro-82M** (`kokoro` + `misaki[ja]`, **Apache-2.0**) offline at build time as the primary choice, with **`jf_alpha`** (female, no extra story attribution) and **`jm_kumo`** (male, requires CC BY attribution to `kumonoito`). Use **`VOICEVOX Nemo`** (requires explicit attribution) as the fallback for single-mora words. 
- **Attribution metadata.** Every third-party dataset and audio source is recorded in `seed.json`'s `sources` array (with `id`, `kind`, `name`, `version`, `date`, `licence`, `url`, and `attribution`) so `/credits` (P3-11) can render them directly.

## Rationale
Every selected dataset, tokenizer, and TTS engine is completely free ($0 licensing/API cost) and permits local build-time use and redistribution. Separating MIT application code from CC BY-SA 4.0 derived data satisfies Share-Alike without restricting the app itself. Kokoro-82M offers lightweight CPU inference, Apache-2.0 weights, and built-in male and female Japanese voices with minimal attribution overhead.

## Consequences
- `packages/db/seed/seed.json` stays on `"hand-written"` until the Phase 3 pipeline fetches pinned versions and populates the exact `version` and `date` fields.
- Single-word clips must fall back to `VOICEVOX Nemo` because very short utterances can be clipped or flat.
- Phase 3 (`P3-11`) must render every entry from `seed.json`'s `sources` array on `/credits` with version, date, licence, URL, and attribution text.
- Revisit the frequency list after v1 if JMdict's newspaper-biased `nf` bands mis-order everyday spoken vocabulary.