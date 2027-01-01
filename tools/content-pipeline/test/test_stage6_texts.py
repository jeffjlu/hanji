from __future__ import annotations

from pathlib import Path

import pytest

from content_pipeline.context import PipelineContext
from content_pipeline.stages.stage6_texts import _lookup_entry, build_graded_texts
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
    assert doc["coverage"]["totalTokens"] == 2
    assert doc["coverage"]["knownTokens"] == 2
    assert doc["coverage"]["coverageRatio"] == 1.0
    assert doc["sentences"][0]["tokens"][0]["entry"] == "水|みず"
    assert doc["sentences"][0]["tokens"][1]["excludeFromCoverage"] is True
    assert doc["sentences"][0]["tokens"][3]["excludeFromCoverage"] is True
    assert doc["noAudioReason"].startswith("missing_audio_backend:")


def test_build_graded_texts_excludes_unmatched_grammar_and_numeric_compounds(
    tmp_path: Path,
) -> None:
    entries = [
        {"script": "行く", "reading": "いく", "gloss": ["to go"], "unit": "transit"},
        {"script": "一", "reading": "いち", "gloss": ["one"], "unit": "numbers-prices-time"},
    ]
    text = {
        "slug": "exclusion-rules",
        "titleJa": "テスト",
        "titleEn": "Test",
        "unitSlug": "transit",
        "machineDrafted": True,
        "sentences": [
            {
                "text": "一で行きますください三百円博物館。",
                "tokens": [
                    {"surface": "一", "reading": "いち", "gloss": "one"},
                    {"surface": "で", "reading": "で", "gloss": "by"},
                    {"surface": "行きます", "reading": "いきます", "gloss": "go"},
                    {"surface": "ください", "reading": "ください", "gloss": "please"},
                    {"surface": "三百円", "reading": "さんびゃくえん", "gloss": "300 yen"},
                    {"surface": "博物館", "reading": "はくぶつかん", "gloss": "museum"},
                    {"surface": "。", "reading": "。", "gloss": "", "isPunctuation": True},
                ],
            }
        ],
    }
    doc = build_graded_texts([text], entries, audio_dir=tmp_path / "audio")[0]
    tokens = doc["sentences"][0]["tokens"]

    assert tokens[0]["entry"] == "一|いち"
    assert "excludeFromCoverage" not in tokens[0]
    assert tokens[1]["excludeFromCoverage"] is True
    assert tokens[2]["entry"] == "行く|いく"
    assert "excludeFromCoverage" not in tokens[2]
    assert tokens[3]["excludeFromCoverage"] is True
    assert tokens[4]["excludeFromCoverage"] is True
    assert "excludeFromCoverage" not in tokens[5]
    assert tokens[6]["excludeFromCoverage"] is True

    assert doc["coverage"]["totalTokens"] == 3
    assert doc["coverage"]["knownTokens"] == 2
    assert doc["coverage"]["unknownTokens"] == 1
    assert doc["coverage"]["uniqueUnknownCount"] == 1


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


def test_does_not_link_compound_to_its_last_part():
    index = {
        "by_surface": {"円": "円|えん"},
        "by_reading": {},
        "by_norm_pos": {("円", "名詞"): "円|えん"},
        "by_norm": {"円": "円|えん"},
    }
    parts = [{"normalized": n, "pos": ["名詞", "普通名詞"]} for n in ("二", "百", "円")]
    assert _lookup_entry("二百円", "にひゃくえん", parts, index) is None


def test_does_not_link_particle_or_wrong_reading():
    index = {
        "by_surface": {"十分": "十分|じゅうぶん"},
        "by_reading": {"に": "二|に"},
        "by_norm_pos": {},
        "by_norm": {"十分": "十分|じゅうぶん"},
    }
    particle = [{"normalized": "に", "pos": ["助詞"]}]
    word = [{"normalized": "十分", "pos": ["名詞"]}]
    assert _lookup_entry("に", "に", particle, index) is None
    assert _lookup_entry("十分", "じゅっぷん", word, index) is None


def test_ruby_segments_for_mixed_words() -> None:
    from content_pipeline.stages.stage6_texts import ruby_segments, validate_ruby_segments

    cases = [
        (
            "歩きます",
            "あるきます",
            [{"text": "歩", "reading": "ある"}, {"text": "きます"}],
        ),
        (
            "入り口",
            "いりぐち",
            [
                {"text": "入", "reading": "い"},
                {"text": "り"},
                {"text": "口", "reading": "ぐち"},
            ],
        ),
        (
            "お願いします",
            "おねがいします",
            [
                {"text": "お"},
                {"text": "願", "reading": "ねが"},
                {"text": "いします"},
            ],
        ),
    ]
    for surface, reading, expected in cases:
        actual = ruby_segments(surface, reading)
        assert actual == expected
        validate_ruby_segments(surface, reading, actual)


def test_ruby_segments_returns_none_for_all_kanji_or_kana() -> None:
    from content_pipeline.stages.stage6_texts import ruby_segments

    assert ruby_segments("駅", "えき") is None
    assert ruby_segments("友達", "ともだち") is None
    assert ruby_segments("定期券", "ていきけん") is None
    assert ruby_segments("すみません", "すみません") is None


def test_validate_ruby_segments_rejects_invalid_splits() -> None:
    import pytest

    from content_pipeline.stages.stage6_texts import validate_ruby_segments

    with pytest.raises(ValueError, match="missing a reading"):
        validate_ruby_segments("歩きます", "あるきます", [{"text": "歩"}, {"text": "きます"}])

    with pytest.raises(ValueError, match="must not have a reading"):
        validate_ruby_segments(
            "歩きます",
            "あるきます",
            [{"text": "歩", "reading": "ある"}, {"text": "きます", "reading": "きます"}],
        )

    with pytest.raises(ValueError, match="does not match reading"):
        validate_ruby_segments(
            "歩きます",
            "あるきます",
            [{"text": "歩", "reading": "い"}, {"text": "きます"}],
        )


def test_build_graded_texts_preserves_handwritten_ruby_segments(tmp_path: Path) -> None:
    text = {
        "slug": "override-story",
        "titleJa": "テスト",
        "titleEn": "Test",
        "unitSlug": "food-and-drink",
        "machineDrafted": True,
        "sentences": [
            {
                "text": "歩きます。",
                "tokens": [
                    {
                        "surface": "歩きます",
                        "reading": "あるきます",
                        "gloss": "walk",
                        "rubySegments": [
                            {"text": "歩", "reading": "ある"},
                            {"text": "きます"},
                        ],
                    },
                    {"surface": "。", "reading": "。", "gloss": "", "isPunctuation": True},
                ],
            }
        ],
    }

    doc = build_graded_texts([text], _sample_entries(), audio_dir=tmp_path / "audio")[0]
    assert doc["sentences"][0]["tokens"][0]["rubySegments"] == [
        {"text": "歩", "reading": "ある"},
        {"text": "きます"},
    ]


def test_stage6_run_concatenates_multiple_sentences(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen_texts: list[str] = []
    concat_calls: list[tuple[list[Path], Path]] = []

    def fake_synth(text: str, voice: str, out_path: Path) -> None:
        seen_texts.append(text)
        out_path.write_bytes(b"ogg")

    def fake_concat(
        segment_paths: list[Path], out_path: Path, *, pause_seconds: float = 0.6
    ) -> None:
        concat_calls.append((list(segment_paths), out_path))
        out_path.write_bytes(b"joined-ogg")

    monkeypatch.setattr(
        "content_pipeline.stages.stage6_texts._concat_with_silence",
        fake_concat,
    )

    multi = _sample_text()
    multi["sentences"] = [
        {
            "text": "水を飲む。",
            "tokens": [
                {"surface": "水", "reading": "みず", "gloss": "water"},
                {"surface": "を", "reading": "を", "gloss": "object marker"},
                {"surface": "飲む", "reading": "のむ", "gloss": "to drink"},
                {"surface": "。", "reading": "。", "gloss": "", "isPunctuation": True},
            ],
        },
        {
            "text": "茶を飲む。",
            "tokens": [
                {"surface": "茶", "reading": "ちゃ", "gloss": "tea"},
                {"surface": "を", "reading": "を", "gloss": "object marker"},
                {"surface": "飲む", "reading": "のむ", "gloss": "to drink"},
                {"surface": "。", "reading": "。", "gloss": "", "isPunctuation": True},
            ],
        },
    ]

    ctx = PipelineContext(input_dir=tmp_path, output_path=tmp_path / "seed.json")
    ctx.data["entries"] = _sample_entries()
    ctx.data["texts"] = [multi]

    run_stage6(ctx, audio_dir=tmp_path / "audio", synthesizer=fake_synth)

    assert "水を飲む。" in seen_texts
    assert "茶を飲む。" in seen_texts
    assert len(concat_calls) == 2
    assert all(len(segs) == 2 for segs, _ in concat_calls)
