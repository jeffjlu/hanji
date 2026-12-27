from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from content_pipeline.canonical import SEED_FORMAT


@dataclass
class PipelineContext:
    input_dir: Path
    output_path: Path
    audio_dir: Path | None = None
    data: dict[str, Any] = field(
        default_factory=lambda: {
            "format": SEED_FORMAT,
            "sources": [],
            "units": [],
            "entries": [],
            "kanji": [],
            "cards": [],
        }
    )
    completed_stages: list[str] = field(default_factory=list)
