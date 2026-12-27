from __future__ import annotations

import argparse
from pathlib import Path

from content_pipeline.context import PipelineContext
from content_pipeline.stages import ORDERED_STAGES


def run_pipeline(
    input_dir: Path,
    output_path: Path,
    audio_dir: Path | None = None,
) -> PipelineContext:
    ctx = PipelineContext(input_dir=input_dir, output_path=output_path, audio_dir=audio_dir)
    for _stage_name, stage_fn in ORDERED_STAGES:
        ctx = stage_fn(ctx)
    return ctx


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Run the deterministic Hanji content pipeline (hanji-seed/1)."
    )
    parser.add_argument(
        "--input-dir",
        type=Path,
        default=Path("data/scenarios/food-and-drink.json"),
        help="Directory or scenario JSON file containing pinned input data.",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("dist/seed.json"),
        help="Output path for canonical hanji-seed/1 JSON.",
    )
    parser.add_argument(
        "--audio-dir",
        type=Path,
        default=None,
        help="Directory for static audio files (defaults to <output-dir>/audio).",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    run_pipeline(input_dir=args.input_dir, output_path=args.output, audio_dir=args.audio_dir)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
