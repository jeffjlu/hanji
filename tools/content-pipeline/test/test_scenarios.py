from __future__ import annotations

from pathlib import Path

import pytest

from content_pipeline.scenarios import (
    ScenarioValidationError,
    apply_scenarios,
    load_scenarios_csv,
)


def _make_entries(count: int, scenario: str) -> tuple[list[dict[str, object]], Path]:
    entries = [
        {
            "script": f"語{i}",
            "reading": f"ご{i}",
            "gloss": [f"word {i}"],
            "pos": "noun",
            "freqRank": i,
            "unit": scenario,
            "source": "jmdict-e",
        }
        for i in range(count)
    ]
    return entries, Path(f"{scenario}.csv")


def test_load_scenarios_csv_merges_duplicate_entries(tmp_path: Path) -> None:
    csv_path = tmp_path / "scenarios.csv"
    csv_path.write_text(
        "script,reading,scenario,tags\n"
        "駅,えき,transit,transit|directions\n"
        "駅,えき,directions,directions|travel\n",
        encoding="utf-8",
    )

    loaded = load_scenarios_csv(csv_path)
    assert loaded[("駅", "えき")] == {
        "scenario": "transit",
        "scenarioTags": ["transit", "directions", "travel"],
    }


def test_apply_scenarios_enforces_minimum_40_words(tmp_path: Path) -> None:
    csv_path = tmp_path / "scenarios.csv"
    lines = ["script,reading,scenario,tags"]
    for i in range(39):
        lines.append(f"語{i},ご{i},transit,transit")
    csv_path.write_text("\n".join(lines) + "\n", encoding="utf-8")

    scenarios = load_scenarios_csv(csv_path)
    entries, _ = _make_entries(39, "transit")

    with pytest.raises(ScenarioValidationError, match="transit=39"):
        apply_scenarios(entries, scenarios)


def test_apply_scenarios_passes_at_40_words(tmp_path: Path) -> None:
    csv_path = tmp_path / "scenarios.csv"
    lines = ["script,reading,scenario,tags"]
    for i in range(40):
        lines.append(f"語{i},ご{i},food-and-ordering,food-and-ordering")
    csv_path.write_text("\n".join(lines) + "\n", encoding="utf-8")

    scenarios = load_scenarios_csv(csv_path)
    entries, _ = _make_entries(40, "food-and-ordering")

    result = apply_scenarios(entries, scenarios)
    assert all(e["scenarioTags"] == ["food-and-ordering"] for e in result)
