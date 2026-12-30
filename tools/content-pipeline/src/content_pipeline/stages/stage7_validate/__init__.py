from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from content_pipeline.canonical import SEED_FORMAT
from content_pipeline.context import PipelineContext
from content_pipeline.validation import ValidationError

REQUIRED_SOURCE_FIELDS = (
    "id",
    "kind",
    "name",
    "version",
    "date",
    "licence",
    "url",
    "attribution",
)
REQUIRED_TEXT_FIELDS = (
    "slug",
    "titleJa",
    "titleEn",
    "unitSlug",
)

VALID_PITCH_PATTERNS = frozenset({"heiban", "atamadaka", "nakadaka", "odaka"})


def validate_entry_pitch(entries: list[dict[str, Any]]) -> None:
    for idx, entry in enumerate(entries):
        label = entry.get("script") or f"entries[{idx}]"
        pitch_accent = entry.get("pitchAccent")
        pitch_pattern = entry.get("pitchPattern")
        if pitch_accent is not None and (
            isinstance(pitch_accent, bool) or not isinstance(pitch_accent, int) or pitch_accent < 0
        ):
            raise ValidationError(
                f"entry '{label}' pitchAccent must be a non-negative integer or null"
            )
        if pitch_pattern is not None and pitch_pattern not in VALID_PITCH_PATTERNS:
            raise ValidationError(
                f"entry '{label}' pitchPattern '{pitch_pattern}' must be one of "
                f"{sorted(VALID_PITCH_PATTERNS)} or null"
            )


def _is_non_empty_str(value: Any) -> bool:
    return isinstance(value, str) and bool(value.strip())


def validate_sources(sources: list[dict[str, Any]]) -> set[str]:
    if not sources:
        raise ValidationError("seed must contain at least one source entry")

    seen_ids: set[str] = set()
    for idx, source in enumerate(sources):
        if not isinstance(source, dict):
            raise ValidationError(f"sources[{idx}] must be an object")

        missing = [
            field for field in REQUIRED_SOURCE_FIELDS if not _is_non_empty_str(source.get(field))
        ]
        if missing:
            label = source.get("id") or f"index {idx}"
            raise ValidationError(
                f"source '{label}' is missing required metadata field(s): {', '.join(missing)}"
            )

        source_id = source["id"].strip()
        if source_id in seen_ids:
            raise ValidationError(f"duplicate source id '{source_id}'")
        seen_ids.add(source_id)

    return seen_ids


def validate_source_references(
    items: list[dict[str, Any]],
    *,
    kind: str,
    known_source_ids: set[str],
) -> None:
    for idx, item in enumerate(items):
        source_id = item.get("sourceId") or item.get("source")
        label = item.get("script") or item.get("glyph") or f"{kind}[{idx}]"
        if not _is_non_empty_str(source_id):
            raise ValidationError(f"{kind} '{label}' is missing a source reference")
        if source_id.strip() not in known_source_ids:
            raise ValidationError(f"{kind} '{label}' references unknown source '{source_id}'")


def validate_entry_audio(entries: list[dict[str, Any]]) -> None:
    for idx, entry in enumerate(entries):
        label = entry.get("script") or f"entries[{idx}]"
        audio_url = entry.get("audioUrl")
        audio_urls = entry.get("audioUrls")
        no_audio_reason = entry.get("noAudioReason")

        has_single_audio = _is_non_empty_str(audio_url)
        has_multi_audio = (
            isinstance(audio_urls, dict)
            and bool(audio_urls)
            and all(_is_non_empty_str(url) for url in audio_urls.values())
        )
        has_audio = has_single_audio or has_multi_audio
        has_reason = _is_non_empty_str(no_audio_reason)

        if not has_audio and not has_reason:
            raise ValidationError(
                f"entry '{label}' has neither audio nor an explicit noAudioReason"
            )

        if has_single_audio and not str(audio_url).startswith("/audio/"):
            raise ValidationError(
                f"entry '{label}' audioUrl '{audio_url}' must use single-origin '/audio/' path"
            )


def validate_texts(
    texts: list[dict[str, Any]],
    *,
    known_unit_slugs: set[str] | None = None,
) -> None:
    seen_slugs: set[str] = set()
    for idx, text in enumerate(texts):
        if not isinstance(text, dict):
            raise ValidationError(f"texts[{idx}] must be an object")

        missing = [
            field for field in REQUIRED_TEXT_FIELDS if not _is_non_empty_str(text.get(field))
        ]
        label = text.get("slug") or f"texts[{idx}]"
        if missing:
            raise ValidationError(
                f"text '{label}' is missing required metadata field(s): {', '.join(missing)}"
            )

        slug = str(text["slug"]).strip()
        if slug in seen_slugs:
            raise ValidationError(f"duplicate text slug '{slug}'")
        seen_slugs.add(slug)

        if known_unit_slugs is not None and str(text["unitSlug"]).strip() not in known_unit_slugs:
            raise ValidationError(
                f"text '{label}' references unknown unitSlug '{text['unitSlug']}'"
            )

        if text.get("machineDrafted") is not True:
            raise ValidationError(f"text '{label}' must have machineDrafted set to True")

        sentences = text.get("sentences")
        if not isinstance(sentences, list) or not sentences:
            raise ValidationError(f"text '{label}' must contain at least one sentence")

        coverage = text.get("coverage")
        if not isinstance(coverage, dict) or not isinstance(coverage.get("totalTokens"), int):
            raise ValidationError(f"text '{label}' is missing a valid coverage object")

        audio_url = text.get("audioUrl")
        audio_urls = text.get("audioUrls")
        no_audio_reason = text.get("noAudioReason")
        has_single_audio = _is_non_empty_str(audio_url)
        has_multi_audio = (
            isinstance(audio_urls, dict)
            and bool(audio_urls)
            and all(_is_non_empty_str(url) for url in audio_urls.values())
        )
        has_audio = has_single_audio or has_multi_audio
        has_reason = _is_non_empty_str(no_audio_reason)

        if not has_audio and not has_reason:
            raise ValidationError(f"text '{label}' has neither audio nor an explicit noAudioReason")
        if has_single_audio and not str(audio_url).startswith("/audio/"):
            raise ValidationError(
                f"text '{label}' audioUrl '{audio_url}' must use single-origin '/audio/' path"
            )


def validate_seed_payload(payload: dict[str, Any]) -> None:
    if payload.get("language") != "ja":
        raise ValidationError(f"expected top-level language 'ja', got {payload.get('language')!r}")

    sources = payload.get("sources")
    if not isinstance(sources, list):
        raise ValidationError("seed 'sources' must be a list")

    known_source_ids = validate_sources(sources)

    entries = payload.get("entries", [])
    kanji = payload.get("kanji", [])
    if not isinstance(entries, list) or not isinstance(kanji, list):
        raise ValidationError("seed 'entries' and 'kanji' must be lists")

    validate_source_references(entries, kind="entry", known_source_ids=known_source_ids)
    validate_source_references(kanji, kind="kanji", known_source_ids=known_source_ids)
    validate_entry_audio(entries)
    validate_entry_pitch(entries)
    texts = payload.get("texts")
    if texts is not None:
        if not isinstance(texts, list):
            raise ValidationError("seed 'texts' must be a list")
        known_units = {
            str(u.get("slug")).strip()
            for u in payload.get("units", [])
            if isinstance(u, dict) and _is_non_empty_str(u.get("slug"))
        }
        validate_texts(texts, known_unit_slugs=known_units or None)


def validate_seed_file(path: Path) -> dict[str, Any]:
    if not path.is_file():
        raise ValidationError(f"emitted seed file not found: {path}")
    payload = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(payload, dict):
        raise ValidationError("seed JSON root must be an object")
    validate_seed_payload(payload)
    return payload


def run(ctx: PipelineContext) -> PipelineContext:
    payload = json.loads(ctx.output_path.read_text(encoding="utf-8"))
    if payload.get("format") != SEED_FORMAT:
        raise ValidationError(f"Expected format {SEED_FORMAT!r}, got {payload.get('format')!r}")
    for key in ("sources", "units", "entries", "kanji", "cards"):
        if not isinstance(payload.get(key), list):
            raise ValidationError(f"Expected {key!r} to be a list in emitted seed JSON")
    validate_entry_audio(ctx.data.get("entries", []))
    validate_entry_pitch(payload.get("entries", []))
    texts = payload.get("texts")
    if texts is not None:
        if not isinstance(texts, list):
            raise ValidationError("seed 'texts' must be a list")
        known_units = {
            str(u.get("slug")).strip()
            for u in payload.get("units", [])
            if isinstance(u, dict) and _is_non_empty_str(u.get("slug"))
        }
        validate_texts(texts, known_unit_slugs=known_units or None)
    ctx.completed_stages.append("stage7_validate")
    return ctx
