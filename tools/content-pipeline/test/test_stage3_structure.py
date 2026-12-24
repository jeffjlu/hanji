from __future__ import annotations

import pytest

from content_pipeline.stages.stage3_structure import (
    UNIT_ZERO_SLUG,
    build_cards,
    check_distractor_eligibility,
    order_entries,
    order_kanji,
    structure_units,
    validate_card_positions,
)
from content_pipeline.validation import ValidationError


def _entry(
    script: str,
    reading: str,
    gloss: list[str],
    pos: str = "noun",
    freq_rank: int = 10,
    unit: str = "food-and-drink",
) -> dict[str, object]:
    return {
        "script": script,
        "reading": reading,
        "gloss": gloss,
        "pos": pos,
        "freqRank": freq_rank,
        "unit": unit,
        "source": "jmdict-e",
    }


def test_order_entries_and_kanji_by_freq_rank() -> None:
    entries = [
        _entry("茶", "ちゃ", ["tea"], freq_rank=20),
        _entry("水", "みず", ["water"], freq_rank=5),
        _entry("飯", "めし", ["meal"], freq_rank=5),
    ]
    ordered = order_entries(entries)
    assert [e["script"] for e in ordered] == ["水", "飯", "茶"]

    kanji = [
        {"glyph": "茶", "freqRank": 50},
        {"glyph": "水", "freqRank": 10},
    ]
    assert [k["glyph"] for k in order_kanji(kanji)] == ["水", "茶"]


def test_structure_units_keeps_unit_zero_at_position_zero() -> None:
    entries = [
        _entry("あ", "あ", ["a"], pos="kana", freq_rank=1, unit=UNIT_ZERO_SLUG),
        _entry("水", "みず", ["water"], pos="noun", freq_rank=10, unit="food-and-drink"),
    ]
    units = structure_units([], entries)
    assert units == [
        {"slug": UNIT_ZERO_SLUG, "title": "Hiragana Basics", "position": 0},
        {"slug": "food-and-drink", "title": "Food And Drink", "position": 1},
    ]


def test_structure_units_rejects_duplicate_unit_positions() -> None:
    with pytest.raises(ValidationError, match="Duplicate unit position 1"):
        structure_units(
            [
                {"slug": "food-and-drink", "title": "Food", "position": 1},
                {"slug": "transit", "title": "Transit", "position": 1},
            ],
            [],
        )


def test_distractor_eligibility_passes_when_three_exist() -> None:
    entries = [
        _entry("水", "みず", ["water"], freq_rank=10),
        _entry("茶", "ちゃ", ["tea"], freq_rank=20),
        _entry("飯", "めし", ["meal"], freq_rank=30),
        _entry("パン", "ぱん", ["bread"], freq_rank=40),
    ]
    counts = check_distractor_eligibility(entries)
    assert all(count == 3 for count in counts.values())


def test_distractor_eligibility_fails_with_fewer_than_three() -> None:
    entries = [
        _entry("水", "みず", ["water"], pos="noun", freq_rank=10),
        _entry("茶", "ちゃ", ["tea"], pos="noun", freq_rank=20),
        _entry("食べる", "たべる", ["to eat"], pos="verb", freq_rank=30),
    ]
    with pytest.raises(ValidationError, match="Distractor eligibility check failed"):
        check_distractor_eligibility(entries)


def test_distractor_eligibility_excludes_overlapping_glosses() -> None:
    entries = [
        _entry("水", "みず", ["water"], freq_rank=10),
        _entry("冷水", "れいすい", ["Water"], freq_rank=15),
        _entry("茶", "ちゃ", ["tea"], freq_rank=20),
        _entry("飯", "めし", ["meal"], freq_rank=30),
    ]
    with pytest.raises(ValidationError, match="only 2 eligible distractor"):
        check_distractor_eligibility(entries)


def test_validate_card_positions_fails_on_collision() -> None:
    with pytest.raises(ValidationError, match="Duplicate card position 1 in unit 'food-and-drink'"):
        validate_card_positions(
            [
                {"unit": "food-and-drink", "position": 1, "kind": "recognition"},
                {"unit": "food-and-drink", "position": 1, "kind": "production"},
            ]
        )


def test_build_cards_assigns_sequential_positions_per_unit() -> None:
    entries = [
        _entry("水", "みず", ["water"], freq_rank=5, unit="food-and-drink"),
        _entry("茶", "ちゃ", ["tea"], freq_rank=10, unit="food-and-drink"),
    ]
    cards = build_cards(entries, [{"glyph": "水", "freqRank": 1}])
    assert [c["position"] for c in cards] == [1, 2, 3, 4, 5]
    assert [c["kind"] for c in cards] == [
        "recognition",
        "production",
        "recognition",
        "production",
        "kanji",
    ]
