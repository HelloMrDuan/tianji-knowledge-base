"""B3-1 (TJ-031.31, E0441): cross-layer narrative, facts layer only.

Builds ``cross-layer-narrative-v1`` -- a short, readable three-paragraph
narrative assembled ONLY from already-computed, already-approved
material for the same birth instant and target year:

* the unified-compute ``combine()`` block (structural relations,
  relation summary, conditional conclusions, ``overall_effect``);
* the ``annual_xiyong`` contract (existence-only cross-references,
  ``unified_verdict`` / ``derivation``).

The narrative is organisation, not judgment (A档, user adjudication
2026-12-05 21:19, B3-1 = A with the connective-word modification):
it states facts side by side, states conditional existence, and
states what is undecided. It NEVER produces a cross-layer efficacy
conclusion, a unified useful god, or a fortune verdict, and
``overall_effect`` stays None.

Boundary rule (the user's modification, binding over the scheme's
§4.2 item 3 and the adjudication package's original B3-1 wording):
there is NO mechanical ban on Chinese connective words. A sentence
is out of bounds only when it derives an unadjudicated efficacy
conclusion from facts (an efficacy judgment, fortune, a unified
useful god, or a cross-layer comprehensive conclusion). Connectives
themselves (故/所以/因此/综合来看 and the like) are not banned.
Enforcement is therefore twofold, and neither fold is a word ban:

* an allowlist of sentence templates -- the builder can only emit
  sentences from this closed set, each carrying evidence labels that
  point back to the four pillars / the combination block / the
  annual contract, so every line is checkable against its source;
* a claim guard (:func:`assert_no_efficacy_claim`) that rejects
  explicit efficacy-conclusion phrasings wherever they appear.
  A sentence that only states facts, states a conditional
  existence, or states a refusal -- even if it happens to contain a
  connective word -- passes the guard.

The builder computes NOTHING new: no efficacy rule, no annual
derivation, no unified verdict, no period-membership inference (when
no current period was explicitly specified by the caller, the
narrative says so and does not infer one), no fortune judgment.
Anything it cannot ground is stated plainly as undecided.
"""

import copy

from .bazi_combination_engine import (
    CONDITIONAL_VERDICTS,
    VARIANT as COMBINATION_VARIANT,
)
from .bazi_xiyong_engine import ANNUAL_CONTRACT_VARIANT

VARIANT = "cross-layer-narrative-v1"

# Short Chinese labels for the eight conditional verdicts (existence
# facts only; the label names the对照, never an efficacy).
_VERDICT_LABELS = {
    "stem_matches_established_pattern_god": "格局格神对照",
    "stem_matches_fuyi_modern_candidate": "扶抑现代候选对照",
    "stem_matches_natal_tiaohou_sequence": "调候序列对照",
    "model_treatment_recorded_only": "现代模型处理口径",
    "stem_matches_bingyao_subject_god": "病药对病神对照",
    "stem_matches_bingyao_disease_god": "病药对病神对照",
    "stem_matches_bingyao_medicine_god": "病药对药神对照",
    "stem_matches_pattern_candidate_god": "格局候选格神对照",
}

# The closed template set. Every sentence the builder emits carries
# one of these ids; the validator rejects anything else.
_TEMPLATES = frozenset((
    "natal_pillars",
    "flow_year",
    "dayun_sequence",
    "current_period",
    "current_period_undetermined",
    "not_assembled_facts",
    "scope_counts",
    "reviewed_branch_relations",
    "no_reviewed_branch_relations",
    "conditional_existence",
    "no_conditional",
    "annual_contrast",
    "annual_contrast_absent",
    "not_assembled_contrast",
    "abstain_tj0172",
    "abstain_tj0233",
    "abstain_hehua",
    "abstain_punishment",
))

_HEADINGS = ("本层事实", "跨层对照", "未裁定事项")

# Explicit efficacy-conclusion phrasings. This is a claim guard, not
# a connective ban: a sentence is rejected only when it states one
# of these conclusions. Fact, conditional-existence and refusal
# sentences -- with or without connective words -- do not match.
_CLAIM_SUBSTRINGS = (
    "向好", "向差", "利好", "喜用为", "综合判断", "总体",
    "大吉", "大凶", "事业顺利", "财运亨通", "会升职", "会发财",
    "注定",
)

# 病药对角色的中文标签：subject 取引擎原话“所论之神”
# （bazi_bingyao.py：所论之神/病为……）；disease / medicine
# 取病神 / 药神。引擎的 role token 本身不进叙述文本。
# TJ-031.44/E0453: pair_id is an internal enum; the narrative sentence
# must carry the Chinese pair name, never the enum. Unknown ids fail
# closed (clause skipped) rather than splicing an unmapped identifier.
_PAIR_LABELS = {
    "wealth_peer_officer": "财—比劫—官杀对",
    "foodwound_seal_wealth": "食伤—印—财对",
}
_ROLE_LABELS = {"subject": "所论之神", "disease": "病神",
                "medicine": "药神"}

# At most this many conditional conclusions are carried verbatim
# (readability: the linkage section already lists up to 12; the
# narrative keeps at most three and states the total count).
_MAX_CONDITIONAL_CARRIED = 3


def _fail(message):
    raise ValueError("Cross-layer narrative rejected: " + message)


def assert_no_efficacy_claim(text):
    """Reject a sentence that states an efficacy conclusion.

    Raises ``ValueError`` when ``text`` contains an explicit
    efficacy-conclusion phrasing. Connective words on their own
    (故/所以/因此/综合来看/意味着/说明) are NOT rejected: only the
    derivation of an unadjudicated efficacy conclusion is out of
    bounds, per the 2026-12-05 B3-1 adjudication modification.
    """
    if not isinstance(text, str) or not text:
        _fail("narrative sentence must be a non-empty string")
    for banned in _CLAIM_SUBSTRINGS:
        if banned in text:
            _fail("narrative sentence states an efficacy conclusion: "
                  + banned)


def _sentence(template, text, evidence):
    if template not in _TEMPLATES:
        _fail("unknown narrative template: " + str(template))
    if not isinstance(text, str) or not text:
        _fail("narrative sentence text must be a non-empty string")
    if not isinstance(evidence, list) or not evidence \
            or not all(isinstance(item, str) and item
                       for item in evidence):
        _fail("narrative sentence must carry evidence labels")
    assert_no_efficacy_claim(text)
    return {"template": template, "text": text,
            "evidence": list(evidence)}


def _check_combination(combination):
    """Fail closed on a forged or drifted combination block."""
    if not isinstance(combination, dict):
        _fail("combination must be a mapping")
    if combination.get("variant") != COMBINATION_VARIANT:
        _fail("combination variant drifted")
    if combination.get("research_only") is not True \
            or combination.get("public_enabled") is not False \
            or combination.get("ai_enabled") is not False:
        _fail("combination governance flags drifted")
    if combination.get("overall_effect") is not None:
        _fail("combination overall_effect must stay None")
    effects = combination.get("effects")
    if not isinstance(effects, dict):
        _fail("combination lacks effects")
    if effects.get("overall_effect") is not None:
        _fail("combination effects overall_effect must stay None")
    efficacy = effects.get("cross_layer_efficacy")
    if not isinstance(efficacy, dict):
        _fail("combination lacks cross_layer_efficacy")
    if efficacy.get("status") != "no_reviewed_rules" \
            or efficacy.get("rules_registered") != [] \
            or efficacy.get("overall_effect") is not None:
        _fail("cross-layer efficacy registry must stay empty")
    return effects


def _check_annual_xiyong(annual_xiyong):
    """Fail closed on a forged annual contract."""
    if annual_xiyong is None:
        return None
    if not isinstance(annual_xiyong, dict):
        _fail("annual_xiyong must be a mapping")
    if annual_xiyong.get("variant") != ANNUAL_CONTRACT_VARIANT:
        _fail("annual_xiyong variant drifted")
    if annual_xiyong.get("research_only") is not True \
            or annual_xiyong.get("public_enabled") is not False \
            or annual_xiyong.get("ai_enabled") is not False:
        _fail("annual_xiyong governance flags drifted")
    if annual_xiyong.get("derivation") is not None:
        _fail("annual_xiyong derivation must stay None")
    if annual_xiyong.get("unified_verdict") is not None:
        _fail("annual_xiyong unified verdict must stay None "
              "(TJ-013.2 A)")
    return annual_xiyong


def _facts_paragraph(combination, target_year):
    """Paragraph 1: natal / dayun / flow-year facts, side by side."""
    if combination is None:
        return [_sentence(
            "not_assembled_facts",
            "组合块未装配：无目标年或无传统口径时不作跨层叙述。",
            ["组合未装配"])]
    natal = combination.get("natal")
    if not isinstance(natal, dict):
        _fail("combination lacks natal")
    pillars = natal.get("pillars")
    if not isinstance(pillars, list) or len(pillars) != 4:
        _fail("combination natal must carry four pillars")
    ganzhi = []
    for pillar in pillars:
        if not isinstance(pillar, dict) \
                or not isinstance(pillar.get("ganzhi"), str) \
                or not pillar["ganzhi"]:
            _fail("combination natal pillar lacks ganzhi")
        ganzhi.append(pillar["ganzhi"])
    day_master = natal.get("day_master")
    if not isinstance(day_master, str) or not day_master:
        _fail("combination lacks day master")
    flow = combination.get("flow_year")
    if not isinstance(flow, dict):
        _fail("combination lacks flow_year")
    if flow.get("target_year") != target_year:
        _fail("combination flow year disagrees with target year")
    flow_ganzhi = flow.get("ganzhi")
    flow_stem = flow.get("stem")
    flow_ten_god = flow.get("stem_ten_god")
    if not all(isinstance(item, str) and item for item in (
            flow_ganzhi, flow_stem, flow_ten_god)):
        _fail("combination flow year lacks ganzhi/stem/ten god")
    dayun = combination.get("dayun")
    if not isinstance(dayun, dict):
        _fail("combination lacks dayun")
    periods = dayun.get("periods")
    if not isinstance(periods, list) or len(periods) != 8:
        _fail("combination dayun must carry 8 periods")
    sequence = []
    for period in periods:
        if not isinstance(period, dict) \
                or not isinstance(period.get("candidate_ganzhi"), str) \
                or not period["candidate_ganzhi"]:
            _fail("combination dayun period lacks ganzhi")
        sequence.append(period["candidate_ganzhi"])
    sentences = [
        _sentence(
            "natal_pillars",
            "原局四柱为%s、日主%s。" % ("、".join(ganzhi), day_master),
            ["原局四柱：" + " ".join(ganzhi)]),
        _sentence(
            "flow_year",
            "%d年流年%s，流年干%s对日主为%s。" % (
                target_year, flow_ganzhi, flow_stem, flow_ten_god),
            ["流年干支：" + flow_ganzhi]),
        _sentence(
            "dayun_sequence",
            "大运 8 运干支依次为%s。" % "、".join(sequence),
            ["大运序列"]),
    ]
    current_index = dayun.get("current_period_index")
    if current_index is None:
        sentences.append(_sentence(
            "current_period_undetermined",
            "当期运未显式指定，本节不推断目标年所属大运。",
            ["当期运未确定"]))
    else:
        if type(current_index) is not int \
                or not 1 <= current_index <= 8:
            _fail("combination current period index out of range")
        sentences.append(_sentence(
            "current_period",
            "当期运为第%d运%s（调用方显式指定）。" % (
                current_index, sequence[current_index - 1]),
            ["当期运：第%d运" % current_index]))
    return sentences


def _contrast_paragraph(combination, annual_xiyong, target_year):
    """Paragraph 2: cross-layer对照 -- counts, conditionals, annual."""
    if combination is None:
        return [_sentence(
            "not_assembled_contrast",
            "跨层对照未装配：无组合块即无四层对照与条件结论。",
            ["组合未装配"])]
    summary = combination.get("relation_summary")
    if not isinstance(summary, dict):
        _fail("combination lacks relation_summary")
    counts_by_scope = summary.get("counts_by_scope")
    if not isinstance(counts_by_scope, dict):
        _fail("combination lacks counts_by_scope")
    total = summary.get("total")
    if type(total) is not int:
        _fail("combination relation total must be an integer")
    counts_by_kind = summary.get("counts_by_kind") or {}
    if not isinstance(counts_by_kind, dict):
        _fail("combination counts_by_kind must be a mapping")
    effects = combination.get("effects") or {}
    conditional = effects.get("conditional_effects")
    if not isinstance(conditional, list):
        _fail("combination lacks conditional_effects")
    conditional_count = effects.get("conditional_count")
    if type(conditional_count) is not int \
            or conditional_count != len(conditional):
        _fail("combination conditional count drifted")
    sentences = [_sentence(
        "scope_counts",
        "四层对照共%d组结构关系：原局×大运%d组、流年×原局%d组、"
        "大运×流年%d组、跨三层%d组；条件结论%d条。" % (
            total,
            counts_by_scope.get("dayun_x_natal", 0),
            counts_by_scope.get("flow_x_natal", 0),
            counts_by_scope.get("dayun_x_flow", 0),
            counts_by_scope.get("dayun_x_flow_x_natal", 0),
            conditional_count),
        ["关系汇总"])]
    harmony = counts_by_kind.get("branch_six_harmony", 0)
    harm = counts_by_kind.get("branch_harm", 0)
    clash = counts_by_kind.get("branch_clash", 0)
    reviewed = harmony + harm + clash
    if reviewed:
        sentences.append(_sentence(
            "reviewed_branch_relations",
            "其中已审地支关系命中%d组（六合%d组、六害%d组、六冲%d组）。"
            % (reviewed, harmony, harm, clash),
            ["关系汇总"]))
    else:
        sentences.append(_sentence(
            "no_reviewed_branch_relations",
            "其中已审地支关系本年无命中。",
            ["关系汇总"]))
    if conditional:
        relation_rule_ids = {}
        for relation in combination.get("structural_relations") or []:
            if not isinstance(relation, dict):
                _fail("structural relation must be a mapping")
            relation_rule_ids[relation.get("id")] = [
                rule_id for rule_id in relation.get("rule_ids") or []
                if isinstance(rule_id, str) and rule_id]
        carried = 0
        for entry in conditional:
            if carried >= _MAX_CONDITIONAL_CARRIED:
                break
            if not isinstance(entry, dict):
                _fail("conditional effect entry must be a mapping")
            conclusions = entry.get("conclusions")
            if not isinstance(conclusions, list):
                _fail("conditional effect entry lacks conclusions")
            relation_id = entry.get("relation_id")
            for conclusion in conclusions:
                if carried >= _MAX_CONDITIONAL_CARRIED:
                    break
                if not isinstance(conclusion, dict):
                    _fail("conditional conclusion must be a mapping")
                verdict = conclusion.get("verdict")
                if verdict not in CONDITIONAL_VERDICTS:
                    _fail("unknown conditional conclusion verdict")
                reason = conclusion.get("reason")
                if not isinstance(reason, str) or not reason:
                    _fail("conditional conclusion lacks a reason")
                evidence = ["关系行" + str(relation_id)]
                evidence.extend(
                    relation_rule_ids.get(relation_id, []))
                label = _VERDICT_LABELS[verdict]
                # TJ-031.51: the model-treatment reason already opens
                # with its own "现代模型口径：" prefix; splicing the
                # label in front duplicated it ("现代模型处理口径：
                # 现代模型口径：..."). Drop the redundant label only
                # when the reason carries that prefix; every other
                # sentence is byte-identical to before.
                if verdict == "model_treatment_recorded_only" and \
                        reason.startswith("现代模型口径："):
                    text = reason
                elif reason.startswith(label + "："):
                    text = reason
                else:
                    text = "%s：%s" % (label, reason)
                sentences.append(_sentence(
                    "conditional_existence", text, evidence))
                carried += 1
    else:
        sentences.append(_sentence(
            "no_conditional",
            "本年无条件结论命中：大运/流年干与已审引用干之间未出现"
            " 8 种条件结论所列的存在性事实。",
            ["条件结论计数：0"]))
    sentences.extend(
        _annual_sentences(annual_xiyong, target_year))
    return sentences


def _annual_sentences(annual_xiyong, target_year):
    """Annual-xiyong existence对照: at most one short sentence."""
    if annual_xiyong is None:
        return [_sentence(
            "annual_contrast_absent",
            "年度喜用对照未装配：本年只列流年干支事实，不作调候、"
            "扶抑、格局、病药对照。",
            ["年度喜用对照未装配"])]
    references = annual_xiyong.get("flow_references")
    if not isinstance(references, dict):
        _fail("annual_xiyong lacks flow_references")
    flow_stem = None
    for block in references.values():
        if isinstance(block, dict) and block.get("flow_stem"):
            flow_stem = block["flow_stem"]
            break
    clauses = []
    for key, label in (
            ("tiaohou", "原局调候序列"),
            ("fuyi", "扶抑现代候选干"),
            ("pattern_yongshen", "格局结构依据干")):
        block = references.get(key)
        if not isinstance(block, dict):
            continue
        presence = block.get(
            "flow_stem_in_natal_tiaohou_sequence"
            if key == "tiaohou" else
            "flow_stem_in_natal_fuyi_modern_candidates"
            if key == "fuyi" else
            "flow_stem_in_pattern_basis")
        if presence is True:
            clauses.append("在%s中" % label)
        elif presence is False:
            clauses.append("不在%s中" % label)
    bingyao = references.get("bingyao")
    bingyao_clauses = []
    if isinstance(bingyao, dict):
        for pair in bingyao.get("pairs") or []:
            if not isinstance(pair, dict):
                continue
            role = pair.get("flow_ten_god_role_in_pair")
            pair_id = pair.get("pair_id")
            ten_god = pair.get("flow_stem_ten_god")
            if role in _ROLE_LABELS and pair_id in _PAIR_LABELS \
                    and ten_god:
                bingyao_clauses.append(
                    "流年干十神%s在病药对（%s）中属%s" % (
                        ten_god, _PAIR_LABELS[pair_id],
                        _ROLE_LABELS[role]))
    if not clauses and not bingyao_clauses:
        return [_sentence(
            "annual_contrast_absent",
            "年度喜用对照序列未传入：本年只列流年干支事实，不作"
            "调候、扶抑、格局、病药对照。",
            ["年度喜用对照"])]
    text = "年度喜用对照（只报存在性）：流年干%s%s。" % (
        flow_stem or "未给出",
        "、".join(clauses) if clauses else "无序列可比")
    if bingyao_clauses:
        text += "病药对照：" + "；".join(bingyao_clauses) + "。"
    return [_sentence(
        "annual_contrast", text, ["年度喜用对照"])]


def _abstain_paragraph():
    """Paragraph 3: the abstain gaps, one short sentence each."""
    return [
        _sentence(
            "abstain_tj0172",
            "跨层效力未裁定：原局＋大运＋流年跨规则调用"
            "无已审规则，本节不作效力判断。",
            ["TJ-017.2"]),
        _sentence(
            "abstain_tj0233",
            "流年喜用推演未裁定：年度喜用 5 项待立项，"
            "本节不取流年喜用。",
            ["TJ-023.3"]),
        _sentence(
            "abstain_hehua",
            "合化效力未裁定：三合/六合只报结构事实，合化是否成立"
            "未裁定。",
            ["合化效力"]),
        _sentence(
            "abstain_punishment",
            "地支刑未评估：刑表已登记为研究级事实（来源：《三命通会》"
            "卷二《论三刑》），效力未裁定，本节不报刑。",
            ["刑未评估"]),
    ]


def build_cross_layer_narrative(combination, annual_xiyong, *,
                                target_year):
    """Build the three-paragraph cross-layer narrative.

    ``combination`` is the unified-compute ``combine()`` block for the
    same birth instant and target year (or None when the entry did
    not assemble one). ``annual_xiyong`` is the annual contract for
    the same inputs (or None). Returns a JSON-able dict. Raises
    ``ValueError`` on any drift, forgery or ungrounded input.
    """
    if type(target_year) is not int \
            or not 1900 <= target_year <= 2098:
        _fail("target year must be an integer from 1900 through 2098")
    if combination is not None:
        _check_combination(combination)
    _check_annual_xiyong(annual_xiyong)
    paragraphs = [
        {"heading": "本层事实",
         "sentences": _facts_paragraph(combination, target_year)},
        {"heading": "跨层对照",
         "sentences": _contrast_paragraph(
             combination, annual_xiyong, target_year)},
        {"heading": "未裁定事项", "sentences": _abstain_paragraph()},
    ]
    return {
        "variant": VARIANT,
        "target_year": target_year,
        "overall_effect": None,
        "paragraphs": copy.deepcopy(paragraphs),
    }


def is_valid_cross_layer_narrative(obj):
    """Closed-shape validator for the narrative object.

    Exact top-level keys, verbatim variant, ``overall_effect`` None,
    three paragraphs in order with exact headings, every sentence
    from the closed template set with a non-empty evidence list,
    and the efficacy-claim guard applied to every sentence text.
    A sentence is NOT rejected for containing a connective word:
    only an efficacy conclusion fails the guard.
    """
    if not isinstance(obj, dict):
        return False
    if set(obj) != {"variant", "target_year", "overall_effect",
                    "paragraphs"}:
        return False
    if obj.get("variant") != VARIANT:
        return False
    if obj.get("overall_effect") is not None:
        return False
    if type(obj.get("target_year")) is not int:
        return False
    paragraphs = obj.get("paragraphs")
    if not isinstance(paragraphs, list) or len(paragraphs) != 3:
        return False
    for paragraph, heading in zip(paragraphs, _HEADINGS):
        if not isinstance(paragraph, dict):
            return False
        if set(paragraph) != {"heading", "sentences"}:
            return False
        if paragraph.get("heading") != heading:
            return False
        sentences = paragraph.get("sentences")
        if not isinstance(sentences, list) or not sentences:
            return False
        for sentence in sentences:
            if not isinstance(sentence, dict):
                return False
            if set(sentence) != {"template", "text", "evidence"}:
                return False
            if sentence.get("template") not in _TEMPLATES:
                return False
            text = sentence.get("text")
            if not isinstance(text, str) or not text:
                return False
            evidence = sentence.get("evidence")
            if not isinstance(evidence, list) or not evidence \
                    or not all(isinstance(item, str) and item
                               for item in evidence):
                return False
            try:
                assert_no_efficacy_claim(text)
            except ValueError:
                return False
    return True
