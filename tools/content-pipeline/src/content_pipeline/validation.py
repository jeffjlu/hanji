from __future__ import annotations

import re
import unicodedata
from typing import Any

PARTS_OF_SPEECH: tuple[str, ...] = (
    "noun",
    "verb",
    "i-adjective",
    "na-adjective",
    "adverb",
    "expression",
)

SLUG_RE = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
KANA_RE = re.compile(r"^[\u3041-\u3096\u309D-\u309F\u30A1-\u30FA\u30FC-\u30FF]+$")
ON_READING_RE = re.compile(r"^[\u30A1-\u30FA\u30FC-\u30FF]+$")
KUN_READING_RE = re.compile(
    r"^-?[\u3041-\u3096\u309D-\u309F]+(\.[\u3041-\u3096\u309D-\u309F]+)?-?$"
)
KANJI_GLYPH_RE = re.compile(r"^[\u3400-\u4DBF\u4E00-\u9FFF\U00020000-\U0002CEAF]$")
ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")

REQUIRED_DATASET_FIELDS: tuple[str, ...] = (
    "id",
    "kind",
    "name",
    "version",
    "date",
    "licence",
    "url",
    "attribution",
)


class ValidationError(ValueError):
    """Raised when seed source metadata, entries, or kanji violate schema rules."""


def normalise_text(value: str) -> str:
    return unicodedata.normalize("NFC", value).strip()


def validate_text(value: Any, field: str) -> str:
    if not isinstance(value, str) or not value:
        raise ValidationError(f"{field}: must be a non-empty string")
    if value.strip() != value:
        raise ValidationError(f"{field}: must not start or end with whitespace")
    if unicodedata.normalize("NFC", value) != value:
        raise ValidationError(f"{field}: must be Unicode NFC-normalised")
    return value


def validate_slug(value: Any, field: str) -> str:
    text = validate_text(value, field)
    if not SLUG_RE.match(text):
        raise ValidationError(f"{field}: must be a lower-case kebab-case slug, got {text!r}")
    return text


def validate_kana(value: str, field: str) -> str:
    text = validate_text(value, field)
    if not KANA_RE.match(text):
        raise ValidationError(f"{field}: must be written in kana only, got {text!r}")
    return text


def validate_on_reading(value: str, field: str) -> str:
    text = validate_text(value, field)
    if not ON_READING_RE.match(text):
        raise ValidationError(
            f"{field}: on readings must be katakana (for example スイ), got {text!r}"
        )
    return text


def validate_kun_reading(value: str, field: str) -> str:
    text = validate_text(value, field)
    if not KUN_READING_RE.match(text):
        raise ValidationError(
            f"{field}: kun readings must be hiragana with '.' before okurigana "
            f"(for example た.べる), got {text!r}"
        )
    return text


def _is_kanji_char(ch: str) -> bool:
    code = ord(ch)
    return (
        0x3400 <= code <= 0x4DBF
        or 0x4E00 <= code <= 0x9FFF
        or 0xF900 <= code <= 0xFAFF
        or 0x20000 <= code <= 0x2EBEF
        or 0x2EBF0 <= code <= 0x2EE5F
        or 0x2F800 <= code <= 0x2FA1F
        or 0x30000 <= code <= 0x323AF
    )


def validate_kanji_glyph(value: str, field: str) -> str:
    text = unicodedata.normalize("NFC", value).strip()
    if len(text) != 1 or not _is_kanji_char(text):
        raise ValidationError(f"{field}: must be exactly one kanji glyph, got {value!r}")
    return text


def dedupe_glosses(glosses: list[str]) -> list[str]:
    seen: set[str] = set()
    result: list[str] = []
    for raw in glosses:
        cleaned = normalise_text(raw)
        if not cleaned:
            continue
        key = cleaned.lower()
        if key in seen:
            continue
        seen.add(key)
        result.append(cleaned)
    return result


def validate_source_metadata(source: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(source, dict):
        raise ValidationError("source metadata must be a mapping")
    kind = source.get("kind")
    if kind == "hand-written":
        return {
            "id": validate_slug(source.get("id"), "source.id"),
            "kind": "hand-written",
            "author": validate_text(source.get("author"), "source.author"),
            "description": validate_text(source.get("description"), "source.description"),
        }
    if kind != "dataset":
        raise ValidationError(f"source.kind: expected 'dataset' or 'hand-written', got {kind!r}")

    missing = [key for key in REQUIRED_DATASET_FIELDS if not source.get(key)]
    if missing:
        raise ValidationError(f"source metadata missing required field(s): {', '.join(missing)}")

    date_value = validate_text(source["date"], "source.date")
    if not ISO_DATE_RE.match(date_value):
        raise ValidationError(f"source.date: must be YYYY-MM-DD, got {date_value!r}")

    url_value = validate_text(source["url"], "source.url")
    if not (url_value.startswith("https://") or url_value.startswith("http://")):
        raise ValidationError(f"source.url: must be an http(s) URL, got {url_value!r}")

    return {
        "id": validate_slug(source["id"], "source.id"),
        "kind": "dataset",
        "name": validate_text(source["name"], "source.name"),
        "version": validate_text(source["version"], "source.version"),
        "date": date_value,
        "licence": validate_text(source["licence"], "source.licence"),
        "url": url_value,
        "attribution": validate_text(source["attribution"], "source.attribution"),
    }


def validate_entry(entry: dict[str, Any], valid_source_ids: set[str]) -> dict[str, Any]:
    pos = entry.get("pos")
    if pos not in PARTS_OF_SPEECH:
        raise ValidationError(f"entry.pos: invalid part of speech {pos!r}")

    source_id = validate_slug(entry.get("source"), "entry.source")
    if source_id not in valid_source_ids:
        raise ValidationError(f"entry.source: unknown source id {source_id!r}")

    glosses = entry.get("gloss")
    if not isinstance(glosses, list) or not glosses:
        raise ValidationError("entry.gloss: needs at least one gloss")
    validated_glosses = [validate_text(g, "entry.gloss[]") for g in glosses]
    lowered = [g.lower() for g in validated_glosses]
    if len(set(lowered)) != len(lowered):
        raise ValidationError("entry.gloss: glosses must be unique (ignoring case)")

    freq_rank = entry.get("freqRank")
    if not isinstance(freq_rank, int) or isinstance(freq_rank, bool) or freq_rank <= 0:
        raise ValidationError(f"entry.freqRank: must be a positive integer, got {freq_rank!r}")

    return {
        "script": validate_text(entry.get("script"), "entry.script"),
        "reading": validate_kana(str(entry.get("reading", "")), "entry.reading"),
        "gloss": validated_glosses,
        "pos": pos,
        "freqRank": freq_rank,
        "unit": validate_slug(entry.get("unit"), "entry.unit"),
        "source": source_id,
    }


def validate_kanji(item: dict[str, Any], valid_source_ids: set[str]) -> dict[str, Any]:
    source_id = validate_slug(item.get("source"), "kanji.source")
    if source_id not in valid_source_ids:
        raise ValidationError(f"kanji.source: unknown source id {source_id!r}")

    on_readings = [validate_on_reading(r, "kanji.onReadings[]") for r in item.get("onReadings", [])]
    kun_readings = [
        validate_kun_reading(r, "kanji.kunReadings[]") for r in item.get("kunReadings", [])
    ]
    if not on_readings and not kun_readings:
        raise ValidationError("kanji: needs at least one on or kun reading")

    glosses = item.get("gloss")
    if not isinstance(glosses, list) or not glosses:
        raise ValidationError("kanji.gloss: needs at least one gloss")
    validated_glosses = [validate_text(g, "kanji.gloss[]") for g in glosses]
    lowered = [g.lower() for g in validated_glosses]
    if len(set(lowered)) != len(lowered):
        raise ValidationError("kanji.gloss: glosses must be unique (ignoring case)")

    freq_rank = item.get("freqRank")
    if not isinstance(freq_rank, int) or isinstance(freq_rank, bool) or freq_rank <= 0:
        raise ValidationError(f"kanji.freqRank: must be a positive integer, got {freq_rank!r}")

    return {
        "glyph": validate_kanji_glyph(str(item.get("glyph", "")), "kanji.glyph"),
        "onReadings": on_readings,
        "kunReadings": kun_readings,
        "gloss": validated_glosses,
        "freqRank": freq_rank,
        "source": source_id,
    }
