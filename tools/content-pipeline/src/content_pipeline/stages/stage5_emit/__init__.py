from __future__ import annotations

from content_pipeline.canonical import canonical_json_bytes
from content_pipeline.context import PipelineContext


def run(ctx: PipelineContext) -> PipelineContext:
    ctx.output_path.parent.mkdir(parents=True, exist_ok=True)
    ctx.output_path.write_bytes(canonical_json_bytes(ctx.data))
    ctx.completed_stages.append("stage5_emit")
    return ctx
