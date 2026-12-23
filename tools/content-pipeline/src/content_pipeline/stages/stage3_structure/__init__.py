from __future__ import annotations

from content_pipeline.canonical import stable_sort_seed
from content_pipeline.context import PipelineContext


def run(ctx: PipelineContext) -> PipelineContext:
    ctx.data = stable_sort_seed(ctx.data)
    ctx.completed_stages.append("stage3_structure")
    return ctx
