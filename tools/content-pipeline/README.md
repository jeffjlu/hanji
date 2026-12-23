# Hanji content pipeline

Deterministic Python pipeline that produces `hanji-seed/1` JSON.

## Stages

- `stage1_ingest`: download or load pinned source files with checksums
- `stage2_normalise`: Unicode NFC normalisation and schema mapping
- `stage3_structure`: frequency ordering, unit grouping, and distractor checks
- `stage4_audio`: static pronunciation audio generation
- `stage5_emit`: write canonical `hanji-seed/1` JSON
- Stage 6 is reserved for Phase 5 graded texts
- `stage7_validate`: validate emitted seed structure and metadata