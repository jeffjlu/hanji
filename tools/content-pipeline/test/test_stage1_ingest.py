from __future__ import annotations

import json
from pathlib import Path

import pytest

from content_pipeline.stages.stage1_ingest import (
    IngestError,
    compute_sha256,
    ingest_sources,
)


def _valid_metadata(source_id: str = "jmdict-e") -> dict[str, str]:
    return {
        "id": source_id,
        "kind": "dataset",
        "name": "JMdict_e (EDRDG)",
        "version": "2026-12-01",
        "date": "2026-12-01",
        "licence": "CC BY-SA 4.0",
        "url": "https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project",
        "attribution": "EDRDG JMdict_e dictionary file.",
    }


def test_ingest_sources_reads_verified_cache(tmp_path: Path) -> None:
    data_file = tmp_path / "jmdict.xml"
    data_file.write_text("<JMdict />", encoding="utf-8")
    manifest = {
        "sources": [
            {
                "file": "jmdict.xml",
                "sha256": compute_sha256(data_file),
                "metadata": _valid_metadata(),
            }
        ]
    }
    (tmp_path / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")

    result = ingest_sources(tmp_path)
    assert list(result.keys()) == ["jmdict-e"]
    assert result["jmdict-e"].local_path == data_file


def test_ingest_sources_fails_on_checksum_mismatch(tmp_path: Path) -> None:
    data_file = tmp_path / "jmdict.xml"
    data_file.write_text("<JMdict />", encoding="utf-8")
    manifest = {
        "sources": [
            {
                "file": "jmdict.xml",
                "sha256": "0" * 64,
                "metadata": _valid_metadata(),
            }
        ]
    }
    (tmp_path / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")

    with pytest.raises(IngestError, match="Checksum mismatch"):
        ingest_sources(tmp_path)


def test_ingest_sources_fails_on_missing_source_metadata(tmp_path: Path) -> None:
    data_file = tmp_path / "jmdict.xml"
    data_file.write_text("<JMdict />", encoding="utf-8")
    meta = _valid_metadata()
    del meta["attribution"]
    manifest = {
        "sources": [
            {
                "file": "jmdict.xml",
                "sha256": compute_sha256(data_file),
                "metadata": meta,
            }
        ]
    }
    (tmp_path / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")

    with pytest.raises(IngestError, match="attribution"):
        ingest_sources(tmp_path)
