from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from content_pipeline.canonical import nfc_normalize
from content_pipeline.context import PipelineContext
from content_pipeline.stages.stage4_audio import (
    DEFAULT_AUDIO_EXT,
    DEFAULT_AUDIO_URL_PREFIX,
    DEFAULT_VOICES,
    Synthesizer,
    _build_kokoro_synthesizer,
    audio_filename,
)

TEXTS_FILENAME = "texts.json"


def _load_existing_text_audio(seed_path: Path) -> dict[str, dict[str, Any]]:
    if not seed_path.is_file():
        return {}
    try:
        data = json.loads(seed_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}
    existing: dict[str, dict[str, Any]] = {}
    for text in data.get("texts", []):
        if not isinstance(text, dict):
            continue
        slug = nfc_normalize(str(text.get("slug", "")))
        if not slug:
            continue
        if text.get("audioUrl") or text.get("audioUrls"):
            existing[slug] = {
                "audioUrl": text.get("audioUrl"),
                "audioUrls": text.get("audioUrls") or {},
                "noAudioReason": text.get("noAudioReason"),
            }
    return existing


def _build_entry_index(entries: list[dict[str, Any]]) -> dict[str, str]:
    index: dict[str, str] = {}
    for entry in entries:
        script = nfc_normalize(str(entry.get("script", "")))
        reading = nfc_normalize(str(entry.get("reading", "")))
        if not script or not reading:
            continue
        natural_key = f"{script}|{reading}"
        index.setdefault(script, natural_key)
        index.setdefault(reading, natural_key)
    return index


def _compute_text_coverage(
    sentences: list[dict[str, Any]],
    entry_index: dict[str, str],
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    total_tokens = 0
    known_tokens = 0
    unique_known: set[str] = set()
    unique_unknown: set[str] = set()

    linked_sentences: list[dict[str, Any]] = []
    for sentence in sentences:
        linked_tokens: list[dict[str, Any]] = []
        for token in sentence.get("tokens", []):
            item = dict(token)
            surface = nfc_normalize(str(item.get("surface", "")))
            reading = nfc_normalize(str(item.get("reading", "")))
            if item.get("isPunctuation"):
                linked_tokens.append(item)
                continue

            total_tokens += 1
            entry_key = item.get("entry") or entry_index.get(surface) or entry_index.get(reading)
            if entry_key:
                item["entry"] = entry_key
                known_tokens += 1
                unique_known.add(entry_key)
            else:
                unique_unknown.add(surface or reading)
            linked_tokens.append(item)

        linked_sentences.append({**sentence, "tokens": linked_tokens})

    coverage_ratio = round(known_tokens / total_tokens, 4) if total_tokens else 0.0
    coverage = {
        "totalTokens": total_tokens,
        "knownTokens": known_tokens,
        "unknownTokens": total_tokens - known_tokens,
        "coverageRatio": coverage_ratio,
        "uniqueKnownCount": len(unique_known),
        "uniqueUnknownCount": len(unique_unknown),
    }
    return linked_sentences, coverage


def generate_text_audio(
    text_doc: dict[str, Any],
    *,
    audio_dir: Path,
    voices: tuple[str, ...] = DEFAULT_VOICES,
    ext: str = DEFAULT_AUDIO_EXT,
    url_prefix: str = DEFAULT_AUDIO_URL_PREFIX,
    synthesizer: Synthesizer | None = None,
    existing_audio: dict[str, Any] | None = None,
) -> dict[str, Any]:
    updated = dict(text_doc)
    slug = nfc_normalize(str(text_doc.get("slug", "")))
    full_text = "".join(
        nfc_normalize(str(s.get("text", ""))) for s in text_doc.get("sentences", [])
    )

    if not full_text:
        updated["audioUrl"] = None
        updated["audioUrls"] = {}
        updated["noAudioReason"] = "empty_text"
        return updated

    found_urls: dict[str, str] = {}
    for voice in voices:
        filename = audio_filename(f"text:{slug}", full_text, voice, ext=ext)
        if (audio_dir / filename).exists():
            found_urls[voice] = f"{url_prefix.rstrip('/')}/{filename}"

    audio_dir.mkdir(parents=True, exist_ok=True)
    audio_urls: dict[str, str] = dict(found_urls)
    missing_voices: list[str] = []

    for voice in voices:
        if voice in audio_urls:
            continue
        filename = audio_filename(f"text:{slug}", full_text, voice, ext=ext)
        out_path = audio_dir / filename
        if synthesizer is None:
            missing_voices.append(voice)
            continue
        synthesizer(full_text, voice, out_path)
        audio_urls[voice] = f"{url_prefix.rstrip('/')}/{filename}"

    if missing_voices:
        if existing_audio and not audio_urls:
            updated["audioUrl"] = existing_audio["audioUrl"]
            updated["audioUrls"] = dict(existing_audio["audioUrls"])
            updated["noAudioReason"] = existing_audio["noAudioReason"]
            return updated
        updated["audioUrl"] = None
        updated["audioUrls"] = audio_urls
        updated["noAudioReason"] = f"missing_audio_backend:{','.join(sorted(missing_voices))}"
        return updated

    primary_voice = voices[0]
    updated["audioUrl"] = audio_urls[primary_voice]
    updated["audioUrls"] = audio_urls
    updated["noAudioReason"] = None
    return updated


def load_raw_texts(input_dir: Path) -> list[dict[str, Any]]:
    base_dir = input_dir.parent if input_dir.is_file() else input_dir
    candidates = [base_dir / TEXTS_FILENAME, base_dir.parent / TEXTS_FILENAME]
    for path in candidates:
        if path.is_file():
            raw = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                items = raw.get("texts", [])
                return list(items) if isinstance(items, list) else []
            if isinstance(raw, list):
                return list(raw)
    return []


def build_graded_texts(
    raw_texts: list[dict[str, Any]],
    entries: list[dict[str, Any]],
    *,
    audio_dir: Path,
    voices: tuple[str, ...] = DEFAULT_VOICES,
    ext: str = DEFAULT_AUDIO_EXT,
    url_prefix: str = DEFAULT_AUDIO_URL_PREFIX,
    synthesizer: Synthesizer | None = None,
    existing_audio_map: dict[str, dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    entry_index = _build_entry_index(entries)
    existing_map = existing_audio_map or {}
    built: list[dict[str, Any]] = []

    for raw in raw_texts:
        doc = nfc_normalize(dict(raw))
        sentences, coverage = _compute_text_coverage(list(doc.get("sentences", [])), entry_index)
        doc["sentences"] = sentences
        doc["coverage"] = coverage
        doc["machineDrafted"] = bool(doc.get("machineDrafted", True))
        slug = nfc_normalize(str(doc.get("slug", "")))
        doc = generate_text_audio(
            doc,
            audio_dir=audio_dir,
            voices=voices,
            ext=ext,
            url_prefix=url_prefix,
            synthesizer=synthesizer,
            existing_audio=existing_map.get(slug),
        )
        built.append(doc)

    return sorted(built, key=lambda item: (item.get("unitSlug", ""), item.get("slug", "")))


def run(
    ctx: PipelineContext,
    *,
    audio_dir: Path | None = None,
    voices: tuple[str, ...] = DEFAULT_VOICES,
    ext: str = DEFAULT_AUDIO_EXT,
    url_prefix: str = DEFAULT_AUDIO_URL_PREFIX,
    synthesizer: Synthesizer | None = None,
    use_kokoro: bool = False,
) -> PipelineContext:
    raw_texts: list[dict[str, Any]] = list(ctx.data.get("texts") or [])
    if not raw_texts:
        raw_texts = load_raw_texts(ctx.input_dir)
        known_units = {
            str(u.get("slug")).strip()
            for u in ctx.data.get("units", [])
            if isinstance(u, dict) and u.get("slug")
        }
        if known_units:
            raw_texts = [t for t in raw_texts if str(t.get("unitSlug", "")).strip() in known_units]

    if raw_texts:
        target_dir = audio_dir or ctx.audio_dir or (ctx.output_path.parent / "audio")
        existing_audio_map = _load_existing_text_audio(ctx.output_path)
        active_synth = synthesizer
        if active_synth is None and use_kokoro:
            active_synth = _build_kokoro_synthesizer()
        ctx.data["texts"] = build_graded_texts(
            raw_texts,
            list(ctx.data.get("entries", [])),
            audio_dir=target_dir,
            voices=voices,
            ext=ext,
            url_prefix=url_prefix,
            synthesizer=active_synth,
            existing_audio_map=existing_audio_map,
        )
    else:
        ctx.data.setdefault("texts", [])

    ctx.completed_stages.append("stage6_texts")
    return ctx
