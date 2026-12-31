"""TJ-013.2 A: fail-closed admission of Bazi-scene AI text.

This is an intentionally conservative release contract, not a semantic
classifier. A language model may select complete server-produced reviewed
fact lines, approved boundary sentences and isolated, short reviewed
cultural quotations. It cannot supply a new sentence or a connective that
changes the conclusion. The input to the allowlist is the server's same
deterministic execution, never the model reply or its echoed basis.

All nine existing Bazi-dependent scenes share the A refusal: lack of a
xiyong field is absence of evidence, not a license to infer from strength.
Independent dream, Liuyao and Zhouyi scenes keep their own established
interpretation gate. This does not certify arbitrary free prose.
"""
from .bazi_xiyong_public import is_valid_public_presentation

A_SCENES = frozenset((
    "bazi", "career", "romance", "compatibility", "life",
    "daily", "weekly", "monthly", "yearly",
))
A_BOUNDARY_SENTENCES = (
    "这是对已算结果的文化解读。",
    "已算出的结构已如上，暂不可判的仍暂不可判。",
    "已算出的确定性事实以原结果为准。",
    "统一喜用结论暂不可判。",
    "统一喜用尚不可判，只作传统文化对照。",
    "系统不输出统一喜用神。",
    "调候与病药依据分别呈现，不作统一喜用结论。",
    "各体系陈述并列呈现，系统不作统一裁定。",
    "不根据已审局部强弱形态推定喜用。",
    "以下是已审典籍中的文化记载，不作个人判断。",
)
QUOTE_SCOPE = A_BOUNDARY_SENTENCES[-1]
_QUOTE_PREFIX = "典籍原文：「"
_QUOTE_SUFFIX = "」。"
_MAX_QUOTE = 120


def _mapping(value):
    return value if isinstance(value, dict) else {}


def _lines(target, items):
    if not isinstance(items, (list, tuple)):
        return
    for line in items:
        if (isinstance(line, str) and 0 < len(line) <= 1200
                and line == line.strip() and len(line.splitlines()) == 1
                and line.endswith(("。", "！", "？"))):
            target.add(line)


def _narrative_lines(target, narrative):
    from .cross_layer_narrative import is_valid_cross_layer_narrative
    if is_valid_cross_layer_narrative(narrative):
        for paragraph in narrative["paragraphs"]:
            _lines(target, [s["text"] for s in paragraph["sentences"]])


def admitted_fact_lines(scene, deterministic):
    """Select complete existing reviewed presentation sentences only.

    The domain builders still own the calculation and the evidence check.
    No arbitrary object traversal, research-reference lines, candidate
    scores, user/model-provided basis, or new factual templates are admitted.
    """
    result = _mapping(deterministic)
    lines = set()
    xiyong = result.get("xiyong_presentation")
    if scene in A_SCENES and is_valid_public_presentation(xiyong):
        for block in ("tiaohou", "bingyao"):
            _lines(lines, xiyong["blocks"][block]["lines"])
        _lines(lines, [xiyong["scope_statement"], xiyong["relations_closing_line"]])
        _lines(lines, xiyong["limitations"])

    if scene == "bazi":
        from .bazi_profile_presentation import is_valid_bazi_profile_presentation
        profile = result.get("profile_presentation")
        if is_valid_bazi_profile_presentation(profile):
            for section in profile["sections"]:
                # The strength and fuyi sections can embed model-candidate
                # research text in `lines`, not only in research_reference.
                # Never allow those as AI fact templates.
                if (section["id"] in ("five_elements", "pattern", "xiyong", "dayun")
                        and section["research_reference"] is None):
                    _lines(lines, section["lines"])
    elif scene == "career":
        from .career_presentation import is_valid_career_presentation
        presentation = result.get("career_presentation")
        if is_valid_career_presentation(presentation):
            for section in presentation["sections"]:
                if section["id"] == "cross_layer_narrative":
                    _narrative_lines(lines, section["content"])
    elif scene == "life":
        from .life_presentation import is_valid_life_presentation
        presentation = result.get("life_presentation")
        if is_valid_life_presentation(presentation):
            _narrative_lines(lines, presentation["cross_layer_narrative"])
    elif scene == "romance":
        from .romance_presentation import is_valid_romance_presentation
        presentation = result.get("romance_presentation")
        if is_valid_romance_presentation(presentation):
            _lines(lines, [s["summary"] for s in presentation["sections"]])
    elif scene == "compatibility":
        from .compatibility_presentation import is_valid_compatibility_presentation
        presentation = result.get("compatibility_presentation")
        if is_valid_compatibility_presentation(presentation):
            for section in presentation["sections"]:
                if section["id"] == "cross_person_narrative":
                    facts = section["facts"]
                    _lines(lines, [facts.get(k) for k in
                                   ("presentations", "cross_person", "undecided")])
    elif scene in ("daily", "weekly", "monthly", "yearly"):
        # period_presentation builds this closed scene-level object from
        # the real result; there is no standalone projection validator.
        p = _mapping(result.get(scene + "_presentation"))
        if (p.get("variant") == "ziping-structural-v1" and p.get("status") == "presented"
                and set(p) == {"variant", "title", "status", "summary", "sections",
                               "sources", "limitations", "undecided"}):
            _lines(lines, [p.get("summary")])
            for section in p.get("sections") or ():
                if isinstance(section, dict) and set(section) == {"id", "title", "lines", "basis"}:
                    _lines(lines, section["lines"])
    return tuple(sorted(lines))


def reviewed_quote_records(deterministic, evidence):
    """Return quote validation material, bounded to reviewed A/B/C sources.

    The public xiyong builder's same-request evidence binding is also a
    legitimate short-quote source even when the public evidence map omits
    its raw research citation. No internal source ids are exported.
    """
    records = {}
    for key, row in _mapping(evidence).items():
        if (isinstance(row, dict) and row.get("evidence_level") in ("A", "B", "C")
                and isinstance(row.get("original_text"), str) and row["original_text"]
                and isinstance(row.get("classic_title"), str) and row["classic_title"]):
            records["reviewed:" + str(key)] = {
                "classic_title": row["classic_title"][:_MAX_QUOTE],
                "original_text": row["original_text"][:_MAX_QUOTE],
            }
    xiyong = _mapping(deterministic).get("xiyong_presentation")
    if is_valid_public_presentation(xiyong):
        for system in ("tiaohou", "bingyao"):
            block = xiyong["blocks"][system]
            title = block["source_label"].removeprefix("《").removesuffix("》")
            evidence_block = block["evidence"]
            quotes = ([evidence_block.get("quote")] if system == "tiaohou"
                      else [row.get("quote") for row in evidence_block.get("quotes", [])
                            if isinstance(row, dict)])
            for index, quote in enumerate(quotes):
                if isinstance(quote, str) and 0 < len(quote) <= _MAX_QUOTE:
                    records[f"bound:{system}:{index}"] = {
                        "classic_title": title, "original_text": quote,
                    }
    return records


def text_admitted(scene, text, deterministic=None, evidence=None):
    """Every byte of non-whitespace text must be an admitted complete unit.

    Exact matching, not a blacklist/regex claim detector. Punctuation or
    alternative wording outside the admitted unit fails closed, even when
    it omits the words 喜用. A cultural quote must be isolated in the fixed
    neutral frame and be accompanied by the explicit non-personal scope.
    """
    if scene not in A_SCENES:
        return True
    if not isinstance(text, str) or not 0 < len(text) <= 4000:
        return False
    if any(ord(c) < 32 and c not in "\r\n\t" for c in text):
        return False
    try:
        allowed = sorted(set(A_BOUNDARY_SENTENCES) |
                         set(admitted_fact_lines(scene, deterministic)),
                         key=lambda s: (-len(s), s))
        records = reviewed_quote_records(deterministic, evidence)
    except (AttributeError, KeyError, TypeError, ValueError):
        return False
    remaining = text.strip(" \r\n\t")
    saw_quote = saw_scope = saw_unit = False
    while remaining:
        match = next((line for line in allowed if remaining.startswith(line)), None)
        if match is not None:
            saw_unit = True
            saw_scope |= match == QUOTE_SCOPE
            remaining = remaining[len(match):].lstrip(" \r\n\t")
            continue
        if remaining.startswith(_QUOTE_PREFIX):
            if not saw_scope:
                return False
            tail = remaining[len(_QUOTE_PREFIX):]
            end = tail.find(_QUOTE_SUFFIX)
            if end < 1:
                return False
            quote = tail[:end]
            if (len(quote) > _MAX_QUOTE or "「" in quote or "」" in quote
                    or len(quote.splitlines()) != 1
                    or not any(quote in record["original_text"] for record in records.values())):
                return False
            saw_quote = saw_unit = True
            remaining = tail[end + len(_QUOTE_SUFFIX):].lstrip(" \r\n\t")
            continue
        return False
    return saw_unit and (not saw_quote or saw_scope)


def structured_bazi_claim_admitted(claim, context):
    """Apply A to the legacy/internal structured ExplanationService too.

    Existing separate fact-ref, fact-value, citation and semantic-review
    policies remain required. A claim may not use a valid unrelated
    fact_ref/evidence_id as a carrier for a new unified judgment.
    """
    text = claim.get("text")
    # Established conservative response templates from the versioned
    # structured explanation contracts, not public model text.
    if text in (
        "仅解释程序已计算的字段与所附原典关系。",
        "在当前 variant 及材料范围内，可作条件性理解；程序字段与对应引文已列出，待核事项见限制。",
    ):
        return True
    # One typed, already-computed deterministic chart fact. Its exact
    # fact_ref/fact_value identity is independently checked by the caller.
    if claim.get("fact_ref") == "/chart/day_master/stem":
        stem = claim.get("fact_value")
        if isinstance(stem, str) and len(stem) == 1 and stem in "甲乙丙丁戊己庚辛壬癸":
            if text in ("日主为" + stem, "日主为" + stem + "。"):
                return True
    refs = _mapping(context.get("evidence"))
    bound_evidence = {key: refs[key] for key in claim.get("evidence_ids", [])
                      if key in refs}
    return text_admitted("bazi", text, evidence=bound_evidence)
