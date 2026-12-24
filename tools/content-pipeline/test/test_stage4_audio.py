from __future__ import annotations

from pathlib import Path

from content_pipeline.context import PipelineContext
from content_pipeline.stages.stage4_audio import (
    DEFAULT_VOICES,
    audio_filename,
    entry_audio_key,
    run,
)


def _sample_entry(
    script: str = "水",
    reading: str = "みず",
    unit: str = "food-and-drink",
    pos: str = "noun",
) -> dict[str, object]:
    return {
        "script": script,
        "reading": reading,
        "gloss": ["water"],
        "pos": pos,
        "freqRank": 1,
        "unit": unit,
        "source": "jmdict-e",
    }


def test_entry_audio_key_is_deterministic() -> None:
    key_a = entry_audio_key("水", "みず", "jf_alpha")
    key_b = entry_audio_key("水", "みず", "jf_alpha")
    key_other_voice = entry_audio_key("水", "みず", "jm_kumo")
    assert key_a == key_b
    assert key_a != key_other_voice


def test_stage4_generates_two_voices_and_skips_unchanged_on_rerun(tmp_path: Path) -> None:
    calls: list[tuple[str, str, str]] = []

    def fake_synth(text: str, voice: str, out_path: Path) -> None:
        calls.append((text, voice, out_path.name))
        out_path.write_bytes(f"audio:{text}:{voice}".encode())

    audio_dir = tmp_path / "audio"
    out_seed = tmp_path / "seed.json"

    ctx_first = PipelineContext(input_dir=tmp_path, output_path=out_seed)
    ctx_first.data["entries"] = [_sample_entry()]
    run(ctx_first, audio_dir=audio_dir, synthesizer=fake_synth)

    assert len(calls) == len(DEFAULT_VOICES)
    entry = ctx_first.data["entries"][0]
    assert entry["noAudioReason"] is None
    assert entry["audioUrl"] == f"/audio/{audio_filename('水', 'みず', 'jf_alpha')}"
    assert set(entry["audioUrls"].keys()) == {"jf_alpha", "jm_kumo"}

    ctx_second = PipelineContext(input_dir=tmp_path, output_path=out_seed)
    ctx_second.data["entries"] = [_sample_entry()]
    run(ctx_second, audio_dir=audio_dir, synthesizer=fake_synth)

    assert len(calls) == len(DEFAULT_VOICES)
    assert ctx_second.data["entries"][0]["audioUrls"] == entry["audioUrls"]


def test_stage4_sets_explicit_no_audio_reason_when_backend_missing(tmp_path: Path) -> None:
    ctx = PipelineContext(input_dir=tmp_path, output_path=tmp_path / "seed.json")
    ctx.data["entries"] = [_sample_entry()]
    run(ctx, audio_dir=tmp_path / "audio", synthesizer=None, use_kokoro=False)

    entry = ctx.data["entries"][0]
    assert entry["audioUrl"] is None
    assert entry["noAudioReason"] == "missing_audio_backend:jf_alpha,jm_kumo"


def test_hiragana_basics_skips_audio_with_explicit_reason(tmp_path: Path) -> None:
    calls: list[tuple[str, str]] = []

    def fake_kokoro(text: str, voice: str, out_path: Path) -> None:
        calls.append((text, voice))
        out_path.write_bytes(b"kokoro")

    ctx = PipelineContext(input_dir=tmp_path, output_path=tmp_path / "seed.json")
    ctx.data["entries"] = [
        _sample_entry(script="あ", reading="あ", unit="hiragana-basics", pos="kana"),
        _sample_entry(script="水", reading="みず", unit="food-and-drink", pos="noun"),
    ]

    run(ctx, audio_dir=tmp_path / "audio", synthesizer=fake_kokoro)

    assert len(calls) == len(DEFAULT_VOICES)
    assert calls[0][0] == "みず"

    kana_entry = ctx.data["entries"][0]
    assert kana_entry["audioUrl"] is None
    assert kana_entry["audioUrls"] == {}
    assert kana_entry["noAudioReason"] == "skipped_unit:hiragana-basics"
