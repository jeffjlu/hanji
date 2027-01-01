from __future__ import annotations

import json
import re
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any

from sudachipy import Dictionary, Tokenizer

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
SUDACHI_SPLIT_MODE = Tokenizer.SplitMode.C
_EXCLUDED_POS_PREFIXES = (
    ("補助記号",),
    ("助詞",),
    ("助動詞",),
    ("名詞", "固有名詞"),
)
_EXCLUDED_NORMALIZED_FORMS = frozenset({"ください", "下さい", "くださる", "下さる"})
_PURE_NUMERIC_UNIT_RE = re.compile(
    r"^[0-9\uff10-\uff19一二三四五六七八九十百千万億兆\u3007零]+(?:[時分秒円年半番階回個枚本冊台匹杯]|時半)?$"
)

_TOKENIZER = Dictionary(dict="core").create()

_SENTENCE_PAUSE_SECONDS = 0.4
_GRAMMAR = {"助詞", "助動詞"}
KANJI = r"[一-龯々]+"
_KANJI_RE = re.compile(KANJI)
_PART_RE = re.compile(rf"{KANJI}|(?:(?!{KANJI}).)+")
_PARTICLE_PRONUNCIATION: dict[str, str] = {
    "は": "わ",
    "へ": "え",
    "を": "お",
}
_SPOKEN_SURFACE_OVERRIDES: dict[str, str] = {
    "私": "わたし",
}


def _pos(m: dict[str, Any], i: int) -> str:
    return m["pos"][i] if len(m["pos"]) > i else ""


def _is_ending(m: dict[str, Any]) -> bool:
    helper = _pos(m, 0) in {"動詞", "形容詞"} and _pos(m, 1) == "非自立可能"
    return _pos(m, 0) in _GRAMMAR or helper


def _normalize_morpheme(surface: str) -> tuple[str, str, tuple[str, ...]]:
    morphemes = _TOKENIZER.tokenize(nfc_normalize(surface), SUDACHI_SPLIT_MODE)
    if not morphemes:
        return (nfc_normalize(surface), "", ())
    norm = "".join(m.normalized_form() for m in morphemes)
    reading = "".join(m.reading_form() for m in morphemes)
    pos = tuple(morphemes[0].part_of_speech())
    return (nfc_normalize(norm), nfc_normalize(reading), pos)


def _morpheme_spans(text: str) -> list[dict[str, Any]]:
    spans: list[dict[str, Any]] = []
    cursor = 0
    for m in _TOKENIZER.tokenize(text, SUDACHI_SPLIT_MODE):
        surface = m.surface()
        start = cursor
        end = cursor + len(surface)
        cursor = end
        spans.append(
            {
                "surface": surface,
                "start": start,
                "end": end,
                "normalized": nfc_normalize(m.normalized_form()),
                "reading": nfc_normalize(m.reading_form()),
                "pos": tuple(m.part_of_speech()),
            }
        )
    return spans


def _is_excluded_morpheme(morphemes: list[dict[str, Any]], surface: str) -> bool:
    if not morphemes:
        return False
    if all(m["pos"][:1] == ("補助記号",) for m in morphemes):
        return True
    if _PURE_NUMERIC_UNIT_RE.fullmatch(surface):
        return True
    for m in morphemes:
        pos = m["pos"]
        if m["normalized"] in _EXCLUDED_NORMALIZED_FORMS:
            return True
        if any(pos[: len(prefix)] == prefix for prefix in _EXCLUDED_POS_PREFIXES):
            return True
    return len(morphemes) == 1 and morphemes[0]["pos"][:2] == ("名詞", "数詞")


def _lookup_entry(
    surface: str,
    reading: str,
    overlapping: list[dict[str, Any]],
    entry_index: dict[str, Any],
) -> str | None:
    if overlapping and _pos(overlapping[0], 0) in _GRAMMAR:
        return None
    key = entry_index["by_surface"].get(surface)
    if key and key.split("|")[1] == reading:
        return key

    # Reading-only matches are allowed for words written in kana
    grammar = bool(overlapping) and _pos(overlapping[0], 0) in _GRAMMAR
    if not grammar and surface == reading and reading in entry_index["by_reading"]:
        return entry_index["by_reading"][reading]

    if not overlapping:
        return None
    head, *tail = overlapping
    if grammar or _pos(head, 0) == "補助記号" or not all(map(_is_ending, tail)):
        return None
    norm = head["normalized"]
    key = entry_index["by_norm_pos"].get((norm, _pos(head, 0))) or entry_index["by_norm"].get(norm)
    if key and key.split("|")[0] == surface and key.split("|")[1] != reading:
        return None
    return key


def ruby_segments(surface: str, reading: str) -> list[dict[str, str]] | None:
    parts = _PART_RE.findall(surface)
    is_kanji = [bool(_KANJI_RE.fullmatch(p)) for p in parts]
    if all(is_kanji) or not any(is_kanji):
        return None
    pattern = "".join("(.+?)" if k else re.escape(p) for p, k in zip(parts, is_kanji, strict=False))
    match = re.fullmatch(pattern, reading)
    if not match:
        return None
    readings = iter(match.groups())
    return [
        {"text": p, "reading": next(readings)} if k else {"text": p}
        for p, k in zip(parts, is_kanji, strict=False)
    ]


def validate_ruby_segments(
    surface: str,
    reading: str,
    segments: list[dict[str, Any]],
) -> None:
    if not isinstance(segments, list) or not segments:
        raise ValueError(f"Token '{surface}': rubySegments must be a non-empty list")

    joined_text = ""
    joined_reading = ""
    for seg in segments:
        if not isinstance(seg, dict) or not isinstance(seg.get("text"), str) or not seg["text"]:
            raise ValueError(f"Token '{surface}': each rubySegment must have non-empty 'text'")
        seg_text = nfc_normalize(seg["text"])
        seg_reading = seg.get("reading")
        has_kanji = bool(_KANJI_RE.search(seg_text))
        if has_kanji and (not isinstance(seg_reading, str) or not seg_reading):
            raise ValueError(f"Token '{surface}': kanji segment '{seg_text}' is missing a reading")
        if not has_kanji and seg_reading is not None:
            raise ValueError(
                f"Token '{surface}': kana-only segment '{seg_text}' must not have a reading"
            )
        joined_text += seg_text
        joined_reading += nfc_normalize(seg_reading) if seg_reading is not None else seg_text

    if joined_text != surface:
        raise ValueError(
            f"Token '{surface}': rubySegments text '{joined_text}' does not match surface"
        )
    if joined_reading != reading:
        raise ValueError(
            f"Token '{surface}': rubySegments reading '{joined_reading}' "
            f"does not match reading '{reading}'"
        )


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


def _build_entry_index(entries: list[dict[str, Any]]) -> dict[str, dict[Any, str]]:
    by_surface: dict[str, str] = {}
    by_reading: dict[str, str] = {}
    by_norm_pos: dict[tuple[str, str], str] = {}
    by_norm: dict[str, str] = {}
    for entry in entries:
        script = nfc_normalize(str(entry.get("script", "")))
        reading = nfc_normalize(str(entry.get("reading", "")))
        if not script or not reading:
            continue
        natural_key = f"{script}|{reading}"
        by_surface.setdefault(script, natural_key)
        by_reading.setdefault(reading, natural_key)
        norm, _m_reading, pos = _normalize_morpheme(script)
        if norm:
            pos0 = pos[0] if pos else ""
            by_norm_pos.setdefault((norm, pos0), natural_key)
            by_norm.setdefault(norm, natural_key)
    return {
        "by_surface": by_surface,
        "by_reading": by_reading,
        "by_norm_pos": by_norm_pos,
        "by_norm": by_norm,
    }


def _compute_text_coverage(
    sentences: list[dict[str, Any]],
    entry_index: dict[str, dict[Any, str]],
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    total_tokens = 0
    known_tokens = 0
    unique_known: set[str] = set()
    unique_unknown: set[str] = set()

    linked_sentences: list[dict[str, Any]] = []
    for sentence in sentences:
        raw_tokens = list(sentence.get("tokens", []))
        full_sentence = "".join(nfc_normalize(str(t.get("surface", ""))) for t in raw_tokens)
        morphemes = _morpheme_spans(full_sentence)

        linked_tokens: list[dict[str, Any]] = []
        cursor = 0
        for token in raw_tokens:
            item = dict(token)
            surface = nfc_normalize(str(item.get("surface", "")))
            reading = nfc_normalize(str(item.get("reading", "")))
            start = cursor
            end = cursor + len(surface)
            cursor = end
            overlapping = [m for m in morphemes if m["start"] < end and m["end"] > start]

            if item.get("isPunctuation"):
                item["excludeFromCoverage"] = True
                linked_tokens.append(item)
                continue

            if surface and reading:
                parts = _PART_RE.findall(surface)
                is_kanji = [bool(_KANJI_RE.fullmatch(p)) for p in parts]
                is_mixed = any(is_kanji) and not all(is_kanji)
                if "rubySegments" in item and item["rubySegments"] is not None:
                    validate_ruby_segments(surface, reading, item["rubySegments"])
                elif is_mixed:
                    generated = ruby_segments(surface, reading)
                    if generated is None:
                        raise ValueError(
                            f"Token '{surface}' ({reading}): could not derive rubySegments"
                        )
                    validate_ruby_segments(surface, reading, generated)
                    item["rubySegments"] = generated

            if (
                surface in _PARTICLE_PRONUNCIATION
                and overlapping
                and _pos(overlapping[0], 0) == "助詞"
            ):
                item.setdefault("pronunciation", _PARTICLE_PRONUNCIATION[surface])

            entry_key = item.get("entry") or _lookup_entry(
                surface, reading, overlapping, entry_index
            )
            if entry_key:
                item["entry"] = entry_key
                item.pop("excludeFromCoverage", None)
                total_tokens += 1
                known_tokens += 1
                unique_known.add(entry_key)
            elif _is_excluded_morpheme(overlapping, surface):
                item["excludeFromCoverage"] = True
            else:
                item.pop("excludeFromCoverage", None)
                total_tokens += 1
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


def _concat_with_silence(
    segment_paths: list[Path],
    out_path: Path,
    *,
    pause_seconds: float = _SENTENCE_PAUSE_SECONDS,
) -> None:
    if len(segment_paths) == 1:
        shutil.copy2(segment_paths[0], out_path)
        return

    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg is None:
        raise RuntimeError("ffmpeg is required to concatenate story audio segments.")

    inputs: list[str] = []
    filter_parts: list[str] = []
    concat_labels: list[str] = []
    input_idx = 0

    for idx, seg_path in enumerate(segment_paths):
        inputs.extend(["-i", str(seg_path)])
        filter_parts.append(
            f"[{input_idx}:a]aformat=sample_rates=24000:channel_layouts=mono[s{idx}]"
        )
        concat_labels.append(f"[s{idx}]")
        input_idx += 1

        if idx < len(segment_paths) - 1:
            inputs.extend(
                [
                    "-f",
                    "lavfi",
                    "-t",
                    str(pause_seconds),
                    "-i",
                    "anullsrc=r=24000:cl=mono",
                ]
            )
            filter_parts.append(
                f"[{input_idx}:a]aformat=sample_rates=24000:channel_layouts=mono[p{idx}]"
            )
            concat_labels.append(f"[p{idx}]")
            input_idx += 1

    total_inputs = len(concat_labels)
    filter_complex = (
        ";".join(filter_parts) + f";{''.join(concat_labels)}concat=n={total_inputs}:v=0:a=1[out]"
    )
    codec = "libopus" if out_path.suffix.lower() in {".ogg", ".opus"} else "libmp3lame"

    subprocess.run(
        [
            ffmpeg,
            "-y",
            *inputs,
            "-filter_complex",
            filter_complex,
            "-map",
            "[out]",
            "-c:a",
            codec,
            "-b:a",
            "48k",
            str(out_path),
        ],
        check=True,
        capture_output=True,
    )


def _spoken_text(sentence: dict[str, Any]) -> str:
    return "".join(
        str(t["reading"] if t["surface"] in _SPOKEN_SURFACE_OVERRIDES else t["surface"])
        for t in sentence["tokens"]
    )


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
    sentence_texts = [
        text for s in text_doc.get("sentences", []) if (text := nfc_normalize(_spoken_text(s)))
    ]
    full_text = "".join(sentence_texts)

    if not full_text:
        updated["audioUrl"] = None
        updated["audioUrls"] = {}
        updated["noAudioReason"] = "empty_text"
        return updated

    found_urls: dict[str, str] = {}
    for voice in voices:
        filename = audio_filename(f"text-v2:{slug}", full_text, voice, ext=ext)
        if (audio_dir / filename).exists():
            found_urls[voice] = f"{url_prefix.rstrip('/')}/{filename}"

    audio_dir.mkdir(parents=True, exist_ok=True)
    audio_urls: dict[str, str] = dict(found_urls)
    missing_voices: list[str] = []

    for voice in voices:
        if voice in audio_urls:
            continue
        filename = audio_filename(f"text-v2:{slug}", full_text, voice, ext=ext)
        out_path = audio_dir / filename
        if synthesizer is None:
            missing_voices.append(voice)
            continue
        if len(sentence_texts) == 1:
            synthesizer(sentence_texts[0], voice, out_path)
        else:
            with tempfile.TemporaryDirectory() as tmp_dir:
                segment_paths: list[Path] = []
                for idx, sentence_text in enumerate(sentence_texts):
                    seg_path = Path(tmp_dir) / f"seg_{idx}.wav"
                    synthesizer(sentence_text, voice, seg_path)
                    segment_paths.append(seg_path)
                _concat_with_silence(segment_paths, out_path)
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
