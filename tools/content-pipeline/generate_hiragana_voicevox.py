from __future__ import annotations

import hashlib
import json
import subprocess
import urllib.parse
import urllib.request
from pathlib import Path

BASE_URL = "http://127.0.0.1:50021"
SEED_PATH = Path("../../packages/db/seed/seed.json")
AUDIO_DIR = Path("../../apps/web/public/audio")
TMP_DIR = Path("/tmp/voicevox-hiragana")

VOICE_MAP: dict[str, int] = {
    "jf_alpha": 10004,
    "jm_kumo": 10002,
}

SYNTH_TEXT_OVERRIDES: dict[str, str] = {
    "は": "ハ",
    "へ": "ヘ",
    "を": "ヲ",
}

HIRAGANA: list[str] = [
    "あ",
    "い",
    "う",
    "え",
    "お",
    "か",
    "き",
    "く",
    "け",
    "こ",
    "さ",
    "し",
    "す",
    "せ",
    "そ",
    "た",
    "ち",
    "つ",
    "て",
    "と",
    "な",
    "に",
    "ぬ",
    "ね",
    "の",
    "は",
    "ひ",
    "ふ",
    "へ",
    "ほ",
    "ま",
    "み",
    "む",
    "め",
    "も",
    "や",
    "ゆ",
    "よ",
    "ら",
    "り",
    "る",
    "れ",
    "ろ",
    "わ",
    "を",
    "ん",
]

VOICEVOX_SOURCE = {
    "id": "voicevox-nemo",
    "kind": "dataset",
    "name": "VOICEVOX Nemo (女声3, 男声3)",
    "version": "0.17.0",
    "date": "2026-12-25",
    "licence": "VOICEVOX Nemo Terms of Use (credit required)",
    "url": "https://voicevox.hiroshiba.jp/nemo/term/",
    "attribution": "Pronunciation audio generated offline with VOICEVOX Nemo (女声3, 男声3).",
}


def audio_filename(script: str, reading: str, voice: str) -> str:
    digest = hashlib.sha256(f"voicevox-nemo|{script}|{reading}|{voice}".encode()).hexdigest()[:16]
    return f"{digest}_{voice}.ogg"


def synthesize_wav(text: str, speaker_id: int, out_wav: Path, speed: float = 0.85) -> None:
    params = urllib.parse.urlencode({"text": text, "speaker": speaker_id})
    req = urllib.request.Request(f"{BASE_URL}/audio_query?{params}", method="POST")
    with urllib.request.urlopen(req) as resp:
        query = json.loads(resp.read().decode("utf-8"))

    query["speedScale"] = speed
    query["prePhonemeLength"] = 0.10
    query["postPhonemeLength"] = 0.10
    query["intonationScale"] = 0.6

    synth_params = urllib.parse.urlencode({"speaker": speaker_id})
    synth_req = urllib.request.Request(
        f"{BASE_URL}/synthesis?{synth_params}",
        data=json.dumps(query).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(synth_req) as resp:
        out_wav.write_bytes(resp.read())


def encode_normalized_ogg(in_wav: Path, out_ogg: Path) -> None:
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(in_wav),
            "-af",
            "loudnorm=I=-16:TP=-1.5:LRA=11",
            "-c:a",
            "libopus",
            "-b:a",
            "48k",
            "-ar",
            "24000",
            str(out_ogg),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def main() -> None:
    TMP_DIR.mkdir(parents=True, exist_ok=True)
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)

    seed = json.loads(SEED_PATH.read_text(encoding="utf-8"))
    target_set = set(HIRAGANA)

    generated: dict[str, dict[str, str]] = {}
    for kana in HIRAGANA:
        urls: dict[str, str] = {}
        for voice_key, speaker_id in VOICE_MAP.items():
            filename = audio_filename(kana, kana, voice_key)
            wav_path = TMP_DIR / f"{speaker_id}_{kana}.wav"
            ogg_path = AUDIO_DIR / filename
            synthesize_wav(SYNTH_TEXT_OVERRIDES.get(kana, kana), speaker_id, wav_path)
            encode_normalized_ogg(wav_path, ogg_path)
            urls[voice_key] = f"/audio/{filename}"
        generated[kana] = urls
        print(f"OK {kana} -> {urls['jf_alpha']}, {urls['jm_kumo']}")

    updated = 0
    for entry in seed.get("entries", []):
        if entry.get("unit") == "hiragana-basics" and entry.get("script") in target_set:
            urls = generated[entry["script"]]
            entry["audioUrls"] = urls
            entry["audioUrl"] = urls["jf_alpha"]
            entry["noAudioReason"] = None
            updated += 1

    sources = seed.setdefault("sources", [])
    if not any(s.get("id") == VOICEVOX_SOURCE["id"] for s in sources):
        sources.append(VOICEVOX_SOURCE)
        sources.sort(key=lambda s: s["id"])

    SEED_PATH.write_text(
        json.dumps(seed, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Updated {updated} hiragana-basics entries in {SEED_PATH}")


if __name__ == "__main__":
    main()
