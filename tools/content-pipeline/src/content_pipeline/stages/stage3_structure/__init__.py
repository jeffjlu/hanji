from __future__ import annotations

from collections import defaultdict
from pathlib import Path
from typing import Any

from content_pipeline.context import PipelineContext
from content_pipeline.scenarios import apply_scenarios, load_scenarios_csv
from content_pipeline.validation import ValidationError, validate_slug

NUM_DISTRACTORS = 3
MAX_RANK_DISTANCE = 300
UNIT_ZERO_SLUG = "hiragana-basics"
CARD_KIND_ORDER: dict[str, int] = {
    "recognition": 0,
    "production": 1,
    "listening": 2,
    "kanji": 3,
}
HIRAGANA_BASICS: tuple[tuple[str, str], ...] = (
    ("あ", "a"),
    ("い", "i"),
    ("う", "u"),
    ("え", "e"),
    ("お", "o"),
    ("か", "ka"),
    ("き", "ki"),
    ("く", "ku"),
    ("け", "ke"),
    ("こ", "ko"),
    ("さ", "sa"),
    ("し", "shi"),
    ("す", "su"),
    ("せ", "se"),
    ("そ", "so"),
    ("た", "ta"),
    ("ち", "chi"),
    ("つ", "tsu"),
    ("て", "te"),
    ("と", "to"),
    ("な", "na"),
    ("に", "ni"),
    ("ぬ", "nu"),
    ("ね", "ne"),
    ("の", "no"),
    ("は", "ha"),
    ("ひ", "hi"),
    ("ふ", "fu"),
    ("へ", "he"),
    ("ほ", "ho"),
    ("ま", "ma"),
    ("み", "mi"),
    ("む", "mu"),
    ("め", "me"),
    ("も", "mo"),
    ("や", "ya"),
    ("ゆ", "yu"),
    ("よ", "yo"),
    ("ら", "ra"),
    ("り", "ri"),
    ("る", "ru"),
    ("れ", "re"),
    ("ろ", "ro"),
    ("わ", "wa"),
    ("を", "wo"),
    ("ん", "n"),
)


def _normalise_gloss(value: str) -> str:
    return value.strip().lower()


def _glosses_overlap(a: dict[str, Any], b: dict[str, Any]) -> bool:
    seen = {_normalise_gloss(g) for g in a.get("gloss", [])}
    return any(_normalise_gloss(g) in seen for g in b.get("gloss", []))


def _entry_key(entry: dict[str, Any]) -> tuple[int, str, str, str]:
    return (
        int(entry["freqRank"]),
        str(entry["reading"]),
        str(entry["script"]),
        str(entry["unit"]),
    )


def _kanji_key(item: dict[str, Any]) -> tuple[int, str]:
    return (int(item["freqRank"]), str(item["glyph"]))


def order_entries(entries: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return sorted(entries, key=_entry_key)


def order_kanji(kanji_items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return sorted(kanji_items, key=_kanji_key)


def build_hiragana_basics_entries(source_id: str) -> list[dict[str, Any]]:
    return [
        {
            "script": kana,
            "reading": kana,
            "gloss": [romaji],
            "pos": "kana",
            "freqRank": rank,
            "unit": UNIT_ZERO_SLUG,
            "source": source_id,
        }
        for rank, (kana, romaji) in enumerate(HIRAGANA_BASICS, start=1)
    ]


def apply_curated_scenarios(
    entries: list[dict[str, Any]],
    scenarios_csv: Path,
) -> list[dict[str, Any]]:
    mapping = load_scenarios_csv(scenarios_csv)
    tagged = apply_scenarios(entries, mapping)
    curated: list[dict[str, Any]] = []
    for entry in tagged:
        key = (entry["script"], entry["reading"])
        meta = mapping.get(key)
        if meta is None:
            continue
        entry["unit"] = meta["scenario"]
        curated.append(entry)
    return curated


def select_curated_kanji(
    kanji_items: list[dict[str, Any]],
    entries: list[dict[str, Any]],
    *,
    limit: int = 200,
) -> list[dict[str, Any]]:
    needed_glyphs = {ch for entry in entries for ch in entry.get("script", "")}
    matched = [item for item in kanji_items if item.get("glyph") in needed_glyphs]
    matched.sort(key=lambda item: (item.get("freqRank", 999999), item["glyph"]))
    return matched[:limit]


def structure_units(
    units: list[dict[str, Any]],
    entries: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    by_slug: dict[str, dict[str, Any]] = {}
    for raw in units:
        slug = validate_slug(raw.get("slug"), "unit.slug")
        if slug in by_slug:
            raise ValidationError(f"Duplicate unit slug: {slug!r}")
        title = str(raw.get("title") or slug.replace("-", " ").title()).strip()
        if not title:
            raise ValidationError(f"unit.title: must be non-empty for unit {slug!r}")
        entry: dict[str, Any] = {"slug": slug, "title": title}
        if "position" in raw and raw["position"] is not None:
            pos = raw["position"]
            if not isinstance(pos, int) or isinstance(pos, bool) or pos < 0:
                raise ValidationError(
                    f"unit.position: must be a non-negative integer for unit {slug!r}, got {pos!r}"
                )
            entry["position"] = pos
        by_slug[slug] = entry

    for item in entries:
        slug = validate_slug(item.get("unit"), "entry.unit")
        if slug not in by_slug:
            by_slug[slug] = {
                "slug": slug,
                "title": slug.replace("-", " ").title(),
            }

    seen_positions: dict[int, str] = {}
    for slug in sorted(by_slug):
        unit = by_slug[slug]
        if "position" in unit:
            pos = unit["position"]
            if pos in seen_positions:
                raise ValidationError(
                    f"Duplicate unit position {pos}: used by {seen_positions[pos]!r} and {slug!r}"
                )
            seen_positions[pos] = slug

    if UNIT_ZERO_SLUG in by_slug and "position" not in by_slug[UNIT_ZERO_SLUG]:
        if 0 in seen_positions:
            raise ValidationError(
                f"Unit position 0 is already held by {seen_positions[0]!r}; "
                f"cannot reserve it for {UNIT_ZERO_SLUG!r}"
            )
        by_slug[UNIT_ZERO_SLUG]["position"] = 0
        seen_positions[0] = UNIT_ZERO_SLUG

    next_pos = 1
    for slug in sorted(by_slug):
        unit = by_slug[slug]
        if "position" not in unit:
            while next_pos in seen_positions:
                next_pos += 1
            unit["position"] = next_pos
            seen_positions[next_pos] = slug
            next_pos += 1

    return sorted(by_slug.values(), key=lambda u: (u["position"], u["slug"]))


def eligible_distractors(
    target: dict[str, Any],
    pool: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    candidates: list[dict[str, Any]] = []
    target_id = (target["script"], target["reading"])
    for candidate in pool:
        if (candidate["script"], candidate["reading"]) == target_id:
            continue
        if candidate["pos"] != target["pos"]:
            continue
        if _glosses_overlap(target, candidate):
            continue
        candidates.append(candidate)
    return sorted(
        candidates,
        key=lambda c: (
            abs(int(c["freqRank"]) - int(target["freqRank"])),
            _entry_key(c),
        ),
    )


def check_distractor_eligibility(
    entries: list[dict[str, Any]],
    *,
    min_distractors: int = NUM_DISTRACTORS,
) -> dict[tuple[str, str], int]:
    failures: list[str] = []
    counts: dict[tuple[str, str], int] = {}

    for target in entries:
        key = (str(target["script"]), str(target["reading"]))
        candidates = eligible_distractors(target, entries)
        chosen: list[dict[str, Any]] = []
        for candidate in candidates:
            if any(_glosses_overlap(d, candidate) for d in chosen):
                continue
            chosen.append(candidate)
            if len(chosen) == min_distractors:
                break
        counts[key] = len(chosen)
        if len(chosen) < min_distractors:
            failures.append(
                f"{target['script']} ({target['reading']}, pos={target['pos']}) "
                f"has only {len(chosen)} eligible distractor(s), needs {min_distractors}"
            )

    if failures:
        details = "; ".join(failures)
        raise ValidationError(f"Distractor eligibility check failed: {details}")

    return counts


def validate_card_positions(cards: list[dict[str, Any]]) -> None:
    seen: set[tuple[str, int]] = set()
    for card in cards:
        unit_slug = validate_slug(card.get("unit"), "card.unit")
        position = card.get("position")
        if not isinstance(position, int) or isinstance(position, bool) or position <= 0:
            raise ValidationError(
                f"card.position: must be a positive integer in unit {unit_slug!r}, got {position!r}"
            )
        key = (unit_slug, position)
        if key in seen:
            raise ValidationError(f"Duplicate card position {position} in unit {unit_slug!r}")
        seen.add(key)


def build_cards(
    entries: list[dict[str, Any]],
    kanji_items: list[dict[str, Any]],
    *,
    existing_cards: list[dict[str, Any]] | None = None,
    default_kanji_unit: str | None = None,
) -> list[dict[str, Any]]:
    if existing_cards:
        validate_card_positions(existing_cards)
        return sorted(
            existing_cards,
            key=lambda c: (
                str(c["unit"]),
                int(c["position"]),
                CARD_KIND_ORDER.get(str(c.get("kind", "")), 99),
            ),
        )

    per_unit: dict[str, list[dict[str, Any]]] = defaultdict(list)

    for entry in order_entries(entries):
        unit_slug = str(entry["unit"])
        kinds = ["recognition"] if entry.get("pos") == "kana" else ["recognition", "production"]
        if entry.get("audio"):
            kinds.append("listening")
        entry_ref = f"{entry['script']}|{entry['reading']}"
        for kind in kinds:
            per_unit[unit_slug].append(
                {
                    "kind": kind,
                    "unit": unit_slug,
                    "entry": entry_ref,
                }
            )

    if kanji_items:
        target_unit = default_kanji_unit
        if target_unit is None:
            non_zero = sorted({str(e["unit"]) for e in entries if e["unit"] != UNIT_ZERO_SLUG})
            target_unit = non_zero[0] if non_zero else UNIT_ZERO_SLUG

        first_unit_by_glyph: dict[str, str] = {}
        for entry in order_entries(entries):
            unit_slug = str(entry["unit"])
            if unit_slug == UNIT_ZERO_SLUG:
                continue
            for ch in str(entry["script"]):
                if ch not in first_unit_by_glyph:
                    first_unit_by_glyph[ch] = unit_slug

        for item in order_kanji(kanji_items):
            glyph = str(item["glyph"])
            unit_slug = str(item.get("unit") or first_unit_by_glyph.get(glyph) or target_unit)
            per_unit[unit_slug].append(
                {
                    "kind": "kanji",
                    "unit": unit_slug,
                    "kanji": glyph,
                }
            )

    cards: list[dict[str, Any]] = []
    for unit_slug in sorted(per_unit):
        for position, raw_card in enumerate(per_unit[unit_slug], start=1):
            cards.append({**raw_card, "position": position})

    validate_card_positions(cards)
    return cards


def run(ctx: PipelineContext) -> PipelineContext:
    entries: list[dict[str, Any]] = list(ctx.data.get("entries", []))
    kanji_items: list[dict[str, Any]] = list(ctx.data.get("kanji", []))
    units: list[dict[str, Any]] = list(ctx.data.get("units", []))
    existing_cards: list[dict[str, Any]] | None = ctx.data.get("cards")

    scenarios_csv = ctx.input_dir.parent / "scenarios.csv"
    if scenarios_csv.is_file():
        entries = apply_curated_scenarios(entries, scenarios_csv)
        kanji_items = select_curated_kanji(kanji_items, entries, limit=200)
        unit_slugs = sorted({str(entry["unit"]) for entry in entries})
        units = [
            {"slug": slug, "title": slug.replace("-", " ").title(), "position": idx}
            for idx, slug in enumerate(unit_slugs, start=1)
        ]
        if not any(entry.get("unit") == UNIT_ZERO_SLUG for entry in entries):
            source_id = (
                str(entries[0]["source"]) if entries and entries[0].get("source") else "jmdict-e"
            )
            entries = build_hiragana_basics_entries(source_id) + entries
            units = [
                {"slug": UNIT_ZERO_SLUG, "title": "Hiragana Basics", "position": 0},
                *units,
            ]

    ordered_entries = order_entries(entries)
    ordered_kanji = order_kanji(kanji_items)
    cards = build_cards(
        ordered_entries,
        ordered_kanji,
        existing_cards=existing_cards,
    )

    ctx.data["units"] = units
    ctx.data["entries"] = ordered_entries
    ctx.data["kanji"] = ordered_kanji
    ctx.data["cards"] = cards
    ctx.completed_stages.append("stage3_structure")
    return ctx
