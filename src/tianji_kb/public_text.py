"""Public presentation text mapping (TJ-031.43 / E0452; TJ-031.50 / E0459
front/back phrase-table alignment).

Internal task numbers, engineering caliber words and constant
None/0 field names must not reach public presentation text. The
presentation builders write user-readable text at the source; this
module is the last presentation-layer mapping applied by the public
projection, so a limitation / reason / basis sentence composed by an
engine still reaches the page in user-understandable wording.

Scope, deliberately narrow:

* Only strings that already contain Chinese presentation prose are
  mapped. Exact enum / identifier values (``production_limited``,
  ``stem_five_combination``, rule ids, variant ids) are internal
  fields, not presentation text, and pass through untouched -- the
  frontend maps those at render time where it displays them.
* Mapping is phrase-level and meaning-preserving: a constant-None
  verdict field becomes the plain statement that the verdict is
  refused / not judgeable; a task number is dropped, never replaced
  by a new claim. Calculation, adjudication and ``overall_effect``
  semantics are untouched.
* Normal Chinese prose without internal tokens is returned
  byte-identical (including 「暂不可判」).
"""
import re

# Ordered phrase replacements: longest / most specific first.
_PHRASES = (
    ("格局用神恒未审（useful_god 恒 None）", "格局用神恒未审"),
    ("unified_verdict 恒为 None，已裁定恒拒判", "已裁定恒拒判"),
    ("unified_verdict 恒为 None", "统一结论恒拒判"),
    ("unified_verdict 恒 None", "统一结论恒拒判"),
    ("overall_effect 恒为 None", "综合效力暂不可判"),
    ("overall_effect 恒 None", "综合效力暂不可判"),
    ("score_adjustment 恒为 0", "不作调整"),
    ("score_adjustment 恒为0", "不作调整"),
    ("useful_god 恒为 None", "格局用神暂不可判"),
    ("useful_god 恒 None", "格局用神暂不可判"),
    ("useful_god 恒未审", "格局用神恒未审"),
    ("useful_god 未审", "格局用神未审"),
    ("canonical foundations_v1.json 的 earthly_branch_relations",
     "已审地支关系表"),
    ("foundations_v1.json 的 earthly_branch_relations", "已审地支关系表"),
    ("foundations_v1.json", "已审关系表"),
    ("earthly_branch_relations", "地支关系表"),
    ("bazi-combination-engine-v1（组合引擎条件结论层）",
     "组合引擎条件结论层"),
    ("bazi.phase2.ten_gods", "十神映射"),
    ("bazi.phase2.hidden_stems", "藏干映射"),
    ("bazi.phase2.stem_five_combinations", "天干五合"),
    ("bazi.phase2.branch_six_harmonies", "地支六合"),
    ("bazi.phase2.branch_six_harms", "地支六害"),
    ("bazi.phase2.branch_six_clashes", "地支六冲"),
    ("bazi.phase2.branch_triple_harmonies", "地支三合"),
    ("bazi.phase2.xianchi_lookup", "咸池查表"),
    ("bazi.phase2.spouse_palace_day_branch", "日支配偶宫"),
    ("bazi.phase2.spouse_star_lens", "配偶星候选"),
    ("（TJ-023.3 阻塞）", "（流年喜用推演未裁定）"),
    ("TJ-023.3 阻塞", "流年喜用推演阻塞"),
    ("刑表登记由 Lane 1 先行（S-06）", "刑表登记已先行"),
    ("除 D-1 任氏寅月", "除任氏寅月"),
    ("在 interaction_effects 中", "在作用条件记录中"),
    ("TJ-017.2 真定义", "跨层效力"),
    ("TJ-013.2 裁决 A", "已裁定口径"),
    ("Q3-A 工程模型口径", "现代模型口径"),
    ("Q3-A 模型口径", "现代模型口径"),
    ("Q3-A 口径", "现代模型口径"),
    ("Q3-A", "现代模型"),
    ("interaction_effects 中", "作用条件记录中"),
    ("interaction_effects", "作用条件记录"),
    ("conditional_conclusions", "条件结论"),
    ("medicine_effect_status", "病药效力"),
    ("status conditional", "条件结论"),
    ("compatibility_presentation", "合盘呈现"),
    ("career_presentation", "事业财运呈现"),
    ("production_limited", "限定呈现"),
    ("stem_five_combinations", "天干五合"),
    ("stem_five_combination", "天干五合"),
    ("not_evaluated", "未评估"),
    ("evidence_ids", "依据编号"),
    ("public_release", "公开发布状态"),
    ("research_only", "研究级"),
    ("determination 恒未裁定", "成立判定恒未裁定"),
    ("determination 恒为 None", "成立判定恒未裁定"),
    ("determination 恒 None", "成立判定恒未裁定"),
    ("wealth_peer_officer", "财—比劫—官杀对"),
    ("foodwound_seal_wealth", "食伤—印—财对"),
    ("喜用 phase-1 公开呈现", "喜用公开呈现"),
    ("调候与病药 phase-1", "调候与病药"),
    ("喜用 phase-1（调候+病药）", "喜用（调候+病药）"),
    ("U1（旺衰）", "旺衰"),
    ("U1 最小公开旺衰", "最小公开旺衰"),
    ("除 D-1 外", "除寅月真格外"),
    ("D-1 任氏寅月", "任氏寅月"),
    ("D-1 格局公开呈现", "格局公开呈现"),
    ("D-1 白名单", "白名单"),
    ("B3-A 模式", "事实并列模式"),
    ("B3-1 A 档（2026-12-05 裁定）", "已裁定口径"),
    ("D7（B15）未裁定", "展开范围未裁定"),
    ("B3 六爻映射未获批", "六爻映射未获批"),
    ("（PUNISHMENT_TABLE 为 None）", ""),
    ("abstain", "弃判"),
    ("validated", "已验证"),
)

_TASK_ID = re.compile(r"TJ-\d+(?:\.\d+)*")
_RULE_ID = re.compile(r"bazi\.(?:phase2|rule)\.[a-z0-9_]+")
_LANE = re.compile(r"Lane \d+")
_GAP_ID = re.compile(r"\bS-\d+\b")
_CHINESE = re.compile(r"[\u4e00-\u9fff]")

# Punctuation left behind by dropping a parenthetical task number.
_CLEANUPS = (
    (re.compile(r"（\s*）"), ""),
    (re.compile(r"\(\s*\)"), ""),
    (re.compile(r"（\s*[，、；]"), "（"),
    (re.compile(r"[，、；]\s*）"), "）"),
    (re.compile(r"，\s*，"), "，"),
    (re.compile(r"、\s*、"), "、"),
    (re.compile(r"；\s*；"), "；"),
    (re.compile(r"\s+([，。；：、）])"), r"\1"),
    (re.compile(r"([（])\s+"), r"\1"),
    (re.compile(r" {2,}"), " "),
)


# TJ-031.44/E0453: abstain_gaps are hard-coded English strings in the
# combination engine; they reach the public response verbatim. Map the
# exact strings to Chinese refusal wording at presentation layer only;
# engine-internal strings and statuses stay untouched.
_EXACT = {
    "TJ-017.2: no reviewed cross-layer efficacy rule":
        "跨层效力无已审规则，本节不作效力判断",
    "TJ-023.3: annual yongshen derivation blocked":
        "流年喜用推演未裁定，不作年度喜用判断",
}


def clean_public_text(text):
    """Map one presentation sentence to user-readable wording.

    Non-strings and strings without Chinese prose (enum values,
    identifiers) are returned unchanged.
    """
    if isinstance(text, str) and text in _EXACT:
        return _EXACT[text]
    if not isinstance(text, str) or not _CHINESE.search(text):
        return text
    out = text
    for old, new in _PHRASES:
        if old in out:
            out = out.replace(old, new)
    out = _RULE_ID.sub("已审规则", out)
    # Drop internal task numbers together with a directly following
    # caliber word that only made sense next to the number.
    out = _TASK_ID.sub("", out)
    out = _LANE.sub("", out)
    out = _GAP_ID.sub("", out)
    out = out.replace(" phase-1", "").replace("phase-1 ", "")
    out = out.replace(" D-1", "").replace("D-1 ", "")
    out = out.replace("（D7）", "")
    if "恒为 None" in out:
        out = out.replace("恒为 None", "恒无结论")
    if "为 None" in out:
        out = out.replace("为 None", "为空")
    for pattern, replacement in _CLEANUPS:
        out = pattern.sub(replacement, out)
    return out.strip() if out.strip() else out


def clean_public_value(value):
    """Recursively map presentation prose inside a public payload.

    Dict keys and non-string values are untouched; only string
    values carrying Chinese prose go through ``clean_public_text``.
    """
    if isinstance(value, str):
        return clean_public_text(value)
    if isinstance(value, list):
        return [clean_public_value(item) for item in value]
    if isinstance(value, dict):
        return {key: clean_public_value(item)
                for key, item in value.items()}
    return value
