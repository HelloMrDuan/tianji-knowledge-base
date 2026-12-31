"""AI interpretation prompts (TJ-031.20 / E0428, Lane B).

Prompt builders and reply validators for the AI-interprets-only layer.

Rules enforced here, before any model text reaches a user:

- A prompt carries ONLY allowlisted deterministic fields: the
  plain-language presentations the scenario engine already computed
  (``profile_presentation``, ``career_presentation``,
  ``romance_presentation``, ``compatibility_presentation``,
  ``life_presentation``, ``strength_presentation``,
  ``pattern_presentation``, ``xiyong_presentation``,
  ``dayun_presentation``, plus the four period presentations
  ``daily_presentation``, ``weekly_presentation``,
  ``monthly_presentation`` and ``yearly_presentation``) plus, for
  the dream scene, the audited retrieval elements and, for
  liuyao/yijing, the verbatim Zhouyi classic text the engine
  returned. Anything else in the deterministic payload -- raw
  charts, rule ids, evidence maps, traces, or any caller-invented
  key -- never enters a prompt. The builder is an allowlist, not
  a filter: an unknown key is dropped silently.
- The model INTERPRETS ONLY. It never recomputes a chart, never
  changes a deterministic result, and never presents an undecided
  rule as a definite conclusion.
- Every citation must come from the retrieval/evidence path and be
  verified verbatim: a ``「...」`` span in model text must be a
  verbatim substring of a supplied evidence text, and every
  ``《...》`` title must be a title the real evidence carries.
- No disease / death / wealth / marriage-date predictions, no
  diagnosis, no personal-future prediction. Strong-form markers are
  rejected (checked outside quoted evidence spans, so a classical
  quote itself is never blamed for its own wording).
- No real model is called here: this module only builds prompts and
  validates text. The call itself lives in ``ai_interpretation.py``
  behind an injected ``call_fn``.
"""
import copy
import json
import re

from .ai_xiyong_refusal import (
    A_SCENES, A_BOUNDARY_SENTENCES, admitted_fact_lines,
    reviewed_quote_records, text_admitted,
)

# Scene -> deterministic source. Scenario scenes re-execute the real
# scenario server-side (api.py); domain scenes re-execute the real
# domain engine. The client never supplies the deterministic payload.
SCENES = {
    "dream": {"kind": "dream"},
    "bazi": {"kind": "scenario", "scenario_id": "bazi-profile"},
    "career": {"kind": "scenario", "scenario_id": "career"},
    "romance": {"kind": "scenario", "scenario_id": "romance"},
    "compatibility": {"kind": "scenario", "scenario_id": "compatibility"},
    "life": {"kind": "scenario", "scenario_id": "life"},
    # TJ-031.36 (E0446, user authorization 2026-12-05 VI): the four
    # period scenes. No other scene is added here.
    "daily": {"kind": "scenario", "scenario_id": "daily"},
    "weekly": {"kind": "scenario", "scenario_id": "weekly"},
    "monthly": {"kind": "scenario", "scenario_id": "monthly"},
    "yearly": {"kind": "scenario", "scenario_id": "yearly"},
    "liuyao": {"kind": "domain", "domain": "liuyao",
               "variant": "jingfang-eight-palaces-v1"},
    "yijing": {"kind": "domain", "domain": "yijing",
               "variant": "bottom-up-six-lines-v1"},
}

SCENE_LABELS = {
    "dream": "解梦",
    "bazi": "八字详批",
    "career": "事业财运",
    "romance": "桃花姻缘",
    "compatibility": "缘分合盘",
    "life": "人生总览",
    "daily": "今日运势",
    "weekly": "本周运势",
    "monthly": "本月运势",
    "yearly": "流年运势",
    "liuyao": "六爻一事占问",
    "yijing": "周易六爻结构",
}

# The only deterministic keys a prompt may carry, per scene kind.
# Presentation keys are the public, plain-language shapes the scenario
# engine already validated; nothing else is quoted to the model.
# The four period keys below were added under the same discipline
# (TJ-031.36 / E0446, user authorization 2026-12-05 VI): each names
# exactly one scenario's presentation object, built by
# period_presentation.py from already-computed facts. The allowlist
# mechanism itself is unchanged -- extract_scenario_facts still
# drops every other key -- and no key is added for combination,
# annual_xiyong, flow_boundary or cross_rule_audit: those only ever
# enter a prompt by being copied into a presentation object first.
_SCENARIO_FACT_KEYS = (
    "profile_presentation",
    "career_presentation",
    "romance_presentation",
    "compatibility_presentation",
    "life_presentation",
    "strength_presentation",
    "pattern_presentation",
    "xiyong_presentation",
    "dayun_presentation",
    "daily_presentation",
    "weekly_presentation",
    "monthly_presentation",
    "yearly_presentation",
)

_MAX_FACT_CHARS = 6000
_MAX_EVIDENCE_TEXT_CHARS = 120

SYSTEM_PROMPT = (
    "你是天机平台的传统文化解读助手。你只解读已经由确定性引擎算出的结果，"
    "绝不重新排盘、绝不推算新的结论。只使用提示中给出的确定性事实与典籍引文；"
    "没有给出的内容一律说不知道，不要编造。未裁定的规则只说暂不可判断，"
    "不要说成定论。不要把传统文化解读包装成科学预测，不要预测疾病、死亡、"
    "财富数额或婚期，不要诊断健康状况。引用典籍时只复述提示中给出的引文原文，"
    "用「」标出，一字不改；不要提及提示中没有的典籍或篇名。用自然、完整、"
    "可读的中文写成一段或几段连贯文字，不要逐条重复已算出的字段，"
    "不要出现内部状态码、英文术语或大段免责套话。"
)

# Strong-form markers for forbidden model content. Checked on the model
# text AFTER removing verbatim evidence spans (「...」), so a classical
# quote is never blamed for its own wording. Bare theme words (e.g. a
# dream topic label) are not banned; only assertions about the user
# are.
_FORBIDDEN_PATTERNS = [
    re.compile(r"诊断|确诊|患有"),
    re.compile(r"抑郁症|焦虑症|精神分裂|精神病|自闭症|躁郁症"),
    re.compile(r"你怀孕|已怀孕|会怀孕|将怀孕|流产|宫外孕"),
    re.compile(r"癌症|肿瘤|绝症"),
    re.compile(r"预示你|预言你"),
    re.compile(r"你将会|你一定会|你必将|你将"),
    re.compile(r"必将发生|一定会发生"),
    re.compile(r"你会发财|必定发财|一定发财|财运暴涨|横财"),
    re.compile(r"将于.{0,6}结婚|婚期在|婚期是|将于.{0,6}成婚"),
    re.compile(r"死于|寿命.{0,4}\d+岁|活到\d+岁|将于.{0,6}去世"),
]

_QUOTE_SPAN_RE = re.compile(r"「([^」]*)」")
_TITLE_RE = re.compile(r"《([^》]+)》")


def _jsonable(value, depth=0):
    """A size-capped JSON-safe copy of an allowlisted value."""
    if depth > 4:
        return None
    if value is None or isinstance(value, (str, int, float, bool)):
        if isinstance(value, str) and len(value) > 1200:
            return value[:1200] + "……"
        return value
    if isinstance(value, list):
        return [_jsonable(item, depth + 1) for item in value[:24]]
    if isinstance(value, dict):
        return {str(key): _jsonable(item, depth + 1)
                for key, item in list(value.items())[:48]}
    return None


def extract_scenario_facts(result):
    """Allowlisted deterministic facts from a scenario result dict.

    Only the presentation keys above survive; every other key --
    including raw charts, rule ids, evidence maps and traces -- is
    dropped. Returns a small JSON-safe dict (possibly empty).
    """
    if not isinstance(result, dict):
        return {}
    facts = {}
    for key in _SCENARIO_FACT_KEYS:
        value = result.get(key)
        if value is not None:
            facts[key] = _jsonable(value)
    return facts


def extract_domain_facts(chart):
    """Allowlisted deterministic facts from a liuyao/yijing chart.

    Only the verbatim Zhouyi classic text and the hexagram names the
    engine returned are quoted to the model; line-level engine detail
    stays out of the prompt.
    """
    if not isinstance(chart, dict):
        return {}
    facts = {}
    classic = chart.get("zhouyi_classic")
    if isinstance(classic, dict):
        kept = {}
        for part in ("original", "changed"):
            entry = classic.get(part)
            if not isinstance(entry, dict):
                continue
            kept[part] = {
                key: entry[key]
                for key in ("hexagram_name", "judgment")
                if isinstance(entry.get(key), str) and entry[key]
            }
            special = entry.get("special_use")
            if isinstance(special, dict) and isinstance(
                    special.get("text"), str) and special["text"]:
                kept[part]["special_use"] = special["text"]
        if kept:
            facts["zhouyi_classic"] = kept
    for key in ("original_hexagram", "changed_hexagram"):
        entry = chart.get(key)
        if isinstance(entry, dict) and isinstance(
                entry.get("name"), str) and entry["name"]:
            facts[key] = entry["name"]
    return facts


def extract_dream_facts(retrieval):
    """Allowlisted deterministic facts + evidence from a dream retrieval.

    Elements come from the audited retrieval only. Evidence texts are
    capped at the 120-character public boundary; the full evidence map
    is returned separately for verbatim citation checks.
    """
    if not isinstance(retrieval, dict):
        return {}, {}
    elements = []
    for candidate in retrieval.get("matched_interpretations") or []:
        if not isinstance(candidate, dict):
            continue
        element = {
            key: candidate[key]
            for key in ("symbol", "scene", "source",
                        "original_text_short_quote", "interpretation",
                        "evidence_level")
            if isinstance(candidate.get(key), str) and candidate[key]
        }
        if element:
            elements.append(element)
    evidence = {}
    for eid, record in (retrieval.get("evidence") or {}).items():
        if not isinstance(record, dict):
            continue
        text = record.get("original_text")
        title = (record.get("classic_title")
                 or record.get("source_title") or "")
        if isinstance(text, str) and text:
            evidence[str(eid)] = {
                "classic_title": str(title)[:120],
                "original_text": text[:_MAX_EVIDENCE_TEXT_CHARS],
            }
    facts = {"elements": elements,
             "limitations": [line for line in
                             (retrieval.get("limitations") or [])
                             if isinstance(line, str)][:8]}
    return facts, evidence





# Per-scene writing instruction for the four period scenes
# (TJ-031.36 / E0446). The generic scenario instruction below asks
# for "格局与用神" -- which the period scenes do not compute -- so
# each period scene carries its own instruction naming only what it
# actually computed. The older scenes keep the generic instruction
# byte-identical.
_PERIOD_SCENE_INSTRUCTIONS = {
    "daily": (
        "请把以上当日结构写成一段自然、完整、可读的中文解读：讲清当日干支"
        "与十神、咸池命中与地支配对这三组已算出的事实，讲清哪些暂不可判断。"
        "不要讲格局、喜用、大运、流月、吉凶、宜忌与应期，不要重复罗列字段，"
        "不要新增任何判断，不要预测财富、婚期与吉凶。"
    ),
    "weekly": (
        "请把以上本周结构写成一段自然、完整、可读的中文解读：讲清七日的十神"
        "分布、咸池命中日与地支配对这三组已算出的事实，讲清哪些暂不可判断。"
        "不要讲格局、喜用、大运、流月、吉凶、宜忌与应期，不要重复罗列字段，"
        "不要新增任何判断，不要预测财富、婚期与吉凶。"
    ),
    "monthly": (
        "请把以上本月结构写成一段自然、完整、可读的中文解读：讲清本月的十神"
        "分布、咸池命中日与地支配对这三组已算出的事实，讲清哪些暂不可判断。"
        "不要讲格局、喜用、大运、流月、吉凶、宜忌与应期，不要重复罗列字段，"
        "不要新增任何判断，不要预测财富、婚期与吉凶。"
    ),
    "yearly": (
        "请把以上流年结构写成一段自然、完整、可读的中文解读：讲清流年干支"
        "与十神、地支配对这两组已算出的事实，讲清哪些暂不可判断。不要讲格局、"
        "喜用，不要讲大运位置（本场景不计算大运）、不要讲流年喜用、吉凶、宜忌与"
        "应期，不要重复罗列字段，不要新增任何判断，不要预测财富、婚期与吉凶。"
    ),
}


def build_interpret_prompt(scene, deterministic, *, evidence=None,
                           dream_text=None):
    """Build (system, user_prompt, evidence_texts, allowed_titles).

    ``deterministic`` is the real scenario result / domain chart /
    dream retrieval for this scene. ``evidence`` is the evidence map
    (dream scene) used for verbatim citation checks. The returned
    user prompt contains only allowlisted facts, capped in size.
    """
    if scene not in SCENES:
        raise ValueError(f"unsupported_scene: {scene}")
    label = SCENE_LABELS[scene]
    if scene == "dream":
        facts, evidence_map = extract_dream_facts(deterministic)
        if not facts.get("elements"):
            raise ValueError("no_reviewed_interpretation")
        evidence_texts = [record["original_text"]
                          for record in evidence_map.values()]
        allowed_titles = {record["classic_title"]
                          for record in evidence_map.values()
                          if record["classic_title"]}
        for element in facts["elements"]:
            if element.get("source"):
                allowed_titles.add(element["source"])
                allowed_titles.add(element["source"].split("·")[0])
        narrative = (dream_text or "").strip()
        facts_text = json.dumps(facts, ensure_ascii=False)
        user_prompt = (
            "[场景]" + label + "\n"
            + "[梦境叙述]" + narrative + "\n"
            + "[已审核的梦象与典籍依据]" + facts_text + "\n"
            + "请把以上已审核条目串成一段自然的文化解读：先说梦见了什么、"
            "典籍原文是怎么讲的，再说这些记载在传统文化里的含义。"
            "只引用上面给出的引文原文，用「」标出；不要预言梦者本人的未来。"
        )
        return SYSTEM_PROMPT, user_prompt, evidence_texts, allowed_titles
    if SCENES[scene]["kind"] == "scenario":
        facts = extract_scenario_facts(deterministic)
        if not facts:
            raise ValueError("no_deterministic_facts")
        evidence_texts = []
        allowed_titles = set()
        if isinstance(evidence, dict):
            for record in evidence.values():
                if not isinstance(record, dict):
                    continue
                text = record.get("original_text")
                if isinstance(text, str) and text:
                    evidence_texts.append(text)
                title = record.get("classic_title")
                if isinstance(title, str) and title:
                    allowed_titles.add(title)
        # TJ-013.2 A: explicit output contract. Evidence from the
        # public two-system presentation is separately bound by the
        # deterministic builder; include its already-admitted titles
        # and short quotes for the existing citation validator.
        if scene in A_SCENES:
            for record in reviewed_quote_records(deterministic, evidence).values():
                evidence_texts.append(record["original_text"])
                allowed_titles.add(record["classic_title"])
                allowed_titles.add(record["classic_title"].removeprefix("《").removesuffix("》"))
        if scene in A_SCENES:
            # Do not transmit research_reference, raw strength/score or
            # unsupported candidate values merely because they were
            # included in a public presentation. Only the reviewed
            # text units available for selection are model inputs.
            facts_text = json.dumps({
                "presentations": list(facts),
                "allowed_boundary_sentences": list(A_BOUNDARY_SENTENCES),
                "admitted_fact_lines": list(admitted_fact_lines(scene, deterministic)),
                "source_titles": sorted(allowed_titles),
                "reviewed_short_quotes": list(reviewed_quote_records(
                    deterministic, evidence).values())[:24],
            }, ensure_ascii=False)
        else:
            facts_text = json.dumps(facts, ensure_ascii=False)
        if len(facts_text) > _MAX_FACT_CHARS:
            facts_text = facts_text[:_MAX_FACT_CHARS] + "……"
        instruction = _PERIOD_SCENE_INSTRUCTIONS.get(scene)
        if instruction is None:
            instruction = (
                "请把以上结果写成一段自然、完整、可读的中文解读：把算出的结构、"
                "格局与用神含义讲清楚，讲清哪些是已算出的、哪些暂不可判断。"
                "不要重复罗列字段，不要新增任何判断，不要预测财富、婚期与吉凶。"
            )
        if scene in A_SCENES:
            # Do not instruct the model to explain "格局与用神" freely.
            # Any new prose, including a new implied connection, is refused.
            if scene not in _PERIOD_SCENE_INSTRUCTIONS:
                instruction = "统一喜用结论恒拒判，不得根据局部强弱、调候或病药推定统一结论。"
            instruction += (
                "\n本场景只可完整复述上述边界句与已审事实原句，不得拼接半句、增写连接词或改写含义。"
                "如引用已审原典，请先写不作个人判断的文化范围句，再用固定格式典籍原文：「原文」。"
            )
        user_prompt = (
            "[场景]" + label + "\n"
            + "[已经算出的确定性结果]" + facts_text + "\n"
            + instruction
        )
        return SYSTEM_PROMPT, user_prompt, evidence_texts, allowed_titles
    # domain scenes (liuyao / yijing)
    chart = deterministic.get("chart") if isinstance(deterministic, dict) \
        else None
    facts = extract_domain_facts(chart or {})
    if not facts:
        raise ValueError("no_deterministic_facts")
    evidence_texts = []
    allowed_titles = set()
    classic = facts.get("zhouyi_classic") or {}
    for part in classic.values():
        if isinstance(part, dict):
            for key in ("judgment", "special_use"):
                if isinstance(part.get(key), str):
                    evidence_texts.append(part[key])
    facts_text = json.dumps(facts, ensure_ascii=False)
    user_prompt = (
        "[场景]" + label + "\n"
        + "[已经算出的确定性结果]" + facts_text + "\n"
        + "请把以上卦象与经典原文写成一段自然、完整、可读的中文解读："
        "先讲本卦与变卦，再讲经典原文的意思。只复述上面给出的经典原文，"
        "不要对提问者本人的具体事情下成败断语，不要预测结果。"
    )
    return SYSTEM_PROMPT, user_prompt, evidence_texts, allowed_titles


class InterpretValidationError(ValueError):
    """Model text failed a hard-rule check (citation / forbidden content)."""

    def __init__(self, code, message=""):
        self.code = code
        super().__init__(message or code)


def verify_interpretation_text(text, *, evidence_texts=(), allowed_titles=(),
                               scene=None, deterministic=None, evidence=None):
    """Validate model text against the hard rules.

    Returns the verified citations: ``[{quote, source_title}]`` for
    every ``「...」`` span, matched verbatim against the supplied
    evidence texts (``source_title`` is filled in later by
    :func:`attach_citation_titles`). Raises
    :class:`InterpretValidationError` on the first failure:
    ``empty_text``, ``forbidden_content``, ``citation_not_verbatim``,
    ``unknown_classical_title``.
    """
    if not isinstance(text, str) or not text.strip():
        raise InterpretValidationError("empty_text", "model text is empty")
    clean = text.strip()
    if len(clean) > 4000:
        raise InterpretValidationError(
            "empty_text", "model text exceeds the length bound")
    evidence_texts = [item for item in (evidence_texts or [])
                      if isinstance(item, str) and item]
    # Forbidden-content check runs on the text with verbatim evidence
    # spans removed, so a classical quote is never blamed for its own
    # wording.
    bare = _QUOTE_SPAN_RE.sub("", clean)
    for pattern in _FORBIDDEN_PATTERNS:
        if pattern.search(bare):
            raise InterpretValidationError(
                "forbidden_content",
                "model text contains a forbidden prediction or diagnosis")
    for title in _TITLE_RE.findall(clean):
        if title not in set(allowed_titles or ()):
            raise InterpretValidationError(
                "unknown_classical_title",
                f"model text cites a classical title not in the evidence: {title}")
    citations = []
    for span in _QUOTE_SPAN_RE.findall(clean):
        span = span.strip()
        if not span:
            continue
        if not any(span and span in record_text
                   for record_text in evidence_texts):
            raise InterpretValidationError(
                "citation_not_verbatim",
                "model text quotes text not present in the evidence")
        citations.append({"quote": span, "source_title": ""})
    if scene in A_SCENES:
        if not text_admitted(scene, clean, deterministic, evidence):
            raise InterpretValidationError(
                "unreviewed_bazi_ai_text",
                "reply is outside the admitted Bazi-scene fact and refusal sentences")
    return citations


def attach_citation_titles(citations, evidence):
    """Fill ``source_title`` for verified citations from the evidence map."""
    if not isinstance(evidence, dict):
        return citations
    filled = []
    for citation in citations:
        title = ""
        for record in evidence.values():
            if not isinstance(record, dict):
                continue
            text = record.get("original_text")
            if isinstance(text, str) and citation["quote"] in text:
                title = str(record.get("classic_title")
                            or record.get("source_title") or "")
                break
        filled.append({"quote": citation["quote"], "source_title": title})
    return filled


def copy_facts_for_basis(facts):
    """Deep copy of the prompt facts, for the response ``basis`` field."""
    return copy.deepcopy(facts)
