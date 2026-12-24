"""Daily-linkage facts (B2, TJ-031.27, E0436).

Pure fact builders for the daily scenario's cross-layer linkage. Every
function here reports structure only: no strength, no useful-god
derivation, no luck, no auspicious/inauspicious wording, no择日.

The one hard rule this module exists to enforce: a flow year / flow
month for a *day-level* observation is derived from the actual
observation instant (its Li Chun interval / its solar-term month),
never from a fixed July 1 reference instant. July 1 sampling is a
year-level convention for an explicitly supplied target year; applied
to a day-level observation it would attribute every pre-Li-Chun day
to the wrong solar-term year (e.g. 2026-01-15 would read 丙午 instead
of 乙巳). When no observation instant is available the caller must
report uncertain / refuse; this module never invents one.
"""

import importlib
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from .bazi_annual_reference import _li_chun_of
from .bazi_core import reviewed_branch_pair_relations, stem_five_combination
# ten_god_for is the local ten-god implementation, documented as the
# same determination as bazi_core.ten_god; unlike the latter it needs
# no sealed canonical file, so the observation-instant attribution in
# this module stays verifiable in a public checkout.
from .bazi_xiyong_engine import ten_god_for as ten_god
from .foundations import CYCLE
from .calendar import calendar, hour_pillar
from .calendar_tz import calendar_for_zone
from .foundations import BRANCHES, STEMS

VARIANT = "bazi-liuri-linkage-v1"

# Reviewed branch-relation rule ids, the same table
# ``_annual_branch_structure`` cites in scenario_engine.py.
BRANCH_RELATION_RULE_IDS = {
    "six_harmony": "bazi.phase2.branch_six_harmonies",
    "harm": "bazi.phase2.branch_six_harms",
    "clash": "bazi.phase2.branch_six_clashes",
}

# 子时 hours (23:00-00:59). Day attribution for these hours is
# unadjudicated (Q6 A): the hour layer reports uncertain and computes
# no hour facts for them, instead of defaulting to midnight.
ZI_HOURS = (23, 0)

# B1 entry point, per b1-liuyue-scheme.md section 3.1. B1 had not
# merged when B2 was written, so the flow-month dimension resolves
# through this hook and reports pending_b1_rebase until it lands.
_FLOW_MONTH_MODULES = (".bazi_annual_reference", ".bazi_liuyue")
_FLOW_MONTH_FUNCTION = "flow_month_interval"


def _fail(message):
    raise ValueError(message)


def _require_stem(value, label):
    if type(value) is not str or value not in STEMS:
        _fail("%s must be one heavenly stem" % label)


def _require_branch(value, label):
    if type(value) is not str or value not in BRANCHES:
        _fail("%s must be one earthly branch" % label)


def flow_year_for_observation(observation, *, day_master):
    """Flow-year ganzhi for an actual observation instant.

    Primary source: the pinned calendar's exact year ganzhi at the
    instant. Cross-check: the Li Chun interval containing the instant
    (provider instants via ``_li_chun_of``) must carry the same ganzhi
    per the sexagenary cycle ``CYCLE[(year-4)%60]`` -- the same check
    ``annual_lichun_boundaries`` performs, done here without its
    ten-god call so this attribution stays verifiable in a public
    checkout (the sealed suite cross-checks this function against
    ``annual_lichun_boundaries`` directly). Any disagreement fails
    closed. Years whose containing interval cannot be computed
    (observation after Li Chun 2099: the provider range ends at 2099)
    still return the calendar value, flagged
    ``boundary_cross_checked=False`` -- the calendar value itself is
    provider-computed, the flag only records the missing cross-check.
    """
    _require_stem(day_master, "day_master")
    if not isinstance(observation, datetime) or observation.tzinfo is None:
        _fail("observation must be a timezone-aware datetime")
    china = observation.astimezone(ZoneInfo("Asia/Shanghai"))
    cal = calendar(observation)
    ganzhi = cal["year_ganzhi"]
    checked = False
    lichun_interval = None
    lichun_year = None
    for year in (china.year, china.year - 1):
        if not 1900 <= year <= 2098:
            continue
        start = _li_chun_of(year)
        end = _li_chun_of(year + 1)
        if start <= observation < end:
            if CYCLE[(year - 4) % 60] != ganzhi:
                _fail("Calendar year ganzhi disagrees with "
                      "Li Chun boundary")
            checked = True
            lichun_year = year
            lichun_interval = {
                "start_inclusive": start.isoformat(),
                "end_exclusive": end.isoformat(),
            }
            break
    return {
        "flow_year": lichun_year,
        "ganzhi": ganzhi,
        "stem": ganzhi[0],
        "branch": ganzhi[1],
        "stem_ten_god": ten_god(day_master, ganzhi[0]),
        "derivation": "observation_instant",
        "derivation_note": ("流年按实际观察时间所属立春区间确定；"
                            "未使用固定 7 月 1 日参考值。"),
        "observation_instant": observation.isoformat(),
        "lichun_interval": lichun_interval,
        "boundary_cross_checked": checked,
        "calendar_provider": cal["calendar_provider"],
    }


def stem_pair_fact(day_stem, flow_stem):
    """Five-combination / same-stem fact for one day-stem/flow-stem pair.

    A single pair object, not a hit list: ``matched`` False is itself
    the fact (no five-combination), not an omission. Five-combination
    carries no reviewed Phase2 rule object of its own, so ``rule_id``
    is None (the spouse-star pairing precedent in scenario_engine.py);
    the fact is the reviewed canonical table lookup.
    """
    _require_stem(day_stem, "day_stem")
    _require_stem(flow_stem, "flow_stem")
    combo = stem_five_combination(day_stem, flow_stem)
    return {
        "day_stem": day_stem,
        "flow_stem": flow_stem,
        "five_combination": {
            "matched": combo["matched"],
            "stems": list(combo["stems"]),
            "traditional_result_element":
                combo["traditional_result_element"],
            "transformation_effectiveness_assessed": False,
            "rule_id": None,
        },
        "same_stem": day_stem == flow_stem,
    }


def branch_citations_from_natal(natal):
    """Per-kind evidence ids for the reviewed branch relations.

    Same fail-closed contract as ``_annual_branch_structure``: a
    missing or unresolvable reviewed relation rule fails instead of
    degrading to uncited hits.
    """
    by_rule = {row["rule_id"]: row for row in natal["rule_matches"]}
    citations = {}
    for kind, rule_id in BRANCH_RELATION_RULE_IDS.items():
        matched = by_rule.get(rule_id)
        if not matched or matched.get("matched") is not True \
                or not matched.get("evidence_ids"):
            _fail("Reviewed branch relation evidence is missing")
        if any(eid not in natal["evidence"]
               for eid in matched["evidence_ids"]):
            _fail("Reviewed branch citation was not resolved")
        citations[kind] = list(matched["evidence_ids"])
    return citations


def branch_pair_hits(day_branch, flow_branch, *, citations):
    """Hit-only rows for one day-branch/flow-branch pair.

    Only six-harmony / harm / clash rows that actually hit are
    returned; a pair with no relation yields ``[]``. Each hit carries
    its reviewed rule id and evidence ids, exactly as
    ``_annual_branch_structure`` rows do.
    """
    _require_branch(day_branch, "day_branch")
    _require_branch(flow_branch, "flow_branch")
    hits = []
    for relation in reviewed_branch_pair_relations(
            day_branch, flow_branch):
        kind = relation["kind"]
        row = {
            "relation_type": kind,
            "rule_id": BRANCH_RELATION_RULE_IDS[kind],
            "day_branch": day_branch,
            "flow_branch": flow_branch,
            "branches": list(relation["branches"]),
            "evidence_ids": list(citations[kind]),
        }
        if kind == "six_harmony":
            row["traditional_result_element"] = \
                relation["traditional_result_element"]
            row["transformation_effectiveness_assessed"] = False
        hits.append(row)
    return hits


def hour_branch_for_hour(target_hour):
    """Earthly branch for an explicitly given observation hour.

    ``target_hour`` is an hour of day (0-23). 子时 (23, 0) returns
    None: day attribution for zi hours is unadjudicated, so no hour
    branch is derived for them. Any other type or range fails closed.
    """
    if type(target_hour) is not int or not 0 <= target_hour <= 23:
        _fail("target_hour must be an integer hour from 0 through 23")
    if target_hour in ZI_HOURS:
        return None
    return BRANCHES[((target_hour + 1) // 2) % 12]


def hour_facts(day_stem, day_master, target_hour):
    """Hour-layer structure facts for one explicitly given hour.

    Returns ``{"status": "not_provided"}`` when no hour was given,
    ``{"status": "uncertain_zi_hour"}`` for 子时, and otherwise the
    hour ganzhi (五鼠遁) and the hour-stem ten god. Branch pairings
    of the hour branch (against natal / day / flow-year / flow-month
    branches) are built by the caller, which owns the citations.
    """
    if target_hour is None:
        return {"status": "not_provided"}
    hour_branch = hour_branch_for_hour(target_hour)
    if hour_branch is None:
        return {
            "status": "uncertain_zi_hour",
            "target_hour": target_hour,
            "note": ("所给时辰为子时（23:00-00:59），日子归属未裁定，"
                     "时辰层不作时干支推导。"),
        }
    _require_stem(day_stem, "day_stem")
    _require_stem(day_master, "day_master")
    hour_ganzhi = hour_pillar(day_stem, hour_branch)
    return {
        "status": "computed",
        "target_hour": target_hour,
        "hour_branch": hour_branch,
        "hour_ganzhi": hour_ganzhi,
        "hour_stem": hour_ganzhi[0],
        "hour_stem_ten_god": ten_god(day_master, hour_ganzhi[0]),
        "note": "时辰结构事实；不作择时、不作时辰吉凶。",
    }


def _load_flow_month_interval():
    for module_name in _FLOW_MONTH_MODULES:
        try:
            module = importlib.import_module(module_name, __package__)
        except ImportError:
            continue
        func = getattr(module, _FLOW_MONTH_FUNCTION, None)
        if callable(func):
            return func
    return None


def resolve_flow_month(observation):
    """Flow month for an observation instant, via the B1 hook.

    B1 (``flow_month_interval(year, month_branch)``) had not merged
    when B2 was written, so until it lands this returns
    ``{"status": "pending_b1_rebase"}`` and no month facts are
    fabricated. Once B1 lands, the interval containing the observation
    instant is selected (both the observation's Gregorian year and the
    previous year are tried, so either year convention resolves), and
    its ganzhi must agree with the calendar's month ganzhi at the
    instant; any mismatch or unresolvable shape degrades this
    dimension to ``unresolved`` with a named reason instead of
    failing the whole daily request.
    """
    if (not isinstance(observation, datetime) or observation.tzinfo is None
            or observation.utcoffset() is None):
        _fail("observation must be a timezone-aware datetime")
    func = _load_flow_month_interval()
    if func is None:
        return {
            "status": "pending_b1_rebase",
            "note": ("流月区间函数（B1 flow_month_interval）尚未合并，"
                     "流日×流月对照待 rebase 后接线，本维当前未列。"),
        }
    china = observation.astimezone(ZoneInfo("Asia/Shanghai"))
    # Keep the original instant for half-open interval containment;
    # the pinned provider attribution itself is at whole-second precision.
    cal = calendar_for_zone(china.replace(microsecond=0).isoformat(),
                            "Asia/Shanghai")
    month_ganzhi = cal["month_ganzhi"]
    month_branch = month_ganzhi[1]
    observation_utc = observation.astimezone(timezone.utc)
    last_error = None
    for year in (china.year, china.year - 1):
        try:
            interval = func(year, month_branch)
        except Exception as exc:  # noqa: BLE001 - hook is provisional
            last_error = str(exc)[:200]
            continue
        if not isinstance(interval, dict):
            last_error = "flow_month_interval returned a non-mapping"
            continue
        try:
            start = datetime.fromisoformat(
                interval["start_inclusive"])
            end = datetime.fromisoformat(interval["end_exclusive"])
            ganzhi = interval["ganzhi"]
            if start.utcoffset() is None or end.utcoffset() is None:
                raise ValueError("interval endpoints must be timezone-aware")
            start_utc = start.astimezone(timezone.utc)
            end_utc = end.astimezone(timezone.utc)
        except (KeyError, TypeError, ValueError) as exc:
            last_error = "flow_month_interval shape drifted: %s" % exc
            continue
        if ganzhi != month_ganzhi:
            last_error = ("flow month interval ganzhi disagrees with "
                          "the calendar month ganzhi at the instant")
            continue
        if start_utc <= observation_utc < end_utc:
            return {
                "status": "resolved",
                "month_ganzhi": ganzhi,
                "stem": ganzhi[0],
                "branch": ganzhi[1],
                "start_inclusive": interval["start_inclusive"],
                "end_exclusive": interval["end_exclusive"],
                "derivation": "observation_instant",
                "derivation_note": ("流月按实际观察时间所属节气月区间确定；"
                                    "未使用固定 7 月 1 日参考值。"),
                "calendar_provider": cal["calendar_provider"],
            }
    return {
        "status": "unresolved",
        "reason": last_error or "no containing flow-month interval",
        "note": "流月区间未能确定，本维未列；不以公历月冒充节气月。",
    }
