from __future__ import annotations

import csv
from collections import Counter
from pathlib import Path
from typing import Any

REQUIRED_COLUMNS = ("script", "reading", "scenario", "tags")
MIN_WORDS_PER_SCENARIO = 40

V1_SCENARIOS = (
    "basics-and-greetings",
    "numbers-prices-time",
    "food-and-ordering",
    "transit",
    "lodging",
    "shopping-and-money",
    "directions",
    "health-and-emergencies",
)


class ScenarioValidationError(ValueError):
    """Raised when scenarios.csv is malformed or violates coverage thresholds."""


def load_scenarios_csv(path: Path) -> dict[tuple[str, str], dict[str, Any]]:
    if not path.is_file():
        raise ScenarioValidationError(f"scenarios.csv not found: {path}")

    mapping: dict[tuple[str, str], dict[str, Any]] = {}
    with path.open("r", encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames is None:
            raise ScenarioValidationError("scenarios.csv is empty")
        missing = [col for col in REQUIRED_COLUMNS if col not in reader.fieldnames]
        if missing:
            raise ScenarioValidationError(
                f"scenarios.csv missing required columns: {', '.join(missing)}"
            )

        for line_no, row in enumerate(reader, start=2):
            script = (row.get("script") or "").strip()
            reading = (row.get("reading") or "").strip()
            scenario = (row.get("scenario") or "").strip()
            raw_tags = (row.get("tags") or "").strip()

            if not script or not reading or not scenario:
                raise ScenarioValidationError(
                    f"Line {line_no}: script, reading, and scenario are required"
                )

            tags = [t.strip() for t in raw_tags.split("|") if t.strip()]
            if scenario not in tags:
                tags.insert(0, scenario)

            key = (script, reading)
            if key in mapping:
                existing_tags = mapping[key]["scenarioTags"]
                for tag in tags:
                    if tag not in existing_tags:
                        existing_tags.append(tag)
            else:
                mapping[key] = {
                    "scenario": scenario,
                    "scenarioTags": tags,
                }

    return mapping


def _to_hiragana(text: str) -> str:
    return "".join(chr(ord(ch) - 0x60) if 0x30A1 <= ord(ch) <= 0x30F6 else ch for ch in text)


def _to_katakana(text: str) -> str:
    return "".join(chr(ord(ch) + 0x60) if 0x3041 <= ord(ch) <= 0x3096 else ch for ch in text)


def lookup_scenario_meta(
    entry: dict[str, Any],
    scenarios: dict[tuple[str, str], dict[str, Any]],
) -> dict[str, Any] | None:
    script = entry["script"]
    reading = entry["reading"]
    hira = _to_hiragana(reading)
    kata = _to_katakana(reading)
    return (
        scenarios.get((script, reading))
        or scenarios.get((script, hira))
        or scenarios.get((script, kata))
        or scenarios.get((reading, reading))
        or scenarios.get((hira, hira))
        or scenarios.get((kata, kata))
    )


def apply_scenarios(
    entries: list[dict[str, Any]],
    scenarios: dict[tuple[str, str], dict[str, Any]],
    *,
    min_words_per_scenario: int = MIN_WORDS_PER_SCENARIO,
) -> list[dict[str, Any]]:
    scenario_counts: Counter[str] = Counter()

    for entry in entries:
        key = (entry["script"], entry["reading"])
        meta = scenarios.get(key)
        if meta is None:
            continue
        entry["scenarioTags"] = list(meta["scenarioTags"])
        for tag in meta["scenarioTags"]:
            scenario_counts[tag] += 1

    under_threshold = sorted(
        (tag, count) for tag, count in scenario_counts.items() if count < min_words_per_scenario
    )
    if under_threshold:
        details = ", ".join(f"{tag}={count}" for tag, count in under_threshold)
        raise ScenarioValidationError(
            f"Scenarios below minimum {min_words_per_scenario} tagged words: {details}"
        )

    return entries
