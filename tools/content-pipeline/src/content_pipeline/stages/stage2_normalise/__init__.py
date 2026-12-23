from __future__ import annotations

from content_pipeline.canonical import nfc_normalize
from content_pipeline.context import PipelineContext


def run(ctx: PipelineContext) -> PipelineContext:
    ctx.data = nfc_normalize(ctx.data)
    ctx.completed_stages.append("stage2_normalise")
    return ctx
