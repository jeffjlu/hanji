# Replay Benchmark

Measured with `tools/benchmarks/replay.ts` (deterministic seed `0x48414e4a`).

## Environment
- **Date:** 2026-12-23
- **Node.js:** v24.22.3
- **ts-fsrs:** 6.0.0
- **CPU / RAM:** Intel Core i5-12450H / 16GB DDR5
- **Postgres:** postgres:18-alpine (local Docker)

## Results

| Metric | Value |
| ------ | ----- |
| Dataset | 100,000 events across 2,000 cards |
| Checksum | `fc303767c4ac5733` |
| Full replay (in-memory) | `2526.8 ms` |
| Per-card replay (avg / p95) | `1.262 ms / 2.247 ms` |
| `syncForUser` (500 events, Postgres) | `585.5 ms` |