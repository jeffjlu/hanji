from __future__ import annotations

from pathlib import Path

import pytest

from content_pipeline.context import PipelineContext
from content_pipeline.stages.stage6_texts import build_graded_texts
from content_pipeline.stages.stage6_texts import run as run_stage6
from content_pipeline.stages.stage7_validate import validate_texts
from content_pipeline.validation import ValidationError


def _sample_entries() -> list[dict[str, object]]:
    return [
        {"script": "水", "reading": "みず", "gloss": ["water"], "unit": "food-and-drink"},
        {"script": "飲む", "reading": "のむ", "gloss": ["to drink"], "unit": "food-and-drink"},
    ]


def _sample_text() -> dict[str, object]:
    return {
        "slug": "food-story-1",
        "titleJa": "水を飲む",
        "titleEn": "Drinking water",
        "unitSlug": "food-and-drink",
        "machineDrafted": True,
        "sentences": [
            {
                "text": "水を飲む。",
                "tokens": [
                    {"surface": "水", "reading": "みず", "gloss": "water"},
                    {"surface": "を", "reading": "を", "gloss": "object marker"},
                    {"surface": "飲む", "reading": "のむ", "gloss": "to drink"},
                    {"surface": "。", "reading": "。", "gloss": "", "isPunctuation": True},
                ],
            }
        ],
    }


def test_build_graded_texts_links_entries_and_computes_coverage(tmp_path: Path) -> None:
    texts = build_graded_texts(
        [_sample_text()],
        _sample_entries(),
        audio_dir=tmp_path / "audio",
    )
    assert len(texts) == 1
    doc = texts[0]
    assert doc["machineDrafted"] is True
    assert doc["coverage"]["totalTokens"] == 3
    assert doc["coverage"]["knownTokens"] == 2
    assert doc["coverage"]["coverageRatio"] == 0.6667
    assert doc["sentences"][0]["tokens"][0]["entry"] == "水|みず"
    assert doc["noAudioReason"].startswith("missing_audio_backend:")


def test_stage6_run_with_synthesizer_emits_audio_urls(tmp_path: Path) -> None:
    def fake_synth(text: str, voice: str, out_path: Path) -> None:
        out_path.write_bytes(b"ogg")

    ctx = PipelineContext(input_dir=tmp_path, output_path=tmp_path / "seed.json")
    ctx.data["entries"] = _sample_entries()
    ctx.data["texts"] = [_sample_text()]

    run_stage6(ctx, audio_dir=tmp_path / "audio", synthesizer=fake_synth)
    assert "stage6_texts" in ctx.completed_stages
    doc = ctx.data["texts"][0]
    assert str(doc["audioUrl"]).startswith("/audio/")
    assert doc["noAudioReason"] is None


def test_validate_texts_rejects_missing_machine_drafted_flag() -> None:
    bad = _sample_text()
    bad["machineDrafted"] = False
    bad["coverage"] = {"totalTokens": 3, "knownTokens": 2}
    bad["noAudioReason"] = "test-fixture"
    with pytest.raises(ValidationError, match="machineDrafted"):
        validate_texts([bad], known_unit_slugs={"food-and-drink"})


def test_validate_texts_rejects_external_audio_url() -> None:
    bad = _sample_text()
    bad["coverage"] = {"totalTokens": 3, "knownTokens": 2}
    bad["audioUrl"] = "https://example.com/audio.ogg"
    with pytest.raises(ValidationError, match="/audio/"):
        validate_texts([bad], known_unit_slugs={"food-and-drink"})
