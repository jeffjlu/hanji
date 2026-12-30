from content_pipeline.stages.stage1_ingest import run as run_stage1
from content_pipeline.stages.stage2_normalise import run as run_stage2
from content_pipeline.stages.stage3_structure import run as run_stage3
from content_pipeline.stages.stage4_audio import run as run_stage4
from content_pipeline.stages.stage5_emit import run as run_stage5
from content_pipeline.stages.stage6_texts import run as run_stage6
from content_pipeline.stages.stage7_validate import run as run_stage7

ORDERED_STAGES = [
    ("stage1_ingest", run_stage1),
    ("stage2_normalise", run_stage2),
    ("stage3_structure", run_stage3),
    ("stage4_audio", run_stage4),
    ("stage6_texts", run_stage6),
    ("stage5_emit", run_stage5),
    ("stage7_validate", run_stage7),
]

__all__ = ["ORDERED_STAGES"]
