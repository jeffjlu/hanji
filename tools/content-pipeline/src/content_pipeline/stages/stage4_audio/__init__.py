from __future__ import annotations

import hashlib
import shutil
import subprocess
from collections.abc import Callable
from pathlib import Path
from typing import Any

from content_pipeline.canonical import nfc_normalize
from content_pipeline.context import PipelineContext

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

    if unit in no_audio_units:
        updated["audioUrl"] = None
        updated["audioUrls"] = {}
        updated["noAudioReason"] = f"skipped_unit:{unit}"
        return updated

    audio_dir.mkdir(parents=True, exist_ok=True)
    audio_urls: dict[str, str] = {}
    missing_voices: list[str] = []

    for voice in voices:
        filename = audio_filename(script, reading, voice, ext=ext)
        out_path = audio_dir / filename
        if not out_path.exists():
            if synthesizer is None:
                missing_voices.append(voice)
                continue
            synthesizer(reading, voice, out_path)
        audio_urls[voice] = f"{url_prefix.rstrip('/')}/{filename}"

    if missing_voices:
        updated["audioUrl"] = None
        updated["audioUrls"] = audio_urls
        updated["noAudioReason"] = f"missing_audio_backend:{','.join(sorted(missing_voices))}"
        return updated

    primary_voice = voices[0]
    updated["audioUrl"] = audio_urls[primary_voice]
    updated["audioUrls"] = audio_urls
    updated["noAudioReason"] = None
    return updated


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
    target_dir = audio_dir or (ctx.output_path.parent / "audio")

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
        )
        for entry in entries
    ]
    ctx.completed_stages.append("stage4_audio")
    return ctx
