from __future__ import annotations

import json
from collections import Counter
from pathlib import Path

from content_pipeline.canonical import SEED_FORMAT
from content_pipeline.stages.stage5_emit import build_seed_payload, write_seed_file
from content_pipeline.validation import (
    validate_entry,
    validate_kanji,
    validate_source_metadata,
)

SCENARIO_FILE = Path(__file__).resolve().parents[1] / "data" / "scenarios" / "food-and-drink.json"


def _load_scenario() -> dict:
    return json.loads(SCENARIO_FILE.read_text(encoding="utf-8"))


def test_food_and_drink_scenario_passes_validation() -> None:
    data = _load_scenario()
    assert data["format"] == SEED_FORMAT

    sources = [validate_source_metadata(s) for s in data["sources"]]
    source_ids = {s["id"] for s in sources}
    assert {"jmdict-e", "kanjidic2"}.issubset(source_ids)

    entries = [validate_entry(e, source_ids) for e in data["entries"]]
    kanji = [validate_kanji(k, source_ids) for k in data["kanji"]]

    assert len(entries) == 60
    assert len(kanji) == 20


def test_food_and_drink_entries_have_three_eligible_distractors() -> None:
    data = _load_scenario()
    pos_counts = Counter(entry["pos"] for entry in data["entries"])
    for pos, count in pos_counts.items():
        assert count >= 4, f"POS {pos!r} has only {count} entries (need >= 4)"


def test_stage5_emit_writes_byte_identical_seed(tmp_path: Path) -> None:
    data = _load_scenario()
    cards = [
        {
            "kind": "recognition",
            "unit": entry["unit"],
            "position": idx + 1,
            "script": entry["script"],
            "reading": entry["reading"],
        }
        for idx, entry in enumerate(data["entries"])
    ]
    payload = build_seed_payload(
        sources=data["sources"],
        units=data["units"],
        entries=data["entries"],
        kanji=data["kanji"],
        cards=cards,
    )

    out_a = tmp_path / "seed-a.json"
    out_b = tmp_path / "seed-b.json"
    bytes_a = write_seed_file(payload, out_a)
    bytes_b = write_seed_file(payload, out_b)

    assert bytes_a == bytes_b
    assert out_a.read_bytes() == out_b.read_bytes()
