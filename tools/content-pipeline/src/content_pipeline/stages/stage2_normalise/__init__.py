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
KANA_SCRIPT_OVERRIDES: frozenset[str] = frozenset(
    {
        "またね",
    }
)
READING_OVERRIDES: dict[str, str] = {
    "四": "よん",
    "七": "なな",
}
ENTRY_OVERRIDES: dict[tuple[str, str], dict[str, Any]] = {
    ("そば", "そば"): {
        "gloss": ["soba", "buckwheat noodles"],
        "pos": "noun",
    },
    ("急行", "きゅうこう"): {
        "gloss": ["express train"],
        "pos": "noun",
    },
    ("フロント", "フロント"): {
        "gloss": ["front desk", "reception"],
        "pos": "noun",
    },
    ("カード", "カード"): {
        "gloss": ["card", "payment card"],
        "pos": "noun",
    },
    ("肉", "にく"): {
        "gloss": ["meat"],
        "pos": "noun",
    },
    ("熱", "ねつ"): {
        "gloss": ["fever", "temperature"],
        "pos": "noun",
    },
    ("半分", "はんぶん"): {
        "pos": "noun",
    },
    ("ちょっと", "ちょっと"): {
        "pos": "expression",
    },
    ("月", "つき"): {
        "gloss": ["month", "moon"],
        "pos": "noun",
    },
    ("早い", "はやい"): {
        "gloss": ["early", "fast", "quick"],
        "pos": "i-adjective",
    },
    ("遅い", "おそい"): {
        "gloss": ["late", "slow"],
        "pos": "i-adjective",
    },
    ("高い", "たかい"): {
        "gloss": ["expensive", "high", "tall"],
        "pos": "i-adjective",
    },
    ("降りる", "おりる"): {
        "gloss": ["to get off (a train, bus)", "to descend"],
        "pos": "verb",
    },
    ("普通", "ふつう"): {
        "gloss": ["local train", "normal", "ordinary"],
        "pos": "noun",
    },
    ("曲がる", "まがる"): {
        "gloss": ["to turn", "to bend", "to curve"],
        "pos": "verb",
    },
    ("禁煙", "きんえん"): {
        "gloss": ["non-smoking", "no smoking"],
        "pos": "noun",
    },
    ("元気", "げんき"): {
        "gloss": ["healthy", "well", "fine", "energetic"],
        "pos": "na-adjective",
    },
    ("よろしく", "よろしく"): {
        "gloss": ["nice to meet you", "please treat me well"],
        "pos": "expression",
    },
    ("信号", "しんごう"): {
        "gloss": ["traffic light", "signal"],
        "pos": "noun",
    },
    ("交換", "こうかん"): {
        "gloss": ["exchange", "replacement"],
        "pos": "noun",
    },
}
SCRIPT_OVERRIDES: dict[str, str] = {
    "ばんごはん": "晩ごはん",
}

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


SKIP_KE_INF = {"&ateji;", "&iK;", "&oK;", "&rK;", "&sK;"}
SKIP_RE_INF = {"&ik;", "&ok;", "&sk;", "&rk;"}

CUSTOM_ENTRIES: list[dict[str, Any]] = [
    {
        "script": "分かります",
        "reading": "わかります",
        "gloss": ["to understand (polite)"],
        "pos": "verb",
        "freqRank": 9001,
        "unit": "unassigned",
    },
    {
        "script": "分かりません",
        "reading": "わかりません",
        "gloss": ["do not understand (polite)"],
        "pos": "verb",
        "freqRank": 9002,
        "unit": "unassigned",
    },
    {
        "script": "大丈夫じゃない",
        "reading": "だいじょうぶじゃない",
        "gloss": ["not okay", "not alright"],
        "pos": "expression",
        "freqRank": 9003,
        "unit": "unassigned",
    },
    {
        "script": "歯ブラシ",
        "reading": "はぶらし",
        "gloss": ["toothbrush"],
        "pos": "noun",
        "freqRank": 9004,
        "unit": "unassigned",
    },
    {
        "script": "ATM",
        "reading": "えーてぃーえむ",
        "gloss": ["ATM", "cash machine"],
        "pos": "noun",
        "freqRank": 9005,
        "unit": "unassigned",
    },
    {
        "script": "電子マネー",
        "reading": "でんしまねー",
        "gloss": ["electronic money", "e-money"],
        "pos": "noun",
        "freqRank": 9006,
        "unit": "unassigned",
    },
]


class NormaliseError(ValueError):
    """Raised when raw dictionary data cannot be normalised into hanji-seed/1 shape."""


def map_pos_tag(raw_pos: str) -> str | None:
    cleaned = normalise_text(raw_pos).strip("&;").lower()
    if cleaned in JMDICT_POS_MAP:
        return JMDICT_POS_MAP[cleaned]
    if "noun" in cleaned or cleaned.startswith("pronoun"):
        return "noun"
    if "verb" in cleaned:
        return "verb"
    if "keiyoushi" in cleaned or "i-adjective" in cleaned:
        return "i-adjective"
    if "keiyodoshi" in cleaned or "na-adjective" in cleaned or "adjectival nouns" in cleaned:
        return "na-adjective"
    if "adverb" in cleaned:
        return "adverb"
    if "expression" in cleaned or "interjection" in cleaned or "particle" in cleaned:
        return "expression"
    if "numeric" in cleaned or cleaned == "num":
        return "noun"
    return None


def count_morae(reading: str) -> int:
    small_kana = set("ゃゅょぁぃぅぇぉャュョァィゥェォゎヮ")
    return sum(1 for ch in reading if ch not in small_kana)


def derive_pitch_pattern(drop: int, reading: str) -> str:
    if drop == 0:
        return "heiban"
    if drop == 1:
        return "atamadaka"
    mora_count = count_morae(reading)
    if drop >= mora_count:
        return "odaka"
    return "nakadaka"


def parse_kanjium_accents(path: Path) -> dict[tuple[str, str], int]:
    accents: dict[tuple[str, str], int] = {}
    if not path.is_file():
        return accents
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split("\t")
        if len(parts) < 3:
            continue
        script = normalise_text(parts[0])
        reading = normalise_text(parts[1])
        raw_pattern = parts[2].split(",")[0].strip()
        if not raw_pattern.isdigit():
            continue
        drop = int(raw_pattern)
        key = (script, reading)
        if key not in accents:
            accents[key] = drop
        fallback_key = (reading, reading)
        if fallback_key not in accents:
            accents[fallback_key] = drop
    return accents


def attach_pitch_accents(
    entries: list[dict[str, Any]],
    accents: dict[tuple[str, str], int],
) -> None:
    for entry in entries:
        script = str(entry["script"])
        reading = str(entry["reading"])
        drop = accents.get((script, reading))
        if drop is None:
            drop = accents.get((reading, reading))
        if drop is None:
            entry["pitchAccent"] = None
            entry["pitchPattern"] = None
        else:
            entry["pitchAccent"] = drop
            entry["pitchPattern"] = derive_pitch_pattern(drop, reading)


def parse_nf_rank(priority_tags: list[str], *, fallback_rank: int = 99999) -> int:
    ranks: list[int] = []
    for tag in priority_tags:
        match = NF_PRIORITY_RE.match(normalise_text(tag))
        if match:
            band = int(match.group(1))
            ranks.append((band - 1) * 500 + 1)
    return min(ranks) if ranks else fallback_rank


def _has_skip_inf(elem: ET.Element, tag: str, skip_set: set[str]) -> bool:
    return any(normalise_text(inf.text or "") in skip_set for inf in elem.findall(tag))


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

    by_key: dict[tuple[str, str], dict[str, Any]] = {}
    for seq_idx, elem in enumerate(root.findall("entry"), start=1):
        k_eles = elem.findall("k_ele")
        r_eles = elem.findall("r_ele")
        if not r_eles:
            continue

        keb_first = normalise_text(k_eles[0].findtext("keb") or "") if k_eles else ""
        preferred_reading = READING_OVERRIDES.get(keb_first)
        r_ele = r_eles[0]
        if preferred_reading is not None:
            for candidate_r in r_eles:
                if normalise_text(candidate_r.findtext("reb") or "") == preferred_reading:
                    r_ele = candidate_r
                    break
        if _has_skip_inf(r_ele, "re_inf", SKIP_RE_INF):
            continue

        reading = normalise_text(r_ele.findtext("reb") or "")
        if not KANA_RE.match(reading):
            continue

        if k_eles and _has_skip_inf(k_eles[0], "ke_inf", SKIP_KE_INF):
            continue

        senses = elem.findall("sense")
        pos: str | None = None
        raw_glosses: list[str] = []
        usually_kana = False
        for sense in senses:
            if not usually_kana:
                for misc_elem in sense.findall("misc"):
                    misc_text = normalise_text(misc_elem.text or "").strip("&;").lower()
                    if misc_text == "uk" or "usually written using kana alone" in misc_text:
                        usually_kana = True
                        break
            if pos is None:
                sense_pos: str | None = None
                for pos_elem in sense.findall("pos"):
                    mapped = map_pos_tag(pos_elem.text or "")
                    if mapped is not None:
                        sense_pos = mapped
                        break
                if sense_pos is not None:
                    sense_glosses: list[str] = []
                    for gloss_elem in sense.findall("gloss"):
                        lang = gloss_elem.attrib.get(
                            "{http://www.w3.org/XML/1998/namespace}lang", "eng"
                        )
                        if lang == "eng" and gloss_elem.text:
                            sense_glosses.append(gloss_elem.text)
                    if sense_glosses:
                        pos = sense_pos
                        raw_glosses = sense_glosses

        if k_eles and not usually_kana and reading not in KANA_SCRIPT_OVERRIDES:
            script = normalise_text(k_eles[0].findtext("keb") or "") or reading
            priorities = [p.text or "" for p in k_eles[0].findall("ke_pri")]
        else:
            script = reading
            priorities = [p.text or "" for p in k_eles[0].findall("ke_pri")] if k_eles else []
        if reading in SCRIPT_OVERRIDES:
            script = SCRIPT_OVERRIDES[reading]
        priorities.extend(p.text or "" for p in r_ele.findall("re_pri"))

        glosses = dedupe_glosses(raw_glosses)
        if pos is None or not glosses:
            continue

        freq_rank = parse_nf_rank(priorities, fallback_rank=50000 + seq_idx)
        key = (script, reading)
        existing = by_key.get(key)
        if existing is not None and existing["freqRank"] <= freq_rank:
            continue

        candidate = {
            "script": script,
            "reading": reading,
            "gloss": glosses,
            "pos": pos,
            "freqRank": freq_rank,
            "unit": default_unit,
            "source": source_id,
        }
        try:
            override = ENTRY_OVERRIDES.get(key)
            if override:
                candidate.update(override)
            by_key[key] = validate_entry(candidate, allowed_sources)
        except ValidationError as exc:
            raise NormaliseError(f"Invalid JMdict entry {script}|{reading}: {exc}") from exc

    return sorted(by_key.values(), key=lambda e: (e["freqRank"], e["script"], e["reading"]))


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

    jmdict_source_id = next((sid for sid in sorted(ingested) if sid.startswith("jmdict")), None)
    if jmdict_source_id is not None:
        existing_keys = {(e["script"], e["reading"]) for e in entries}
        for raw in CUSTOM_ENTRIES:
            key = (raw["script"], raw["reading"])
            if key in existing_keys:
                continue
            candidate = {**raw, "source": jmdict_source_id}
            try:
                entries.append(validate_entry(candidate, valid_source_ids))
            except ValidationError as exc:
                raise NormaliseError(
                    f"Invalid custom entry {raw['script']}|{raw['reading']}: {exc}"
                ) from exc
    entries.sort(key=lambda e: (e["freqRank"], e["script"], e["reading"]))
    kanji_items.sort(key=lambda k: (k["freqRank"], k["glyph"]))
    return entries, kanji_items


def run(ctx: PipelineContext) -> PipelineContext:
    ingested = getattr(ctx, "ingested_sources", None)
    if ingested:
        entries, kanji_items = normalise_ingested_sources(ingested)
        kanjium_source = next(
            (source for sid, source in sorted(ingested.items()) if sid.startswith("kanjium")),
            None,
        )
        if kanjium_source is not None:
            accents = parse_kanjium_accents(kanjium_source.local_path)
            attach_pitch_accents(entries, accents)
        ctx.data["entries"] = entries
        ctx.data["kanji"] = kanji_items
    ctx.data = nfc_normalize(ctx.data)
    ctx.completed_stages.append("stage2_normalise")
    return ctx
