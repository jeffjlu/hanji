from __future__ import annotations

import hashlib
import json
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from content_pipeline.context import PipelineContext
from content_pipeline.validation import (
    ValidationError,
    validate_entry,
    validate_kanji,
    validate_source_metadata,
)


class IngestError(RuntimeError):
    """Raised when source manifest, files, or SHA-256 checksums fail verification."""


@dataclass(frozen=True)
class IngestedSource:
    metadata: dict[str, Any]
    local_path: Path
    sha256: str


def compute_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def verify_checksum(path: Path, expected_sha256: str) -> str:
    expected = expected_sha256.strip().lower()
    if not expected:
        raise IngestError(f"Missing expected sha256 checksum for {path.name}")
    actual = compute_sha256(path)
    if actual != expected:
        raise IngestError(f"Checksum mismatch for {path.name}: expected {expected}, got {actual}")
    return actual


def _download_file(url: str, destination: Path) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    request = urllib.request.Request(url, headers={"User-Agent": "hanji-content-pipeline/1"})
    with urllib.request.urlopen(request, timeout=60) as response:
        destination.write_bytes(response.read())


def load_manifest(manifest_path: Path) -> list[dict[str, Any]]:
    if not manifest_path.exists():
        raise IngestError(f"Missing source manifest: {manifest_path}")
    data = json.loads(manifest_path.read_text(encoding="utf-8"))
    sources = data.get("sources") if isinstance(data, dict) else None
    if not isinstance(sources, list) or not sources:
        raise IngestError(f"Manifest {manifest_path} must contain a non-empty 'sources' list")
    return sources


def ingest_sources(
    input_dir: Path,
    *,
    manifest_name: str = "manifest.json",
    allow_download: bool = False,
) -> dict[str, IngestedSource]:
    manifest_path = input_dir / manifest_name
    raw_sources = load_manifest(manifest_path)

    ingested: dict[str, IngestedSource] = {}
    for raw in raw_sources:
        if not isinstance(raw, dict):
            raise IngestError("Each manifest entry must be an object")

        raw_meta = raw.get("metadata")
        if not isinstance(raw_meta, dict):
            raise IngestError(f"Missing source metadata for manifest item {raw.get('file')!r}")

        try:
            metadata = validate_source_metadata(raw_meta)
        except ValidationError as exc:
            raise IngestError(f"Invalid source metadata: {exc}") from exc

        source_id = metadata["id"]
        if source_id in ingested:
            raise IngestError(f"Duplicate source id in manifest: {source_id!r}")

        rel_file = raw.get("file")
        if rel_file is None:
            ingested[source_id] = IngestedSource(
                metadata=metadata,
                local_path=manifest_path,
                sha256="",
            )
            continue
        if not isinstance(rel_file, str) or not rel_file.strip():
            raise IngestError(f"Missing 'file' path for source {source_id!r}")

        expected_sha256 = raw.get("sha256")
        if not isinstance(expected_sha256, str) or not expected_sha256.strip():
            raise IngestError(f"Missing 'sha256' checksum for source {source_id!r}")

        local_path = input_dir / rel_file
        if not local_path.exists():
            download_url = raw.get("download_url")
            if allow_download and isinstance(download_url, str) and download_url.strip():
                _download_file(download_url.strip(), local_path)
            else:
                raise IngestError(f"Missing cached file for source {source_id!r}: {local_path}")

        actual_sha256 = verify_checksum(local_path, expected_sha256)
        ingested[source_id] = IngestedSource(
            metadata=metadata,
            local_path=local_path,
            sha256=actual_sha256,
        )

    return dict(sorted(ingested.items()))


def load_scenario_file(scenario_path: Path) -> dict[str, list[dict[str, Any]]]:
    raw = json.loads(scenario_path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict):
        raise IngestError(f"Scenario file {scenario_path} must be a JSON object")

    try:
        sources = [validate_source_metadata(s) for s in raw.get("sources", [])]
        source_ids = {s["id"] for s in sources}
        entries = [validate_entry(e, source_ids) for e in raw.get("entries", [])]
        kanji = [validate_kanji(k, source_ids) for k in raw.get("kanji", [])]
    except ValidationError as exc:
        raise IngestError(f"Invalid scenario file {scenario_path}: {exc}") from exc

    return {
        "sources": sources,
        "units": list(raw.get("units", [])),
        "entries": entries,
        "kanji": kanji,
        "cards": list(raw["cards"]) if raw.get("cards") else None,
    }


def run(ctx: PipelineContext) -> PipelineContext:
    if ctx.input_dir.is_file() and ctx.input_dir.suffix == ".json":
        scenario = load_scenario_file(ctx.input_dir)
        ctx.data.update(scenario)
    else:
        manifest_path = ctx.input_dir / "manifest.json"
        if manifest_path.exists():
            ingested = ingest_sources(ctx.input_dir)
            ctx.ingested_sources = ingested  # type: ignore[attr-defined]
            ctx.data["sources"] = [item.metadata for item in ingested.values()]
    ctx.completed_stages.append("stage1_ingest")
    return ctx
