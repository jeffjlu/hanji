from __future__ import annotations

import re
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

from content_pipeline.canonical import nfc_normalize
from content_pipeline.context import PipelineContext
from content_pipeline.stages.stage1_ingest import IngestedSource
from content_pipeline.validation import (
    KANA_RE,
    KUN_READING_RE,
    ON_READING_RE,
    ValidationError,
    dedupe_glosses,
    normalise_text,
    validate_entry,
    validate_kanji,
)

NF_PRIORITY_RE = re.compile(r"^nf(\d{2})$")

JMDICT_POS_MAP: dict[str, str] = {
    "n": "noun",
    "n-adv": "noun",
    "n-pref": "noun",
    "n-suf": "noun",
    "n-t": "noun",
    "pn": "noun",
    "v1": "verb",
    "v1-s": "verb",
    "v5u": "verb",
    "v5u-s": "verb",
    "v5k": "verb",
    "v5k-s": "verb",
    "v5g": "verb",
    "v5s": "verb",
    "v5t": "verb",
    "v5n": "verb",
    "v5b": "verb",
    "v5m": "verb",
    "v5r": "verb",
    "v5r-i": "verb",
    "vs": "verb",
    "vs-i": "verb",
    "vs-s": "verb",
    "vk": "verb",
    "vi": "verb",
    "vt": "verb",
    "adj-i": "i-adjective",
    "adj-ix": "i-adjective",
    "adj-na": "na-adjective",
    "adj-no": "noun",
    "adv": "adverb",
    "adv-to": "adverb",
    "exp": "expression",
    "int": "expression",
    "prt": "expression",
}


class NormaliseError(ValueError):
    """Raised when raw dictionary data cannot be normalised into hanji-seed/1 shape."""


def map_pos_tag(raw_pos: str) -> str | None:
    cleaned = normalise_text(raw_pos).strip("&;").lower()
    return JMDICT_POS_MAP.get(cleaned)


def parse_nf_rank(priority_tags: list[str], *, fallback_rank: int = 99999) -> int:
    ranks: list[int] = []
    for tag in priority_tags:
        match = NF_PRIORITY_RE.match(normalise_text(tag))
        if match:
            band = int(match.group(1))
            ranks.append((band - 1) * 500 + 1)
    return min(ranks) if ranks else fallback_rank


def parse_jmdict_xml(
    xml_path: Path,
    source_id: str,
    *,
    default_unit: str = "unassigned",
    valid_source_ids: set[str] | None = None,
) -> list[dict[str, Any]]:
    allowed_sources = valid_source_ids if valid_source_ids is not None else {source_id}
    tree = ET.parse(xml_path)
    root = tree.getroot()

    entries: list[dict[str, Any]] = []
    for seq_idx, elem in enumerate(root.findall("entry"), start=1):
        k_eles = elem.findall("k_ele")
        r_eles = elem.findall("r_ele")
        if not r_eles:
            continue

        reading = normalise_text(r_eles[0].findtext("reb") or "")
        if not KANA_RE.match(reading):
            continue

        if k_eles:
            script = normalise_text(k_eles[0].findtext("keb") or "") or reading
            priorities = [p.text or "" for p in k_eles[0].findall("ke_pri")]
        else:
            script = reading
            priorities = []
        priorities.extend(p.text or "" for p in r_eles[0].findall("re_pri"))

        senses = elem.findall("sense")
        pos: str | None = None
        raw_glosses: list[str] = []
        for sense in senses:
            if pos is None:
                for pos_elem in sense.findall("pos"):
                    mapped = map_pos_tag(pos_elem.text or "")
                    if mapped is not None:
                        pos = mapped
                        break
            for gloss_elem in sense.findall("gloss"):
                lang = gloss_elem.attrib.get("{http://www.w3.org/XML/1998/namespace}lang", "eng")
                if lang == "eng" and gloss_elem.text:
                    raw_glosses.append(gloss_elem.text)

        glosses = dedupe_glosses(raw_glosses)
        if pos is None or not glosses:
            continue

        candidate = {
            "script": script,
            "reading": reading,
            "gloss": glosses,
            "pos": pos,
            "freqRank": parse_nf_rank(priorities, fallback_rank=50000 + seq_idx),
            "unit": default_unit,
            "source": source_id,
        }
        try:
            entries.append(validate_entry(candidate, allowed_sources))
        except ValidationError as exc:
            raise NormaliseError(f"Invalid JMdict entry {script}|{reading}: {exc}") from exc

    return sorted(entries, key=lambda e: (e["freqRank"], e["script"], e["reading"]))


def parse_kanjidic2_xml(
    xml_path: Path,
    source_id: str,
    *,
    valid_source_ids: set[str] | None = None,
) -> list[dict[str, Any]]:
    allowed_sources = valid_source_ids if valid_source_ids is not None else {source_id}
    tree = ET.parse(xml_path)
    root = tree.getroot()

    items: list[dict[str, Any]] = []
    for seq_idx, char_elem in enumerate(root.findall("character"), start=1):
        glyph = normalise_text(char_elem.findtext("literal") or "")
        freq_text = normalise_text(char_elem.findtext("misc/freq") or "")
        freq_rank = (
            int(freq_text) if freq_text.isdigit() and int(freq_text) > 0 else 50000 + seq_idx
        )

        on_readings: list[str] = []
        kun_readings: list[str] = []
        for reading_elem in char_elem.findall("reading_meaning/rmgroup/reading"):
            r_type = reading_elem.attrib.get("r_type")
            text = normalise_text(reading_elem.text or "")
            if r_type == "ja_on" and ON_READING_RE.match(text) and text not in on_readings:
                on_readings.append(text)
            elif r_type == "ja_kun" and KUN_READING_RE.match(text) and text not in kun_readings:
                kun_readings.append(text)

        raw_glosses: list[str] = []
        for meaning_elem in char_elem.findall("reading_meaning/rmgroup/meaning"):
            if "m_lang" in meaning_elem.attrib:
                continue
            if meaning_elem.text:
                raw_glosses.append(meaning_elem.text)

        glosses = dedupe_glosses(raw_glosses)
        if not glosses or (not on_readings and not kun_readings):
            continue

        candidate = {
            "glyph": glyph,
            "onReadings": on_readings,
            "kunReadings": kun_readings,
            "gloss": glosses,
            "freqRank": freq_rank,
            "source": source_id,
        }
        try:
            items.append(validate_kanji(candidate, allowed_sources))
        except ValidationError as exc:
            raise NormaliseError(f"Invalid KANJIDIC2 glyph {glyph}: {exc}") from exc

    return sorted(items, key=lambda k: (k["freqRank"], k["glyph"]))


def normalise_ingested_sources(
    ingested: dict[str, IngestedSource],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    valid_source_ids = set(ingested.keys())
    entries: list[dict[str, Any]] = []
    kanji_items: list[dict[str, Any]] = []

    for source_id, source in sorted(ingested.items()):
        if source_id.startswith("jmdict"):
            entries.extend(
                parse_jmdict_xml(
                    source.local_path,
                    source_id,
                    valid_source_ids=valid_source_ids,
                )
            )
        elif source_id.startswith("kanjidic"):
            kanji_items.extend(
                parse_kanjidic2_xml(
                    source.local_path,
                    source_id,
                    valid_source_ids=valid_source_ids,
                )
            )

    entries.sort(key=lambda e: (e["freqRank"], e["script"], e["reading"]))
    kanji_items.sort(key=lambda k: (k["freqRank"], k["glyph"]))
    return entries, kanji_items


def run(ctx: PipelineContext) -> PipelineContext:
    ingested = getattr(ctx, "ingested_sources", None)
    if ingested:
        entries, kanji_items = normalise_ingested_sources(ingested)
        ctx.data["entries"] = entries
        ctx.data["kanji"] = kanji_items
    ctx.data = nfc_normalize(ctx.data)
    ctx.completed_stages.append("stage2_normalise")
    return ctx
