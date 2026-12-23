from __future__ import annotations

import json

from content_pipeline.canonical import SEED_FORMAT
from content_pipeline.context import PipelineContext


def run(ctx: PipelineContext) -> PipelineContext:
    payload = json.loads(ctx.output_path.read_text(encoding="utf-8"))
    if payload.get("format") != SEED_FORMAT:
        raise ValueError(f"Expected format {SEED_FORMAT!r}, got {payload.get('format')!r}")
    for key in ("sources", "units", "entries", "kanji", "cards"):
        if not isinstance(payload.get(key), list):
            raise ValueError(f"Expected {key!r} to be a list in emitted seed JSON")
    ctx.completed_stages.append("stage7_validate")
    return ctx
