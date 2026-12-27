from __future__ import annotations

import hashlib
import json
import shutil
import subprocess
from collections.abc import Callable
from pathlib import Path
from typing import Any

from content_pipeline.canonical import nfc_normalize
from content_pipeline.context import PipelineContext
from content_pipeline.stages.stage3_structure import CARD_KIND_ORDER, validate_card_positions

DEFAULT_VOICES: tuple[str, str] = ("jf_alpha", "jm_kumo")
DEFAULT_AUDIO_URL_PREFIX = "/audio"
DEFAULT_AUDIO_EXT = "ogg"
NO_AUDIO_UNITS: frozenset[str] = frozenset({"hiragana-basics"})

Synthesizer = Callable[[str, str, Path], None]


def entry_audio_key(script: str, reading: str, voice: str) -> str:
    safe_voice = Path(voice).stem
    payload = f"{nfc_normalize(script)}|{nfc_normalize(reading)}|{nfc_normalize(safe_voice)}"
    digest = hashlib.sha256(payload.encode("utf-8")).hexdigest()[:16]
    return f"{digest}_{safe_voice}"


def audio_filename(
    script: str,
    reading: str,
    voice: str,
    ext: str = DEFAULT_AUDIO_EXT,
) -> str:
    return f"{entry_audio_key(script, reading, voice)}.{ext.lstrip('.')}"


def _transcode_audio(wav_path: Path, out_path: Path) -> None:
    if out_path.suffix.lower() == ".wav":
        return

    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg is None:
        raise RuntimeError("ffmpeg is required to transcode audio to compressed web formats.")

    codec = "libopus" if out_path.suffix.lower() in {".ogg", ".opus"} else "libmp3lame"
    subprocess.run(
        [
            ffmpeg,
            "-y",
            "-i",
            str(wav_path),
            "-c:a",
            codec,
            "-b:a",
            "48k",
            str(out_path),
        ],
        check=True,
        capture_output=True,
    )
    wav_path.unlink(missing_ok=True)


def _build_kokoro_synthesizer() -> Synthesizer:
    try:
        import soundfile as sf  # type: ignore[import-not-found]
        from kokoro import KPipeline  # type: ignore[import-not-found]
    except ImportError as exc:
        raise RuntimeError(
            "Kokoro TTS dependencies are not installed. Install `kokoro`, `misaki[ja]`, "
            "and `soundfile`, or pass a custom synthesizer."
        ) from exc

    pipelines: dict[str, Any] = {}

    def _synthesize(text: str, voice: str, out_path: Path) -> None:
        pipeline = pipelines.get("j")
        if pipeline is None:
            pipeline = KPipeline(lang_code="j")
            pipelines["j"] = pipeline

        chunks = list(pipeline(text, voice=voice, speed=1.0))
        if not chunks:
            raise RuntimeError(f"Kokoro returned no audio for text={text!r}, voice={voice!r}")

        wav_path = out_path.with_suffix(".wav")
        sf.write(str(wav_path), chunks[0][2], 24000)
        _transcode_audio(wav_path, out_path)

    return _synthesize


def _load_existing_audio(seed_path: Path) -> dict[tuple[str, str], dict[str, Any]]:
    if not seed_path.is_file():
        return {}
    try:
        data = json.loads(seed_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}
    existing: dict[tuple[str, str], dict[str, Any]] = {}
    for entry in data.get("entries", []):
        if not isinstance(entry, dict):
            continue
        if entry.get("audioUrl") or entry.get("audioUrls"):
            key = (
                nfc_normalize(str(entry.get("script", ""))),
                nfc_normalize(str(entry.get("reading", ""))),
            )
            existing[key] = {
                "audioUrl": entry.get("audioUrl"),
                "audioUrls": entry.get("audioUrls") or {},
                "noAudioReason": entry.get("noAudioReason"),
            }
    return existing


def generate_entry_audio(
    entry: dict[str, Any],
    *,
    audio_dir: Path,
    voices: tuple[str, ...] = DEFAULT_VOICES,
    ext: str = DEFAULT_AUDIO_EXT,
    url_prefix: str = DEFAULT_AUDIO_URL_PREFIX,
    synthesizer: Synthesizer | None = None,
    no_audio_units: frozenset[str] = NO_AUDIO_UNITS,
    no_audio_reason: str | None = None,
    existing_audio: dict[str, Any] | None = None,
) -> dict[str, Any]:
    updated = dict(entry)
    script = nfc_normalize(str(entry["script"]))
    reading = nfc_normalize(str(entry["reading"]))
    unit = nfc_normalize(str(entry.get("unit", "")))

    if no_audio_reason is not None:
        updated["audioUrl"] = None
        updated["audioUrls"] = {}
        updated["noAudioReason"] = no_audio_reason
        return updated

    found_urls: dict[str, str] = {}
    for voice in voices:
        filename = audio_filename(script, reading, voice, ext=ext)
        if (audio_dir / filename).exists():
            found_urls[voice] = f"{url_prefix.rstrip('/')}/{filename}"

    if unit in no_audio_units:
        if found_urls:
            updated["audioUrl"] = found_urls.get(voices[0]) or next(iter(found_urls.values()))
            updated["audioUrls"] = found_urls
            updated["noAudioReason"] = None
            return updated
        if existing_audio:
            updated["audioUrl"] = existing_audio["audioUrl"]
            updated["audioUrls"] = dict(existing_audio["audioUrls"])
            updated["noAudioReason"] = existing_audio["noAudioReason"]
            return updated
        updated["audioUrl"] = None
        updated["audioUrls"] = {}
        updated["noAudioReason"] = f"skipped_unit:{unit}"
        return updated

    audio_dir.mkdir(parents=True, exist_ok=True)
    audio_urls: dict[str, str] = dict(found_urls)
    missing_voices: list[str] = []

    for voice in voices:
        if voice in audio_urls:
            continue
        filename = audio_filename(script, reading, voice, ext=ext)
        out_path = audio_dir / filename
        if synthesizer is None:
            missing_voices.append(voice)
            continue
        synthesizer(reading, voice, out_path)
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


def _entry_has_audio(entry: dict[str, Any]) -> bool:
    audio_url = entry.get("audioUrl")
    audio_urls = entry.get("audioUrls")
    return bool(audio_url) or (isinstance(audio_urls, dict) and bool(audio_urls))


def _append_listening_cards(
    entries: list[dict[str, Any]],
    cards: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    if not cards:
        return cards

    existing_listening = {
        str(card["entry"])
        for card in cards
        if card.get("kind") == "listening" and card.get("entry")
    }
    by_unit: dict[str, list[dict[str, Any]]] = {}
    for card in cards:
        by_unit.setdefault(str(card["unit"]), []).append(dict(card))

    for entry in entries:
        if not _entry_has_audio(entry):
            continue
        if entry.get("pos") == "kana":
            continue
        unit_slug = str(entry["unit"])
        entry_ref = f"{entry['script']}|{entry['reading']}"
        if entry_ref in existing_listening:
            continue
        by_unit.setdefault(unit_slug, []).append(
            {
                "kind": "listening",
                "unit": unit_slug,
                "entry": entry_ref,
            }
        )
        existing_listening.add(entry_ref)

    updated_cards: list[dict[str, Any]] = []
    for unit_slug in sorted(by_unit):
        unit_cards = sorted(
            by_unit[unit_slug],
            key=lambda c: (
                int(c.get("position", 999999)),
                CARD_KIND_ORDER.get(str(c.get("kind", "")), 99),
            ),
        )
        for position, card in enumerate(unit_cards, start=1):
            updated_cards.append({**card, "position": position})

    validate_card_positions(updated_cards)
    return updated_cards


def run(
    ctx: PipelineContext,
    *,
    audio_dir: Path | None = None,
    voices: tuple[str, ...] = DEFAULT_VOICES,
    ext: str = DEFAULT_AUDIO_EXT,
    url_prefix: str = DEFAULT_AUDIO_URL_PREFIX,
    synthesizer: Synthesizer | None = None,
    no_audio_units: frozenset[str] = NO_AUDIO_UNITS,
    use_kokoro: bool = False,
) -> PipelineContext:
    entries: list[dict[str, Any]] = ctx.data.get("entries", [])
    resolved_output = ctx.output_path.resolve()
    default_web_audio = (
        resolved_output.parents[3] / "apps" / "web" / "public" / "audio"
        if len(resolved_output.parents) > 3
        else None
    )
    target_dir = audio_dir or (
        default_web_audio
        if default_web_audio is not None and default_web_audio.is_dir()
        else ctx.output_path.parent / "audio"
    )
    existing_audio_map = _load_existing_audio(ctx.output_path)

    needs_kokoro = any(nfc_normalize(str(e.get("unit", ""))) not in no_audio_units for e in entries)

    active_synth = synthesizer
    if active_synth is None and use_kokoro and needs_kokoro:
        active_synth = _build_kokoro_synthesizer()

    ctx.data["entries"] = [
        generate_entry_audio(
            entry,
            audio_dir=target_dir,
            voices=voices,
            ext=ext,
            url_prefix=url_prefix,
            synthesizer=active_synth,
            no_audio_units=no_audio_units,
            existing_audio=existing_audio_map.get(
                (
                    nfc_normalize(str(entry["script"])),
                    nfc_normalize(str(entry["reading"])),
                )
            ),
        )
        for entry in entries
    ]
    if "cards" in ctx.data:
        ctx.data["cards"] = _append_listening_cards(ctx.data["entries"], list(ctx.data["cards"]))
    ctx.completed_stages.append("stage4_audio")
    return ctx
