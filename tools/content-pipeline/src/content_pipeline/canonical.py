from __future__ import annotations

import json
import unicodedata
from typing import Any

SEED_FORMAT = "hanji-seed/1"
SEED_LANGUAGE = "ja"


def nfc_normalize(value: Any) -> Any:
    if isinstance(value, str):
        return unicodedata.normalize("NFC", value)
    if isinstance(value, list):
        return [nfc_normalize(item) for item in value]
    if isinstance(value, dict):
        return {
            unicodedata.normalize("NFC", str(k)): nfc_normalize(v)
            for k, v in sorted(value.items(), key=lambda pair: str(pair[0]))
        }
    return value


def stable_sort_seed(seed: dict[str, Any]) -> dict[str, Any]:
    normalized = nfc_normalize(seed)
    sources = sorted(
        normalized.get("sources", []),
        key=lambda item: (item.get("id", ""), item.get("name", "")),
    )
    units = sorted(
        normalized.get("units", []),
        key=lambda item: (item.get("position", 0), item.get("slug", "")),
    )
    entries = sorted(
        normalized.get("entries", []),
        key=lambda item: (
            item.get("freqRank", 0),
            item.get("script", ""),
            item.get("reading", ""),
        ),
    )
    kanji = sorted(
        normalized.get("kanji", []),
        key=lambda item: (item.get("freqRank", 0), item.get("glyph", "")),
    )
    cards = sorted(
        normalized.get("cards", []),
        key=lambda item: (
            item.get("unit", item.get("unitSlug", "")),
            item.get("position", 0),
            item.get("kind", ""),
            item.get("entry", item.get("kanji", item.get("id", ""))),
        ),
    )
    result: dict[str, Any] = {
        "format": normalized.get("format", SEED_FORMAT),
        "language": normalized.get("language", SEED_LANGUAGE),
        "sources": sources,
        "units": units,
        "entries": entries,
        "kanji": kanji,
        "cards": cards,
    }
    if "texts" in normalized and normalized["texts"] is not None:
        result["texts"] = sorted(
            normalized["texts"],
            key=lambda item: (item.get("unitSlug", ""), item.get("slug", "")),
        )
    return result


def canonical_json_bytes(payload: dict[str, Any]) -> bytes:
    sorted_payload = stable_sort_seed(payload)
    encoded = json.dumps(
        sorted_payload,
        ensure_ascii=False,
        sort_keys=True,
        indent=2,
        separators=(",", ": "),
    )
    return (encoded + "\n").encode("utf-8")
