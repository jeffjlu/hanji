from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from content_pipeline.stages.stage7_validate import validate_seed_file, validate_seed_payload
from content_pipeline.validation import ValidationError


def _valid_payload() -> dict[str, Any]:
    return {
        "format": "hanji-seed/1",
        "language": "ja",
        "sources": [
            {
                "id": "jmdict-e",
                "kind": "dataset",
                "name": "JMdict_e (EDRDG)",
                "version": "2026-12-01",
                "date": "2026-12-01",
                "licence": "CC BY-SA 4.0",
                "url": "https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project",
                "attribution": "JMdict_e is the property of the EDRDG.",
            }
        ],
        "units": [{"slug": "food-and-drink", "position": 1, "title": "Food and drink"}],
        "entries": [
            {
                "script": "水",
                "reading": "みず",
                "pos": "noun",
                "gloss": ["water"],
                "freqRank": 1,
                "sourceId": "jmdict-e",
                "audioUrl": "/audio/abc123_jf_alpha.mp3",
                "audioUrls": {
                    "jf_alpha": "/audio/abc123_jf_alpha.mp3",
                    "jm_kumo": "/audio/def456_jm_kumo.mp3",
                },
            }
        ],
        "kanji": [
            {
                "glyph": "水",
                "onReadings": ["スイ"],
                "kunReadings": ["みず"],
                "gloss": ["water"],
                "freqRank": 1,
                "sourceId": "jmdict-e",
            }
        ],
        "cards": [],
    }


def test_validate_seed_payload_accepts_valid_seed() -> None:
    validate_seed_payload(_valid_payload())


@pytest.mark.parametrize(
    "missing_field",
    ["licence", "attribution", "version", "date"],
)
def test_validate_fails_on_missing_source_metadata(missing_field: str) -> None:
    payload = _valid_payload()
    payload["sources"][0][missing_field] = ""
    with pytest.raises(ValidationError, match=missing_field):
        validate_seed_payload(payload)


def test_validate_fails_on_unknown_source_reference_for_entry() -> None:
    payload = _valid_payload()
    payload["entries"][0]["sourceId"] = "nonexistent-source"
    with pytest.raises(ValidationError, match="unknown source 'nonexistent-source'"):
        validate_seed_payload(payload)


def test_validate_fails_on_unknown_source_reference_for_kanji() -> None:
    payload = _valid_payload()
    payload["kanji"][0]["sourceId"] = "missing-kanjidic"
    with pytest.raises(ValidationError, match="unknown source 'missing-kanjidic'"):
        validate_seed_payload(payload)


def test_validate_fails_when_entry_has_neither_audio_nor_flag() -> None:
    payload = _valid_payload()
    payload["entries"][0].pop("audioUrl")
    payload["entries"][0].pop("audioUrls")
    with pytest.raises(ValidationError, match="noAudioReason"):
        validate_seed_payload(payload)


def test_validate_accepts_entry_with_explicit_no_audio_reason() -> None:
    payload = _valid_payload()
    payload["entries"][0].pop("audioUrl")
    payload["entries"][0].pop("audioUrls")
    payload["entries"][0]["noAudioReason"] = "tts-unavailable-in-ci"
    validate_seed_payload(payload)


def test_validate_fails_on_non_single_origin_audio_path() -> None:
    payload = _valid_payload()
    payload["entries"][0]["audioUrl"] = "https://cdn.example.com/water.mp3"
    with pytest.raises(ValidationError, match="single-origin '/audio/'"):
        validate_seed_payload(payload)


def test_validate_seed_file_reads_emitted_json(tmp_path: Path) -> None:
    seed_path = tmp_path / "seed.json"
    seed_path.write_text(json.dumps(_valid_payload()), encoding="utf-8")
    loaded = validate_seed_file(seed_path)
    assert loaded["language"] == "ja"
