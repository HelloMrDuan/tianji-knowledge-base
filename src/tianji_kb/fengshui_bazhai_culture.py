"""Exact historical 八宅 name lookup from reviewed private Canonical entries.

This has no input from the compass/house engine and never infers a person's or
a home's group, direction, compatibility, fortune, layout or recommendation.
The allowlisted short quotations below are *witness pins*, not a fallback:
eight terms, both sources and the relevant approved sections must be present
and agree before anything is projected.
"""
from collections import Counter

from .runtime_catalog import RuntimeUnavailable

PREFIX = "fengshui.term.bazhai-culture."
SCOPE_MARK = "bazhai-historical-group-lookup-v1"
SCOPE = "仅两部不同古籍的八卦历史分组名目查阅，不推导住宅、出生、命宅、方位、吉凶或布局。"
# Explicit query choices only. 離、兌 retain their historical characters in
# citations; the single-symbol selection uses the site's simplified names.
TRIGRAMS = {
    "坎": ("坎", "kan"), "离": ("離", "li"), "震": ("震", "zhen"),
    "巽": ("巽", "xun"), "乾": ("乾", "qian"), "坤": ("坤", "kun"),
    "艮": ("艮", "gen"), "兑": ("兌", "dui"),
}
SOURCE_IDS = (
    "fengshui.source.bazhai-saoye-v1",
    "fengshui.source.yangzhai-tianyige-wanli-v1",
)
# Only four authorized consecutive historical excerpts. All source fields and
# their hierarchy are independently resolved and checked; no hard-coded result
# can be returned if the private source release is absent or inconsistent.
WITNESSES = (
    {
        "work": "八宅明鏡", "edition": "清上海掃葉山房合刊", "key": "saoye",
        "catalog_id": "NLC892-GBZX0301012368-287543",
        "pdf": "347281dba5998391b59138cbf45224e0df30f41d9eda2767f9d54f5ccb3f8315",
        "context": "本书卷上正文涉及宅、命；这里只抄东／西四宅名称，不据此判断人或住宅。",
        "east": ("東四宅", "坎離震巽東四宅", "卷上二十一 · PDF 31", "卷上·東西四宅名目（选段定位）", "group"),
        "west": ("西四宅", "乾坤艮兌西四宅", "卷上二十一 · PDF 31", "卷上·東西四宅名目（选段定位）", "group"),
    },
    {
        "work": "新刻東海王先生纂輯陽宅十書", "edition": "明萬曆刻本", "key": "tianyige",
        "catalog_id": "Tianyige-330000-1705-0007405",
        "pdf": "b6394102a995bb66df173452b37614b29d58e34ff85e08c43077006572ac48a5",
        "context": "原书用福元／生人历史名目，并非实际住宅坐向；不同著作不合并为统一宅法判断。",
        "east": ("東四位", "震巽坎離宮為東四位", "上卷三十六 · PDF 41", "東四位宅圖說", "east"),
        "west": ("西四位", "乾坤艮兌宮為西四位", "上卷四十四 · PDF 49", "西四位宅圖說", "west"),
    },
)


def _must(ok):
    if not ok:
        raise RuntimeUnavailable("八宅历史名目来源尚未完成核验")


def _entity(model, eid, collection):
    entry = model["entities"].get(eid)
    _must(isinstance(entry, (tuple, list)) and len(entry) == 2 and entry[0] == collection
          and isinstance(entry[1], dict) and entry[1].get("id") == eid)
    return entry[1]


def _check_source(model, index):
    sid, witness = SOURCE_IDS[index], WITNESSES[index]
    source = model["sources"].get(sid, {})
    _must(isinstance(source, dict) and source.get("source_id") == sid
          and source.get("title") == witness["work"] + "（" + witness["edition"] + "）"
          and source.get("catalog_id") == witness["catalog_id"]
          and source.get("pdf_sha256") == witness["pdf"]
          and source.get("kind") == "classical" and source.get("provenance_kind") == "library_scan"
          and source.get("public_domain") is True and source.get("evidence_level") == "C")


def _citation(model, ref, index, group, glyph):
    sid, witness = SOURCE_IDS[index], WITNESSES[index]
    label, quote, locator, chapter_name, chapter_key = witness[group]
    sec_id = "fengshui.section.bazhai-culture." + witness["key"] + "." + group
    classic_id = "fengshui.classic.bazhai-culture." + witness["key"]
    chapter_id = "fengshui.chapter.bazhai-culture." + witness["key"] + "." + chapter_key
    _must(isinstance(ref, dict) and set(ref) == {"source_id", "section_id", "original_text", "role"}
          and ref["source_id"] == sid and ref["section_id"] == sec_id and ref["role"] == "classical"
          and ref["original_text"] == quote and glyph in quote[:4] and len(set(quote[:4])) == 4)
    section = _entity(model, sec_id, "sections")
    _must(section.get("source_id") == sid and section.get("domain") == "fengshui"
          and section.get("review", {}).get("status") == "approved"
          and section.get("review", {}).get("scope") == SCOPE_MARK
          and section.get("text") == ref["original_text"] and section.get("locator") == locator
          and section.get("name") == label + "历史分组短引"
          and section.get("chapter_id") == chapter_id and section.get("classic_id") == classic_id)
    chapter = _entity(model, chapter_id, "chapters")
    classic = _entity(model, classic_id, "classics")
    _must(chapter.get("domain") == classic.get("domain") == "fengshui"
          and chapter.get("classic_id") == classic_id and chapter.get("name") == chapter_name
          and chapter.get("locator") == locator and classic.get("source_id") == sid
          and classic.get("body_stage") == "quarantine"
          and classic.get("name") == witness["work"] + "（" + witness["edition"] + "）")
    # Only the reviewed short text and human-readable source/locator. No raw
    # source records, section IDs, source URLs, hashes or executable fields.
    return {
        "work": witness["work"], "edition": witness["edition"], "locator": section["locator"],
        "label": label, "text": section["text"], "grade": "C", "context": witness["context"],
    }


def _validated(model):
    for i in range(len(SOURCE_IDS)):
        _check_source(model, i)
    terms = {eid for eid in model["entities"] if eid.startswith(PREFIX)}
    _must(terms == {PREFIX + suffix for _, suffix in TRIGRAMS.values()})
    rows, counts = {}, Counter()
    for symbol, (glyph, suffix) in TRIGRAMS.items():
        term = _entity(model, PREFIX + suffix, "terms")
        attrs = term.get("attributes", {})
        _must(isinstance(attrs, dict) and set(attrs) == {"scope", "symbol", "source_glyph", "group"}
              and attrs["scope"] == SCOPE_MARK and attrs["symbol"] == symbol and attrs["source_glyph"] == glyph
              and attrs["group"] in ("east", "west") and term.get("domain") == "fengshui"
              and term.get("name") == "八宅历史分组·" + glyph)
        group = attrs["group"]
        refs = term.get("source_refs")
        _must(isinstance(refs, list) and len(refs) == 2)
        rows[symbol] = [_citation(model, ref, i, group, glyph) for i, ref in enumerate(refs)]
        counts[group] += 1
    _must(counts == Counter({"east": 4, "west": 4}))
    return rows


def lookup(trigram, model):
    """Take exactly one chosen trigram name, never an existing chart value."""
    if type(trigram) is not str or trigram not in TRIGRAMS:
        raise ValueError("请选择八个卦名之一")
    try:
        citations = _validated(model)[trigram]
        return {"status": "reviewed_bazhai_culture_lookup", "scope": SCOPE,
                "trigram": trigram, "citations": citations, "ai_enabled": False}
    except RuntimeUnavailable:
        raise
    except (KeyError, TypeError, ValueError, AttributeError) as exc:
        raise RuntimeUnavailable("八宅历史名目来源尚未完成核验") from exc
