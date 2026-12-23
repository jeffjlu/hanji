from __future__ import annotations

from content_pipeline.context import PipelineContext


def run(ctx: PipelineContext) -> PipelineContext:
    ctx.completed_stages.append("stage4_audio")
    return ctx
