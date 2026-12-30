from __future__ import annotations

from pathlib import Path
from typing import Any

from content_pipeline.canonical import SEED_FORMAT, canonical_json_bytes
from content_pipeline.context import PipelineContext

ALLOWED_ENTRY_KEYS = (
    "freqRank",
    "gloss",
    "noAudioReason",
    "pos",
    "reading",
    "script",
    "source",
    "unit",
    "audioUrl",
    "audioUrls",
    "pitchAccent",
    "pitchPattern",
)


def _strip_entry(item: dict[str, Any]) -> dict[str, Any]:
    return {k: item[k] for k in ALLOWED_ENTRY_KEYS if k in item}


def build_seed_payload(
    *,
    sources: list[dict[str, Any]],
    units: list[dict[str, Any]],
    entries: list[dict[str, Any]],
    kanji: list[dict[str, Any]],
    cards: list[dict[str, Any]],
    texts: list[dict[str, Any]] | None = None,
    language: str = "ja",
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "format": SEED_FORMAT,
        "language": language,
        "sources": sorted(sources, key=lambda item: item["id"]),
        "units": sorted(units, key=lambda item: (item["position"], item["slug"])),
        "entries": sorted(
            (_strip_entry(e) for e in entries),
            key=lambda item: (item["freqRank"], item["script"], item["reading"]),
        ),
        "kanji": sorted(
            kanji,
            key=lambda item: (item["freqRank"], item["glyph"]),
        ),
        "cards": sorted(
            cards,
            key=lambda item: (item["unit"], item["position"], item["kind"]),
        ),
    }
    if texts:
        payload["texts"] = sorted(
            texts,
            key=lambda item: (item.get("unitSlug", ""), item.get("slug", "")),
        )
    return payload


def write_seed_file(payload: dict[str, Any], output_path: Path) -> bytes:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    raw = canonical_json_bytes(payload)
    output_path.write_bytes(raw)
    return raw


def run(ctx: PipelineContext) -> PipelineContext:
    payload = build_seed_payload(
        sources=ctx.data.get("sources", []),
        units=ctx.data.get("units", []),
        entries=ctx.data.get("entries", []),
        kanji=ctx.data.get("kanji", []),
        cards=ctx.data.get("cards", []),
        texts=ctx.data.get("texts") or None,
    )
    write_seed_file(payload, ctx.output_path)
    ctx.completed_stages.append("stage5_emit")
    return ctx
