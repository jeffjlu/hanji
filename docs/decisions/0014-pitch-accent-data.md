# 0014 — Pitch-accent data source

## Status
Accepted

## Context
Phase 5 adds visual pitch-accent notation on vocabulary cards and a graded reader on top of the Phase 3–4 core loop. Before importing any third-party pitch-accent dataset into `tools/content-pipeline`, its licence compatibility with the CC BY-SA 4.0 derived data directory (`JMdict_e`, `KANJIDIC2`) must be confirmed.

## Decision
- **Pitch-accent dataset.** Use **Kanjium** (`https://github.com/mifunetoshiro/kanjium`), extracting **only the pitch-accent table** matched by `(script, reading)`. Do not import or redistribute Kanjium's other bundled third-party components (Tatoeba, Wadoku, KanjiStrokeOrders, etc.).
- **Licence separation.** Kanjium's pitch-accent data is distributed under **CC BY-SA 4.0**, compatible with Hanji's derived data directory (`packages/db/seed/`). Application code stays **MIT**.
- **Attribution.** Record Kanjium in `seed.json`'s `sources` array (`id`, `kind: "dataset"`, `name`, `version`, `date`, `licence`, `url`, `attribution`) so `stage7_validate` enforces it and `/credits` renders it automatically.

## Rationale
Extracting only the pitch-accent table keeps provenance clean and avoids pulling in unrelated third-party licences. 

## Consequences
- No third-party pitch-accent data enters the repository until P5-04 fetches a pinned Kanjium commit and verifies its primary licence text and checksum.
- `packages/schemas` leaves `trials` out of `/sync` schemas.
- `stage7_validate` fails non-zero if the `kanjium` entry is missing from `seed.json`'s `sources` array.