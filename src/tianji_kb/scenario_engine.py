"""Product scenario runtime built strictly on reviewed deterministic engines.

The scenario layer may compose already-validated facts. It must not invent chart
facts, promote research material, or turn structural signals into fortune claims.
"""
import copy
from calendar import monthrange
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from .bazi_adjudication import ADJUDICATION_VARIANT
from .bazi_bingyao import VARIANT as _BINGYAO_VARIANT
from .bazi_core import (
    hidden_stems,
    reviewed_branch_pair_relations,
    reviewed_relations,
    stem_five_combination,
    ten_god,
)
from .bazi_dayun_compose import classical_dayun_timeline
from .bazi_dayun_public import (
    is_valid_public_dayun_presentation,
    public_dayun_presentation,
)
from .bazi_dayun_timeline_view import dayun_timeline_view
from .bazi_liuri import (
    branch_citations_from_natal,
    branch_pair_hits,
    flow_year_for_observation,
    hour_facts,
    resolve_flow_month,
    stem_pair_fact,
)
from .bazi_liuyue import flow_months_overlapping
from .bazi_profile_presentation import (
    build_bazi_profile_presentation,
    to_public_bazi_profile_presentation,
)
from .bazi_tiaohou import VARIANT as _TIAOHOU_VARIANT
from .bazi_xiyong_engine import (
    evaluate_daily_xiyong,
    evaluate_monthly_xiyong,
    public_daily_xiyong_presence,
    public_monthly_xiyong_presence,
)
from .bazi_xiyong_public import (
    BINGYAO_STEP_ID as _BINGYAO_STEP_ID,
    TIAOHOU_STEP_ID as _TIAOHOU_STEP_ID,
    public_xiyong_presentation,
)
from .calendar import calendar
from .career_presentation import build_career_presentation
from .compatibility_presentation import build_compatibility_presentation
from .engine import execute
from .life_presentation import build_life_presentation
from .period_presentation import (
    build_daily_presentation,
    build_monthly_presentation,
    build_weekly_presentation,
    build_yearly_presentation,
)
from .resolver import EvidenceResolver
from .romance_presentation import build_romance_presentation
from .scenario_public_wiring import (
    CURRENT_PERIOD_VARIANT,
    parse_observation_instant,
    public_annual_xiyong,
    public_combination_summary,
    public_flow_boundary,
)
from .unified_compute import (
    UnifiedComputePinError,
    assemble_birth,
    assemble_pair,
    trim_for_bazi_profile,
    trim_for_career,
    trim_for_compatibility,
    trim_for_life,
    trim_for_romance,
    unified_compute_request_scope,
    unified_compute_request_scope_active,
)

SCENARIOS = [
    {
        "id": "bazi-profile",
        "name": "八字基础档案",
        "status": "production",
        "public_release": True,
        "execution": "scenario_api",
        "depends_on": ["bazi/ziping-structural-v1"],
        "scope": "四柱、日主、十神、藏干结构事实；显式选择 strength_variant=ditiansui-root-visibility-v1 时增加月支、通根候选、透藏与生克位置观察，不判断整体旺衰；bazi-strength-conditions-v1 可另列月令口径、根与作用条件图，效力及分类未裁定。",
    },
    {
        "id": "question",
        "name": "一事占问",
        "status": "production",
        "public_release": True,
        "execution": "scenario_api",
        "depends_on": ["liuyao/jingfang-eight-palaces-v1"],
        "scope": "六爻确定性盘面、规则、典籍依据与 Trace。",
    },
    {
        "id": "yearly",
        "name": "年度结构",
        "status": "production_limited",
        "public_release": False,
        "execution": "scenario_api",
        "depends_on": ["bazi/ziping-structural-v1", "calendar/lunar-python==1.4.8"],
        "scope": "原局四柱 + 目标干支年 + 流年天干相对日主的十神结构；不输出年度吉凶。",
    },
    {"id": "daily", "name": "今日结构", "status": "production_limited", "public_release": False, "execution": "scenario_api", "depends_on": ["bazi.phase2.ten_gods", "bazi.phase2.xianchi_lookup", "calendar/lunar-python==1.4.8"], "scope": "返回目标日干支、日干相对日主的十神结构，以及两套咸池目标支是否被当日地支命中；不输出今日吉凶。"},
    {"id": "weekly", "name": "本周结构", "status": "production_limited", "public_release": False, "execution": "scenario_api", "depends_on": ["bazi.phase2.ten_gods", "bazi.phase2.xianchi_lookup", "calendar/lunar-python==1.4.8"], "scope": "按北京时间周一至周日列出每日干支、日干十神结构与咸池日级命中；不输出周运吉凶。"},
    {"id": "monthly", "name": "本月结构", "status": "production_limited", "public_release": False, "execution": "scenario_api", "depends_on": ["bazi.phase2.ten_gods", "bazi.phase2.xianchi_lookup", "calendar/lunar-python==1.4.8"], "scope": "列出目标公历月每日干支、十神结构与咸池日级命中，并做结构频次汇总；不输出月运吉凶。"},
    {"id": "romance", "name": "桃花结构", "status": "production_limited", "public_release": False, "execution": "scenario_api", "depends_on": ["bazi/ziping-structural-v1", "bazi.phase2.xianchi_lookup"], "scope": "分别按年支、日支返回咸池目标支、原局命中与目标年份地支激活；不输出婚恋吉凶。"},
    {"id": "career", "name": "事业财运结构", "status": "production_limited", "public_release": False, "execution": "scenario_api", "depends_on": ["bazi.phase2.ten_gods", "bazi.phase2.hidden_stems", "calendar/lunar-python==1.4.8"], "scope": "聚合原局财星、官杀、食伤、印星、比劫的位置事实，并显示目标年天干十神；不输出事业财运吉凶或评分。"},
    {"id": "compatibility", "name": "缘分合盘结构", "status": "production_limited", "public_release": False, "execution": "scenario_api", "depends_on": ["bazi.phase2.ten_gods", "bazi.phase2.xianchi_lookup", "bazi.phase2.stem_five_combinations", "bazi.phase2.branch_six_harmonies", "bazi.phase2.branch_six_harms", "bazi.phase2.branch_six_clashes", "bazi.phase2.branch_triple_harmonies", "bazi.phase2.spouse_palace_day_branch", "bazi.phase2.spouse_star_lens"], "scope": "双人四柱并列、双方日主互看十神、咸池交叉匹配、五合、日支六合/六害/六冲、双方原局三合、跨柱关系矩阵、日支传统配偶宫结构位；用户显式选择传统口径时可附加财星/官杀候选位置。"},
    {"id": "dream", "name": "AI 解梦", "status": "research", "public_release": False, "execution": None, "depends_on": ["dream-rag", "ai"], "scope": "待梦境语料与真实模型校准。"},
    {"id": "life", "name": "人生总览", "status": "production_limited", "public_release": False, "execution": "scenario_api", "depends_on": ["bazi-profile", "yearly", "romance", "career"], "scope": "聚合八字基础、年度结构、桃花结构、事业财运结构为一份可读总览；不新增任何吉凶判断。"},
]

_BY_ID = {item["id"]: item for item in SCENARIOS}


def registry():
    return copy.deepcopy(SCENARIOS)


def _normalize_raw(scenario_id, raw):
    return {
        "scenario_id": scenario_id,
        "status": _BY_ID[scenario_id]["status"],
        "public_release": _BY_ID[scenario_id]["public_release"],
        "deterministic": True,
        "result": copy.deepcopy(raw["result"]),
        "rule_matches": copy.deepcopy(raw["rule_matches"]),
        "trace": copy.deepcopy(raw["trace"]),
        "evidence": copy.deepcopy(raw["evidence"]),
        "warnings": [],
        "limitations": [raw.get("scope", ""), *raw.get("unresolved", [])],
    }


def _require_exact(inputs, required):
    if not isinstance(inputs, dict):
        raise ValueError("Scenario input must be a JSON object")
    if set(inputs) != set(required):
        raise ValueError("Scenario input fields do not match the reviewed contract")


def _require_with_optional(inputs, required, optional):
    if not isinstance(inputs, dict):
        raise ValueError("Scenario input must be a JSON object")
    keys = set(inputs)
    if not set(required).issubset(keys) or not keys.issubset(set(required) | set(optional)):
        raise ValueError("Scenario input fields do not match the reviewed contract")


def _unified_assembly(birth_value, *, zone=None, traditional_role=None,
                      target_year=None, observation_date=None):
    """Build the unified compute entry for one birth instant (Lane 6).

    The entry is research-only augmentation on top of the existing
    builders: if it cannot be built in this checkout (sealed runtime /
    provider unavailable), the page proceeds exactly as before and the
    assembly is simply absent. A variant-pin drift
    (:class:`UnifiedComputePinError`) is never swallowed -- it is a
    real integrity failure and fails the request loud.
    """
    try:
        return assemble_birth(
            birth_value, zone=zone, traditional_role=traditional_role,
            target_year=target_year, observation_date=observation_date)
    except UnifiedComputePinError:
        raise
    except Exception:
        return None


def _assert_unified_chart(trim, pillars, day_master):
    """Fail closed if a builder's own chart disagrees with the entry.

    ``trim`` is a per-page trim of the unified assembly; ``pillars`` /
    ``day_master`` come from the builder's own execution. Any drift
    between the two chartings of the same birth instant fails the
    request instead of stitching conflicting charts into one page.
    """
    if trim is None:
        return
    if [pillar["ganzhi"] for pillar in pillars] != list(
            trim["chart"]["ganzhi"]):
        raise ValueError(
            "Unified assembly chart drift: pillars disagree")
    if day_master != trim["chart"]["day_master"]:
        raise ValueError(
            "Unified assembly chart drift: day master disagrees")


def _assert_unified_flow_year(trim, flow_ganzhi):
    """Fail closed if a builder's flow-year ganzhi disagrees with the entry."""
    if trim is None or trim.get("flow_year") is None:
        return
    if trim["flow_year"]["ganzhi"] != flow_ganzhi:
        raise ValueError(
            "Unified assembly flow-year drift: ganzhi disagrees")


def _xiyong_phase1_refs():
    """Registered (section_id, original_text) refs per Phase1 rule.

    Read from the same knowledge bundle the execution resolved against,
    for exactly the two Phase2 steps the phase-1 presentation consumes.
    """
    resolver = EvidenceResolver()
    refs = {}
    for step_id in (_TIAOHOU_STEP_ID, _BINGYAO_STEP_ID):
        contract = resolver.rule(step_id)
        per_rule = {}
        for rule_id in contract.get("phase1_rule_refs") or []:
            rule = resolver.rule(rule_id)
            per_rule[rule_id] = [
                (ref["section_id"], ref["original_text"])
                for ref in rule.get("source_refs") or []]
        refs[step_id] = per_rule
    return refs


def _dayun_public_gate(value, zone, traditional_role):
    """Server-side-only gate (TJ-017.3 phase 2, adjudication §3.3).

    One composition with server-fixed constants (periods=8,
    birth_time_precision='second', include_shenfeng=True — none of
    them client-selectable), both method views derived from that same
    composition, and the public builder validating the views against
    the composition it is handed as the execution record. This is the
    exact composition the registered views entry
    ``classical_dayun_timeline_views`` performs internally; it is
    spelled out here so the builder can hold the same request's
    composition. Any failure raises and fails the whole scenario
    request — no partial, presentation-less success (§3.3).
    """
    composition = classical_dayun_timeline(
        value, zone=zone, traditional_role=traditional_role, periods=8,
        birth_time_precision="second", include_shenfeng=True)
    return public_dayun_presentation(
        dayun_timeline_view(composition, method="sanming"),
        dayun_timeline_view(composition, method="shenfeng"),
        execution={"composition": composition})


def _first_period_dayun_for_career_life(presentation):
    """Scene-scoped first-period trim (T-D1 fix, E0410).

    The shared gate returns the full presentation: sanming carries
    real intervals for all 8 periods, shenfeng only the first (E0375
    design, enforced by the shared validator which forbids
    sanming + not_provided). The career and life scenes open only
    the first period, so this boundary builds an INDEPENDENT copy
    for those two scenes: sanming periods 2-8 become ``unresolved``
    with their real intervals cleared and a per-entry status that
    says they are not opened in this scene -- the shared builder
    DID compute them, the scene just withholds them. Shenfeng is
    left untouched (its periods 2-8 are already not_provided).
    The shared builder, its validator and the bazi-profile path are
    never touched here. The trimmed object must still pass the real
    public-structure validation, otherwise the scenario fails
    closed instead of silently presenting an unvalidated object.
    """
    trimmed = copy.deepcopy(presentation)
    for entry in trimmed["methods"]["sanming"]["entries"][1:]:
        entry["state"] = "unresolved"
        entry["start_interval"] = None
        entry["start_interval_status"] = (
            "unresolved: sanming periods 2-8 are not opened in the "
            "career and life scenes; the shared builder computed "
            "their intervals but this scene withholds them")
    if not is_valid_public_dayun_presentation(trimmed):
        raise ValueError(
            "scene-scoped dayun presentation failed public validation")
    return trimmed


def _strength_jie_facts(value):
    """Server-derived Jie window for the strength gate's F4 pilot.

    The instants come from the pinned provider's own annual Jie table
    (the same derivation ``bazi_annual_reference._li_chun_of`` uses),
    and the provider claim is built only after ``provider_identity()``
    verifies the installed provider against the pin. The pilot itself
    replays both instants from the provider and rejects any mismatch,
    so a derivation error here can only make the pilot not compute --
    never a forged segment. Imported lazily: the lunar provider is not
    part of this module's top-level import surface.
    """
    from datetime import datetime as _datetime
    from zoneinfo import ZoneInfo as _ZoneInfo

    from lunar_python import Solar as _Solar

    from .calendar_provider_guard import (
        PINNED_PROVIDER_NAME as _PROVIDER_NAME,
        PINNED_PROVIDER_VERSION as _PROVIDER_VERSION,
        provider_identity as _provider_identity,
    )

    _provider_identity()
    birth = _datetime.fromisoformat(value)
    table = _Solar.fromYmd(birth.year, 7, 1).getLunar().getJieQiTable()

    def _instant(term_name):
        term = table[term_name]
        instant = _datetime.strptime(
            term.toYmdHms(), "%Y-%m-%d %H:%M:%S")
        return instant.replace(tzinfo=_ZoneInfo("Asia/Shanghai"))

    lichun = _instant("立春")
    jingzhe = _instant("惊蛰")
    if lichun.year != birth.year or lichun.month != 2 \
            or not 2 <= lichun.day <= 6:
        raise ValueError("Li Chun outside the expected February window")
    if jingzhe.year != birth.year or jingzhe.month != 3 \
            or not 5 <= jingzhe.day <= 7:
        raise ValueError("Jingzhe outside the expected March window")
    return {
        "provider": {"name": _PROVIDER_NAME, "version": _PROVIDER_VERSION,
                     "identity_verified": True},
        "lichun": {"term": "立春", "at": lichun.isoformat(),
                   "precision": "second"},
        "next_jie": {"term": "惊蛰", "at": jingzhe.isoformat(),
                     "precision": "second"},
    }


def _strength_public_gate(value, zone):
    """Server-side-only strength gate (U1 Batch B).

    An independent gate execution, in the dayun gate's shape: the main
    xiyong/dayun execution above is untouched. Envelope rule (U1
    Batch B single-key rule): the gate adds exactly one key,
    ``strength_presentation``, to every bazi-profile envelope, and
    every other key stays byte-identical -- a not_judgeable envelope
    is NOT byte-identical to the pre-B envelope, it differs exactly
    by that one key. Server-fixed inputs only (strength_variant is
    the adjudication variant; no client parameter reaches it -- the
    client refusal in ``_bazi_profile`` stands). The F4 pilot runs
    only for 丙×寅 charts, where the segment gate can matter; a pilot
    that cannot be derived or computed leaves the combined verdict
    exactly as the trace alone yields it (changsheng not triggered,
    never weak), per the F4 combination contract. Any other failure
    raises and fails the whole scenario request -- no partial,
    presentation-less success -- exactly like the xiyong gate.
    """
    from .bazi_adjudication import strength_assessment_changsheng
    from .bazi_siling_pilot import yin_siling_pilot
    from .bazi_strength_public import public_strength_presentation

    gate_inputs = {"value": value, "strength_variant": ADJUDICATION_VARIANT}
    if zone is not None:
        gate_inputs["zone"] = zone
    envelope = execute("bazi", gate_inputs, allow_research=True)
    assessment = envelope["result"]["strength_assessment"]
    steps = {step["rule_id"]: step["output"]
             for step in envelope["trace"]}
    pillars = steps["bazi.phase2.pillars"]
    day_master = pillars["day_master"]["stem"] \
        if isinstance(pillars["day_master"], dict) \
        else pillars["day_master"]
    month_branch = pillars["ganzhi"][1][1]
    if day_master == "丙" and month_branch == "寅":
        # Layered pilot handling (U1 Batch B remediation): the old
        # blanket ``except Exception: pilot = None`` hid system
        # faults as quiet non-triggers and is deleted. The layers:
        # - _strength_jie_facts() derives the Jie window itself: a
        #   provider identity/version failure, a Jie window anomaly,
        #   or an unparseable birth raises here and fails the whole
        #   request; it is never swallowed into pilot=None.
        # - yin_siling_pilot() returns a status block for every
        #   pilot-level outcome (computed / not_applicable /
        #   uncertain / rejected, including provider-claim mismatch
        #   and replay mismatch): the combination function records
        #   it as changsheng_segment_gate and F4 simply does not
        #   trigger. These are not system errors.
        # - The pilot's only documented raises are birth-shape
        #   rejections (naive / sub-second / unparseable instant):
        #   the pilot cannot compute for this birth, so F4 does not
        #   trigger and the verdict stands as the trace alone yields
        #   it (never weak). Any other exception escapes and fails
        #   the whole request.
        jie_facts = _strength_jie_facts(value)
        try:
            pilot = yin_siling_pilot(
                value, version_id="ditiansui-yuanshuo",
                jie_facts=jie_facts)
        except ValueError:
            pilot = None
        assessment = strength_assessment_changsheng(envelope, pilot)
    return public_strength_presentation(
        assessment,
        execution={
            "trace": envelope["trace"],
            "rule_matches": envelope["rule_matches"],
            "evidence": envelope["evidence"],
        })


def _pattern_public_gate(value, zone, pillars):
    """Server-side-only pattern gate (TJ-012.3 Stage B, user 2026-11-10).

    The single authorized consumer of the D-1 research gate inside a
    production path. It reuses the research gate's own records --
    real birth instant, provider-verified Jie window, live 寅月
    pilot, D-1 determination -- and attaches exactly one key,
    ``pattern_presentation``, to the bazi-profile envelope. The
    research envelope itself (raw D-1 block, pilot block, trace,
    sealed text) is discarded here: only the validated presentation
    object built by ``bazi_pattern_public`` reaches the result. A
    non-entered gate still yields a presentation (not_judgeable),
    never a missing key; any builder failure raises and fails the
    whole request, exactly like the strength gate.
    """
    from .bazi_pattern_public import public_pattern_presentation

    record = ren_yin_research_execution(value, zone)
    execution = None
    if record["entered"]:
        envelope = record["envelope"]
        execution = {
            "trace": envelope["trace"],
            "rule_matches": envelope["rule_matches"],
            "evidence": envelope["evidence"],
        }
    return public_pattern_presentation(record, execution, pillars)


def _ren_yin_research_pilot(value, zone):
    """Live-pilot step of the D-1 research gate (TJ-012.3, Option A).

    Returns (month_branch, pilot) where month_branch comes from the
    same calendar path ``engine.prepare_inputs`` uses
    (``calendar_for_zone``) and pilot is the live
    ``yin_siling_pilot()`` result for a 寅月 birth, or None for any
    other month (the pilot is never run outside the 寅月 legal range).
    Jie facts are derived by ``_strength_jie_facts`` -- the same
    provider-identity + annual-table replay the F4 gate uses -- so a
    derivation failure raises here and fails the whole request, never
    swallowed into a non-entry. The pilot's only documented raises
    are birth-shape rejections (naive / sub-second / unparseable
    instant): like the F4 gate's pilot layer, those map to pilot=None
    (the birth cannot compute), and any other exception escapes.
    """
    from .bazi_siling_pilot import yin_siling_pilot
    from .calendar_tz import calendar_for_zone

    cal = calendar_for_zone(value, zone)
    month_branch = cal["month_ganzhi"][1]
    if month_branch != "寅":
        return month_branch, None
    jie_facts = _strength_jie_facts(value)
    try:
        pilot = yin_siling_pilot(
            value, version_id="ditiansui-yuanshuo",
            jie_facts=jie_facts)
    except ValueError:
        pilot = None
    return month_branch, pilot


def ren_yin_research_execution(value, zone=None):
    """Research-only D-1 寅月 execution gate (TJ-012.3, user Option A
    2026-11-09).

    Opt-in research entry: it is not registered in SCENARIOS and not
    reachable through ``execute_scenario()``. Ordinary requests never
    receive its research envelope directly, and no ordinary caller
    invokes it. The single authorized consumer inside a production
    path is ``_pattern_public_gate`` (TJ-012.3 Stage B, user
    2026-11-10): it reuses this gate's reviewed computation
    server-side and attaches only the whitelist-validated
    ``pattern_presentation`` object; the research envelope itself
    (raw D-1 block, pilot block, trace, sealed text) is discarded
    there and never reaches a public response. A research caller may
    still invoke it directly with a real birth instant.

    The gate enters (entered=True) ONLY when ALL hold: a real birth
    instant is available; the executed month branch is 寅; the Jie
    window is provider-verified (``_strength_jie_facts``); the live
    寅月 pilot returns a computed result for the registered Ren
    version; the request is this explicit research call. The legal
    pilot result is then passed as ``ren_yin_pilot_result`` into the
    existing research-mode ``execute("bazi", ...)`` with the
    registered pattern variant, so the D-1 trace, RuleMatch and
    Evidence in the returned envelope are the direct-call records --
    no new rule, no new judgement, no month expansion, no 巳月 D-1.

    Returns a research-only record: ``entered``, ``reason``,
    ``month_branch``, ``pilot`` (the live pilot block, or None when
    the gate did not run it), ``envelope`` (the research execute
    envelope, or None when not entered) and ``determination`` (the
    D-1 block, or None), plus research_only / public_enabled /
    ai_enabled flags. Non-entry reasons: ``month_not_yin``,
    ``birth_uncomputable``, ``pilot_<status>``.
    """
    from .bazi_pattern import PATTERN_VARIANT as _PATTERN_VARIANT
    from .bazi_siling_pilot import SILING_PILOT_VARIANT

    if not isinstance(value, str):
        raise ValueError("value must be an ISO datetime string")
    record = {"entered": False, "reason": None, "month_branch": None,
              "pilot": None, "envelope": None, "determination": None,
              "research_only": True, "public_enabled": False,
              "ai_enabled": False}
    month_branch, pilot = _ren_yin_research_pilot(value, zone)
    record["month_branch"] = month_branch
    if month_branch != "寅":
        record["reason"] = "month_not_yin"
        return record
    if pilot is None:
        record["reason"] = "birth_uncomputable"
        return record
    record["pilot"] = pilot
    if pilot.get("variant") != SILING_PILOT_VARIANT:
        raise ValueError(
            "Ren yin research gate received a non-pilot result")
    if pilot.get("status") != "computed":
        record["reason"] = "pilot_%s" % pilot["status"]
        return record
    if pilot.get("month_branch") != "寅" \
            or pilot.get("scope_month_branch") != "寅":
        raise ValueError(
            "Ren yin research gate pilot month does not match 寅月")
    exec_inputs = {"value": value,
                   "pattern_variant": _PATTERN_VARIANT,
                   "ren_yin_pilot_result": pilot}
    if zone is not None:
        exec_inputs["zone"] = zone
    envelope = execute("bazi", exec_inputs, allow_research=True)
    block = envelope["result"].get("pattern_determination_ren_yin")
    if not isinstance(block, dict):
        raise ValueError(
            "Ren yin research execution produced no D-1 determination")
    block_pilot = block.get("pilot") or {}
    if block_pilot.get("status") != "computed" \
            or block_pilot.get("commander") != pilot.get("commander"):
        raise ValueError(
            "Ren yin research execution D-1 pilot does not match "
            "the live pilot")
    record["entered"] = True
    record["envelope"] = envelope
    record["determination"] = block
    return record


def _bazi_profile(inputs):
    _require_with_optional(
        inputs, {"value"},
        {"strength_variant", "zone", "traditional_role",
         "target_year", "observation_date"})
    if not isinstance(inputs["value"], str):
        raise ValueError("value must be an ISO datetime string")
    # TJ-031.25 R7/R11: optional target year (+ explicit observation
    # date) for the combination / current-period wiring. Both are
    # validated before any computation; the observation date is never
    # defaulted to today.
    target_year = inputs.get("target_year")
    if target_year is not None and (
            type(target_year) is not int or not 1900 <= target_year <= 2100):
        raise ValueError("target_year must be an integer from 1900 "
                         "through 2100")
    observation_date = inputs.get("observation_date")
    if observation_date is not None:
        parse_observation_instant(observation_date)
    # TJ-017.3 phase 2 (adjudication §3.2): the optional traditional
    # role is validated before any computation, exactly like the
    # compatibility and romance precedents; it is never defaulted,
    # never inferred, and is used per-request only (never persisted).
    traditional_role = inputs.get("traditional_role")
    if traditional_role is not None \
            and traditional_role not in ("male", "female"):
        raise ValueError("traditional_role must be male or female")
    # The role is a scenario-layer input for the dayun gate below
    # only: it must not flow into the domain execution, where the
    # same key would switch on the spouse-star lens and change the
    # chart itself. The domain executions keep the baseline inputs
    # verbatim, so a role-present envelope differs from the domain
    # baseline exactly by the three presentation keys -- xiyong and
    # strength (unconditional, U1 Batch B single-key rule) plus
    # dayun (role-gated, adjudication §9.3).
    # TJ-031.24 fix round (E0434): target_year and observation_date
    # are scenario-layer inputs for the year-layer assembly below
    # only, exactly like the role: they are validated above and
    # forwarded explicitly to _unified_assembly, and must not flow
    # into the domain execution either -- chart() has a fixed
    # signature and rejects them, so a bazi-profile request carrying
    # target_year failed the whole scenario with 422
    # ("chart() got an unexpected keyword argument 'target_year'")
    # and the page lost every presentation plus the flow-year layer.
    domain_inputs = {key: value for key, value in inputs.items()
                     if key not in ("traditional_role", "target_year",
                                    "observation_date")}
    if inputs.get("strength_variant") == ADJUDICATION_VARIANT:
        # Baseline behavior verbatim: without the server-side gate this
        # value reaches the engine's client gate and fails with exactly
        # this message. The gate below must not silently widen the
        # client contract, so the adjudication variant stays refused
        # here before the gated execution starts.
        raise ValueError(
            "Bounded strength adjudication requires explicit research mode")
    # Server-side-only gate (adjudication §3.2): exactly the two
    # registered assessments are attached, on the same chart execution,
    # so the presentation, the trace and the evidence are one request's
    # records. Clients can neither name these keys (contract above) nor
    # reach them through the domain endpoint (engine gate unchanged).
    # Lane 6 (U-01): assemble the unified compute entry for this birth
    # instant (one shared charting + research assembly). The entry is
    # research-only augmentation: the gates below still build every
    # public presentation, and the entry never contributes a public
    # field. If the entry cannot be built here, the page proceeds
    # exactly as before (see _unified_assembly). TJ-031.19 (E0427,
    # Q3=A): the role is forwarded so the entry's trim carries the
    # full 8-period dayun for this page's presentation.
    _assembly = _unified_assembly(
        inputs["value"], zone=inputs.get("zone"),
        traditional_role=traditional_role, target_year=target_year,
        observation_date=observation_date)
    _trim = trim_for_bazi_profile(_assembly) \
        if _assembly is not None else None
    exec_inputs = dict(domain_inputs)
    exec_inputs["tiaohou_variant"] = _TIAOHOU_VARIANT
    exec_inputs["bingyao_variant"] = _BINGYAO_VARIANT
    raw = execute("bazi", exec_inputs, allow_research=True)
    result = raw["result"]
    # Lane 6: the builder's own charting must agree with the entry's
    # single charting of the same birth instant; any drift fails closed.
    _assert_unified_chart(_trim, result["pillars"], result["day_master"])
    # Attaching the two assessments makes the chart append their
    # research clauses to production_scope (the clause text belongs to
    # the executing runtime and differs between the public source and
    # the reviewed production runtime, so it is never hardcoded here).
    # The scenario envelope must keep the baseline scope verbatim: run
    # the same inputs once without the gate, require the gated scope to
    # extend that baseline, and restore the baseline. Fail-closed on
    # any other relationship.
    baseline_scope = execute("bazi", domain_inputs)["result"].get(
        "production_scope")
    gated_scope = result.get("production_scope")
    if not isinstance(baseline_scope, str) \
            or not isinstance(gated_scope, str) \
            or not gated_scope.startswith(baseline_scope) \
            or gated_scope == baseline_scope:
        raise ValueError(
            "bazi chart production_scope drifted from the gated baseline")
    result["production_scope"] = baseline_scope
    # Fail-closed (§3.3, disposition recorded in the implementation
    # record): a presentation that cannot be derived from this request's
    # own execution records fails the scenario request; no partial or
    # silently presentation-less success is returned.
    presentation = public_xiyong_presentation(
        result["tiaohou_assessment"], result["bingyao_assessment"],
        execution={
            "trace": raw["trace"],
            "rule_matches": raw["rule_matches"],
            "evidence": raw["evidence"],
            "phase1_rule_refs": _xiyong_phase1_refs(),
        })
    result["xiyong_presentation"] = presentation
    # U1 Batch B: the independent strength gate attaches the validated
    # strength presentation. It never touches the xiyong/dayun
    # executions above, and a builder failure fails the whole request
    # exactly like a xiyong builder failure (no partial success).
    result["strength_presentation"] = _strength_public_gate(
        inputs["value"], inputs.get("zone"))
    # TJ-012.3 Stage B (user 2026-11-10, limited exception to the U1
    # pattern-field ban): the independent pattern gate attaches the
    # validated pattern presentation. It reuses the D-1 research gate
    # server-side (same birth instant, provider verification, 寅月
    # pilot, D-1 determination) and attaches only the dedicated
    # presentation object; the research raw envelope never reaches
    # the result. A builder failure fails the whole request exactly
    # like a strength builder failure (no partial success).
    result["pattern_presentation"] = _pattern_public_gate(
        inputs["value"], inputs.get("zone"), result["pillars"])
    # TJ-017.3 phase 2: with no role selected the dayun gate never
    # runs; against the pre-B envelope the no-role envelope differs
    # exactly by the strength_presentation key (U1 Batch B single-key
    # rule -- a not_judgeable envelope is not byte-identical to the
    # pre-B envelope, it differs exactly by that one key). With a
    # role the dayun presentation is attached (fail-closed, §3.3).
    if traditional_role is not None:
        result["dayun_presentation"] = _dayun_public_gate(
            inputs["value"], inputs.get("zone"), traditional_role)
    # TJ-031.19 (E0427, Q1/Q2/Q3): attach the plain-language detailed
    # bazi presentation, built from this request's own unified trim
    # plus the four gated public presentations above (strength,
    # pattern, xiyong, and dayun when a role was given). The builder
    # fails the request on any drift or invalid lift (fail-closed
    # §3.3); when the unified entry is absent the page proceeds
    # exactly as before (no presentation key).
    if _trim is not None:
        _profile_source = copy.deepcopy(_trim)
        _profile_source["strength_presentation"] = \
            result["strength_presentation"]
        _profile_source["pattern_presentation"] = \
            result["pattern_presentation"]
        _profile_source["xiyong_presentation"] = \
            result["xiyong_presentation"]
        if traditional_role is not None:
            _profile_source["dayun_presentation"] = \
                result["dayun_presentation"]
        result["profile_presentation"] = \
            to_public_bazi_profile_presentation(
                build_bazi_profile_presentation(_profile_source))
    # TJ-031.25 R7/R11: only when a target year was explicitly passed
    # does this page carry the year layer -- the projected combination
    # summary, the current-period location, and the flow-year facts.
    # Without a target year the envelope stays exactly as before.
    if target_year is not None and _assembly is not None:
        result["target_year"] = target_year
        result["flow_year"] = copy.deepcopy(_assembly.get("flow_year"))
        if _assembly.get("flow_boundary") is not None:
            result["flow_boundary"] = public_flow_boundary(
                _assembly["flow_boundary"])
        if _assembly.get("combination") is not None:
            result["combination_summary"] = public_combination_summary(
                _assembly["combination"])
        if _assembly.get("current_period") is not None:
            result["current_period"] = copy.deepcopy(
                _assembly["current_period"])
    return _normalize_raw("bazi-profile", raw)


def _question(inputs):
    _require_with_optional(inputs, {"value", "yao_values"}, {"zone"})
    return _normalize_raw("question", execute("liuyao", inputs))



def _daily_observation_instant(target_date, parsed_date, observation_date,
                               target_hour=None):
    """Actual observation instant for one target day (B2, TJ-031.27).

    One instant drives the flow year, the flow month and the hour
    layer together. An explicit ``target_hour`` pins the hour of the
    instant (instead of the noon default); an explicit
    ``observation_date`` datetime pins the instant itself and must
    agree with ``target_hour`` in Asia/Shanghai hour -- a conflict
    fails closed rather than mixing an early-morning hour with a
    noon solar-term attribution. A date-only ``observation_date``
    pins only the date (which must equal the target date), so it
    never conflicts with an explicit hour. A naive value fails
    closed. No default to any other date is ever taken.
    """
    if observation_date is None:
        hour = target_hour if target_hour is not None else 12
        return datetime(parsed_date.year, parsed_date.month,
                        parsed_date.day, hour, 0, 0,
                        tzinfo=ZoneInfo("Asia/Shanghai"))
    if not isinstance(observation_date, str) or not observation_date:
        raise ValueError("observation_date must be a YYYY-MM-DD date or an "
                         "ISO datetime string with a timezone")
    if len(observation_date) == 10:
        try:
            given = date.fromisoformat(observation_date)
        except ValueError as error:
            raise ValueError(
                "observation_date must be YYYY-MM-DD or ISO datetime"
            ) from error
        if given != parsed_date:
            raise ValueError("observation_date must fall on the target_date")
        hour = target_hour if target_hour is not None else 12
        return datetime(given.year, given.month, given.day, hour, 0, 0,
                        tzinfo=ZoneInfo("Asia/Shanghai"))
    try:
        instant = datetime.fromisoformat(observation_date)
    except ValueError as error:
        raise ValueError(
            "observation_date must be YYYY-MM-DD or ISO datetime"
        ) from error
    if instant.tzinfo is None:
        raise ValueError("observation_date must carry a timezone offset")
    shanghai = instant.astimezone(ZoneInfo("Asia/Shanghai"))
    if shanghai.date() != parsed_date:
        raise ValueError("observation_date must fall on the target_date")
    if target_hour is not None and shanghai.hour != target_hour:
        raise ValueError(
            "observation_date hour conflicts with target_hour")
    return instant


def _daily(inputs):
    _require_with_optional(
        inputs, {"birth_value", "target_date"},
        {"birth_zone", "target_hour", "observation_date"})
    birth_value = inputs["birth_value"]
    target_date = inputs["target_date"]
    if not isinstance(birth_value, str):
        raise ValueError("birth_value must be an ISO datetime string")
    if not isinstance(target_date, str):
        raise ValueError("target_date must be YYYY-MM-DD")
    try:
        parsed_date = date.fromisoformat(target_date)
    except ValueError as error:
        raise ValueError("target_date must be YYYY-MM-DD") from error
    if not 1900 <= parsed_date.year <= 2100:
        raise ValueError("target_date year must be from 1900 through 2100")
    # traditional_role is NOT accepted on the daily scenario: the role
    # key stays scoped to bazi-profile and the standalone dayun
    # sub-function (test_tj0173 pin, TJ-031.25 fix round). The dayun
    # listing below therefore stays traditional_role_not_given until
    # the R11/A10 wiring lands; the role is never inferred.
    traditional_role = None
    target_hour = inputs.get("target_hour")
    if target_hour is not None \
            and (type(target_hour) is not int
                 or not 0 <= target_hour <= 23):
        raise ValueError(
            "target_hour must be an integer hour from 0 through 23")
    observation = _daily_observation_instant(
        target_date, parsed_date, inputs.get("observation_date"),
        target_hour)

    natal_input = {"value": birth_value, "include_xianchi": True, "include_relations": True}
    if "birth_zone" in inputs:
        natal_input["zone"] = inputs["birth_zone"]
    natal = execute("bazi", natal_input)
    result_chart = natal["result"]
    # TJ-031.25: the day-level scene reuses the unified entry's
    # single charting instead of computing in isolation; any drift
    # fails closed. No new public keys here -- only the shared
    # charting anchor.
    _assembly = _unified_assembly(
        birth_value, zone=inputs.get("birth_zone"))
    _trim = trim_for_bazi_profile(_assembly) \
        if _assembly is not None else None
    _assert_unified_chart(_trim, result_chart["pillars"],
                          result_chart["day_master"])
    day_master = result_chart["day_master"]["stem"]
    xianchi = copy.deepcopy(result_chart["xianchi_lookup"])

    target_value = f"{target_date}T12:00:00+08:00"
    target_calendar = calendar(target_value)
    day_ganzhi = target_calendar["day_ganzhi"]
    day_stem, day_branch = day_ganzhi
    day_ten_god = ten_god(day_master, day_stem)
    day_group = _ten_god_group(day_ten_god)

    activation = {
        "year_branch_basis": {
            "target_branch": xianchi["targets"]["year_branch"],
            "target_day_branch": day_branch,
            "matched": day_branch == xianchi["targets"]["year_branch"],
        },
        "day_branch_basis": {
            "target_branch": xianchi["targets"]["day_branch"],
            "target_day_branch": day_branch,
            "matched": day_branch == xianchi["targets"]["day_branch"],
        },
    }

    branch_structure = _annual_branch_structure(natal, day_branch)

    # B2 (TJ-031.27, E0436): daily cross-layer linkage, facts only.
    # The flow year / flow month are derived from the actual
    # observation instant (Li Chun interval / solar-term month),
    # never from a fixed July 1 reference. No strength, no useful-god
    # derivation, no luck, no auspicious/inauspicious wording here.
    flow_year = flow_year_for_observation(observation, day_master=day_master)
    flow_stem, flow_branch = flow_year["stem"], flow_year["branch"]
    liuri_citations = branch_citations_from_natal(natal)
    day_stem_pair = stem_pair_fact(day_stem, flow_stem)
    day_branch_hits = branch_pair_hits(
        day_branch, flow_branch, citations=liuri_citations)
    flow_year_linkage = {
        "flow_year": {
            "year": flow_year["flow_year"],
            "ganzhi": flow_year["ganzhi"],
            "stem": flow_stem,
            "branch": flow_branch,
            "stem_ten_god": flow_year["stem_ten_god"],
            "derivation": flow_year["derivation"],
            "derivation_note": flow_year["derivation_note"],
            "observation_instant": flow_year["observation_instant"],
            "lichun_interval": flow_year["lichun_interval"],
            "boundary_cross_checked": flow_year["boundary_cross_checked"],
        },
        "stem_pair": day_stem_pair,
        "branch_pair_hits": day_branch_hits,
        "ten_god_parallel": {
            "day_stem_ten_god": day_ten_god,
            "flow_year_stem_ten_god": flow_year["stem_ten_god"],
            "note": "两者并列陈列，不建立推导关系。",
        },
        "note": "只陈列命中配对；不作效力与吉凶推断。",
    }

    # Reuse the assembly built above for the chart assertion: the
    # arguments are identical (traditional_role is None here), so a
    # second build would repeat the same unified computation.
    assembly = _assembly
    systems = None
    if assembly is not None:
        research_xiyong = assembly["research"]["xiyong"]
        if isinstance(research_xiyong, dict):
            systems = research_xiyong.get("systems")
    if systems is not None:
        xiyong_presence = public_daily_xiyong_presence(
            evaluate_daily_xiyong(systems, day_ganzhi,
                                  day_master=day_master))
    else:
        xiyong_presence = {
            "status": "xiyong_systems_unavailable",
            "unified_verdict": None,
            "note": "原局喜用四体系未装配，本日对照暂不可列；不推演流日喜用。",
        }

    if traditional_role is None:
        dayun_linkage = {
            "status": "traditional_role_not_given",
            "note": "未给传统口径（male/female），大运对照未列；口径永不推断。",
        }
    elif assembly is None or assembly.get("dayun") is None:
        if assembly is None:
            dayun_reason = "unified assembly unavailable"
        else:
            dayun_errors = [
                err.get("reason")
                for err in assembly["research"]["errors"]
                if err.get("block") == "dayun"]
            dayun_reason = (dayun_errors[0] if dayun_errors
                            else assembly.get("dayun_status"))
        dayun_linkage = {
            "status": "dayun_unresolved",
            "reason": dayun_reason,
            "note": "大运序列未能装配，本维未列。",
        }
    else:
        period_rows = []
        for row in assembly["dayun"]["timeline"]["sequence"]["rows"]:
            period_ganzhi = row.get("candidate_ganzhi")
            period_stem = row.get("stem")
            period_branch = row.get("branch")
            if period_ganzhi is None or period_stem is None \
                    or period_branch is None:
                raise ValueError("Dayun sequence row drifted")
            period_rows.append({
                "period_index": row.get("period_index"),
                "ganzhi": period_ganzhi,
                "stem": period_stem,
                "branch": period_branch,
                "stem_pair": stem_pair_fact(day_stem, period_stem),
                "branch_pair_hits": branch_pair_hits(
                    day_branch, period_branch,
                    citations=liuri_citations),
            })
        dayun_linkage = {
            "status": "listed",
            "current_period": "not_determined",
            "periods": period_rows,
            "note": ("当期运未定位（R11/A10 待接线）；以下为逐运列举，"
                     "不指定当期，不报年龄与交运单点日期。"),
        }

    flow_month = resolve_flow_month(observation)
    if flow_month["status"] == "resolved":
        month_stem = flow_month["stem"]
        month_branch = flow_month["branch"]
        flow_month_linkage = {
            "status": "resolved",
            "flow_month": {
                "ganzhi": flow_month["month_ganzhi"],
                "stem": month_stem,
                "branch": month_branch,
                "start_inclusive": flow_month["start_inclusive"],
                "end_exclusive": flow_month["end_exclusive"],
                "derivation": flow_month["derivation"],
                "derivation_note": flow_month["derivation_note"],
            },
            "stem_pair": stem_pair_fact(day_stem, month_stem),
            "branch_pair_hits": branch_pair_hits(
                day_branch, month_branch, citations=liuri_citations),
            "ten_god_parallel": {
                "day_stem_ten_god": day_ten_god,
                "flow_month_stem_ten_god": ten_god(day_master, month_stem),
                "note": "两者并列陈列，不建立推导关系。",
            },
        }
        resolved_month_branch = month_branch
    else:
        flow_month_linkage = {
            "status": flow_month["status"],
            "note": flow_month["note"],
        }
        if flow_month["status"] == "unresolved":
            flow_month_linkage["reason"] = flow_month["reason"]
        resolved_month_branch = None

    hour_layer = hour_facts(day_stem, day_master, target_hour)
    if hour_layer["status"] == "computed":
        hour_branch = hour_layer["hour_branch"]
        hour_layer["branch_pair_hits"] = {
            "day": branch_pair_hits(
                hour_branch, day_branch, citations=liuri_citations),
            "flow_year": branch_pair_hits(
                hour_branch, flow_branch, citations=liuri_citations),
            "flow_month": (branch_pair_hits(
                hour_branch, resolved_month_branch,
                citations=liuri_citations)
                if resolved_month_branch is not None else None),
        }
        hour_layer["natal_branch_structure"] = _annual_branch_structure(
            natal, hour_branch)

    strength_side_by_side = {
        "status": "parallel_only",
        "day_stem_ten_god": day_ten_god,
        "note": ("原局旺衰事实见八字命理页；"
                 "此处仅将当日十神与之并列，两者之间无推导关系。"),
        "derivation_between_layers": False,
    }

    relation_labels = {"six_harmony": "六合", "harm": "六害", "clash": "六冲"}

    def _stem_pair_text(pair):
        if pair["same_stem"]:
            return "同干"
        if pair["five_combination"]["matched"]:
            # Five-combination structure fact + traditional
            # attribution only: never phrase it as an established
            # hehua -- transformation effectiveness is not assessed
            # and hehua establishment is unadjudicated.
            return "五合（传统配属%s，仅结构事实，未裁定合化成立）" % (
                pair["five_combination"]["traditional_result_element"])
        return "无五合、无同干"

    def _branch_hits_text(hits):
        if not hits:
            return "无命中配对"
        return "、".join(relation_labels[hit["relation_type"]]
                         for hit in hits)

    flow_year_sentence = (
        "流年%s（按观察日所属立春区间确定）：日干%s与流年干%s%s；"
        "日支%s与流年支%s%s。" % (
            flow_year["ganzhi"], day_stem, flow_stem,
            _stem_pair_text(day_stem_pair),
            day_branch, flow_branch,
            _branch_hits_text(day_branch_hits)))
    if xiyong_presence["status"] == "computed":
        role_labels = {"subject": "所论之神", "disease": "病",
                       "medicine": "药", "none": "无角色"}
        present_roles = sorted(
            {item["role"] for item in
             xiyong_presence["bingyao"]["roles"]
             if item["role"] != "none"})
        roles_text = "、".join(role_labels[role]
                              for role in present_roles) or "无角色"
        presence_word = {True: "在", False: "不在", None: "暂不可比"}
        xiyong_sentence = (
            "日干%s：调候候选序列%s，扶抑现代候选干%s，"
            "格局候选格神%s，病药对中为%s。" % (
                day_stem,
                presence_word[xiyong_presence["tiaohou"]["present"]],
                presence_word[xiyong_presence["fuyi"]["present"]],
                presence_word[
                    xiyong_presence["pattern_yongshen"]["present"]],
                roles_text))
    else:
        xiyong_sentence = "原局喜用四体系未装配，本日对照暂不可列。"
    if dayun_linkage["status"] == "listed":
        hit_periods = [
            row for row in dayun_linkage["periods"]
            if row["branch_pair_hits"]
            or row["stem_pair"]["same_stem"]
            or row["stem_pair"]["five_combination"]["matched"]]
        if hit_periods:
            parts = []
            for row in hit_periods:
                bits = []
                if row["stem_pair"]["same_stem"]:
                    bits.append("日干与运干同干")
                elif row["stem_pair"]["five_combination"]["matched"]:
                    bits.append("日干与运干%s" % _stem_pair_text(
                        row["stem_pair"]))
                bits += ["日支与运支%s" % relation_labels[hit["relation_type"]]
                         for hit in row["branch_pair_hits"]]
                parts.append("第%d运%s：%s" % (
                    row["period_index"], row["ganzhi"], "、".join(bits)))
            dayun_sentence = ("大运逐运对照：" + "；".join(parts)
                              + "；其余各运无命中配对。当期运未定位。")
        else:
            dayun_sentence = "大运逐运对照：8 运均无命中配对。当期运未定位。"
    elif dayun_linkage["status"] == "traditional_role_not_given":
        dayun_sentence = "未给传统口径，大运对照未列。"
    else:
        dayun_sentence = "大运序列未能装配，本维未列。"
    if flow_month_linkage["status"] == "resolved":
        month_sentence = (
            "流月%s：日干%s与月干%s%s；日支%s与月支%s%s。" % (
                flow_month_linkage["flow_month"]["ganzhi"],
                day_stem, month_stem,
                _stem_pair_text(flow_month_linkage["stem_pair"]),
                day_branch, month_branch,
                _branch_hits_text(
                    flow_month_linkage["branch_pair_hits"])))
    else:
        month_sentence = "流月区间未能确定，本维未列。"
    if hour_layer["status"] == "computed":
        hour_sentence = ("时辰%d时：时干支%s，时干相对日主为%s。" % (
            target_hour, hour_layer["hour_ganzhi"],
            hour_layer["hour_stem_ten_god"]))
    elif hour_layer["status"] == "uncertain_zi_hour":
        hour_sentence = "所给时辰为子时，日子归属未裁定，时辰层未列。"
    else:
        hour_sentence = ""

    liuri_facts = {
        "target_date": target_date,
        "flow_year_ganzhi": flow_year["ganzhi"],
        "stem_pair_matched": day_stem_pair["five_combination"]["matched"],
        "stem_pair_same_stem": day_stem_pair["same_stem"],
        "branch_hit_count": len(day_branch_hits),
        "xiyong_status": xiyong_presence["status"],
        "dayun_status": dayun_linkage["status"],
        "flow_month_status": flow_month_linkage["status"],
        "hour_status": hour_layer["status"],
    }
    liuri_evidence_ids = list(dict.fromkeys(
        eid for ids in liuri_citations.values() for eid in ids))


    source_rules = [
        next(rule for rule in natal["rule_matches"] if rule["rule_id"] == "bazi.phase2.ten_gods"),
        next(rule for rule in natal["rule_matches"] if rule["rule_id"] == "bazi.phase2.xianchi_lookup"),
        *(next(rule for rule in natal["rule_matches"] if rule["rule_id"] == rid)
          for rid in branch_structure["rule_ids"]),
    ]
    evidence_ids = []
    for rule in source_rules:
        for eid in rule["evidence_ids"]:
            if eid not in evidence_ids:
                evidence_ids.append(eid)
    base_evidence_ids = list(dict.fromkeys(eid for rule in source_rules[:2] for eid in rule["evidence_ids"]))
    evidence = {eid: copy.deepcopy(natal["evidence"][eid]) for eid in evidence_ids}

    result = {
        "natal": {
            "pillars": copy.deepcopy(result_chart["pillars"]),
            "day_master": copy.deepcopy(result_chart["day_master"]),
        },
        "target_day": {
            "date": target_date,
            "ganzhi": day_ganzhi,
            "stem": day_stem,
            "branch": day_branch,
            "stem_ten_god": day_ten_god,
            "structure_group": day_group,
            "structure_group_label": _TEN_GOD_GROUPS[day_group]["label"] if day_group else None,
            "calendar_provider": target_calendar["calendar_provider"],
            "day_boundary": target_calendar["day_boundary"],
        },
        "xianchi": {
            "basis_policy": "year_and_day_reported_separately",
            "targets": copy.deepcopy(xianchi["targets"]),
            "target_day_activation": activation,
        },
        "day_branch_interactions": branch_structure,
        "flow_year_linkage": flow_year_linkage,
        "flow_day_xiyong_presence": xiyong_presence,
        "dayun_linkage": dayun_linkage,
        "flow_month_linkage": flow_month_linkage,
        "hour_layer": hour_layer,
        "strength_side_by_side": strength_side_by_side,
        "summary": {
            "headline": f"{target_date} · {day_ganzhi} · {day_ten_god}",
            "text": (
                f"目标日为{day_ganzhi}；日干{day_stem}相对日主{day_master}为{day_ten_god}。"
                "咸池依年、日双基准分别查表；另列流日地支与原局四柱的已审六合、六害、六冲，均非吉凶推断。"
                + flow_year_sentence + xiyong_sentence + dayun_sentence
                + month_sentence + hour_sentence
            ),
        },
        "release_scope": "daily_structure_only",
    }
    # TJ-031.36 (E0446): the AI presentation organizes the facts above
    # for the interpret layer; the basis strings are the same scope
    # texts the rule matches below carry.
    _daily_day_basis = "复用已验证十神与咸池 Evidence；只描述当日结构，不输出吉凶。"
    _daily_branch_basis = "仅核当日地支与原局四柱的六合、六害、六冲结构；不作作用效力和吉凶推断。"
    _daily_limitations = [
        "目标日天干十神只表示与日主的结构关系，不等同于当天事业、财富、感情或健康结果。",
        "咸池当日命中只表示固定查表结构相同，不等同于今天一定有桃花或感情事件。",
        "仅纳入六合、六害、六冲静态配对与上述流日联动事实陈列；三合、刑、破、合化效力、流日喜用推演、当期运定位与择日体系未裁定。",
        "不提供投资、健康、法律、安全等现实决策建议。",
        "AI 只解读已算出的确定性结果，不参与本场景计算。",
    ]
    result["daily_presentation"] = build_daily_presentation(
        result, evidence, _daily_limitations,
        day_basis=_daily_day_basis, branch_basis=_daily_branch_basis)
    rule_match = {
        "rule_id": "bazi.scenario.daily_structure",
        "derived_from_rule_ids": ["bazi.phase2.ten_gods", "bazi.phase2.xianchi_lookup"],
        "variant": "ziping-structural-v1",
        "matched": True,
        "kind": "scenario_composition",
        "evidence_scope": _daily_day_basis,
        "facts": {
            "target_date": target_date,
            "day_ganzhi": day_ganzhi,
            "day_ten_god": day_ten_god,
            "day_group": day_group,
            "xianchi_activation": copy.deepcopy(activation),
        },
        "evidence_ids": base_evidence_ids,
    }
    trace = [
        {
            "step": "target_day_calendar",
            "provider": target_calendar["calendar_provider"],
            "inputs": {"target_date": target_date, "value": target_value},
            "facts": {"day_ganzhi": day_ganzhi},
        },
        {
            "step": "target_day_ten_god",
            "derived_from_rule_id": "bazi.phase2.ten_gods",
            "facts": {
                "day_master": day_master,
                "target_day_stem": day_stem,
                "ten_god": day_ten_god,
                "structure_group": day_group,
            },
            "evidence_ids": base_evidence_ids,
        },
        {
            "step": "target_day_xianchi_activation",
            "derived_from_rule_id": "bazi.phase2.xianchi_lookup",
            "basis_policy": "year_and_day_reported_separately",
            "facts": copy.deepcopy(activation),
            "evidence_ids": base_evidence_ids,
        },
    ]
    return {
        "scenario_id": "daily",
        "status": "production_limited",
        "public_release": False,
        "deterministic": True,
        "result": result,
        "rule_matches": [
            rule_match,
            {
                "rule_id": "bazi.scenario.daily_branch_relations",
                "derived_from_rule_ids": branch_structure["rule_ids"],
                "variant": "ziping-structural-v1",
                "matched": True,
                "kind": "scenario_composition",
                "evidence_scope": _daily_branch_basis,
                "facts": {
                    "target_date": target_date,
                    "target_day_branch": day_branch,
                    "hits": copy.deepcopy(branch_structure["hits"]),
                    "counts": copy.deepcopy(branch_structure["counts"]),
                },
                "evidence_ids": list(branch_structure["evidence_ids"]),
            },
            {
                "rule_id": "bazi.scenario.daily_liuri_linkage",
                "derived_from_rule_ids": [
                    "bazi.phase2.ten_gods",
                    *branch_structure["rule_ids"],
                ],
                "variant": "ziping-structural-v1",
                "matched": True,
                "kind": "scenario_composition",
                "evidence_scope": (
                    "只陈列流日与流年/大运/流月/时辰的结构对照事实；"
                    "喜用与大运事实取自同一请求的统一装配，"
                    "不作效力与吉凶推断。"),
                "facts": copy.deepcopy(liuri_facts),
                "evidence_ids": list(dict.fromkeys(
                    [*base_evidence_ids, *liuri_evidence_ids])),
            },
        ],
        "trace": [
            *trace,
            {
                "step": "reviewed_target_day_natal_branch_pairs",
                "derived_from_rule_ids": branch_structure["rule_ids"],
                "facts": {"date": target_date, "hits": copy.deepcopy(branch_structure["hits"])},
                "evidence_ids": list(branch_structure["evidence_ids"]),
            },
            {
                "step": "daily_liuri_linkage",
                "derived_from_rule_ids": [
                    "bazi.phase2.ten_gods",
                    *branch_structure["rule_ids"],
                ],
                "facts": copy.deepcopy(liuri_facts),
                "evidence_ids": list(dict.fromkeys(
                    [*base_evidence_ids, *liuri_evidence_ids])),
            },
        ],
        "evidence": evidence,
        "warnings": [
            "今日结构可重复计算，但当前不把十神或咸池命中转换成好运/坏运、宜忌或事件预测。",
        ],
        "limitations": _daily_limitations,
    }



def _annual_branch_structure(natal, flow_branch):
    """Review-backed flow-target/each-natal-branch relations, without luck scores.

    Evaluate exactly four flow-to-natal pairs, not the six natal-to-natal
    pairs. A hit must cite the executed, validated Phase2 relation rule.
    """
    rules = {
        "six_harmony": "bazi.phase2.branch_six_harmonies",
        "harm": "bazi.phase2.branch_six_harms",
        "clash": "bazi.phase2.branch_six_clashes",
    }
    by_rule = {row["rule_id"]: row for row in natal["rule_matches"]}
    citations = {}
    for kind, rule_id in rules.items():
        matched = by_rule.get(rule_id)
        if not matched or matched.get("matched") is not True or not matched.get("evidence_ids"):
            raise ValueError("Reviewed annual branch relation evidence is missing")
        if any(eid not in natal["evidence"] for eid in matched["evidence_ids"]):
            raise ValueError("Reviewed annual branch citation was not resolved")
        citations[kind] = list(matched["evidence_ids"])
    hits = []
    counts = {kind: 0 for kind in rules}
    for pillar in natal["result"]["pillars"]:
        natal_branch = pillar["branch"]["value"]
        for relation in reviewed_branch_pair_relations(flow_branch, natal_branch):
            kind = relation["kind"]
            row = {
                "relation_type": kind,
                "rule_id": rules[kind],
                "flow_branch": flow_branch,
                "natal_pillar": pillar["name"],
                "natal_branch": natal_branch,
                "branches": list(relation["branches"]),
                "evidence_ids": list(citations[kind]),
            }
            if kind == "six_harmony":
                row["traditional_result_element"] = relation["traditional_result_element"]
                row["transformation_effectiveness_assessed"] = False
            hits.append(row)
            counts[kind] += 1
    evidence_ids = list(dict.fromkeys(
        eid for ids in citations.values() for eid in ids))
    return {
        "flow_branch": flow_branch,
        "natal_branches_checked": [
            {"pillar": p["name"], "branch": p["branch"]["value"]}
            for p in natal["result"]["pillars"]
        ],
        "hits": hits,
        "counts": counts,
        "evaluated_pairs": 4,
        "rule_ids": list(rules.values()),
        "evidence_ids": evidence_ids,
        "interpretation_allowed": False,
        "policy": "Only reviewed 六冲/六合/六害 fixed pair structures. No 破/刑/三合, effects, luck, or events.",
    }



def _yearly(inputs):
    _require_with_optional(inputs, {"birth_value", "target_year"},
                           {"birth_zone", "observation_date"})
    birth_value = inputs["birth_value"]
    target_year = inputs["target_year"]
    if not isinstance(birth_value, str):
        raise ValueError("birth_value must be an ISO datetime string")
    if type(target_year) is not int or not 1900 <= target_year <= 2100:
        raise ValueError("target_year must be an integer from 1900 through 2100")
    # TJ-031.25 R11: explicit observation date (current-period
    # location). It is validated before any computation and never
    # defaulted to today. traditional_role is NOT accepted here: the
    # dayun contract binds the role to bazi-profile / romance /
    # career / life only -- yearly still rejects it (sealed
    # test_yearly_rejects_traditional_role / G10 contract-bound
    # scenarios), so the unified entry below is assembled role-less,
    # for chart/flow drift checks only.
    observation_date = inputs.get("observation_date")
    if observation_date is not None:
        parse_observation_instant(observation_date)

    natal_input = {"value": birth_value, "include_relations": True}
    if "birth_zone" in inputs:
        natal_input["zone"] = inputs["birth_zone"]
    # Lane 6 (U-01): this natal execution is identical to _career's, so
    # the unified entry's de-duplicated execute serves both pages from
    # one charting; the envelope is byte-identical either way.
    natal = execute("bazi", natal_input)
    # TJ-031.25 R9: the yearly page also assembles the unified entry
    # (same birth instant, same target year; role-less, since yearly
    # rejects traditional_role) so the chart and flow year can be
    # cross-checked against the entry. Drift against the entry fails
    # closed. No dayun direction is computed here: without a role the
    # entry carries no dayun and no combination.
    _assembly = _unified_assembly(
        birth_value, zone=inputs.get("birth_zone"),
        target_year=target_year,
        observation_date=observation_date)
    _trim = trim_for_life(_assembly) if _assembly is not None else None
    _assert_unified_chart(_trim, natal["result"]["pillars"],
                          natal["result"]["day_master"])
    # July 1 is deliberately inside the target solar-term year. The response
    # reports this convention instead of pretending a Gregorian Jan-1 boundary.
    reference = f"{target_year:04d}-07-01T12:00:00+08:00"
    target_calendar = calendar(reference)
    flow_ganzhi = target_calendar["year_ganzhi"]
    flow_stem, flow_branch = flow_ganzhi
    day_master = natal["result"]["day_master"]["stem"]
    _assert_unified_flow_year(_trim, flow_ganzhi)
    flow_ten_god = ten_god(day_master, flow_stem)
    # TJ-031.25 R10: flow-branch ten god -- the ten god of the flow
    # branch's main hidden stem (本气) relative to the day master.
    # It is a structural fact about the branch's main stem, not a
    # verdict about the branch itself.
    flow_branch_main_hidden_stem = hidden_stems(
        flow_branch, day_master)[0]["stem"]
    flow_branch_ten_god = ten_god(day_master,
                                  flow_branch_main_hidden_stem)

    base_rule = next(rule for rule in natal["rule_matches"] if rule["rule_id"] == "bazi.phase2.ten_gods")
    branch_structure = _annual_branch_structure(natal, flow_branch)
    evidence_ids = list(dict.fromkeys(
        [*base_rule["evidence_ids"], *branch_structure["evidence_ids"]]))
    evidence = {eid: copy.deepcopy(natal["evidence"][eid]) for eid in evidence_ids}

    result = {
        "natal": {
            "pillars": copy.deepcopy(natal["result"]["pillars"]),
            "day_master": copy.deepcopy(natal["result"]["day_master"]),
        },
        "target_year": {
            "year": target_year,
            "ganzhi": flow_ganzhi,
            "stem": flow_stem,
            "branch": flow_branch,
            "stem_ten_god": flow_ten_god,
            "flow_branch_ten_god": flow_branch_ten_god,
            "flow_branch_main_hidden_stem": flow_branch_main_hidden_stem,
            "calendar_provider": target_calendar["calendar_provider"],
            "year_boundary": "solar-term year; reference date fixed to July 1 for stable annual stem/branch selection",
        },
        "annual_branch_interactions": branch_structure,
        "release_scope": "annual_structure_only",
    }
    # TJ-031.25 R8/R11: the Li Chun boundary facts for the target
    # year (no role needed) and the current-period location when the
    # entry located one. No dayun presentation here: yearly rejects
    # traditional_role, so the role-gated dayun gate never runs for
    # this scenario.
    if _assembly is not None:
        if _assembly.get("flow_boundary") is not None:
            result["flow_boundary"] = public_flow_boundary(
                _assembly["flow_boundary"])
        if _assembly.get("current_period") is not None:
            result["current_period"] = copy.deepcopy(
                _assembly["current_period"])
    # TJ-031.36 (E0446): AI presentation for the interpret layer.
    # Yearly rejects traditional_role, so no dayun presentation is
    # computed here; the presentation states the current-period
    # position as undecided instead of borrowing another page's cache.
    _yearly_branch_basis = "仅复用已验证六合、六害、六冲规则的地支成对结构，不推断作用强弱和吉凶。"
    _yearly_limitations = [
        "只描述目标干支年相对日主的十神，以及流年地支与原局四柱地支的已审核六合、六害、六冲结构，不等同于年度运势。",
        "已核六合、六害、六冲仅列成对匹配；三合、刑、破、合化效力、冲害应事、旺衰、喜用神和大运均未在此裁定。",
        "不输出桃花、婚恋、事业、财富、健康或事件应期判断。",
        "AI 只解读已算出的确定性结果，不参与本场景计算。",
    ]
    result["yearly_presentation"] = build_yearly_presentation(
        result, evidence, _yearly_limitations,
        year_basis=base_rule["evidence_scope"],
        branch_basis=_yearly_branch_basis)
    rule_match = {
        "rule_id": "bazi.scenario.flow_stem_ten_god",
        "derived_from_rule_id": "bazi.phase2.ten_gods",
        "variant": "ziping-structural-v1",
        "matched": True,
        "kind": "scenario_composition",
        "evidence_scope": base_rule["evidence_scope"],
        "facts": {
            "day_master": day_master,
            "flow_year_stem": flow_stem,
            "flow_year_stem_ten_god": flow_ten_god,
        },
        "evidence_ids": evidence_ids,
    }
    trace = [
        {
            "step": "natal_bazi",
            "provider": "bazi/ziping-structural-v1",
            "facts": {"day_master": copy.deepcopy(natal["result"]["day_master"])},
        },
        {
            "step": "target_year_calendar",
            "provider": target_calendar["calendar_provider"],
            "inputs": {"target_year": target_year, "reference": reference},
            "facts": {"year_ganzhi": flow_ganzhi},
        },
        {
            "step": "flow_stem_ten_god",
            "derived_from_rule_id": "bazi.phase2.ten_gods",
            "facts": copy.deepcopy(rule_match["facts"]),
            "evidence_ids": evidence_ids,
        },
    ]
    return {
        "scenario_id": "yearly",
        "status": "production_limited",
        "public_release": False,
        "deterministic": True,
        "result": result,
        "rule_matches": [
            rule_match,
            {
                "rule_id": "bazi.scenario.annual_branch_relations",
                "derived_from_rule_ids": branch_structure["rule_ids"],
                "variant": "ziping-structural-v1",
                "matched": True,
                "kind": "scenario_composition",
                "evidence_scope": _yearly_branch_basis,
                "facts": {
                    "flow_branch": flow_branch,
                    "hits": copy.deepcopy(branch_structure["hits"]),
                    "counts": copy.deepcopy(branch_structure["counts"]),
                    "evaluated_pairs": 4,
                },
                "evidence_ids": list(branch_structure["evidence_ids"]),
            },
        ],
        "trace": [
            *trace,
            {
                "step": "reviewed_flow_year_natal_branch_pairs",
                "derived_from_rule_ids": branch_structure["rule_ids"],
                "facts": {
                    "flow_branch": flow_branch,
                    "hits": copy.deepcopy(branch_structure["hits"]),
                    "counts": copy.deepcopy(branch_structure["counts"]),
                },
                "evidence_ids": list(branch_structure["evidence_ids"]),
            },
        ],
        "evidence": evidence,
        "warnings": ["年度结构运行层已可用，但当前不对普通用户自动发布年度吉凶解释。"],
        "limitations": _yearly_limitations,
    }


def _spouse_star_year_pairing(natal, traditional_role, target_year,
                              flow_ganzhi, annual_structure):
    """Position-level pairing of spouse-star lens candidates with the flow year.

    TJ-022.2 adjudication (E0359) Q1: the only lawful pairing facts are
    stem identity, branch identity, and the reviewed six-harmony / harm /
    clash relations between a candidate position and the target-year
    ganzhi. No strength, favourability, efficacy, or relationship-outcome
    semantics are produced. Fail-closed per E/F conditions in the
    adjudication: a missing lens (F2) or unresolved lens evidence (F3)
    raises instead of degrading to an empty block, and any annual hit
    whose natal branch disagrees with the candidate pillar branch (F4)
    raises.
    """
    result_chart = natal["result"]
    lens = result_chart.get("traditional_spouse_star_lens")
    if lens is None:
        raise ValueError("Reviewed spouse star lens is missing")
    lens_rule = next(
        (rule for rule in natal["rule_matches"]
         if rule["rule_id"] == "bazi.phase2.spouse_star_lens"),
        None,
    )
    if (lens_rule is None or not lens_rule.get("evidence_ids") or
            any(eid not in natal["evidence"] for eid in lens_rule["evidence_ids"])):
        raise ValueError("Reviewed spouse star lens evidence is missing")
    lens_evidence_ids = list(lens_rule["evidence_ids"])

    flow_stem = flow_ganzhi[0]
    flow_branch = flow_ganzhi[1]
    pillar_branches = {
        pillar["name"]: pillar["branch"]["value"]
        for pillar in result_chart["pillars"]
    }
    hits_by_pillar = {}
    for hit in annual_structure["hits"]:
        hits_by_pillar.setdefault(hit["natal_pillar"], []).append(hit)

    positions = [("visible", row) for row in lens["visible_positions"]]
    positions += [("hidden", row) for row in lens["hidden_positions"]]
    pairings = []
    block_evidence_ids = list(lens_evidence_ids)
    hit_rule_ids = []
    for position_kind, row in positions:
        pillar = row["pillar"]
        branch = pillar_branches[pillar]
        base = {
            "position_kind": position_kind,
            "pillar": pillar,
            "branch": branch,
            "stem": row["stem"],
            "ten_god": row["ten_god"],
        }
        if flow_stem == row["stem"]:
            pairings.append({
                **base,
                "relation": "same_stem",
                "rule_id": None,
                "evidence_ids": list(lens_evidence_ids),
            })
        if flow_branch == branch:
            pairings.append({
                **base,
                "relation": "same_branch",
                "rule_id": None,
                "evidence_ids": list(lens_evidence_ids),
            })
        for hit in hits_by_pillar.get(pillar, []):
            if hit["natal_branch"] != branch:
                raise ValueError(
                    "Spouse star relation inconsistent with natal pillar branch")
            pairings.append({
                **base,
                "relation": hit["relation_type"],
                "rule_id": hit["rule_id"],
                "evidence_ids": list(hit["evidence_ids"]),
            })
            if hit["rule_id"] not in hit_rule_ids:
                hit_rule_ids.append(hit["rule_id"])
            for eid in hit["evidence_ids"]:
                if eid not in block_evidence_ids:
                    block_evidence_ids.append(eid)

    if not positions:
        pairing_state = "no_candidates"
    elif not pairings:
        pairing_state = "no_pair_hits"
    else:
        pairing_state = "paired"
    block = {
        "scope": "reviewed_spouse_star_positions_and_year_pairs",
        "traditional_role": traditional_role,
        "role_basis": "user_selected_traditional_lens",
        "candidate_ten_gods": copy.deepcopy(lens["candidate_ten_gods"]),
        "candidate_positions": {
            "visible": copy.deepcopy(lens["visible_positions"]),
            "hidden": copy.deepcopy(lens["hidden_positions"]),
        },
        "target_year": {
            "year": target_year,
            "ganzhi": flow_ganzhi,
            "stem": flow_stem,
            "branch": flow_branch,
        },
        "pairs_checked": len(positions),
        "pairings": pairings,
        "pairing_state": pairing_state,
        "evidence_ids": block_evidence_ids,
        "reviewed_rule_ids": ["bazi.phase2.spouse_star_lens", *hit_rule_ids],
        "interpretation_allowed": False,
        "limitations": "只观察配偶星候选位置与目标流年干支的同一性与已审六合、六害、六冲；无命中不代表配偶星缺失或婚恋缺失，不判断婚期、正缘、吉凶、合化或旺衰喜忌。",
    }
    return block, block_evidence_ids


def _fact_linkage_from_assembly(assembly):
    """B9-A fact layer: presence-only linkage facts (TJ-031.34, E0444).

    Reads this request's own unified assembly (Lane 6 entry) and
    reports, for each of strength / pattern / xiyong / dayun, only
    whether the fact was computed -- never a verdict, never a score,
    never an efficacy conclusion. An absent assembly (the entry
    could not be built in this checkout) is reported honestly as
    not computed for all four blocks, never backfilled. The romance
    presentation renders this block as a side-by-side section; the
    combination rules (B9-E1/E2/E3) stay unapproved and are never
    derived from it.
    """
    research = None
    dayun = None
    traditional_role = None
    if isinstance(assembly, dict):
        research = assembly.get("research")
        dayun = assembly.get("dayun")
        traditional_role = assembly.get("traditional_role")
    if not isinstance(research, dict):
        research = {}

    def _presence(block):
        return "computed" if research.get(block) is not None \
            else "not_computed"

    if dayun is not None:
        dayun_status = "assembled"
        dayun_note = ("大运 8 运序列已计算；本页只报在场与否，"
                      "首运区间见八字命理页。")
    elif traditional_role is not None:
        dayun_status = "not_assembled"
        dayun_note = "已选择传统口径，但大运装配未返回结果。"
    else:
        dayun_status = "not_assembled"
        dayun_note = "未选择传统口径，大运未计算。"
    return {
        "scope": "strength_pattern_xiyong_dayun_presence_only",
        "strength": {
            "status": _presence("strength"),
            "note": "旺衰事实只报在场与否；完整呈现见八字命理页。",
        },
        "pattern": {
            "status": _presence("pattern"),
            "note": "格局事实只报在场与否；完整呈现见八字命理页。",
        },
        "xiyong": {
            "status": _presence("xiyong"),
            "note": "喜用事实只报在场与否；完整呈现见八字命理页。",
        },
        "dayun": {
            "status": dayun_status,
            "note": dayun_note,
        },
        "note": ("以上四项只报在场与否，与本页桃花结构事实并列呈现；"
                 "不由其中任何一项推断桃花旺衰、婚姻结果或大运影响。"),
    }


def _romance(inputs):
    _require_with_optional(inputs, {"birth_value", "target_year"}, {"birth_zone", "traditional_role"})
    birth_value = inputs["birth_value"]
    target_year = inputs["target_year"]
    if not isinstance(birth_value, str):
        raise ValueError("birth_value must be an ISO datetime string")
    if type(target_year) is not int or not 1900 <= target_year <= 2100:
        raise ValueError("target_year must be an integer from 1900 through 2100")
    # TJ-022.2 (E0359) Q2 verdict (ii): one new optional per-request
    # traditional_role, validated and forwarded exactly like the
    # compatibility precedent; absent means absent (never backfilled),
    # and any present non-"male"/"female" value fails closed (F1).
    traditional_role = inputs.get("traditional_role")
    if traditional_role is not None and traditional_role not in ("male", "female"):
        raise ValueError("traditional role must be male or female")

    # Lane 6 (U-01): unified entry anchor (same birth + target year).
    # The entry is research-only augmentation; the romance structure
    # below is built exactly as before, and the entry never contributes
    # a public field.
    _assembly = _unified_assembly(
        birth_value, zone=inputs.get("birth_zone"),
        traditional_role=traditional_role, target_year=target_year)
    _trim = trim_for_romance(_assembly) if _assembly is not None else None
    natal_input = {"value": birth_value, "include_xianchi": True,
                   "include_relations": True}
    if "birth_zone" in inputs:
        natal_input["zone"] = inputs["birth_zone"]
    if traditional_role is not None:
        natal_input["traditional_role"] = traditional_role
    natal = execute("bazi", natal_input, allow_research=True)
    # Lane 6: this page's own charting must agree with the entry's
    # single charting of the same birth instant; any drift fails closed.
    _assert_unified_chart(
        _trim, natal["result"]["pillars"], natal["result"]["day_master"])
    xianchi = copy.deepcopy(natal["result"]["xianchi_lookup"])
    xianchi_rule = next(
        rule for rule in natal["rule_matches"] if rule["rule_id"] == "bazi.phase2.xianchi_lookup"
    )
    spouse_rule = next(
        rule for rule in natal["rule_matches"]
        if rule["rule_id"] == "bazi.phase2.spouse_palace_day_branch"
    )
    if (not spouse_rule.get("evidence_ids") or
            any(eid not in natal["evidence"] for eid in spouse_rule["evidence_ids"])):
        raise ValueError("Reviewed spouse palace source evidence is missing")
    if (not xianchi_rule.get("evidence_ids") or
            any(eid not in natal["evidence"] for eid in xianchi_rule["evidence_ids"])):
        raise ValueError("Reviewed Xianchi source evidence is missing")
    evidence_ids = list(xianchi_rule["evidence_ids"])
    evidence = {eid: copy.deepcopy(natal["evidence"][eid]) for eid in evidence_ids}

    reference = f"{target_year:04d}-07-01T12:00:00+08:00"
    target_calendar = calendar(reference)
    flow_ganzhi = target_calendar["year_ganzhi"]
    flow_stem, flow_branch = flow_ganzhi
    # Lane 6: this page's flow-year ganzhi must agree with the entry's.
    _assert_unified_flow_year(_trim, flow_ganzhi)
    annual_structure = _annual_branch_structure(natal, flow_branch)
    # TJ-031.25 R10: the full 4-pair annual branch structure (all
    # four natal pillars against the flow branch), as its own block
    # beside the day-only spouse-palace block (which stays 1 pair,
    # unchanged). No efficacy is attached to either block. The
    # relations list carries exactly one row per natal pillar: a hit
    # row keeps its reviewed shape, and a pillar with no reviewed
    # relation gets an explicit no-hit row (relation_type "none")
    # instead of being silently dropped, so the block and the
    # presentation agree on the four checked pairs. A natal branch
    # meets the flow branch in at most one reviewed relation
    # (six_harmony / six_harm / six_clash are disjoint), so each
    # pillar contributes exactly one row.
    _hits_by_pillar = {}
    for _hit in annual_structure["hits"]:
        _hits_by_pillar.setdefault(_hit["natal_pillar"], []).append(_hit)
    _annual_relations = []
    for _pillar in natal["result"]["pillars"]:
        _pillar_hits = _hits_by_pillar.get(_pillar["name"])
        if _pillar_hits:
            _annual_relations.extend(
                copy.deepcopy(_hit) for _hit in _pillar_hits)
        else:
            _annual_relations.append({
                "relation_type": "none",
                "natal_pillar": _pillar["name"],
                "natal_branch": _pillar["branch"]["value"],
                "flow_branch": flow_branch,
            })
    annual_branch_relations = {
        "scope": "reviewed_annual_branch_pairs_all_pillars",
        "flow_branch": flow_branch,
        "natal_branches_checked": len(natal["result"]["pillars"]),
        "pairs_checked": 4,
        "relations": _annual_relations,
        "counts": copy.deepcopy(annual_structure["counts"]),
        "evidence_ids": list(annual_structure["evidence_ids"]),
        "reviewed_rule_ids": list(annual_structure["rule_ids"]),
        "interpretation_allowed": False,
        "limitations": ("只观察流年地支与原局四柱地支的六合、六害、六冲；"
                        "无关系命中不代表婚恋缺失，不判断合化、婚期或吉凶。"),
    }
    for eid in annual_structure["evidence_ids"]:
        evidence[eid] = copy.deepcopy(natal["evidence"][eid])
    natal_day_branch = next(
        pillar["branch"]["value"] for pillar in natal["result"]["pillars"]
        if pillar["name"] == "day"
    )
    paired_relations = [
        copy.deepcopy(hit) for hit in annual_structure["hits"]
        if hit["natal_pillar"] == "day"
    ]
    if any(hit["natal_branch"] != natal_day_branch for hit in paired_relations):
        raise ValueError("Spouse palace relation inconsistent with natal day branch")
    spouse_evidence_ids = list(dict.fromkeys([
        *spouse_rule["evidence_ids"],
        *[eid for hit in paired_relations for eid in hit["evidence_ids"]],
    ]))
    for eid in spouse_evidence_ids:
        evidence[eid] = copy.deepcopy(natal["evidence"][eid])
    spouse_palace = {
        "scope": "reviewed_spouse_palace_day_branch_and_year_pairs",
        "natal_day_branch": natal_day_branch,
        "target_year_branch": flow_branch,
        "pairs_checked": 1,
        "relations": paired_relations,
        "evidence_ids": spouse_evidence_ids,
        "reviewed_rule_ids": [
            "bazi.phase2.spouse_palace_day_branch",
            *annual_structure["rule_ids"],
        ],
        "interpretation_allowed": False,
        "limitations": "只观察日支位置与流年地支的六合、六害、六冲；无关系命中不代表婚恋缺失，不判断合化、婚期或吉凶。",
    }
    # E0: with no explicit role the pairing block, its rule match and its
    # trace step are entirely absent and the envelope is unchanged.
    pairing = None
    pairing_evidence_ids = []
    if traditional_role is not None:
        pairing, pairing_evidence_ids = _spouse_star_year_pairing(
            natal, traditional_role, target_year, flow_ganzhi, annual_structure)
        for eid in pairing_evidence_ids:
            evidence[eid] = copy.deepcopy(natal["evidence"][eid])
    activation = {
        "year_branch_basis": {
            "target_branch": xianchi["targets"]["year_branch"],
            "target_year_branch": flow_branch,
            "matched": flow_branch == xianchi["targets"]["year_branch"],
        },
        "day_branch_basis": {
            "target_branch": xianchi["targets"]["day_branch"],
            "target_year_branch": flow_branch,
            "matched": flow_branch == xianchi["targets"]["day_branch"],
        },
    }
    result = {
        "natal": {
            "pillars": copy.deepcopy(natal["result"]["pillars"]),
            "day_master": copy.deepcopy(natal["result"]["day_master"]),
        },
        "xianchi": {
            "basis_policy": "year_and_day_reported_separately",
            "targets": copy.deepcopy(xianchi["targets"]),
            "natal_matches": copy.deepcopy(xianchi["matches"]),
            "source_warning": xianchi["warning"],
        },
        "target_year": {
            "year": target_year,
            "ganzhi": flow_ganzhi,
            "stem": flow_stem,
            "branch": flow_branch,
            # TJ-031.25 R10: flow-stem ten god (same fact the yearly
            # page carries as stem_ten_god).
            "stem_ten_god": ten_god(
                natal["result"]["day_master"]["stem"], flow_stem),
            "flow_stem_ten_god": ten_god(
                natal["result"]["day_master"]["stem"], flow_stem),
            "calendar_provider": target_calendar["calendar_provider"],
            "year_boundary": "solar-term year; reference date fixed to July 1 for stable annual branch selection",
        },
        "target_year_activation": activation,
        "spouse_palace_year_relations": spouse_palace,
        # TJ-031.25 R10: natal structural relations (five combinations,
        # six harmonies/harms/clashes, triple harmonies, spouse palace
        # position) -- the whole chart, not only the day branch.
        "natal_relations": copy.deepcopy(
            natal["result"]["reviewed_relations"]),
        # TJ-031.25 R10: the full 4-pair annual branch relations.
        "annual_branch_relations": annual_branch_relations,
        "release_scope": "xianchi_structure_only",
    }
    # TJ-031.25 R7: the projected combination summary from the
    # unified entry (same birth + target year + role). The romance
    # presentation does not render it (its NO_INFERENCE_STATEMENT
    # pins combination inference as not wired into the presentation
    # object); it is a result-level field for the presentation
    # module's later use.
    if _assembly is not None and _assembly.get("combination") is not None:
        result["combination_summary"] = public_combination_summary(
            _assembly["combination"])
    if pairing is not None:
        result["spouse_star_year_pairing"] = pairing
    # TJ-031.34 (E0444) B9-A: presence-only fact linkage from this
    # request's own unified assembly. The block reports only whether
    # each of strength / pattern / xiyong / dayun was computed; it
    # never carries a verdict or an efficacy conclusion.
    result["fact_linkage"] = _fact_linkage_from_assembly(_assembly)
    rule_match = {
        "rule_id": "bazi.scenario.xianchi_structure",
        "derived_from_rule_id": "bazi.phase2.xianchi_lookup",
        "variant": "ziping-structural-v1",
        "matched": True,
        "kind": "scenario_composition",
        "evidence_scope": xianchi_rule["evidence_scope"],
        "facts": {
            "targets": copy.deepcopy(xianchi["targets"]),
            "natal_matches": copy.deepcopy(xianchi["matches"]),
            "target_year_branch": flow_branch,
            "target_year_activation": copy.deepcopy(activation),
        },
        "evidence_ids": evidence_ids,
    }
    trace = [
        {
            "step": "natal_xianchi_lookup",
            "derived_from_rule_id": "bazi.phase2.xianchi_lookup",
            "facts": {
                "targets": copy.deepcopy(xianchi["targets"]),
                "natal_matches": copy.deepcopy(xianchi["matches"]),
            },
            "evidence_ids": evidence_ids,
        },
        {
            "step": "target_year_calendar",
            "provider": target_calendar["calendar_provider"],
            "inputs": {"target_year": target_year, "reference": reference},
            "facts": {"year_ganzhi": flow_ganzhi, "year_branch": flow_branch},
        },
        {
            "step": "xianchi_target_year_activation",
            "basis_policy": "year_and_day_reported_separately",
            "facts": copy.deepcopy(activation),
            "evidence_ids": evidence_ids,
        },
    ]
    envelope = {
        "scenario_id": "romance",
        "status": "production_limited",
        "public_release": False,
        "deterministic": True,
        "result": result,
        "rule_matches": [
            rule_match,
            {
                "rule_id": "bazi.scenario.spouse_palace_year_structure",
                "derived_from_rule_ids": spouse_palace["reviewed_rule_ids"],
                "variant": "ziping-structural-v1",
                "matched": True,
                "kind": "scenario_composition",
                "evidence_scope": "已审夫妻宫日支位置与流年地支六合、六冲、六害；无婚恋断语。",
                "facts": {
                    "natal_day_branch": natal_day_branch,
                    "target_year_branch": flow_branch,
                    "relations": copy.deepcopy(paired_relations),
                    "pairs_checked": 1,
                },
                "evidence_ids": spouse_evidence_ids,
            },
            # TJ-031.25 R10: the full 4-pair annual branch relations.
            {
                "rule_id": "bazi.scenario.annual_branch_relations",
                "derived_from_rule_ids": annual_branch_relations[
                    "reviewed_rule_ids"],
                "variant": "ziping-structural-v1",
                "matched": True,
                "kind": "scenario_composition",
                "evidence_scope": "仅复用已验证六合、六害、六冲规则的地支成对结构，不推断作用强弱和吉凶。",
                "facts": {
                    "flow_branch": flow_branch,
                    "hits": copy.deepcopy(
                        annual_branch_relations["relations"]),
                    "counts": copy.deepcopy(
                        annual_branch_relations["counts"]),
                    "evaluated_pairs": 4,
                },
                "evidence_ids": list(
                    annual_branch_relations["evidence_ids"]),
            },
            *([{
                "rule_id": "bazi.scenario.spouse_star_year_pairing",
                "derived_from_rule_ids": pairing["reviewed_rule_ids"],
                "variant": "ziping-structural-v1",
                "matched": True,
                "kind": "scenario_composition",
                "evidence_scope": "已审配偶星候选位置与流年干支同一性及六合、六冲、六害；无婚恋断语。",
                "facts": {
                    "traditional_role": traditional_role,
                    "pairs_checked": pairing["pairs_checked"],
                    "pairings": copy.deepcopy(pairing["pairings"]),
                },
                "evidence_ids": pairing_evidence_ids,
            }] if pairing is not None else []),
        ],
        "trace": [
            *trace,
            {
                "step": "reviewed_spouse_palace_target_year_branch_relations",
                "derived_from_rule_ids": spouse_palace["reviewed_rule_ids"],
                "facts": {
                    "natal_day_branch": natal_day_branch,
                    "target_year_branch": flow_branch,
                    "relations": copy.deepcopy(paired_relations),
                },
                "evidence_ids": spouse_evidence_ids,
            },
            # TJ-031.25 R10: the full 4-pair annual branch relations.
            {
                "step": "reviewed_flow_year_natal_branch_pairs",
                "derived_from_rule_ids": annual_branch_relations[
                    "reviewed_rule_ids"],
                "facts": {
                    "flow_branch": flow_branch,
                    "hits": copy.deepcopy(
                        annual_branch_relations["relations"]),
                    "counts": copy.deepcopy(
                        annual_branch_relations["counts"]),
                },
                "evidence_ids": list(
                    annual_branch_relations["evidence_ids"]),
            },
            *([{
                "step": "reviewed_spouse_star_target_year_pairing",
                "derived_from_rule_ids": pairing["reviewed_rule_ids"],
                "facts": {
                    "traditional_role": traditional_role,
                    "target_year_branch": flow_branch,
                    "pairings": copy.deepcopy(pairing["pairings"]),
                },
                "evidence_ids": pairing_evidence_ids,
            }] if pairing is not None else []),
        ],
        "evidence": evidence,
        "warnings": [
            "桃花结构运行层已可用，包含咸池和已核夫妻宫日支与目标流年地支的成对结构；不发布婚恋吉凶解释。",
        ],
        "limitations": [
            "年支与日支两个起查基准分别展示，不裁定其中任何一个为唯一标准。",
            "目标年份是否落在咸池目标支，只表示固定查表结构命中，不等同于桃花旺、恋爱发生或婚姻结果。",
            "《三命通会》相关纳音附加条件尚未纳入自动规则。",
            ("夫妻宫仅以日支位置配对已审六合、六冲、六害；配偶星仅以候选位置与流年干支作同一性及已审六合、六冲、六害配对；三合、刑、破、合化效力、旺衰喜忌、大运和紫微等未组合裁定。"
             if pairing is not None else
             "夫妻宫仅以日支位置配对已审六合、六冲、六害；三合、刑、破、合化效力、配偶星、旺衰喜忌、大运和紫微等未组合裁定。"),
            "AI 不参与本场景计算。",
        ],
    }
    # TJ-031.19 (E0427): attach the plain-language romance
    # presentation, built from this request's own envelope. The
    # builder fails the request on any drift or banned wording
    # (fail-closed); the page never returns a partial presentation.
    envelope["result"]["romance_presentation"] = \
        build_romance_presentation(envelope)
    return envelope


_TEN_GOD_GROUPS = {
    "wealth": {"label": "财星", "ten_gods": ("正财", "偏财")},
    "authority": {"label": "官杀", "ten_gods": ("正官", "七杀")},
    "output": {"label": "食伤", "ten_gods": ("食神", "伤官")},
    "resource": {"label": "印星", "ten_gods": ("正印", "偏印")},
    "peers": {"label": "比劫", "ten_gods": ("比肩", "劫财")},
}


def _ten_god_group(ten_god_name):
    for group_id, meta in _TEN_GOD_GROUPS.items():
        if ten_god_name in meta["ten_gods"]:
            return group_id
    return None



def _period_context(birth_value, birth_zone=None):
    if not isinstance(birth_value, str):
        raise ValueError("birth_value must be an ISO datetime string")
    natal_input = {"value": birth_value, "include_xianchi": True, "include_relations": True}
    if birth_zone is not None:
        natal_input["zone"] = birth_zone
    natal = execute("bazi", natal_input)
    # TJ-031.25: weekly/monthly reuse the unified entry's single
    # charting instead of computing in isolation; any drift fails
    # closed. No new public keys here -- only the shared charting
    # anchor.
    _assembly = _unified_assembly(birth_value, zone=birth_zone)
    _trim = trim_for_bazi_profile(_assembly) \
        if _assembly is not None else None
    _assert_unified_chart(_trim, natal["result"]["pillars"],
                          natal["result"]["day_master"])
    source_rules = [
        next(rule for rule in natal["rule_matches"] if rule["rule_id"] == "bazi.phase2.ten_gods"),
        next(rule for rule in natal["rule_matches"] if rule["rule_id"] == "bazi.phase2.xianchi_lookup"),
        *(next(rule for rule in natal["rule_matches"] if rule["rule_id"] == rid)
          for rid in ("bazi.phase2.branch_six_harmonies",
                      "bazi.phase2.branch_six_harms",
                      "bazi.phase2.branch_six_clashes")),
    ]
    evidence_ids = []
    for rule in source_rules:
        for eid in rule["evidence_ids"]:
            if eid not in evidence_ids:
                evidence_ids.append(eid)
    base_evidence_ids = list(dict.fromkeys(eid for rule in source_rules[:2] for eid in rule["evidence_ids"]))
    evidence = {eid: copy.deepcopy(natal["evidence"][eid]) for eid in evidence_ids}
    # TJ-031.40: the assembly rides along so the monthly scene can
    # read the xiyong systems from the same single charting (daily
    # precedent); weekly ignores it and its output is unchanged.
    return natal, base_evidence_ids, evidence, _assembly


def _period_day_fact(natal, target_date):
    result_chart = natal["result"]
    day_master = result_chart["day_master"]["stem"]
    xianchi = result_chart["xianchi_lookup"]
    target_value = f"{target_date}T12:00:00+08:00"
    target_calendar = calendar(target_value)
    day_ganzhi = target_calendar["day_ganzhi"]
    day_stem, day_branch = day_ganzhi
    day_ten_god = ten_god(day_master, day_stem)
    day_group = _ten_god_group(day_ten_god)
    activation = {
        "year_branch_basis": {
            "target_branch": xianchi["targets"]["year_branch"],
            "matched": day_branch == xianchi["targets"]["year_branch"],
        },
        "day_branch_basis": {
            "target_branch": xianchi["targets"]["day_branch"],
            "matched": day_branch == xianchi["targets"]["day_branch"],
        },
    }
    hit_count = sum(int(bool(item["matched"])) for item in activation.values())
    branch_structure = _annual_branch_structure(natal, day_branch)
    return {
        "date": target_date,
        "ganzhi": day_ganzhi,
        "stem": day_stem,
        "branch": day_branch,
        "stem_ten_god": day_ten_god,
        "structure_group": day_group,
        "structure_group_label": _TEN_GOD_GROUPS[day_group]["label"] if day_group else None,
        "xianchi_activation": activation,
        "xianchi_hit_count": hit_count,
        "branch_interactions": branch_structure,
        "calendar_provider": target_calendar["calendar_provider"],
    }


def _period_summary(days):
    group_counts = {key: 0 for key in _TEN_GOD_GROUPS}
    xianchi_dates = []
    branch_dates = []
    branch_counts = {"six_harmony": 0, "harm": 0, "clash": 0}
    for item in days:
        group = item["structure_group"]
        if group:
            group_counts[group] += 1
        for kind, count in item["branch_interactions"]["counts"].items():
            branch_counts[kind] += count
        if item["branch_interactions"]["hits"]:
            branch_dates.append({
                "date": item["date"],
                "ganzhi": item["ganzhi"],
                "relations": copy.deepcopy(item["branch_interactions"]["hits"]),
            })
        if item["xianchi_hit_count"]:
            xianchi_dates.append({
                "date": item["date"],
                "ganzhi": item["ganzhi"],
                "hit_count": item["xianchi_hit_count"],
            })
    return {
        "structure_group_counts": group_counts,
        "xianchi_hit_dates": xianchi_dates,
        "branch_relation_counts": branch_counts,
        "branch_relation_dates": branch_dates,
    }


def _weekly(inputs):
    _require_with_optional(inputs, {"birth_value", "anchor_date"}, {"birth_zone"})
    birth_value = inputs["birth_value"]
    anchor_date = inputs["anchor_date"]
    if not isinstance(anchor_date, str):
        raise ValueError("anchor_date must be YYYY-MM-DD")
    try:
        anchor = date.fromisoformat(anchor_date)
    except ValueError as error:
        raise ValueError("anchor_date must be YYYY-MM-DD") from error
    if not 1900 <= anchor.year <= 2100:
        raise ValueError("anchor_date year must be from 1900 through 2100")

    natal, evidence_ids, evidence, _assembly = _period_context(birth_value, inputs.get("birth_zone"))
    week_start = anchor - timedelta(days=anchor.weekday())
    dates = [week_start + timedelta(days=offset) for offset in range(7)]
    days = [_period_day_fact(natal, item.isoformat()) for item in dates]
    summary = _period_summary(days)

    # TJ-031.36 (E0446): the AI presentation organizes the facts above
    # for the interpret layer; the basis strings are the same scope
    # texts the rule matches below carry.
    _weekly_day_basis = "复用已验证十神与咸池 Evidence；按自然周聚合每日结构，不输出周运吉凶。"
    _weekly_branch_basis = "按自然周汇总每日地支与原局四柱的已审核六合、六害、六冲结构；不得推断吉凶。"
    _weekly_limitations = [
        "一周内十神结构出现次数只是日期分布，不代表某类力量更旺、更吉或更凶。",
        "咸池命中日只表示固定查表结构相同，不等于当天发生感情事件。",
        "流日地支仅纳入六合、六害、六冲成对结构；旺衰、喜用神、大运、流月、三合、刑、破、合化效力和时辰变化未裁定。",
        "不提供投资、健康、法律、安全等现实决策建议。",
        "AI 只解读已算出的确定性结果，不参与本场景计算。",
    ]
    _weekly_result = {
        "natal": {
            "day_master": copy.deepcopy(natal["result"]["day_master"]),
        },
        "week": {
            "anchor_date": anchor_date,
            "start_date": dates[0].isoformat(),
            "end_date": dates[-1].isoformat(),
            "days": days,
        },
        "summary": summary,
        "release_scope": "weekly_structure_only",
    }
    _weekly_result["weekly_presentation"] = build_weekly_presentation(
        _weekly_result, evidence, _weekly_limitations,
        day_basis=_weekly_day_basis, branch_basis=_weekly_branch_basis)

    rule_match = {
        "rule_id": "bazi.scenario.weekly_structure",
        "derived_from_rule_ids": ["bazi.phase2.ten_gods", "bazi.phase2.xianchi_lookup"],
        "variant": "ziping-structural-v1",
        "matched": True,
        "kind": "scenario_composition",
        "evidence_scope": _weekly_day_basis,
        "facts": {
            "week_start": dates[0].isoformat(),
            "week_end": dates[-1].isoformat(),
            "structure_group_counts": copy.deepcopy(summary["structure_group_counts"]),
            "xianchi_hit_dates": copy.deepcopy(summary["xianchi_hit_dates"]),
        },
        "evidence_ids": evidence_ids,
    }
    trace = [
        {
            "step": "weekly_day_structure",
            "date": item["date"],
            "facts": {
                "ganzhi": item["ganzhi"],
                "ten_god": item["stem_ten_god"],
                "structure_group": item["structure_group"],
                "xianchi_hit_count": item["xianchi_hit_count"],
            },
            "evidence_ids": evidence_ids,
        }
        for item in days
    ] + [
        {
            "step": "weekly_reviewed_target_branch_pairs",
            "date": item["date"],
            "facts": {
                "ganzhi": item["ganzhi"],
                "hits": copy.deepcopy(item["branch_interactions"]["hits"]),
                "counts": copy.deepcopy(item["branch_interactions"]["counts"]),
            },
            "evidence_ids": list(item["branch_interactions"]["evidence_ids"]),
        }
        for item in days
    ]
    return {
        "scenario_id": "weekly",
        "status": "production_limited",
        "public_release": False,
        "deterministic": True,
        "result": _weekly_result,
        "rule_matches": [
            rule_match,
            {
                "rule_id": "bazi.scenario.weekly_branch_relations",
                "derived_from_rule_ids": [
                    "bazi.phase2.branch_six_harmonies",
                    "bazi.phase2.branch_six_harms",
                    "bazi.phase2.branch_six_clashes",
                ],
                "variant": "ziping-structural-v1",
                "matched": True,
                "kind": "scenario_composition",
                "evidence_scope": _weekly_branch_basis,
                "facts": {
                    "branch_relation_counts": copy.deepcopy(summary["branch_relation_counts"]),
                    "branch_relation_dates": copy.deepcopy(summary["branch_relation_dates"]),
                },
                "evidence_ids": list(dict.fromkeys(
                    eid for day in days for eid in day["branch_interactions"]["evidence_ids"])),
            },
        ],
        "trace": trace,
        "evidence": evidence,
        "warnings": [
            "本周结构只是七个日级结构的确定性聚合，不等同于周运吉凶、宜忌或事件预测。",
        ],
        "limitations": _weekly_limitations,
    }


def _monthly_observation_instant(target_month, first_day, total_days,
                                 observation_date):
    """Optional observation instant inside the target Gregorian month.

    Same discipline as the daily scene: a date-only value pins the
    date (noon reference sampling), a datetime must carry a timezone.
    An observation outside the target month conflicts with the
    requested month and fails closed instead of marking a flow month
    the user did not ask about. No observation is ever invented.
    """
    if observation_date is None:
        return None
    if not isinstance(observation_date, str) or not observation_date:
        raise ValueError("observation_date must be a YYYY-MM-DD date or an "
                         "ISO datetime string with a timezone")
    month_end = first_day + timedelta(days=total_days)
    if len(observation_date) == 10:
        try:
            given = date.fromisoformat(observation_date)
        except ValueError as error:
            raise ValueError(
                "observation_date must be YYYY-MM-DD or ISO datetime"
            ) from error
        if not first_day <= given < month_end:
            raise ValueError(
                "observation_date must fall in the target_month")
        return datetime(given.year, given.month, given.day, 12, 0, 0,
                        tzinfo=ZoneInfo("Asia/Shanghai"))
    try:
        instant = datetime.fromisoformat(observation_date)
    except ValueError as error:
        raise ValueError(
            "observation_date must be YYYY-MM-DD or ISO datetime"
        ) from error
    if instant.tzinfo is None:
        raise ValueError("observation_date must carry a timezone offset")
    shanghai = instant.astimezone(ZoneInfo("Asia/Shanghai"))
    if not first_day <= shanghai.date() < month_end:
        raise ValueError("observation_date must fall in the target_month")
    return instant


def _monthly_flow_month_linkage(natal, assembly, target_month, first_day,
                                total_days, observation):
    """Real flow-month facts overlapping the target Gregorian month.

    TJ-031.40 (E0440): the B1 solar-term month fact layer wired into
    the monthly scene. The Gregorian month and the solar-term month
    are two conventions (B1 Q4): the calendar aggregation stays
    Gregorian, and this block lists every flow month overlapping it
    with its interval, ganzhi, month-stem ten god, natal linkage,
    xianchi month hits, flow-year pair facts and xiyong presence
    (presence only, R8 boundary as daily). No strength derivation, no
    useful-god derivation, no luck wording; dayun stays unlisted
    without an explicit traditional role (never inferred, daily
    precedent). An out-of-range window degrades this block to
    unresolved with a named reason; the Gregorian aggregation is
    still returned and no month facts are fabricated.
    """
    result_chart = natal["result"]
    day_master = result_chart["day_master"]["stem"]
    pillars = result_chart["pillars"]
    xianchi_targets = result_chart["xianchi_lookup"]["targets"]
    citations = branch_citations_from_natal(natal)
    window_start = datetime(first_day.year, first_day.month, first_day.day,
                            tzinfo=ZoneInfo("Asia/Shanghai"))
    window_end = window_start + timedelta(days=total_days)
    dayun_linkage = {
        "status": "traditional_role_not_given",
        "note": "未给传统口径（male/female），大运对照未列；口径永不推断。",
    }
    observation_instant = (observation.isoformat()
                           if observation is not None else None)
    try:
        intervals = flow_months_overlapping(window_start, window_end)
    except ValueError as error:
        linkage = {
            "status": "unresolved",
            "target_month": target_month,
            "basis": "gregorian_month_overlap",
            "observation_instant": observation_instant,
            "months": [],
            "dayun_linkage": dayun_linkage,
            "reason": str(error)[:200],
            "note": "流月区间未能确定，本维未列；不以公历月冒充节气月。",
            "summary": {
                "headline": "%s · 流月未列" % target_month,
                "text": ("目标公历月重叠的节气月区间未能确定，"
                         "流月事实本维未列；不以公历月冒充节气月。"),
            },
        }
        facts = {"target_month": target_month,
                 "flow_month_status": "unresolved",
                 "flow_month_ganzhis": [],
                 "observation_instant": observation_instant}
        return linkage, facts, []
    systems = None
    if assembly is not None:
        research_xiyong = assembly["research"]["xiyong"]
        if isinstance(research_xiyong, dict):
            systems = research_xiyong.get("systems")
    relation_labels = {"six_harmony": "六合", "harm": "六害",
                       "clash": "六冲"}
    pillar_labels = {"year": "年柱", "month": "月柱",
                     "day": "日柱", "hour": "时柱"}

    def _stem_pair_text(pair):
        if pair["same_stem"]:
            return "同干"
        if pair["five_combination"]["matched"]:
            # Five-combination structure fact + traditional
            # attribution only: never phrase it as an established
            # hehua (daily precedent, TJ-031.28 HOLD fix).
            return "五合（传统配属%s，仅结构事实，未裁定合化成立）" % (
                pair["five_combination"]["traditional_result_element"])
        return "无五合、无同干"

    def _stem_pair_block(first_key, first_stem, second_key, second_stem):
        combo = stem_five_combination(first_stem, second_stem)
        return {
            first_key: first_stem,
            second_key: second_stem,
            "five_combination": {
                "matched": combo["matched"],
                "stems": list(combo["stems"]),
                "traditional_result_element":
                    combo["traditional_result_element"],
                "transformation_effectiveness_assessed": False,
                "rule_id": None,
            },
            "same_stem": first_stem == second_stem,
        }

    months = []
    evidence_ids = []
    sentences = []
    for interval in intervals:
        month_stem = interval["stem"]
        month_branch = interval["branch"]
        month_ganzhi = interval["ganzhi"]
        start = datetime.fromisoformat(interval["start_inclusive"])
        end = datetime.fromisoformat(interval["end_exclusive"])
        month_ten_god = ten_god(day_master, month_stem)
        stem_rows = []
        for pillar in pillars:
            natal_stem = pillar["stem"]["value"]
            row = {"natal_pillar": pillar["name"]}
            row.update(_stem_pair_block(
                "month_stem", month_stem, "natal_stem", natal_stem))
            stem_rows.append(row)
        branch_structure = _annual_branch_structure(natal, month_branch)
        evidence_ids.extend(branch_structure["evidence_ids"])
        flow_year_ganzhi = interval["flow_year_ganzhi"]
        flow_year_stem, flow_year_branch = flow_year_ganzhi
        flow_year_stem_pair = _stem_pair_block(
            "month_stem", month_stem,
            "flow_year_stem", flow_year_stem)
        flow_year_branch_hits = []
        for relation in reviewed_branch_pair_relations(
                month_branch, flow_year_branch):
            kind = relation["kind"]
            hit = {
                "relation_type": kind,
                "rule_id": {
                    "six_harmony": "bazi.phase2.branch_six_harmonies",
                    "harm": "bazi.phase2.branch_six_harms",
                    "clash": "bazi.phase2.branch_six_clashes",
                }[kind],
                "month_branch": month_branch,
                "flow_year_branch": flow_year_branch,
                "branches": list(relation["branches"]),
                "evidence_ids": list(citations[kind]),
            }
            if kind == "six_harmony":
                hit["traditional_result_element"] = \
                    relation["traditional_result_element"]
                hit["transformation_effectiveness_assessed"] = False
            flow_year_branch_hits.append(hit)
            evidence_ids.extend(citations[kind])
        if systems is not None:
            xiyong_presence = public_monthly_xiyong_presence(
                evaluate_monthly_xiyong(systems, month_ganzhi,
                                        day_master=day_master))
        else:
            xiyong_presence = {
                "status": "xiyong_systems_unavailable",
                "unified_verdict": None,
                "note": "原局喜用四体系未装配，本月对照暂不可列；不推演流月喜用。",
            }
        contains_observation = (
            None if observation is None
            else start <= observation < end)
        months.append({
            "flow_month": {
                "ganzhi": month_ganzhi,
                "stem": month_stem,
                "branch": month_branch,
                "start_inclusive": interval["start_inclusive"],
                "end_exclusive": interval["end_exclusive"],
                "start_term": interval["start_term"],
                "end_term": interval["end_term"],
                "flow_year": interval["flow_year"],
                "flow_year_ganzhi": flow_year_ganzhi,
                "derivation": "solar_term_month_interval",
                "derivation_note": (
                    "流月按节气月区间确定（[节 instant，下一节 instant），"
                    "北京时间）；公历月与节气月是两种口径，"
                    "不以公历月冒充节气月。"),
            },
            "overlap_start_inclusive":
                max(start, window_start).isoformat(),
            "overlap_end_exclusive":
                min(end, window_end).isoformat(),
            "contains_observation": contains_observation,
            "month_stem_ten_god": month_ten_god,
            "natal_stem_rows": stem_rows,
            "month_branch_structure": branch_structure,
            "xianchi_month": {
                "year_target_branch": xianchi_targets["year_branch"],
                "year_target_hit":
                    month_branch == xianchi_targets["year_branch"],
                "day_target_branch": xianchi_targets["day_branch"],
                "day_target_hit":
                    month_branch == xianchi_targets["day_branch"],
            },
            "flow_year_pair": {
                "stem_pair": flow_year_stem_pair,
                "branch_pair_hits": flow_year_branch_hits,
                "ten_god_parallel": {
                    "month_stem_ten_god": month_ten_god,
                    "flow_year_stem_ten_god":
                        ten_god(day_master, flow_year_stem),
                    "note": "两者并列陈列，不建立推导关系。",
                },
            },
            "xiyong_presence": xiyong_presence,
        })
        stem_bits = []
        for row in stem_rows:
            text = _stem_pair_text(row)
            if text != "无五合、无同干":
                stem_bits.append("月干%s与%s干%s%s" % (
                    month_stem, pillar_labels[row["natal_pillar"]],
                    row["natal_stem"], text))
        branch_bits = [
            "月支%s与%s支%s%s" % (
                month_branch, pillar_labels[hit["natal_pillar"]],
                hit["natal_branch"],
                relation_labels[hit["relation_type"]])
            for hit in branch_structure["hits"]]
        pair_bits = stem_bits + branch_bits
        sentences.append(
            "流月%s（%s %s 起，至%s %s，北京时间）：月干%s相对日主%s为%s；%s。" % (
                month_ganzhi, interval["start_term"],
                start.strftime("%Y-%m-%d %H:%M:%S"),
                interval["end_term"],
                end.strftime("%Y-%m-%d %H:%M:%S"),
                month_stem, day_master, month_ten_god,
                "；".join(pair_bits) if pair_bits
                else "月干与原局四干无五合、无同干，月支与原局四支无命中配对"))
    linkage = {
        "status": "resolved",
        "target_month": target_month,
        "basis": "gregorian_month_overlap",
        "observation_instant": observation_instant,
        "months": months,
        "dayun_linkage": dayun_linkage,
        "strength_side_by_side": {
            "status": "parallel_only",
            "month_stem_ten_gods": [
                {"ganzhi": m["flow_month"]["ganzhi"],
                 "month_stem_ten_god": m["month_stem_ten_god"]}
                for m in months],
            "note": ("原局旺衰事实见八字命理页；此处仅将流月干十神与之并列，"
                     "两者之间无推导关系。"),
            "derivation_between_layers": False,
        },
        "note": ("公历月与节气月是两种口径：以上列出与目标公历月重叠的"
                 "节气月（流月）结构事实；只陈列命中配对与在场与否，"
                 "不作效力与吉凶推断。"),
        "summary": {
            "headline": "%s · 流月%s" % (
                target_month,
                "→".join(m["flow_month"]["ganzhi"] for m in months)),
            "text": (
                "目标公历月与%d个节气月重叠。" % len(months)
                + "".join(sentences)
                + "未给传统口径，大运对照未列。"),
        },
    }
    facts = {
        "target_month": target_month,
        "flow_month_status": "resolved",
        "flow_month_ganzhis": [m["flow_month"]["ganzhi"] for m in months],
        "observation_instant": observation_instant,
    }
    return linkage, facts, list(dict.fromkeys(evidence_ids))


def _monthly(inputs):
    _require_with_optional(
        inputs, {"birth_value", "target_month"},
        {"birth_zone", "observation_date"})
    birth_value = inputs["birth_value"]
    target_month = inputs["target_month"]
    if not isinstance(target_month, str) or len(target_month) != 7:
        raise ValueError("target_month must be YYYY-MM")
    try:
        first_day = date.fromisoformat(target_month + "-01")
    except ValueError as error:
        raise ValueError("target_month must be YYYY-MM") from error
    if not 1900 <= first_day.year <= 2100:
        raise ValueError("target_month year must be from 1900 through 2100")
    total_days = monthrange(first_day.year, first_day.month)[1]
    # traditional_role is NOT accepted on the monthly scenario either
    # (daily precedent): the dayun block stays
    # traditional_role_not_given and the role is never inferred.
    observation = _monthly_observation_instant(
        target_month, first_day, total_days,
        inputs.get("observation_date"))

    natal, evidence_ids, evidence, assembly = _period_context(
        birth_value, inputs.get("birth_zone"))
    dates = [first_day + timedelta(days=offset) for offset in range(total_days)]
    days = [_period_day_fact(natal, item.isoformat()) for item in dates]
    summary = _period_summary(days)
    # TJ-031.40 (E0440): real flow-month facts beside the Gregorian
    # aggregation; the calendar itself is untouched.
    flow_month_linkage, liuyue_facts, liuyue_evidence_ids = \
        _monthly_flow_month_linkage(
            natal, assembly, target_month, first_day, total_days,
            observation)
    liuyue_rule_evidence_ids = list(dict.fromkeys(
        [*evidence_ids, *liuyue_evidence_ids]))

    # TJ-031.36 (E0446): the AI presentation organizes the facts above
    # for the interpret layer; the basis strings are the same scope
    # texts the rule matches below carry.
    _monthly_day_basis = "复用已验证十神与咸池 Evidence；按公历月聚合每日结构，不输出月运吉凶。"
    _monthly_branch_basis = "按公历月汇总每日地支与原局四柱的已审核六合、六害、六冲结构；不得推断吉凶。"
    _monthly_limitations = [
        "一个月内十神结构出现次数只是日期分布，不代表某类力量更旺、更吉或更凶。",
        "咸池命中日只表示固定查表结构相同，不等于当天发生感情事件。",
        "日历按公历月聚合；另列与目标公历月重叠的节气月（流月）结构事实，两种口径不同，不以公历月冒充节气月；流月事实只陈列区间、干支、十神与配对命中，不推演流月喜用/忌神，不输出月运吉凶。",
        "流日与流月地支仅纳入六合、六害、六冲成对结构；旺衰推导、喜用神推演、大运当期定位、三合、刑、破、合化效力、时辰及择日体系未裁定；未给传统口径时大运对照未列，口径永不推断。",
        "不提供投资、健康、法律、安全等现实决策建议。",
        "AI 只解读已算出的确定性结果，不参与本场景计算。",
    ]
    _monthly_result = {
        "natal": {
            "day_master": copy.deepcopy(natal["result"]["day_master"]),
        },
        "month": {
            "target_month": target_month,
            "day_count": total_days,
            "days": days,
        },
        "summary": summary,
        "flow_month_linkage": flow_month_linkage,
        "release_scope": "monthly_structure_only",
    }
    _monthly_result["monthly_presentation"] = build_monthly_presentation(
        _monthly_result, evidence, _monthly_limitations,
        day_basis=_monthly_day_basis, branch_basis=_monthly_branch_basis)

    rule_match = {
        "rule_id": "bazi.scenario.monthly_structure",
        "derived_from_rule_ids": ["bazi.phase2.ten_gods", "bazi.phase2.xianchi_lookup"],
        "variant": "ziping-structural-v1",
        "matched": True,
        "kind": "scenario_composition",
        "evidence_scope": _monthly_day_basis,
        "facts": {
            "target_month": target_month,
            "day_count": total_days,
            "structure_group_counts": copy.deepcopy(summary["structure_group_counts"]),
            "xianchi_hit_dates": copy.deepcopy(summary["xianchi_hit_dates"]),
        },
        "evidence_ids": evidence_ids,
    }
    trace = [
        {
            "step": "monthly_day_structure",
            "date": item["date"],
            "facts": {
                "ganzhi": item["ganzhi"],
                "ten_god": item["stem_ten_god"],
                "structure_group": item["structure_group"],
                "xianchi_hit_count": item["xianchi_hit_count"],
            },
            "evidence_ids": evidence_ids,
        }
        for item in days
    ] + [
        {
            "step": "monthly_reviewed_target_branch_pairs",
            "date": item["date"],
            "facts": {
                "ganzhi": item["ganzhi"],
                "hits": copy.deepcopy(item["branch_interactions"]["hits"]),
                "counts": copy.deepcopy(item["branch_interactions"]["counts"]),
            },
            "evidence_ids": list(item["branch_interactions"]["evidence_ids"]),
        }
        for item in days
    ] + [
        {
            "step": "monthly_liuyue_linkage",
            "derived_from_rule_ids": [
                "bazi.phase2.ten_gods",
                "bazi.phase2.branch_six_harmonies",
                "bazi.phase2.branch_six_harms",
                "bazi.phase2.branch_six_clashes",
            ],
            "facts": copy.deepcopy(liuyue_facts),
            "evidence_ids": list(liuyue_rule_evidence_ids),
        },
    ]
    return {
        "scenario_id": "monthly",
        "status": "production_limited",
        "public_release": False,
        "deterministic": True,
        "result": _monthly_result,
        "rule_matches": [
            rule_match,
            {
                "rule_id": "bazi.scenario.monthly_branch_relations",
                "derived_from_rule_ids": [
                    "bazi.phase2.branch_six_harmonies",
                    "bazi.phase2.branch_six_harms",
                    "bazi.phase2.branch_six_clashes",
                ],
                "variant": "ziping-structural-v1",
                "matched": True,
                "kind": "scenario_composition",
                "evidence_scope": _monthly_branch_basis,
                "facts": {
                    "branch_relation_counts": copy.deepcopy(summary["branch_relation_counts"]),
                    "branch_relation_dates": copy.deepcopy(summary["branch_relation_dates"]),
                },
                "evidence_ids": list(dict.fromkeys(
                    eid for day in days for eid in day["branch_interactions"]["evidence_ids"])),
            },
            {
                "rule_id": "bazi.scenario.monthly_liuyue_linkage",
                "derived_from_rule_ids": [
                    "bazi.phase2.ten_gods",
                    "bazi.phase2.branch_six_harmonies",
                    "bazi.phase2.branch_six_harms",
                    "bazi.phase2.branch_six_clashes",
                ],
                "variant": "ziping-structural-v1",
                "matched": True,
                "kind": "scenario_composition",
                "evidence_scope": (
                    "只陈列与目标公历月重叠的节气月（流月）结构事实："
                    "区间、干支、月干十神、与原局及流年的配对命中、"
                    "咸池月命中与喜用在场与否；喜用事实取自同一请求的"
                    "统一装配，不作效力与吉凶推断。"),
                "facts": copy.deepcopy(liuyue_facts),
                "evidence_ids": list(liuyue_rule_evidence_ids),
            },
        ],
        "trace": trace,
        "evidence": evidence,
        "warnings": [
            "本月结构只是日级结构的确定性聚合，不等同于月运吉凶、宜忌或事件预测。",
        ],
        "limitations": _monthly_limitations,
    }


def _career(inputs):
    _require_with_optional(inputs, {"birth_value", "target_year"}, {"birth_zone", "traditional_role", "observation_date"})
    birth_value = inputs["birth_value"]
    target_year = inputs["target_year"]
    if not isinstance(birth_value, str):
        raise ValueError("birth_value must be an ISO datetime string")
    if type(target_year) is not int or not 1900 <= target_year <= 2100:
        raise ValueError("target_year must be an integer from 1900 through 2100")
    # T-D1 (E0409): optional traditional role, validated before any
    # computation, never defaulted, never inferred, used per-request
    # only for the first-period dayun gate below (bazi-profile
    # precedent, TJ-017.3 phase 2). No role means no dayun.
    traditional_role = inputs.get("traditional_role")
    if traditional_role is not None \
            and traditional_role not in ("male", "female"):
        raise ValueError("traditional_role must be male or female")
    # TJ-031.25 R11: explicit observation date for the current-period
    # location; never defaulted to today.
    observation_date = inputs.get("observation_date")
    if observation_date is not None:
        parse_observation_instant(observation_date)

    # TJ-0422 phase 2: include_relations is required for the
    # annual branch structure below (_annual_branch_structure
    # reuses the reviewed branch-relation rules, exactly as
    # _yearly does); the career Ten-God computation itself is
    # unchanged -- it still reads only the ten-gods and
    # hidden-stems rules.
    # Lane 6 (U-01): unified entry anchor (same birth + target year).
    # The entry is research-only augmentation; the career structure
    # below is built exactly as before, and the entry never contributes
    # a public field.
    _assembly = _unified_assembly(
        birth_value, zone=inputs.get("birth_zone"),
        traditional_role=traditional_role, target_year=target_year,
        observation_date=observation_date)
    _trim = trim_for_career(_assembly) if _assembly is not None else None
    natal_input = {"value": birth_value, "include_relations": True}
    if "birth_zone" in inputs:
        natal_input["zone"] = inputs["birth_zone"]
    natal = execute("bazi", natal_input, allow_research=True)
    result_chart = natal["result"]
    # Lane 6: this page's own charting must agree with the entry's
    # single charting of the same birth instant; any drift fails closed.
    _assert_unified_chart(
        _trim, result_chart["pillars"], result_chart["day_master"])
    groups = {
        group_id: {
            "label": meta["label"],
            "ten_gods": list(meta["ten_gods"]),
            "occurrences": [],
            "visible_count": 0,
            "hidden_count": 0,
        }
        for group_id, meta in _TEN_GOD_GROUPS.items()
    }

    for pillar in result_chart["pillars"]:
        stem = pillar["stem"]
        group_id = _ten_god_group(stem["ten_god"])
        if group_id:
            groups[group_id]["occurrences"].append({
                "pillar": pillar["name"],
                "layer": "visible_stem",
                "stem": stem["value"],
                "ten_god": stem["ten_god"],
            })
            groups[group_id]["visible_count"] += 1
        for hidden in pillar["branch"]["hidden_stems"]:
            group_id = _ten_god_group(hidden["ten_god"])
            if group_id:
                groups[group_id]["occurrences"].append({
                    "pillar": pillar["name"],
                    "layer": "hidden_stem",
                    "branch": pillar["branch"]["value"],
                    "stem": hidden["stem"],
                    "ten_god": hidden["ten_god"],
                })
                groups[group_id]["hidden_count"] += 1

    reference = f"{target_year:04d}-07-01T12:00:00+08:00"
    target_calendar = calendar(reference)
    flow_ganzhi = target_calendar["year_ganzhi"]
    flow_stem, flow_branch = flow_ganzhi
    day_master = result_chart["day_master"]["stem"]
    # Lane 6: this page's flow-year ganzhi must agree with the entry's.
    _assert_unified_flow_year(_trim, flow_ganzhi)
    flow_ten_god = ten_god(day_master, flow_stem)
    flow_group = _ten_god_group(flow_ten_god)

    # TJ-0422 phase 2: the flow-branch structure is the same
    # reviewed object _yearly returns for this target year --
    # July 1 sampling plus _annual_branch_structure over the
    # same natal execution -- with interpretation_allowed False
    # and no joint-efficacy judgment. A missing reviewed
    # relation rule fails the whole request here, exactly as
    # in _yearly (never a partial annual reading).
    branch_structure = _annual_branch_structure(natal, flow_branch)

    source_rules = [
        next(rule for rule in natal["rule_matches"] if rule["rule_id"] == "bazi.phase2.ten_gods"),
        next(rule for rule in natal["rule_matches"] if rule["rule_id"] == "bazi.phase2.hidden_stems"),
    ]
    # Even the explanatory layer must fail closed if an executed source rule
    # does not have resolved canonical evidence.
    for rule in source_rules:
        if (not rule.get("evidence_ids") or any(
                eid not in natal["evidence"] for eid in rule["evidence_ids"])):
            raise ValueError("Reviewed career Ten-God evidence is missing")
    evidence_ids = []
    for rule in source_rules:
        for eid in rule["evidence_ids"]:
            if eid not in evidence_ids:
                evidence_ids.append(eid)
    # The branch structure's citations join the envelope evidence
    # so the annual reading's branch facts never dangle: every
    # evidence id the reading cites resolves in this envelope.
    for eid in branch_structure["evidence_ids"]:
        if eid not in evidence_ids:
            if eid not in natal["evidence"]:
                raise ValueError(
                    "Reviewed annual branch citation was not resolved")
            evidence_ids.append(eid)
    evidence = {eid: copy.deepcopy(natal["evidence"][eid]) for eid in evidence_ids}

    # Traditional five-element Ten-God direction, not a score or efficacy
    # judgement. Each explanation is built from exact fired Phase2 facts.
    relations = {
        "wealth": ("我克", "财星对应日主五行所克的十神关系；不能凭位置或数量判断收入和财富。"),
        "authority": ("克我", "官杀对应克日主五行的十神关系；不能凭有无官杀判断职业、权力或升迁。"),
        "output": ("我生", "食伤对应日主五行所生的十神关系；不能直接推断才华、作品或工作表现。"),
        "resource": ("生我", "印星对应生日主五行的十神关系；不能直接推断学历、贵人或考试成绩。"),
        "peers": ("同我", "比劫对应与日主同五行的十神关系；不能直接推断朋友、合伙或竞争结果。"),
    }
    interpretation_cards = []
    for group_id, group in groups.items():
        direction, definition = relations[group_id]
        visible, hidden = group["visible_count"], group["hidden_count"]
        if visible and hidden:
            presence = "both_layers"
            observation = f"原局天干明见{visible}处，地支藏干{hidden}处；仅为不同层级的结构位置。"
        elif visible:
            presence = "visible_only"
            observation = f"原局天干明见{visible}处，已审藏干位置未见；不能将藏干未见解释成吉凶。"
        elif hidden:
            presence = "hidden_only"
            observation = f"原局天干未明见，地支藏干{hidden}处；藏干位置不等于已经透出或实际发挥作用。"
        else:
            presence = "not_observed"
            observation = "当前四柱已审天干与藏干映射中未见此组；不能推论现实能力、事业或财富缺失。"
        interpretation_cards.append({
            "group_id": group_id,
            "label": group["label"],
            "ten_gods": list(group["ten_gods"]),
            "five_element_relation": direction,
            "traditional_structure_definition": definition,
            "natal_presence": presence,
            "visible_count": visible,
            "hidden_count": hidden,
            "observation": observation,
            "target_year_stem_matches_group": flow_group == group_id,
            "target_year_note": (
                f"{target_year}年流年天干的十神为{flow_ten_god}，按同一映射归入本组；未判定吉凶或应期。"
                if flow_group == group_id else None),
            "source_rule_ids": ["bazi.phase2.ten_gods", "bazi.phase2.hidden_stems"],
            "evidence_ids": list(evidence_ids),
            "interpretation_level": "reviewed_structural_relation_only",
            "personal_prediction": False,
        })

    # Synthesize the selected year's reviewed Ten-God group with its actual
    # natal positions; no standalone fortune claim or source-less inference.
    if flow_group not in groups:
        raise ValueError("Reviewed annual Ten-God classification is unavailable")
    annual_group = groups[flow_group]
    annual_card = next(card for card in interpretation_cards
                       if card["group_id"] == flow_group)
    natal_locations = copy.deepcopy(annual_group["occurrences"])
    positions = [
        f'{ {"year": "年柱", "month": "月柱", "day": "日柱", "hour": "时柱"}[item["pillar"]]}'
        f'{"天干" if item["layer"] == "visible_stem" else "藏干"}'
        f'（{item["stem"]}·{item["ten_god"]}）'
        for item in natal_locations
    ]
    position_reading = (
        "、".join(positions) + "。这些是原局位置，不表示该十神已经发挥作用。"
        if positions else "原局已审核的天干和藏干位置未见同组十神；这不是现实能力或机会的缺失。"
    )
    annual_reading = {
        "year": target_year,
        "headline": f"{target_year}年{flow_ten_god} · {annual_group['label']}视角",
        "group_id": flow_group,
        "group_label": annual_group["label"],
        "flow_ten_god": flow_ten_god,
        "natal_presence": annual_card["natal_presence"],
        "natal_locations": natal_locations,
        "year_context": (
            f"以日主{day_master}为参照，{target_year}年干{flow_stem}对应"
            f"{flow_ten_god}，属于{annual_group['label']}（{annual_card['five_element_relation']}）结构。"
        ),
        "natal_context": (
            f"回看原局：这组十神天干明见{annual_group['visible_count']}处、"
            f"地支藏干{annual_group['hidden_count']}处。{position_reading}"
        ),
        "boundary": (
            "流年十神与原局的对应仅是已审十神、藏干位置的联合观察；"
            "尚未判定月令旺衰、喜用、格局、大运或流年实际效力，"
            "不得用它预测升迁、收入或投资结果。"
        ),
        "evidence_ids": list(evidence_ids),
        "source_rule_ids": ["bazi.phase2.ten_gods", "bazi.phase2.hidden_stems"],
        # TJ-0422 phase 2: flow-branch facts only -- the same
        # reviewed 六合/六害/六冲 structure _yearly returns for
        # this year (interpretation_allowed False). The boundary
        # above still stands: no joint efficacy, luck, or event
        # judgment is made from the stem and branch facts together.
        "annual_branch_interactions": copy.deepcopy(branch_structure),
        "interpretation_level": "reviewed_structural_cross_context_only",
        "personal_prediction": False,
    }

    result = {
        "natal": {
            "pillars": copy.deepcopy(result_chart["pillars"]),
            "day_master": copy.deepcopy(result_chart["day_master"]),
        },
        "structure_groups": groups,
        "interpretation_cards": interpretation_cards,
        "annual_reading": annual_reading,
        "target_year": {
            "year": target_year,
            "ganzhi": flow_ganzhi,
            "stem": flow_stem,
            "branch": flow_branch,
            "stem_ten_god": flow_ten_god,
            "structure_group": flow_group,
            "structure_group_label": groups[flow_group]["label"] if flow_group else None,
            "calendar_provider": target_calendar["calendar_provider"],
            "year_boundary": "solar-term year; reference date fixed to July 1 for stable annual stem/branch selection",
        },
        "release_scope": "career_wealth_structure_only",
    }
    # TJ-031.25 R8/R11/R12: the year-layer facts from the unified
    # entry, projected to their public shapes. When the entry did not
    # assemble, current_period carries an explicit not_assembled
    # marker instead of silently disappearing (the other three keys
    # stay absent, like combination).
    if _assembly is not None:
        if _assembly.get("annual_xiyong") is not None:
            result["annual_xiyong"] = public_annual_xiyong(
                _assembly["annual_xiyong"])
        if _assembly.get("flow_boundary") is not None:
            result["flow_boundary"] = public_flow_boundary(
                _assembly["flow_boundary"])
        if _assembly.get("current_period") is not None:
            result["current_period"] = copy.deepcopy(
                _assembly["current_period"])
        else:
            result["current_period"] = {
                "variant": CURRENT_PERIOD_VARIANT,
                "observation": _assembly.get("observation"),
                "observation_kind": _assembly.get("observation_kind"),
                "method": "sanming",
                "status": "not_assembled",
                "period_index": None,
                "candidate_period_indices": None,
                "period_ganzhi": None,
                "basis": "未选传统口径或大运未装配：当期运暂不可判。",
                "scope": ("当期运只按交运区间定位：只给区间与序号，不折算起运岁数，"
                                      "不给单点交运日期。"),
            }
    else:
        result["current_period"] = {
            "variant": CURRENT_PERIOD_VARIANT,
            "observation": None,
            "method": "sanming",
            "status": "not_assembled",
            "period_index": None,
            "candidate_period_indices": None,
            "period_ganzhi": None,
            "basis": "统一装配未建成：当期运暂不可判。",
            "scope": ("当期运只按交运区间定位：只给区间与序号，不折算起运岁数，"
                                  "不给单点交运日期。"),
        }
    rule_match = {
        "rule_id": "bazi.scenario.career_wealth_structure",
        "derived_from_rule_ids": ["bazi.phase2.ten_gods", "bazi.phase2.hidden_stems"],
        "variant": "ziping-structural-v1",
        "matched": True,
        "kind": "scenario_composition",
        "evidence_scope": "复用已验证十神与藏干 Evidence；仅聚合位置事实，不作旺衰或事业财运断语。",
        "facts": {
            "group_counts": {
                key: {
                    "visible_count": value["visible_count"],
                    "hidden_count": value["hidden_count"],
                }
                for key, value in groups.items()
            },
            "target_year_stem": flow_stem,
            "target_year_ten_god": flow_ten_god,
            "target_year_group": flow_group,
            "interpretation_card_count": len(interpretation_cards),
        },
        "evidence_ids": evidence_ids,
    }
    # TJ-0422 phase 2: the branch-structure composition, in the
    # same shape _yearly returns for the same target year.
    branch_rule_match = {
        "rule_id": "bazi.scenario.annual_branch_relations",
        "derived_from_rule_ids": branch_structure["rule_ids"],
        "variant": "ziping-structural-v1",
        "matched": True,
        "kind": "scenario_composition",
        "evidence_scope": "仅复用已验证六合、六害、六冲规则的地支成对结构，不推断作用强弱和吉凶。",
        "facts": {
            "flow_branch": flow_branch,
            "hits": copy.deepcopy(branch_structure["hits"]),
            "counts": copy.deepcopy(branch_structure["counts"]),
            "evaluated_pairs": 4,
        },
        "evidence_ids": list(branch_structure["evidence_ids"]),
    }
    trace = [
        {
            "step": "natal_ten_god_locations",
            "derived_from_rule_ids": ["bazi.phase2.ten_gods", "bazi.phase2.hidden_stems"],
            "facts": copy.deepcopy(rule_match["facts"]["group_counts"]),
            "evidence_ids": evidence_ids,
        },
        {
            "step": "target_year_calendar",
            "provider": target_calendar["calendar_provider"],
            "inputs": {"target_year": target_year, "reference": reference},
            "facts": {"year_ganzhi": flow_ganzhi},
        },
        {
            "step": "target_year_ten_god",
            "derived_from_rule_id": "bazi.phase2.ten_gods",
            "facts": {
                "day_master": day_master,
                "target_year_stem": flow_stem,
                "ten_god": flow_ten_god,
                "structure_group": flow_group,
            },
            "evidence_ids": evidence_ids,
        },
        {
            "step": "reviewed_flow_year_natal_branch_pairs",
            "derived_from_rule_ids": branch_structure["rule_ids"],
            "facts": {
                "flow_branch": flow_branch,
                "hits": copy.deepcopy(branch_structure["hits"]),
                "counts": copy.deepcopy(branch_structure["counts"]),
            },
            "evidence_ids": list(branch_structure["evidence_ids"]),
        },
    ]
    # T-D1 (E0409, fixed E0410): first-period dayun only on the
    # legacy dayun_presentation field, role-gated, reusing the
    # bazi-profile gate (_dayun_public_gate). The shared gate returns
    # sanming intervals for all 8 periods; the legacy field opens
    # only the first, so the presentation is trimmed at this boundary
    # (sanming periods 2-8 become unresolved with their intervals
    # cleared -- see _first_period_dayun_for_career_life). No
    # starting age is ever computed or shown (precision adjudication
    # A). The presentation builder bans start/end age and date keys,
    # so a starting age cannot leak through this wiring. TJ-031.19
    # (E0427, Q3=A): the full gate is retained in _full_dayun for
    # the career presentation below -- the full 8-period timeline
    # reaches the page ONLY through that presentation, never by
    # widening this legacy field.
    _full_dayun = None
    if traditional_role is not None:
        _full_dayun = _dayun_public_gate(
            birth_value, inputs.get("birth_zone"), traditional_role)
        result["dayun_presentation"] = _first_period_dayun_for_career_life(
            _full_dayun)
    # TJ-0422 phase 2: lift the three adjudicated presentations
    # from the bazi-profile envelope for this same birth instant
    # -- the validated objects themselves, never recomputed or
    # re-derived here. The career scene attaches no new judgment
    # to them: strength stays the strict-limited U1 presentation,
    # xiyong stays the parallel TJ-013.2 presentation with a None
    # unified verdict, pattern stays the 寅月 D-1 whitelist. No
    # role is passed: the profile gate must not compute a dayun
    # here (career already gates its own first-period dayun
    # above), and the profile envelope is otherwise discarded.
    _profile = _bazi_profile({
        "value": birth_value,
        "strength_variant": "ditiansui-root-visibility-v1",
        **({"zone": inputs["birth_zone"]} if "birth_zone" in inputs else {}),
    })
    result["strength_presentation"] = \
        _profile["result"]["strength_presentation"]
    result["xiyong_presentation"] = \
        _profile["result"]["xiyong_presentation"]
    result["pattern_presentation"] = \
        _profile["result"]["pattern_presentation"]
    # TJ-031.19 (E0427, Q3=A): attach the plain-language career
    # presentation. The legacy dayun_presentation field above stays
    # first-period-trimmed by contract; the full 8-period timeline
    # reaches the presentation ONLY through the full gate passed
    # here. The combination block is this request's unified-entry
    # block (or None when the entry did not assemble one). The
    # builder fails the request on any drift (fail-closed).
    # TJ-031.25 R7/R8/R11: the linkage section also consumes the
    # projected annual-xiyong / flow-boundary / current-period facts.
    # B3-1 A档: the raw annual contract feeds only the cross-layer
    # narrative's existence对照; it never derives an annual useful
    # god and is never carried into the presentation.
    result["career_presentation"] = build_career_presentation(
        result,
        combination=(_assembly.get("combination")
                     if _assembly is not None else None),
        combination_note=(_assembly.get("combination_note")
                          if _assembly is not None else None),
        full_dayun_presentation=_full_dayun,
        annual_xiyong=result.get("annual_xiyong"),
        flow_boundary=result.get("flow_boundary"),
        current_period=result.get("current_period"),
        annual_xiyong_contract=(_assembly.get("annual_xiyong")
                                if _assembly is not None else None))
    # The dayun limitation must track the wiring: with a role the
    # first period is presented on the legacy field AND the full
    # 8-period timeline is presented via the career presentation,
    # so periods 2-8 no longer belong in the unincluded list.
    # Without a role no dayun is presented at all (unchanged).
    dayun_limitation = (
        "尚未纳入格局、喜用神、身强身弱、流年支互动、行业映射与紫微交叉判断。"
        if traditional_role is not None else
        "尚未纳入格局、喜用神、身强身弱、大运、流年支互动、行业映射与紫微交叉判断。"
    )
    return {
        "scenario_id": "career",
        "status": "production_limited",
        "public_release": False,
        "deterministic": True,
        "result": result,
        "rule_matches": [rule_match, branch_rule_match],
        "trace": trace,
        "evidence": evidence,
        "warnings": [
            "事业财运结构运行层已可用，但当前位置数量不代表强弱、吉凶或财富/职业水平。",
        ],
        "limitations": [
            "财星、官杀、食伤、印星、比劫仅按已验证十神映射聚合其出现位置，不比较旺衰、月令权重或组合成败。",
            "五组释义仅是已审十神生克关系与明藏位置说明，不等于实际作用效力；目标年天干十神不等同于升职、赚钱、失业或投资风险。",
            dayun_limitation,
            # TJ-0422 phase 2: the dayun_limitation wording above
            # stays verbatim (pinned); this line corrects its
            # reading now that the three limited presentations and
            # the flow-branch structure are attached as separate
            # fields -- they are presented, not judged, here.
            "旺衰、喜用、格局与流年支结构仅以已裁定的有限公开呈现另列，不作确定方向、全局强弱、从格、格局用神或岁运效力判断。",
            "不输出事业指数、财运指数、收入金额或投资建议。",
            "AI 不参与本场景计算。",
        ],
    }




def _cross_xianchi(subject_xianchi, other_pillars):
    other_branches = {
        "year_branch": other_pillars[0]["branch"]["value"],
        "day_branch": other_pillars[2]["branch"]["value"],
    }
    matches = []
    for basis, target in subject_xianchi["targets"].items():
        for other_basis, branch in other_branches.items():
            if branch == target:
                matches.append({
                    "subject_basis": basis,
                    "target_branch": target,
                    "other_basis": other_basis,
                    "other_branch": branch,
                })
    return {
        "targets": copy.deepcopy(subject_xianchi["targets"]),
        "other_branches": other_branches,
        "matches": matches,
    }


def _cross_relation_matrix(person_a_pillars, person_b_pillars):
    """Return reviewed cross-chart relation hits without weights or scores."""
    hits = []
    summary = {
        "core": 0,
        "day_context": 0,
        "supplemental": 0,
        "stem_five_combination": 0,
        "six_harmony": 0,
        "harm": 0,
        "clash": 0,
    }

    for a in person_a_pillars:
        for b in person_b_pillars:
            a_name = a["name"]
            b_name = b["name"]
            if a_name == "day" and b_name == "day":
                tier = "core"
            elif "day" in (a_name, b_name):
                tier = "day_context"
            else:
                tier = "supplemental"

            stem_relation = stem_five_combination(a["stem"]["value"], b["stem"]["value"])
            if stem_relation["matched"]:
                hits.append({
                    "tier": tier,
                    "relation_type": "stem_five_combination",
                    "rule_id": "bazi.phase2.stem_five_combinations",
                    "person_a_pillar": a_name,
                    "person_b_pillar": b_name,
                    "stems": stem_relation["stems"],
                    "traditional_result_element": stem_relation["traditional_result_element"],
                })
                summary[tier] += 1
                summary["stem_five_combination"] += 1

            for relation in reviewed_branch_pair_relations(a["branch"]["value"], b["branch"]["value"]):
                row = {
                    "tier": tier,
                    "relation_type": relation["kind"],
                    "rule_id": {
                        "six_harmony": "bazi.phase2.branch_six_harmonies",
                        "harm": "bazi.phase2.branch_six_harms",
                        "clash": "bazi.phase2.branch_six_clashes",
                    }[relation["kind"]],
                    "person_a_pillar": a_name,
                    "person_b_pillar": b_name,
                    "branches": relation["branches"],
                }
                if relation["kind"] == "six_harmony":
                    row["traditional_result_element"] = relation["traditional_result_element"]
                hits.append(row)
                summary[tier] += 1
                summary[relation["kind"]] += 1

    return {
        "hits": hits,
        "summary": summary,
        "tier_policy": {
            "core": "双方日柱直接关系",
            "day_context": "一方日柱与另一方其他柱关系",
            "supplemental": "双方其他柱之间的辅助结构",
        },
        "interpretation_allowed": False,
    }


def _compatibility(inputs):
    _require_with_optional(
        inputs,
        {"person_a_birth_value", "person_b_birth_value"},
        {"person_a_traditional_role", "person_b_traditional_role", "person_a_zone", "person_b_zone",
         "target_year", "observation_date"},
    )
    person_a_birth_value = inputs["person_a_birth_value"]
    person_b_birth_value = inputs["person_b_birth_value"]
    if not isinstance(person_a_birth_value, str) or not isinstance(person_b_birth_value, str):
        raise ValueError("Both birth values must be ISO datetime strings")
    person_a_role = inputs.get("person_a_traditional_role")
    person_b_role = inputs.get("person_b_traditional_role")
    for role in (person_a_role, person_b_role):
        if role is not None and role not in ("male", "female"):
            raise ValueError("traditional role must be male or female")
    # TJ-031.25 R7/R11: optional target year (+ explicit observation
    # date) for the per-person combination wiring.
    target_year = inputs.get("target_year")
    if target_year is not None and (
            type(target_year) is not int or not 1900 <= target_year <= 2100):
        raise ValueError("target_year must be an integer from 1900 "
                         "through 2100")
    observation_date = inputs.get("observation_date")
    if observation_date is not None:
        parse_observation_instant(observation_date)

    # Lane 6 (U-01): unified pair entry (one shared charting per
    # person + research assembly each). The entry is research-only
    # augmentation; the cross-chart structure below is built exactly as
    # before, and the entry never contributes a public field.
    # TJ-031.25 R7: with a target year (+ roles) each person's entry
    # also assembles the year layer (dayun, flow year, annual xiyong,
    # combination, current period) for the per-person summaries below.
    _pair = None
    try:
        _pair = assemble_pair(
            person_a_birth_value, person_b_birth_value,
            zone_a=inputs.get("person_a_zone"),
            zone_b=inputs.get("person_b_zone"),
            target_year=target_year,
            traditional_role_a=person_a_role,
            traditional_role_b=person_b_role,
            observation_date=observation_date)
    except UnifiedComputePinError:
        raise
    except Exception:
        _pair = None
    _trim_pair = trim_for_compatibility(_pair) \
        if _pair is not None else None
    a_input = {"value": person_a_birth_value, "include_xianchi": True, "include_relations": True}
    b_input = {"value": person_b_birth_value, "include_xianchi": True, "include_relations": True}
    if "person_a_zone" in inputs:
        a_input["zone"] = inputs["person_a_zone"]
    if "person_b_zone" in inputs:
        b_input["zone"] = inputs["person_b_zone"]
    if person_a_role is not None:
        a_input["traditional_role"] = person_a_role
    if person_b_role is not None:
        b_input["traditional_role"] = person_b_role
    person_a = execute("bazi", a_input, allow_research=True)
    person_b = execute("bazi", b_input, allow_research=True)
    # Lane 6: each person's own charting must agree with the entry's
    # single charting of the same birth instant; any drift fails closed.
    if _trim_pair is not None:
        _assert_unified_chart(
            _trim_pair["person_a"], person_a["result"]["pillars"],
            person_a["result"]["day_master"])
        _assert_unified_chart(
            _trim_pair["person_b"], person_b["result"]["pillars"],
            person_b["result"]["day_master"])
    chart_a = person_a["result"]
    chart_b = person_b["result"]

    a_stem = chart_a["day_master"]["stem"]
    b_stem = chart_b["day_master"]["stem"]
    a_sees_b = ten_god(a_stem, b_stem)
    b_sees_a = ten_god(b_stem, a_stem)

    a_cross = _cross_xianchi(chart_a["xianchi_lookup"], chart_b["pillars"])
    b_cross = _cross_xianchi(chart_b["xianchi_lookup"], chart_a["pillars"])

    a_spouse_palace = copy.deepcopy(chart_a["reviewed_relations"]["spouse_palace"])
    b_spouse_palace = copy.deepcopy(chart_b["reviewed_relations"]["spouse_palace"])
    day_master_five_combination = stem_five_combination(a_stem, b_stem)
    spouse_palace_relation = {
        "person_a_day_branch": a_spouse_palace["day_branch"],
        "person_b_day_branch": b_spouse_palace["day_branch"],
        "relations": reviewed_branch_pair_relations(
            a_spouse_palace["day_branch"],
            b_spouse_palace["day_branch"],
        ),
    }

    cross_relation_matrix = _cross_relation_matrix(chart_a["pillars"], chart_b["pillars"])

    evidence = {}
    evidence_ids = []
    rule_evidence_ids = {}
    relation_rule_ids = [
        "bazi.phase2.ten_gods",
        "bazi.phase2.xianchi_lookup",
        "bazi.phase2.stem_five_combinations",
        "bazi.phase2.branch_six_harmonies",
        "bazi.phase2.branch_six_harms",
        "bazi.phase2.branch_six_clashes",
        "bazi.phase2.branch_triple_harmonies",
        "bazi.phase2.spouse_palace_day_branch",
    ]
    if person_a_role is not None or person_b_role is not None:
        relation_rule_ids.append("bazi.phase2.spouse_star_lens")
    for chart in (person_a, person_b):
        for rule_id in relation_rule_ids:
            rule = next((rule for rule in chart["rule_matches"] if rule["rule_id"] == rule_id), None)
            if rule is None:
                continue
            rule_evidence_ids.setdefault(rule_id, [])
            for eid in rule["evidence_ids"]:
                if eid not in rule_evidence_ids[rule_id]:
                    rule_evidence_ids[rule_id].append(eid)
                if eid not in evidence_ids:
                    evidence_ids.append(eid)
                    evidence[eid] = copy.deepcopy(chart["evidence"][eid])

    def matrix_item(item_id, label, scope, status, facts, rule_ids):
        item_evidence_ids = []
        for rule_id in rule_ids:
            for eid in rule_evidence_ids.get(rule_id, []):
                if eid not in item_evidence_ids:
                    item_evidence_ids.append(eid)
        return {
            "id": item_id,
            "label": label,
            "scope": scope,
            "status": status,
            "facts": copy.deepcopy(facts),
            "derived_from_rule_ids": list(rule_ids),
            "evidence_ids": item_evidence_ids,
            "interpretation_allowed": False,
        }

    spouse_relation_rule_ids = ["bazi.phase2.spouse_palace_day_branch"]
    spouse_relation_kinds = {item["kind"] for item in spouse_palace_relation["relations"]}
    if "six_harmony" in spouse_relation_kinds:
        spouse_relation_rule_ids.append("bazi.phase2.branch_six_harmonies")
    if "harm" in spouse_relation_kinds:
        spouse_relation_rule_ids.append("bazi.phase2.branch_six_harms")
    if "clash" in spouse_relation_kinds:
        spouse_relation_rule_ids.append("bazi.phase2.branch_six_clashes")

    relation_evidence_matrix = [
        matrix_item(
            "cross-day-master-ten-gods",
            "双方日主互看十神",
            "cross",
            "observed",
            {"a_sees_b": a_sees_b, "b_sees_a": b_sees_a},
            ["bazi.phase2.ten_gods"],
        ),
        matrix_item(
            "day-master-five-combination",
            "双方日主天干五合",
            "cross",
            "matched" if day_master_five_combination["matched"] else "not_matched",
            day_master_five_combination,
            ["bazi.phase2.stem_five_combinations"],
        ),
        matrix_item(
            "spouse-palace-pair-relations",
            "双方日支结构关系",
            "cross",
            "matched" if spouse_palace_relation["relations"] else "not_matched",
            spouse_palace_relation,
            spouse_relation_rule_ids,
        ),
        matrix_item(
            "xianchi-a-to-b",
            "A 咸池目标对照 B",
            "cross",
            "matched" if a_cross["matches"] else "not_matched",
            a_cross,
            ["bazi.phase2.xianchi_lookup"],
        ),
        matrix_item(
            "xianchi-b-to-a",
            "B 咸池目标对照 A",
            "cross",
            "matched" if b_cross["matches"] else "not_matched",
            b_cross,
            ["bazi.phase2.xianchi_lookup"],
        ),
        matrix_item(
            "person-a-natal-triple-harmonies",
            "A 原局三合",
            "person_a",
            "matched" if chart_a["reviewed_relations"]["branch_triple_harmonies"] else "not_matched",
            chart_a["reviewed_relations"]["branch_triple_harmonies"],
            ["bazi.phase2.branch_triple_harmonies"],
        ),
        matrix_item(
            "person-b-natal-triple-harmonies",
            "B 原局三合",
            "person_b",
            "matched" if chart_b["reviewed_relations"]["branch_triple_harmonies"] else "not_matched",
            chart_b["reviewed_relations"]["branch_triple_harmonies"],
            ["bazi.phase2.branch_triple_harmonies"],
        ),
        matrix_item(
            "cross-pillar-relation-matrix",
            "双方四柱跨柱关系矩阵",
            "cross",
            "matched" if cross_relation_matrix["hits"] else "not_matched",
            cross_relation_matrix,
            [
                "bazi.phase2.stem_five_combinations",
                "bazi.phase2.branch_six_harmonies",
                "bazi.phase2.branch_six_harms",
                "bazi.phase2.branch_six_clashes",
            ],
        ),
    ]
    if person_a_role is not None:
        relation_evidence_matrix.append(matrix_item(
            "person-a-traditional-spouse-star-lens",
            "A 传统配偶星观察",
            "person_a",
            "observed",
            chart_a.get("traditional_spouse_star_lens"),
            ["bazi.phase2.spouse_star_lens"],
        ))
    if person_b_role is not None:
        relation_evidence_matrix.append(matrix_item(
            "person-b-traditional-spouse-star-lens",
            "B 传统配偶星观察",
            "person_b",
            "observed",
            chart_b.get("traditional_spouse_star_lens"),
            ["bazi.phase2.spouse_star_lens"],
        ))

    result = {
        "report_version": "compatibility-structure-v5",
        "person_a": {
            "pillars": copy.deepcopy(chart_a["pillars"]),
            "day_master": copy.deepcopy(chart_a["day_master"]),
            "xianchi_targets": copy.deepcopy(chart_a["xianchi_lookup"]["targets"]),
            "spouse_palace": a_spouse_palace,
            "natal_triple_harmonies": copy.deepcopy(chart_a["reviewed_relations"]["branch_triple_harmonies"]),
            "traditional_spouse_star_lens": copy.deepcopy(chart_a.get("traditional_spouse_star_lens")),
        },
        "person_b": {
            "pillars": copy.deepcopy(chart_b["pillars"]),
            "day_master": copy.deepcopy(chart_b["day_master"]),
            "xianchi_targets": copy.deepcopy(chart_b["xianchi_lookup"]["targets"]),
            "spouse_palace": b_spouse_palace,
            "natal_triple_harmonies": copy.deepcopy(chart_b["reviewed_relations"]["branch_triple_harmonies"]),
            "traditional_spouse_star_lens": copy.deepcopy(chart_b.get("traditional_spouse_star_lens")),
        },
        "day_master_relations": {
            "a_sees_b": {
                "subject_day_master": a_stem,
                "other_day_master": b_stem,
                "ten_god": a_sees_b,
            },
            "b_sees_a": {
                "subject_day_master": b_stem,
                "other_day_master": a_stem,
                "ten_god": b_sees_a,
            },
        },
        "xianchi_cross_matches": {
            "a_targets_vs_b": a_cross,
            "b_targets_vs_a": b_cross,
        },
        "reviewed_cross_relations": {
            "day_master_five_combination": day_master_five_combination,
            "spouse_palace_relation": spouse_palace_relation,
        },
        "relation_evidence_matrix": relation_evidence_matrix,
        "cross_relation_matrix": cross_relation_matrix,
        "release_scope": "two_person_structure_only",
    }
    # TJ-031.25 R7: per-person projected combination summaries, only
    # when a target year was given. A None value means that person's
    # entry did not assemble a combination (e.g. no role was given);
    # the key itself is absent without a target year.
    if target_year is not None:
        result["target_year"] = target_year
        summaries = {}
        for key in ("person_a", "person_b"):
            combination = None
            if _pair is not None:
                combination = _pair[key].get("combination")
            summaries[key] = (
                public_combination_summary(combination)
                if combination is not None else None)
        result["combination_summaries"] = summaries
    rule_match = {
        "rule_id": "bazi.scenario.compatibility_structure",
        "derived_from_rule_ids": list(relation_rule_ids),
        "variant": "ziping-structural-v1",
        "matched": True,
        "kind": "scenario_composition",
        "evidence_scope": "复用已验证十神、咸池、五合/六合/六害/六冲/三合及可选传统配偶星 Evidence；跨柱矩阵只分阅读层级，不赋权重、不打分、不输出关系质量或婚恋吉凶。",
        "facts": {
            "a_sees_b_ten_god": a_sees_b,
            "b_sees_a_ten_god": b_sees_a,
            "a_xianchi_cross_match_count": len(a_cross["matches"]),
            "b_xianchi_cross_match_count": len(b_cross["matches"]),
            "day_master_five_combination": copy.deepcopy(day_master_five_combination),
            "spouse_palace_relation": copy.deepcopy(spouse_palace_relation),
            "person_a_traditional_spouse_star_lens": copy.deepcopy(chart_a.get("traditional_spouse_star_lens")),
            "person_b_traditional_spouse_star_lens": copy.deepcopy(chart_b.get("traditional_spouse_star_lens")),
            "relation_evidence_matrix": copy.deepcopy(relation_evidence_matrix),
            "cross_relation_matrix_summary": copy.deepcopy(cross_relation_matrix["summary"]),
        },
        "evidence_ids": evidence_ids,
    }
    trace = [
        {
            "step": "person_a_bazi",
            "provider": "bazi/ziping-structural-v1",
            "facts": {"day_master": copy.deepcopy(chart_a["day_master"])},
        },
        {
            "step": "person_b_bazi",
            "provider": "bazi/ziping-structural-v1",
            "facts": {"day_master": copy.deepcopy(chart_b["day_master"])},
        },
        {
            "step": "cross_day_master_ten_gods",
            "derived_from_rule_id": "bazi.phase2.ten_gods",
            "facts": copy.deepcopy(result["day_master_relations"]),
            "evidence_ids": evidence_ids,
        },
        {
            "step": "cross_xianchi_targets",
            "derived_from_rule_id": "bazi.phase2.xianchi_lookup",
            "facts": copy.deepcopy(result["xianchi_cross_matches"]),
            "evidence_ids": evidence_ids,
        },
        {
            "step": "cross_reviewed_relations",
            "derived_from_rule_ids": [
                "bazi.phase2.stem_five_combinations",
                "bazi.phase2.branch_six_harmonies",
                "bazi.phase2.branch_six_harms",
                "bazi.phase2.branch_six_clashes",
                "bazi.phase2.branch_triple_harmonies",
                "bazi.phase2.spouse_palace_day_branch",
            ],
            "facts": copy.deepcopy(result["reviewed_cross_relations"]),
            "evidence_ids": evidence_ids,
        },
    ]
    trace.append({
        "step": "compose_cross_relation_matrix",
        "derived_from_rule_ids": [
            "bazi.phase2.stem_five_combinations",
            "bazi.phase2.branch_six_harmonies",
            "bazi.phase2.branch_six_harms",
            "bazi.phase2.branch_six_clashes",
        ],
        "facts": copy.deepcopy(cross_relation_matrix),
        "evidence_ids": evidence_ids,
    })
    trace.append({
        "step": "compose_relation_evidence_matrix",
        "derived_from_rule_ids": list(relation_rule_ids),
        "facts": copy.deepcopy(relation_evidence_matrix),
        "evidence_ids": evidence_ids,
    })
    if person_a_role is not None or person_b_role is not None:
        trace.append({
            "step": "traditional_spouse_star_lenses",
            "derived_from_rule_id": "bazi.phase2.spouse_star_lens",
            "facts": {
                "person_a": copy.deepcopy(chart_a.get("traditional_spouse_star_lens")),
                "person_b": copy.deepcopy(chart_b.get("traditional_spouse_star_lens")),
            },
            "evidence_ids": evidence_ids,
        })
    envelope = {
        "scenario_id": "compatibility",
        "status": "production_limited",
        "public_release": False,
        "deterministic": True,
        "result": result,
        "rule_matches": [rule_match],
        "trace": trace,
        "evidence": evidence,
        "warnings": [
            "缘分合盘结构已可执行，但当前只做双方确定性结构对照，不自动发布婚恋吉凶、适配度或关系建议。",
        ],
        "limitations": [
            "双方日主互看十神只表示五行生克与阴阳关系，不等同于感情适合或不适合。",
            "对方年支/日支落入咸池目标，只表示固定查表结构匹配，不等同于吸引力、正缘或婚姻结果。",
            "本版已纳入日支传统配偶宫结构位、日主五合、日支六合/六害/六冲，以及双方各自原局三合结构；跨两张命盘拼接三合的口径尚未定义。",
            "三刑存在明确流派分歧，当前不作为统一 executable 规则。",
            "五合或六合命中不代表化气成立，也不代表适合；六害或六冲命中不等于现实关系受害、分手、争执或凶断。",
            "配偶星只在用户显式选择传统男命/女命口径时定位财星或官杀候选位置；《滴天髓阐微》明确反对机械专执官星论夫，因此不把候选星位等同于真实配偶或婚姻结论。",
            "关系证据矩阵只统一现有结构事实、规则与 Evidence，不把多个命中累加成评分或强弱结论。",
            "跨柱关系矩阵按“日柱核心 / 日柱相关 / 其他辅助”分层，只用于阅读降噪；层级不是吉凶权重、关系重要性或适配度评分。",
            "跨柱矩阵中的合、冲、害只代表固定结构命中，不得根据命中数量推导缘分高低或冲突程度。",
            "尚未纳入旺衰喜忌、大运流年与紫微交叉判断。",
            "不输出缘分百分比、配对分数、正缘结论、结婚时间或分手风险。",
            "AI 不参与本场景计算。",
        ],
    }
    # TJ-031.19 (E0427): attach the plain-language compatibility
    # presentation. Each person's lift bundle is built from that
    # person's own bazi-profile envelope for this request (the
    # validated presentations themselves, never recomputed here),
    # with the dayun bundle first-period-trimmed by contract --
    # Q3=A does not cover compatibility, so the full timeline is
    # never passed to this builder. The within-chart relations
    # come from each person's own chart reviewed_relations (passed
    # in, never re-derived). The builder fails the request on any
    # drift or banned token (fail-closed).
    def _compat_bundle(birth_value, zone, role):
        _profile = _bazi_profile({
            "value": birth_value,
            "strength_variant": "ditiansui-root-visibility-v1",
            **({"zone": zone} if zone is not None else {}),
            **({"traditional_role": role} if role is not None else {}),
        })
        _dayun_first = None
        if role is not None:
            _dayun_first = _first_period_dayun_for_career_life(
                _profile["result"]["dayun_presentation"])
        return {
            "profile_result": _profile["result"],
            "dayun_first_period": _dayun_first,
        }

    envelope["result"]["compatibility_presentation"] = \
        build_compatibility_presentation(
            result,
            person_a=_compat_bundle(
                person_a_birth_value, inputs.get("person_a_zone"),
                person_a_role),
            person_b=_compat_bundle(
                person_b_birth_value, inputs.get("person_b_zone"),
                person_b_role),
            natal_relations={
                "person_a": chart_a["reviewed_relations"],
                "person_b": chart_b["reviewed_relations"],
            })
    return envelope


def _dedupe_strings(items):
    seen = set()
    output = []
    for item in items:
        if item and item not in seen:
            seen.add(item)
            output.append(item)
    return output


# TJ-025.2 unified condition markers for the life integrated report. Every
# marker is derived from the same structures that produce the per-dimension
# prose exits (strength_context, cross_rule_audit, integration_provenance,
# integrated_reading), and each marker embeds its dimension's own exit text
# verbatim, so a marker can never disagree with the prose it summarises.
# Wording follows the WBS TJ-025.2 line: when a dimension lacks sources it
# shows "本项尚未具备解释条件", and no comprehensive personal evaluation
# is ever added. Markers introduce no new facts and no scores.
_LIFE_CONDITION_AVAILABLE = "具备解释条件"
_LIFE_CONDITION_NOT_AVAILABLE = "本项尚未具备解释条件"


def _life_condition_markers(*, strength_context, cross_rule_audit,
                            integration_provenance, integrated_reading,
                            annual_career_evidence_ids, spouse_evidence_ids):
    def marker(dimension, label, available, *, reason_category, reason,
               exit_text, basis, evidence_ids, scope=None):
        return {
            "dimension": dimension,
            "label": label,
            "condition": "available" if available else "not_available",
            "statement": (_LIFE_CONDITION_AVAILABLE if available
                          else _LIFE_CONDITION_NOT_AVAILABLE),
            "reason_category": reason_category,
            "reason": reason,
            "scope": scope,
            "exit_text": exit_text,
            "basis": basis,
            "evidence_ids": list(evidence_ids),
        }

    strength_available = (
        strength_context["classification"] != "unresolved"
        and integration_provenance["strength_classification_approved"] is True
    )
    dayun_available = (
        integration_provenance["dayun_timeline_approved"] is True
        and integrated_reading["dayun_timeline_approved"] is True
    )
    cross_rule_available = (
        cross_rule_audit["interpretation_allowed"] is True
        and cross_rule_audit["independent_confirmations"] is True
    )
    personal_available = (
        integrated_reading["personal_prediction"] is True
        and integration_provenance["interpretation_allowed"] is True
    )
    foundation_available = (
        integration_provenance["all_natal_charts_identical"] is True
        and bool(strength_context["evidence_ids"])
    )
    career_available = (
        integration_provenance["all_target_years_identical"] is True
        and bool(annual_career_evidence_ids)
    )
    romance_available = (
        integration_provenance["all_target_years_identical"] is True
        and bool(spouse_evidence_ids)
    )
    return [
        marker(
            "natal_foundation", "命盘基础", foundation_available,
            reason_category=(None if foundation_available
                             else "source_identity_unverified"),
            reason=("这些仅是已审核的位置事实，不等于得令、得势或根实际生效。"
                    if foundation_available
                    else "四源命盘身份或旺衰因素证据未能核验一致。"),
            exit_text=integrated_reading["foundation"],
            basis={
                "all_natal_charts_identical":
                    integration_provenance["all_natal_charts_identical"],
                "strength_factor_evidence_present":
                    bool(strength_context["evidence_ids"]),
            },
            evidence_ids=strength_context["evidence_ids"],
            scope="reviewed_structure_only" if foundation_available else None,
        ),
        marker(
            "annual_career", "事业财运结构", career_available,
            reason_category=(None if career_available
                             else "source_identity_unverified"),
            reason=integrated_reading["boundary"],
            exit_text=integrated_reading["career"],
            basis={
                "all_target_years_identical":
                    integration_provenance["all_target_years_identical"],
                "annual_career_evidence_present":
                    bool(annual_career_evidence_ids),
            },
            evidence_ids=annual_career_evidence_ids,
            scope="reviewed_structure_only" if career_available else None,
        ),
        marker(
            "annual_romance", "桃花与夫妻宫结构", romance_available,
            reason_category=(None if romance_available
                             else "source_identity_unverified"),
            reason=("这些不是正缘、婚期或感情走向判断。"
                    if romance_available
                    else "四源目标年身份或夫妻宫关系证据未能核验一致。"),
            exit_text=integrated_reading["romance"],
            basis={
                "all_target_years_identical":
                    integration_provenance["all_target_years_identical"],
                "spouse_structure_evidence_present": bool(spouse_evidence_ids),
            },
            evidence_ids=spouse_evidence_ids,
            scope="reviewed_structure_only" if romance_available else None,
        ),
        marker(
            "cross_rule_synthesis", "跨规则综合判断", cross_rule_available,
            reason_category=(None if cross_rule_available
                             else "shared_rules_not_independent_evidence"),
            reason=cross_rule_audit["reading"],
            exit_text=cross_rule_audit["reading"],
            basis={
                "yearly_and_romance_agree":
                    cross_rule_audit["yearly_and_romance_agree"],
                "independent_confirmations":
                    cross_rule_audit["independent_confirmations"],
                "interpretation_allowed":
                    cross_rule_audit["interpretation_allowed"],
            },
            evidence_ids=cross_rule_audit["evidence_ids"],
        ),
        marker(
            "strength_classification", "旺衰、喜用与格局判定", strength_available,
            reason_category=(None if strength_available
                             else "strength_classification_unresolved"),
            reason=strength_context["boundary"],
            exit_text=strength_context["boundary"],
            basis={
                "classification": strength_context["classification"],
                "strength_classification_approved":
                    integration_provenance["strength_classification_approved"],
            },
            evidence_ids=strength_context["evidence_ids"],
        ),
        marker(
            "dayun_timeline", "大运时间线", dayun_available,
            reason_category=(None if dayun_available
                             else "no_approved_production_rule"),
            reason=integrated_reading["dayun"],
            exit_text=integrated_reading["dayun"],
            basis={
                "dayun_timeline_approved":
                    integration_provenance["dayun_timeline_approved"],
            },
            evidence_ids=[],
        ),
        marker(
            "personal_evaluation", "综合个人评价", personal_available,
            reason_category=(None if personal_available
                             else "comprehensive_synthesis_not_approved"),
            reason=integrated_reading["boundary"],
            exit_text=integrated_reading["boundary"],
            basis={
                "personal_prediction": integrated_reading["personal_prediction"],
                "interpretation_allowed":
                    integration_provenance["interpretation_allowed"],
                "interpretation_level": integrated_reading["interpretation_level"],
            },
            evidence_ids=[],
        ),
    ]


def _life(inputs):
    _require_with_optional(inputs, {"birth_value", "target_year"}, {"birth_zone", "traditional_role", "observation_date"})
    birth_value = inputs["birth_value"]
    target_year = inputs["target_year"]
    if not isinstance(birth_value, str):
        raise ValueError("birth_value must be an ISO datetime string")
    if type(target_year) is not int or not 1900 <= target_year <= 2100:
        raise ValueError("target_year must be an integer from 1900 through 2100")
    # T-D1 (E0409): optional traditional role, validated before any
    # computation, never defaulted, never inferred, used per-request
    # only to pass the dayun gate through to the career section
    # (bazi-profile precedent, TJ-017.3 phase 2). No role means no
    # dayun anywhere in this report. TJ-031.19 (E0427, Q3=A): with
    # a role the full 8-period timeline is presented via the life
    # presentation below; the legacy dayun_presentation field stays
    # first-period-trimmed.
    traditional_role = inputs.get("traditional_role")
    if traditional_role is not None \
            and traditional_role not in ("male", "female"):
        raise ValueError("traditional_role must be male or female")
    # TJ-031.25 R11: explicit observation date for this overview's
    # own current-period location. It is forwarded ONLY to this
    # overview's own unified entry below -- never to the inner
    # _yearly / _romance / _career calls, whose sections stay exactly
    # as before.
    observation_date = inputs.get("observation_date")
    if observation_date is not None:
        parse_observation_instant(observation_date)

    # Lane 6 (U-01): unified entry anchor (same birth + target year).
    # The four sections below are still built exactly as before; the
    # entry only anchors their identity (one charting, one target year)
    # and carries the research assembly. It never contributes a public
    # field.
    _assembly = _unified_assembly(
        birth_value, zone=inputs.get("birth_zone"),
        traditional_role=traditional_role, target_year=target_year,
        observation_date=observation_date)
    _trim = trim_for_life(_assembly) if _assembly is not None else None
    birth_zone = inputs.get("birth_zone")
    profile_input = {"value": birth_value, "strength_variant": "ditiansui-root-visibility-v1"}
    if birth_zone is not None:
        profile_input["zone"] = birth_zone
    profile = _bazi_profile(profile_input)
    scenario_zone = {"birth_zone": birth_zone} if birth_zone is not None else {}
    yearly = _yearly({"birth_value": birth_value, "target_year": target_year, **scenario_zone})
    romance = _romance({"birth_value": birth_value, "target_year": target_year, **scenario_zone})
    career_input = {"birth_value": birth_value, "target_year": target_year, **scenario_zone}
    if traditional_role is not None:
        career_input["traditional_role"] = traditional_role
    career = _career(career_input)

    sections = {"profile": profile, "yearly": yearly,
                "romance": romance, "career": career}
    evidence = {}
    evidence_sections = {}
    for section_id, section in sections.items():
        for eid, record in section["evidence"].items():
            # Same opaque evidence ID MUST identify identical source bytes
            # regardless of the scenario that first contributed it.
            if eid in evidence and evidence[eid] != record:
                raise ValueError("Cross-scenario evidence identity collision")
            evidence.setdefault(eid, copy.deepcopy(record))
            evidence_sections.setdefault(eid, []).append(section_id)

    pillars = profile["result"]["pillars"]
    day_master = profile["result"]["day_master"]
    target = yearly["result"]["target_year"]
    romance_result = romance["result"]
    career_result = career["result"]

    # The same birth input is calculated four times with different providers
    # and optional factors. Refuse to write a combined life reading if ANY
    # constituent natal chart disagrees, even when annual facts still agree.
    natal_identity = {"pillars": pillars, "day_master": day_master}
    for section_id in ("yearly", "romance", "career"):
        natal = (sections[section_id]["result"].get("natal")
                 if section_id != "career" else
                 sections[section_id]["result"].get("natal"))
        if not isinstance(natal, dict) or any(
                natal.get(key) != natal_identity[key]
                for key in ("pillars", "day_master")):
            raise ValueError("Cross-scenario natal chart identity mismatch")

    for section_id in ("yearly", "romance", "career"):
        annual = sections[section_id]["result"].get("target_year")
        if (not isinstance(annual, dict)
                or annual.get("year") != target_year
                or annual.get("ganzhi") != target["ganzhi"]
                or annual.get("branch") != target["branch"]):
            raise ValueError("Scenario year facts disagree: Cross-scenario target-year identity mismatch")

    # Lane 6: the four sections must also agree with the entry's single
    # charting / target year; any drift fails closed.
    if _trim is not None:
        _assert_unified_chart(_trim, pillars, day_master)
        anchor = _trim["identity_anchor"]
        if anchor["target_year"] != target_year \
                or anchor["target_ganzhi"] != target["ganzhi"] \
                or anchor["target_branch"] != target["branch"]:
            raise ValueError("Unified assembly target-year drift")

    year_basis = romance_result["target_year_activation"]["year_branch_basis"]
    day_basis = romance_result["target_year_activation"]["day_branch_basis"]
    romance_activation_count = int(bool(year_basis["matched"])) + int(bool(day_basis["matched"]))

    # Bring only production-reviewed factor observations into the life report.
    # Research-only strength classifications and Dayun timelines stay excluded.
    strength = profile["result"].get("strength_factors")
    if (not isinstance(strength, dict)
            or strength.get("factor_variant") != "ditiansui-root-visibility-v1"
            or strength.get("overall_strength") is not None
            or strength.get("full_strength_classifier_ready") is not False):
        raise ValueError("Life report requires bounded, unclassified strength observations")
    strength_rule_ids = (
        "bazi.phase2.month_command_factors",
        "bazi.phase2.root_candidates",
        "bazi.phase2.hidden_to_visible",
        "bazi.phase2.support_relations",
    )
    profile_rules = {row["rule_id"]: row for row in profile["rule_matches"]}
    strength_evidence = list(dict.fromkeys(
        eid for rid in strength_rule_ids
        for eid in profile_rules[rid]["evidence_ids"]
    )) if all(rid in profile_rules for rid in strength_rule_ids) else []
    if (not strength_evidence
            or any(not profile_rules[rid].get("evidence_ids") for rid in strength_rule_ids)
            or any(eid not in profile["evidence"] for eid in strength_evidence)
            or any(profile_rules[rid].get("matched") is not True for rid in strength_rule_ids)):
        raise ValueError("Reviewed strength factor RuleMatch and evidence required")

    # Reject accidental disagreement across year-, romance- and career-specific
    # calculators, rather than stitching conflicting year facts into prose.
    if (target["ganzhi"] != romance_result["target_year"]["ganzhi"]
            or target["ganzhi"] != career_result["target_year"]["ganzhi"]
            or target["stem_ten_god"] != career_result["target_year"]["stem_ten_god"]):
        raise ValueError("Scenario year facts disagree; combined reading withheld")
    annual_career = career_result["annual_reading"]
    if (annual_career["year"] != target_year or
            annual_career["flow_ten_god"] != target["stem_ten_god"] or
            not annual_career["evidence_ids"] or
            any(eid not in career["evidence"] for eid in annual_career["evidence_ids"])):
        raise ValueError("Annual career reading lacks matching reviewed evidence")
    spouse = romance_result["spouse_palace_year_relations"]
    spouse_hits = spouse["relations"]
    spouse_evidence = list(dict.fromkeys(
        eid for hit in spouse_hits for eid in hit["evidence_ids"]
    ))
    if any(eid not in romance["evidence"] for eid in spouse_evidence):
        raise ValueError("Romance year relation lacks reviewed evidence")

    # The yearly and romance views calculate the same day-branch pair
    # independently. Fail closed if one view changes its facts or citations.
    annual_pairs = yearly["result"]["annual_branch_interactions"]
    day_branch = next(p["branch"]["value"] for p in pillars if p["name"] == "day")
    if (annual_pairs["flow_branch"] != target["branch"]
            or spouse["target_year_branch"] != target["branch"]
            or spouse["natal_day_branch"] != day_branch):
        raise ValueError("Cross-scenario annual and spouse-palace branches disagree")
    annual_day_hits = [
        hit for hit in annual_pairs["hits"] if hit["natal_pillar"] == "day"
    ]
    if annual_day_hits != spouse_hits:
        raise ValueError("Cross-scenario day-branch relation facts disagree")
    shared_pair_evidence = list(dict.fromkeys(
        eid for hit in annual_day_hits for eid in hit["evidence_ids"]
    ))
    if any(eid not in yearly["evidence"] or eid not in romance["evidence"]
           for eid in shared_pair_evidence):
        raise ValueError("Cross-scenario day-branch pair evidence disagrees")
    if not annual_pairs["evidence_ids"] or not spouse["evidence_ids"]:
        raise ValueError("Cross-scenario reviewed rule evidence is missing")
    audit_evidence = list(dict.fromkeys(
        [*annual_pairs["evidence_ids"], *spouse["evidence_ids"]]
    ))
    if any(eid not in yearly["evidence"] and eid not in romance["evidence"]
           for eid in audit_evidence):
        raise ValueError("Cross-scenario review evidence is missing")
    relation_labels = {"six_harmony": "六合", "harm": "六害", "clash": "六冲"}
    cross_rule_audit = {
        "target_year": target_year,
        "flow_branch": target["branch"],
        "natal_day_branch": day_branch,
        "shared_relation_types": [hit["relation_type"] for hit in annual_day_hits],
        "shared_pair_count": len(annual_day_hits),
        "yearly_and_romance_agree": True,
        "independent_confirmations": False,
        "evidence_ids": audit_evidence,
        "source_rule_ids": list(dict.fromkeys(
            [*annual_pairs["rule_ids"], *spouse["reviewed_rule_ids"]]
        )),
        "reading": (
            f"{target_year}年地支{target['branch']}与原局日支{day_branch}的"
            + ("、".join(relation_labels[hit["relation_type"]] for hit in annual_day_hits)
               if annual_day_hits else "六合、六害、六冲零命中")
            + "，在流年和桃花夫妻宫两个入口的结构事实一致；"
            "它们复用同一套已审核规则，并非两份独立证据。"
            "不能由此推断婚期、事业、财运或实际应事。"
        ),
        "interpretation_allowed": False,
    }

    roots = strength["root_candidates"]["positions"]
    visible = strength["hidden_to_visible"]["positions"]
    month = strength["month_command"]
    root_description = (
        "、".join(f"{ {'year':'年','month':'月','day':'日','hour':'时'}[p['pillar']]}支"
                 f"{p['branch']}藏{p['hidden_stem']}" for p in roots)
        if roots else "当前四柱已核藏干中没有同五行通根候选"
    )
    relation_names = {"six_harmony": "六合", "harm": "六害", "clash": "六冲"}
    palace_description = (
        "、".join(relation_names[hit["relation_type"]] for hit in spouse_hits)
        if spouse_hits else "未命中已审核的六合、六害、六冲"
    )
    strength_context = {
        "month_branch": month["month_branch"],
        "month_hidden_stems": copy.deepcopy(month["hidden_stems"]),
        "root_candidates": copy.deepcopy(roots),
        "hidden_to_visible": copy.deepcopy(visible),
        "root_present_structurally": strength["root_candidates"]["present_structurally"],
        "reading": (
            f"月支为{month['month_branch']}，藏干为{'、'.join(month['hidden_stems'])}；"
            f"通根位置观察：{root_description}。"
            f"另观察到{len(visible)}处藏干与年、月、时天干同字显现。"
            "这些仅是已审核的位置事实，不等于得令、得势或根实际生效。"
        ),
        "classification": "unresolved",
        "boundary": "现有证据不能通用判定身强身弱、喜用神、格局或实际作用效力。",
        "evidence_ids": strength_evidence,
        "source_rule_ids": list(strength_rule_ids),
        "personal_prediction": False,
    }
    combined_evidence = list(dict.fromkeys(
        [*strength_evidence, *annual_career["evidence_ids"], *spouse_evidence,
         *audit_evidence]
    ))
    if any(eid not in evidence for eid in combined_evidence):
        raise ValueError("Cross-scenario integrated source evidence is missing")
    integration_provenance = {
        "source_scenarios": list(sections),
        "all_natal_charts_identical": True,
        "all_target_years_identical": True,
        "evidence_identity_conflicts": 0,
        "evidence_ids": list(combined_evidence),
        # Use an array of named scenario contributions, never evidence IDs
        # as JSON object keys: public_projection only remaps evidence_ids arrays.
        "evidence_contributions": [
            {"scenario": section_id,
             "evidence_ids": [eid for eid in combined_evidence
                              if section_id in evidence_sections[eid]]}
            for section_id in sections
        ],
        "independent_evidence_claim": False,
        "strength_classification_approved": False,
        # TJ-031.19 (E0427, Q3=A): the full 8-period timeline is
        # approved for this overview when a role is given; without
        # a role there is no direction and no timeline.
        "dayun_timeline_approved": traditional_role is not None,
        "interpretation_allowed": False,
        "scope": "cross_scenario_source_identity_and_composition_only",
    }
    integrated_reading = {
        "target_year": target_year,
        "headline": f"{target_year}年 · 命局与流年联合观察",
        "foundation": strength_context["reading"],
        "career": annual_career["year_context"] + annual_career["natal_context"],
        "romance": (
            f"日支{spouse['natal_day_branch']}与{target_year}年地支"
            f"{spouse['target_year_branch']}核对后：{palace_description}；"
            f"咸池年支与日支双基准中有{romance_activation_count}项结构命中。"
            "这些不是正缘、婚期或感情走向判断。"
        ),
        "cross_rule": cross_rule_audit["reading"],
        # TJ-031.19 (E0427, Q3=A): with a role the full 8-period
        # timeline is presented via the life presentation below
        # (intervals only, no starting ages, no cross-layer
        # efficacy); the legacy dayun_presentation field stays
        # first-period-trimmed. Without a role no dayun is
        # presented; selecting a role presents the full timeline.
        # (The E0362 "尚未批准接入本总览" wording is superseded
        # by this adjudication: the timeline IS now approved for
        # this overview, role-gated.)
        "dayun": (
            "已按所选传统口径呈现完整 8 运大运时间线（方向与交运区间，"
            "两口径分立，见人生总览呈现）；每运只给交运区间，不折算"
            "起运岁数或日期；岁运效力仍无完成审核的生产规则，本总览"
            "不推算或伪造大运时间线。"
            if traditional_role is not None else
            "大运方向与起运换算已有完成审核的注册规则（方向据三命分段；"
            "起运换算有三命、神峰两套口径分别注册，只给出交运时刻区间，"
            "不折算单点岁数或日期）；未选择传统口径，本总览不呈现大运，"
            "选定口径后呈现完整 8 运时间线；岁运效力仍无完成审核的"
            "生产规则，本总览不推算或伪造大运时间线。"
        ),
        "boundary": (
            "月令与通根候选、流年十神、夫妻宫关系属于不同传统观察层次；"
            "尚无证据将它们合成为事业、收入、婚恋吉凶或人生定论。"
        ),
        "evidence_ids": combined_evidence,
        "personal_prediction": False,
        "interpretation_level": "reviewed_cross_scenario_structure_only",
        # TJ-031.19 (E0427, Q3=A): mirrors the provenance flag --
        # True exactly when a role was given (see above).
        "dayun_timeline_approved": traditional_role is not None,
        "strength_classification_approved": False,
    }

    highlights = [
        {
            "id": "foundation",
            "title": "命盘基础",
            "text": f"四柱为{' · '.join(item['ganzhi'] for item in pillars)}；日主为{day_master['stem']}（{day_master['element']}，{day_master['polarity']}）。",
            "fact_paths": ["/profile/pillars", "/profile/day_master"],
        },
        {
            "id": "yearly",
            "title": f"{target_year} 年结构",
            "text": f"{target_year} 干支为{target['ganzhi']}；流年天干{target['stem']}相对日主{day_master['stem']}为{target['stem_ten_god']}。",
            "fact_paths": ["/yearly/target_year/ganzhi", "/yearly/target_year/stem_ten_god"],
        },
        {
            "id": "romance",
            "title": "桃花结构",
            "text": (
                f"年支基准咸池目标为{romance_result['xianchi']['targets']['year_branch']}，"
                f"日支基准目标为{romance_result['xianchi']['targets']['day_branch']}；"
                f"{target_year} 年地支{romance_result['target_year']['branch']}命中 {romance_activation_count} 个基准。"
            ),
            "fact_paths": ["/romance/xianchi/targets", "/romance/target_year_activation"],
        },
        {
            "id": "career",
            "title": "事业财运结构",
            "text": (
                f"{target_year} 流年天干{career_result['target_year']['stem']}对应"
                f"{career_result['target_year']['stem_ten_god']}，归入"
                f"{career_result['target_year']['structure_group_label'] or '未分组'}结构。"
            ),
            "fact_paths": ["/career/target_year/stem_ten_god", "/career/target_year/structure_group"],
        },
    ]

    # TJ-025.2: unified per-dimension condition markers, derived here from
    # the same structures as the prose exits above. They are built only
    # after every fail-closed check has passed, so a rejected composition
    # never carries markers (or any other part of the report).
    condition_markers = _life_condition_markers(
        strength_context=strength_context,
        cross_rule_audit=cross_rule_audit,
        integration_provenance=integration_provenance,
        integrated_reading=integrated_reading,
        annual_career_evidence_ids=annual_career["evidence_ids"],
        # The spouse dimension rests on the reviewed rule evidence behind
        # the spouse-palace computation plus any hit evidence; a zero-hit
        # year is itself a presented structural fact and must not flip the
        # marker to not_available.
        spouse_evidence_ids=spouse["evidence_ids"],
    )

    rule_matches = []
    trace = []
    for section_id, section in (
        ("profile", profile),
        ("yearly", yearly),
        ("romance", romance),
        ("career", career),
    ):
        for rule in section["rule_matches"]:
            item = copy.deepcopy(rule)
            item["scenario_section"] = section_id
            rule_matches.append(item)
        for step in section["trace"]:
            item = copy.deepcopy(step)
            item["scenario_section"] = section_id
            trace.append(item)

    # T-D1 (E0409, trim fixed E0410): hoist the career section's
    # first-period dayun presentation to this report's top level
    # (computed once, by the career section above, from this
    # request's own birth instant and role -- the same trimmed
    # object is embedded in the career section below, so the two
    # can never disagree). TJ-031.19 (E0427, Q3=A): the legacy
    # field stays first-period-trimmed; the full 8-period timeline
    # is presented via the life presentation below, and the three
    # dayun_timeline_approved flags are True exactly when a role
    # was given.
    dayun_presentation = career["result"].get("dayun_presentation")
    # TJ-0422 phase 2: lift the three adjudicated presentations
    # from this request's own bazi-profile section -- the same
    # validated objects the profile gate built, never recomputed
    # here. The career section below carries its own equal copy
    # (it lifts from its own profile call for the same birth);
    # the two must agree exactly. The old factor display in
    # profile.strength_context is untouched by this lift.
    strength_presentation = profile["result"]["strength_presentation"]
    xiyong_presentation = profile["result"]["xiyong_presentation"]
    pattern_presentation = profile["result"]["pattern_presentation"]
    envelope = {
        "scenario_id": "life",
        "status": "production_limited",
        "public_release": False,
        "deterministic": True,
        "result": {
            "report_version": "life-overview-v1",
            "target_year": target_year,
            "highlights": highlights,
            "profile": {
                "pillars": copy.deepcopy(pillars),
                "day_master": copy.deepcopy(day_master),
                "strength_context": strength_context,
            },
            "integrated_reading": integrated_reading,
            "condition_markers": condition_markers,
            "cross_rule_audit": cross_rule_audit,
            "integration_provenance": integration_provenance,
            "yearly": copy.deepcopy(yearly["result"]),
            "romance": copy.deepcopy(romance["result"]),
            "career": copy.deepcopy(career["result"]),
            "release_scope": "deterministic_aggregate_only",
            "strength_presentation": strength_presentation,
            "xiyong_presentation": xiyong_presentation,
            "pattern_presentation": pattern_presentation,
            **({"dayun_presentation": dayun_presentation}
               if dayun_presentation is not None else {}),
        },
        "rule_matches": rule_matches,
        "trace": trace,
        "evidence": evidence,
        "warnings": _dedupe_strings(
            profile["warnings"] + yearly["warnings"] + romance["warnings"] + career["warnings"]
        ),
        "limitations": _dedupe_strings([
            "人生总览只聚合已经通过校验的结构事实，不新增任何吉凶、性格或人生事件推断。",
            "八字旺衰、喜用、格局与大运真实起运仍未获得生产审核，报告不得给出这些结论。",
            *profile["limitations"],
            *yearly["limitations"],
            *romance["limitations"],
            *career["limitations"],
            "AI 不参与本总览计算。",
        ]),
    }
    # TJ-031.25 R8/R11: the year-layer facts from this overview's
    # own unified entry, projected to their public shapes (same
    # values the career section already carries from its own entry).
    if _assembly is not None:
        if _assembly.get("annual_xiyong") is not None:
            envelope["result"]["annual_xiyong"] = public_annual_xiyong(
                _assembly["annual_xiyong"])
        if _assembly.get("flow_boundary") is not None:
            envelope["result"]["flow_boundary"] = public_flow_boundary(
                _assembly["flow_boundary"])
        if _assembly.get("current_period") is not None:
            envelope["result"]["current_period"] = copy.deepcopy(
                _assembly["current_period"])
        else:
            envelope["result"]["current_period"] = {
                "variant": CURRENT_PERIOD_VARIANT,
                "observation": _assembly.get("observation"),
                "observation_kind": _assembly.get("observation_kind"),
                "method": "sanming",
                "status": "not_assembled",
                "period_index": None,
                "candidate_period_indices": None,
                "period_ganzhi": None,
                "basis": "未选传统口径或大运未装配：当期运暂不可判。",
                "scope": ("当期运只按交运区间定位：只给区间与序号，不折算起运岁数，"
                                      "不给单点交运日期。"),
            }
    else:
        envelope["result"]["current_period"] = {
            "variant": CURRENT_PERIOD_VARIANT,
            "observation": None,
            "method": "sanming",
            "status": "not_assembled",
            "period_index": None,
            "candidate_period_indices": None,
            "period_ganzhi": None,
            "basis": "统一装配未建成：当期运暂不可判。",
            "scope": ("当期运只按交运区间定位：只给区间与序号，不折算起运岁数，"
                                  "不给单点交运日期。"),
        }
    # TJ-031.19 (E0427, Q3=A): attach the plain-language life
    # presentation, reusing the sibling presentations built by
    # this request's own sections (bazi theme from the unified
    # trim, career theme from the career section, romance theme
    # from the romance section already built above -- _life calls
    # _romance without a role, so no pairing is ever rebuilt
    # here). The full dayun gate is recomputed once here from the
    # same birth instant, zone and role the career section already
    # ran -- a deterministic local recomputation of the same gate,
    # not a separate engine. The builder fails the request on any
    # drift (fail-closed).
    _full_dayun = None
    if traditional_role is not None:
        _full_dayun = _dayun_public_gate(
            birth_value, birth_zone, traditional_role)
    envelope["result"]["life_presentation"] = build_life_presentation(
        envelope,
        life_trim=_trim,
        combination=(_assembly.get("combination")
                     if _assembly is not None else None),
        full_dayun_presentation=_full_dayun,
        romance=romance["result"]["romance_presentation"],
        annual_xiyong=envelope["result"].get("annual_xiyong"),
        flow_boundary=envelope["result"].get("flow_boundary"),
        current_period=envelope["result"].get("current_period"),
        annual_xiyong_contract=(_assembly.get("annual_xiyong")
                                if _assembly is not None else None))
    return envelope


_EXECUTORS = {
    "bazi-profile": _bazi_profile,
    "question": _question,
    "daily": _daily,
    "weekly": _weekly,
    "monthly": _monthly,
    "yearly": _yearly,
    "romance": _romance,
    "career": _career,
    "compatibility": _compatibility,
    "life": _life,
}


# TJ-031.19 (E0427): the true-solar comparison scenario.
#
# Deliberately NOT a SCENARIOS registry entry and NOT in _EXECUTORS:
# it is a research sub-feature of the bazi-profile page (the
# on-demand "真太阳时对照" section), not a standalone product
# scenario -- it has no page and no route of its own, and the
# registry is pinned by test_b016_scenario_gate_table to exactly
# the page-bearing scenarios (one gate-table row, one real page and
# one key spec per registry id). Registering it there would force
# a fictitious page/route into the admin gate tables. The public
# scenario endpoint (api.py) dispatches scenario_id "true-solar"
# here directly; the rest of that handler (unverified-period
# boundary, public projection, response shape) is shared with the
# registered scenarios. GET /api/v1/scenarios therefore does not
# list it, and the internal /scenarios/execute endpoint does not
# execute it either -- the comparison is served only through the
# public scenario endpoint, as a research-only record.
#
# The executor itself is a thin contract shell around the existing
# research entry: it validates the closed input contract, calls
# research_dual_time_chart (which owns the solar-time math, the
# tzdb resolution/validation and every fail-closed check), and
# returns the record untouched inside the envelope. The default
# charting path is never touched -- this scenario never changes
# the standard chart; it only returns the comparison. The record
# carries research_only=True, public=False, ai=False throughout,
# and the public projection (public_projection.py) releases only
# the allowlisted fields of it (see bazi_true_solar_public.py).
def execute_true_solar_scenario(inputs):
    """Run the true-solar comparison for one birth instant.

    Input contract (closed -- anything else is rejected):
    required ``value`` (birth datetime string, timezone-aware),
    ``longitude_deg`` (number in [-180, 180]); optional exactly
    one time-zone source, ``tz_name`` (IANA zone, resolved and
    validated against tzdb for the instant) or ``tz_offset``
    (explicit hours, whole minutes, [-12, +14]). The underlying
    research entry raises ValueError on every invalid input
    (naive/malformed birth, out-of-range longitude, unknown zone,
    LMT-era zone, tzdb mismatch, missing zone source) -- the
    request fails closed with no partial or fabricated result.
    """
    # Imported here, not at module level: the research entry's
    # import chain reaches the calendar module (lunar_python),
    # which this module's top-level import surface does not carry.
    from .bazi_true_solar_chart import research_dual_time_chart
    _require_with_optional(
        inputs, ["value", "longitude_deg"], ["tz_name", "tz_offset"])
    value = inputs["value"]
    longitude_deg = inputs["longitude_deg"]
    if not isinstance(value, str):
        raise ValueError(
            "true-solar value must be a birth datetime string")
    if isinstance(longitude_deg, bool) \
            or not isinstance(longitude_deg, (int, float)):
        raise ValueError("longitude_deg must be a number of degrees")
    tz_name = inputs.get("tz_name")
    tz_offset = inputs.get("tz_offset")
    if tz_name is not None and not isinstance(tz_name, str):
        raise ValueError("tz_name must be an IANA zone name string")
    if tz_offset is not None and (
            isinstance(tz_offset, bool)
            or not isinstance(tz_offset, (int, float))):
        raise ValueError("tz_offset must be hours as a number")
    record = research_dual_time_chart(
        value, longitude_deg, tz_name=tz_name, tz_offset=tz_offset)
    return {
        "scenario_id": "true-solar",
        "status": "production_limited",
        "public_release": False,
        "deterministic": True,
        "result": {
            "release_scope": "true_solar_comparison_only",
            "true_solar_comparison": record,
        },
        "rule_matches": [],
        "trace": [{"step": "true_solar_comparison"}],
        "evidence": {},
        "warnings": [],
        "limitations": [
            "真太阳时对照是研究入口（true-solar-chart-research-v1）："
            "同一出生时刻按标准时间与真太阳时两种口径排盘对照，"
            "只作研究比较，不替换公开排盘；不作任何古典结论。",
            "AI 不参与本对照计算。",
        ],
    }


def execute_dayun_scenario(inputs):
    """Run the dayun presentation for one birth instant and one role.

    TJ-031.25 R9 independent interface (user decision 2026-12-06):
    the yearly page must locate its year inside the dayun timeline
    without first visiting the bazi page, and the yearly scenario
    itself still rejects traditional_role (G10 contract-bound
    scenarios) and carries no dayun. This dedicated sub-function is
    the independent path: it takes the birth instant plus the
    explicitly selected traditional role and returns exactly the
    already-adjudicated public dayun presentation -- nothing else.

    Input contract (closed -- anything else is rejected):
    required ``birth_value`` (birth datetime string, timezone-aware),
    required ``traditional_role`` ("male" or "female", the direction
    of the dayun sequence); optional ``birth_zone`` (IANA zone). The
    role is never stored, defaulted, or inferred: it must arrive
    explicitly on every call. The underlying gate raises ValueError
    on every invalid input -- the request fails closed with no
    partial or fabricated result. No chart, no combination, no
    verdict is computed or returned here; the yearly page calls this
    interface directly and locates its year from the returned
    intervals only.
    """
    _require_with_optional(
        inputs, ["birth_value", "traditional_role"], ["birth_zone"])
    birth_value = inputs["birth_value"]
    traditional_role = inputs["traditional_role"]
    birth_zone = inputs.get("birth_zone")
    if not isinstance(birth_value, str):
        raise ValueError("dayun birth_value must be a birth datetime string")
    if traditional_role not in ("male", "female"):
        raise ValueError("dayun traditional_role must be male or female")
    if birth_zone is not None and not isinstance(birth_zone, str):
        raise ValueError("dayun birth_zone must be an IANA zone name string")
    presentation = _dayun_public_gate(
        birth_value, birth_zone, traditional_role)
    return {
        "scenario_id": "dayun",
        "status": "production_limited",
        "public_release": False,
        "deterministic": True,
        "result": {
            "release_scope": "dayun_presentation_only",
            "dayun_presentation": presentation,
        },
        "rule_matches": [],
        "trace": [{"step": "dayun_public_presentation"}],
        "evidence": {},
        "warnings": [],
        "limitations": [
            "大运呈现只取已公开的大运时间轴：同一出生时刻按显式选择的"
            "传统口径（男/女）定位八运，不另行排盘、不作任何古典结论。",
            "流年场景本身仍不接受传统口径、不携带大运；流年页直接调用"
            "本接口获取大运，不再依赖八字页会话缓存。",
            "AI 不参与本接口计算。",
        ],
    }


def execute_scenario(scenario_id, inputs):
    """Run one scenario request inside a unified-compute request scope.

    This is the single choke point every scenario passes through
    (both API endpoints reach it via ``run_in_threadpool``), so the
    scope is entered here, synchronously, in the same thread that
    performs the computation: no cross-thread contextvars propagation
    is relied on. One request gets one fresh scope — its
    ``assemble_birth`` / ``assemble_pair`` / ``cached_execute`` calls
    share that request's caches and nothing is retained afterwards
    (the scope evicts everything on exit, including on exception).
    A caller that already entered a scope (e.g.
    ``build_life_presentation_for``) is reused instead of nested, so
    a multi-step request shares one cache instead of recomputing per
    step. Unknown / not-yet-executable scenarios are rejected before
    any scope is entered.
    """
    if scenario_id not in _BY_ID:
        raise ValueError("Unknown scenario")
    if scenario_id not in _EXECUTORS:
        raise ValueError("Scenario is not executable yet")
    if unified_compute_request_scope_active():
        return _EXECUTORS[scenario_id](inputs)
    with unified_compute_request_scope():
        return _EXECUTORS[scenario_id](inputs)
