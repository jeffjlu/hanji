from __future__ import annotations

import ast
import unicodedata
from pathlib import Path

from content_pipeline.canonical import SEED_FORMAT, canonical_json_bytes, nfc_normalize
from content_pipeline.run_pipeline import run_pipeline
from content_pipeline.stages import ORDERED_STAGES

FORBIDDEN_WALL_CLOCK_CALLS = {
    ("datetime", "now"),
    ("datetime", "utcnow"),
    ("date", "today"),
    ("time", "time"),
    ("time", "monotonic"),
}


def test_stage_order_reserves_stage_6() -> None:
    names = [name for name, _ in ORDERED_STAGES]
    assert names == [
        "stage1_ingest",
        "stage2_normalise",
        "stage3_structure",
        "stage4_audio",
        "stage5_emit",
        "stage7_validate",
    ]


def test_run_pipeline_is_byte_identical_across_runs(tmp_path: Path) -> None:
    input_dir = tmp_path / "inputs"
    input_dir.mkdir()
    out_a = tmp_path / "run_a" / "seed.json"
    out_b = tmp_path / "run_b" / "seed.json"

    ctx_a = run_pipeline(input_dir=input_dir, output_path=out_a)
    ctx_b = run_pipeline(input_dir=input_dir, output_path=out_b)

    assert ctx_a.completed_stages == ctx_b.completed_stages
    assert out_a.read_bytes() == out_b.read_bytes()


def test_nfc_normalize_handles_nfd_japanese_text() -> None:
    nfd = unicodedata.normalize("NFD", "がっこう")
    assert nfc_normalize(nfd) == "がっこう"


def test_canonical_json_bytes_sorts_deterministically() -> None:
    a = {
        "format": SEED_FORMAT,
        "units": [{"slug": "food", "position": 2}, {"slug": "basics", "position": 1}],
        "entries": [
            {"script": "水", "reading": "みず", "freqRank": 2},
            {"script": "茶", "reading": "ちゃ", "freqRank": 1},
        ],
        "sources": [],
        "kanji": [],
        "cards": [],
    }
    b = {
        "cards": [],
        "kanji": [],
        "sources": [],
        "entries": list(reversed(a["entries"])),
        "units": list(reversed(a["units"])),
        "format": SEED_FORMAT,
    }
    assert canonical_json_bytes(a) == canonical_json_bytes(b)


def test_pipeline_does_not_use_wall_clock_calls() -> None:
    src_root = Path(__file__).resolve().parents[1] / "src" / "content_pipeline"
    for py_file in sorted(src_root.rglob("*.py")):
        tree = ast.parse(py_file.read_text(encoding="utf-8"), filename=str(py_file))
        for node in ast.walk(tree):
            if (
                isinstance(node, ast.Call)
                and isinstance(node.func, ast.Attribute)
                and isinstance(node.func.value, ast.Name)
            ):
                pair = (node.func.value.id, node.func.attr)
                assert pair not in FORBIDDEN_WALL_CLOCK_CALLS, (
                    f"Forbidden wall-clock call {pair} in {py_file}"
                )
