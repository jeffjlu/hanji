from __future__ import annotations

import unicodedata
from pathlib import Path

import pytest

from content_pipeline.stages.stage2_normalise import (
    parse_jmdict_xml,
    parse_kanjidic2_xml,
)
from content_pipeline.validation import ValidationError, dedupe_glosses, validate_entry


def test_dedupe_glosses_is_case_insensitive_and_nfc() -> None:
    nfd = unicodedata.normalize("NFD", " café ")
    assert dedupe_glosses(["Water", "water", nfd, "Café", "   "]) == ["Water", "café"]


def test_parse_jmdict_xml_normalises_and_dedupes(tmp_path: Path) -> None:
    nfd_reading = unicodedata.normalize("NFD", "たべる")
    xml_path = tmp_path / "jmdict.xml"
    xml_path.write_text(
        f"""<?xml version="1.0" encoding="UTF-8"?>
<JMdict>
  <entry>
    <k_ele><keb> 食べる </keb><ke_pri>nf02</ke_pri></k_ele>
    <r_ele><reb> {nfd_reading} </reb><re_pri>news1</re_pri></r_ele>
    <sense>
      <pos>v1</pos>
      <gloss>to eat</gloss>
      <gloss>To Eat</gloss>
      <gloss>to consume</gloss>
      <gloss xml:lang="fre">manger</gloss>
    </sense>
  </entry>
</JMdict>
""",
        encoding="utf-8",
    )

    entries = parse_jmdict_xml(xml_path, "jmdict-e")
    assert entries == [
        {
            "script": "食べる",
            "reading": "たべる",
            "gloss": ["to eat", "to consume"],
            "pos": "verb",
            "freqRank": 501,
            "unit": "unassigned",
            "source": "jmdict-e",
        }
    ]


def test_parse_kanjidic2_xml_validates_on_and_kun_formats(tmp_path: Path) -> None:
    xml_path = tmp_path / "kanjidic2.xml"
    xml_path.write_text(
        """<?xml version="1.0" encoding="UTF-8"?>
<kanjidic2>
  <character>
    <literal>食</literal>
    <misc><freq>328</freq></misc>
    <reading_meaning>
      <rmgroup>
        <reading r_type="ja_on">ショク</reading>
        <reading r_type="ja_kun">た.べる</reading>
        <reading r_type="ja_kun">BAD</reading>
        <meaning>eat</meaning>
        <meaning>Eat</meaning>
        <meaning>food</meaning>
        <meaning m_lang="fr">manger</meaning>
      </rmgroup>
    </reading_meaning>
  </character>
</kanjidic2>
""",
        encoding="utf-8",
    )

    kanji = parse_kanjidic2_xml(xml_path, "kanjidic2")
    assert kanji == [
        {
            "glyph": "食",
            "onReadings": ["ショク"],
            "kunReadings": ["た.べる"],
            "gloss": ["eat", "food"],
            "freqRank": 328,
            "source": "kanjidic2",
        }
    ]


def test_validate_entry_rejects_unknown_source() -> None:
    with pytest.raises(ValidationError, match="unknown source id"):
        validate_entry(
            {
                "script": "水",
                "reading": "みず",
                "gloss": ["water"],
                "pos": "noun",
                "freqRank": 1,
                "unit": "food-and-drink",
                "source": "missing-source",
            },
            valid_source_ids={"jmdict-e"},
        )
