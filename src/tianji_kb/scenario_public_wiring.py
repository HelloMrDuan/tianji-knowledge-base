"""TJ-031.25 (R7-R11): public-shape wiring for already-computed abilities.

This module is the single home of the R7-R11 public projections: it
turns research-only blocks that the unified entry already assembled
(``combine()``, ``evaluate_annual_xiyong``,
``annual_lichun_boundaries``)
into the exact public shapes scenario results and presentation
builders may carry. It computes NOTHING new: no strength
classification, no pattern verdict, no useful god, no dayun age or
single handover date, no efficacy judgment, no fortune prediction.

The R12 branch-punishment projector below is retained as unwired
capability only (2026-12-05 adjudication item 4 withdrew the public
wiring): no public scene consumes it and no punishment fact reaches
any public envelope.

Governance, enforced here (fail-closed ``ValueError`` on any drift):

* ``combine()``: ``overall_effect`` must stay None on the top level
  and inside ``effects``; the cross-layer efficacy registry must stay
  empty (``status == "no_reviewed_rules"``, ``rules_registered ==
  []``); conditional conclusions are carried as existence facts only.
  The ``strength`` / ``pattern`` / ``xiyong`` consumption blocks of
  the raw combination are NEVER projected (they are research
  consumption summaries, not public facts).
* ``annual_xiyong``: only the existence对照 (whether the flow stem
  matches a natal-system stem) is projected; ``derivation`` and
  ``unified_verdict`` must stay None. This is NOT an annual-yongshen
  derivation (TJ-023.3 stays blocked) and the field/scope names say
  so. The fuyi modern candidate-stem list is dropped (it is a
  research column, banned from career presentation content).
* ``flow_boundary``: only the Li Chun interval facts for the target
  year are projected (instants, ganzhi, ten god); the one-second
  probe fields and the ``None`` luck/efficacy placeholders are
  dropped. No boundary is derived here.
* Branch-punishment projection (R12, WITHDRAWN from public scenes
  2026-12-05, adjudication item 4): the projector below is retained
  as unwired capability only -- no public scene consumes it and no
  punishment fact reaches any public envelope. It still enforces a
  facts-only shape (the three structural fact kinds with internal
  ``evidence_refs`` stripped, ``names`` None, no verdict / valence
  / degree / score / group name) for any future adjudicated use.
* Internal identifiers never leak: ``rule_ids`` / ``evidence_ids`` /
  ``evidence_refs`` are stripped from every projected row, so the
  public projection's aliasing can never turn them into dangling or
  unstable references.

``locate_current_period`` (R11) locates an explicit observation
instant inside a Sanming 8-period start-interval alignment. It only
reads intervals, never derives a start age or a single handover
date: a period is ``determined`` only when the observation instant
is on/after that period's latest start bound and before the next
period's earliest start bound; inside any start-uncertainty window
the answer is ``handover_ambiguous`` with both candidates; before
the first period's earliest bound it is ``before_first_period``.
"""

import copy
from datetime import datetime, time as _time

from .bazi_combination_engine import (
    CONDITIONAL_VERDICTS,
    FLOW_BOUNDARY_VARIANT,
    VARIANT as COMBINATION_VARIANT,
)
from .bazi_xiyong_engine import ANNUAL_CONTRACT_VARIANT

CURRENT_PERIOD_VARIANT = "bazi-dayun-current-period-v1"
OBSERVATION_REFERENCE_TIME = "12:00:00+08:00"

# R7: at most this many structural-relation rows per scope are carried
# into a presentation (mirrors the career presentation's
# _MAX_CONDITIONAL_CARRIED = 12 for conditional conclusions).
MAX_SCOPE_ROWS_CARRIED = 12

_REMAINING_SCOPES = (
    "flow_x_natal", "dayun_x_flow", "dayun_x_flow_x_natal")


def _fail(message):
    raise ValueError("Quality wiring rejected: " + message)


def _require_mapping(value, label):
    if not isinstance(value, dict):
        _fail(label + " must be a mapping")
    return value


def _require_str(mapping, key, label):
    value = mapping.get(key)
    if not isinstance(value, str) or not value:
        _fail(label + " must be a non-empty string")
    return value


# ---------------------------------------------------------------------------
# Observation instant (R9/R11): explicit only, never implicit "today".
# ---------------------------------------------------------------------------

def parse_observation_instant(value):
    """Parse an explicit observation instant.

    Accepts a ``YYYY-MM-DD`` date (read as 12:00 Asia/Shanghai, the
    same noon convention the scenarios use for their July 1 flow-year
    reference) or a timezone-aware ISO datetime string. A naive
    datetime, an unparseable value, or any other type fails closed.
    Returns an aware :class:`datetime`.
    """
    if not isinstance(value, str) or not value:
        _fail("observation_date must be a YYYY-MM-DD date or an "
              "ISO datetime string with a timezone")
    if len(value) == 10:
        try:
            parsed_date = datetime.strptime(value, "%Y-%m-%d").date()
        except ValueError:
            _fail("observation_date must be YYYY-MM-DD or ISO datetime")
        from zoneinfo import ZoneInfo

        return datetime.combine(
            parsed_date, _time(12, 0, 0),
            tzinfo=ZoneInfo("Asia/Shanghai"))
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        _fail("observation_date must be YYYY-MM-DD or ISO datetime")
    if parsed.tzinfo is None:
        _fail("observation_date must carry a timezone offset")
    return parsed


def observation_reference_for_target_year(target_year):
    """The scenario's own flow-year reference instant for a target year.

    July 1, 12:00 Asia/Shanghai -- the same reference instant the
    scenarios already use to sample the target year's ganzhi. It is
    derived from the explicit ``target_year`` input, never from the
    current date, so the current-period location stays deterministic
    for a given request.
    """
    if type(target_year) is not int or not 1900 <= target_year <= 2100:
        _fail("target_year must be an integer from 1900 through 2100")
    return datetime.fromisoformat(
        "%04d-07-01T%s" % (target_year, OBSERVATION_REFERENCE_TIME))


# ---------------------------------------------------------------------------
# R11: locate the current period inside a Sanming interval alignment.
# ---------------------------------------------------------------------------

def locate_current_period(rows, observation):
    """Locate ``observation`` (aware datetime) in Dayun start intervals.

    ``rows`` is a list of ``{"period_index": int, "start_interval":
    {"earliest": iso, "latest": iso} | None}`` -- the shape both
    ``classical_dayun_timeline``'s ``sequence_time_alignment`` and the
    validated public dayun presentation's Sanming entries carry. An
    optional ``candidate_ganzhi`` / ``ganzhi`` key is echoed as
    ``period_ganzhi`` for the determined period.

    A period is possible at the observation instant when its start
    could already have happened (``earliest <= observation``) and the
    next period's start could still be ahead (``observation <
    latest`` of the next period's start interval); the last period is
    open-ended. Exactly one possible period means ``determined``;
    more than one means ``handover_ambiguous`` (the observation falls
    inside a start-uncertainty window); none means
    ``before_first_period``. A missing interval anywhere means
    ``unresolved``. No start age and no single handover date are ever
    computed: the returned dict carries no age or date key at all --
    the ``scope`` string states the interval-only guarantee in prose.
    """
    if not isinstance(rows, list) or not rows:
        _fail("dayun alignment rows must be a non-empty list")
    if not isinstance(observation, datetime) or observation.tzinfo is None:
        _fail("observation must be a timezone-aware datetime")
    parsed = []
    for row in rows:
        if not isinstance(row, dict):
            _fail("dayun alignment row must be a mapping")
        index = row.get("period_index")
        if type(index) is not int or not 1 <= index <= 12:
            _fail("dayun period_index must be an integer from 1 to 12")
        interval = row.get("start_interval")
        if interval is None:
            parsed.append((index, None, None, row))
            continue
        if not isinstance(interval, dict):
            _fail("dayun start_interval must be a mapping or None")
        try:
            earliest = datetime.fromisoformat(interval["earliest"])
            latest = datetime.fromisoformat(interval["latest"])
        except (KeyError, TypeError, ValueError):
            _fail("dayun start_interval earliest/latest malformed")
        if earliest.tzinfo is None or latest.tzinfo is None \
                or not earliest <= latest:
            _fail("dayun start_interval is not an ordered aware interval")
        parsed.append((index, earliest, latest, row))
    indices = [index for index, _, _, _ in parsed]
    if len(set(indices)) != len(indices):
        _fail("dayun period_index duplicated")
    if any(earliest is None for _, earliest, _, _ in parsed):
        return {
            "variant": CURRENT_PERIOD_VARIANT,
            "observation": observation.isoformat(),
            "method": "sanming",
            "status": "unresolved",
            "period_index": None,
            "candidate_period_indices": None,
            "period_ganzhi": None,
            "basis": ("大运时间线未 resolved：至少一运无交运区间，"
                      "当期运暂不可判。"),
            "scope": ("当期运只按交运区间定位：只给区间与序号，不折算起运岁数，"
                                  "不给单点交运日期。"),
        }
    by_index = {index: (earliest, latest, row)
                for index, earliest, latest, row in parsed}
    ordered = sorted(by_index)
    possible = []
    for position, index in enumerate(ordered):
        earliest, _, _ = by_index[index]
        if earliest > observation:
            continue
        if position + 1 < len(ordered):
            _, next_latest, _ = by_index[ordered[position + 1]]
            if not observation < next_latest:
                continue
        possible.append(index)
    if not possible:
        first = ordered[0]
        earliest, _, _ = by_index[first]
        return {
            "variant": CURRENT_PERIOD_VARIANT,
            "observation": observation.isoformat(),
            "method": "sanming",
            "status": "before_first_period",
            "period_index": None,
            "candidate_period_indices": None,
            "period_ganzhi": None,
            "basis": ("观察时间 %s 早于第 1 运交运区间下限 %s，"
                      "大运尚未开始。" % (
                          observation.isoformat(), earliest.isoformat())),
            "scope": ("当期运只按交运区间定位：只给区间与序号，不折算起运岁数，"
                                  "不给单点交运日期。"),
        }
    if len(possible) == 1:
        index = possible[0]
        earliest, latest, row = by_index[index]
        ganzhi = row.get("candidate_ganzhi") or row.get("ganzhi")
        basis = (
            "观察时间 %s 落在三命第 %d 运区间内：该运交运区间为 "
            "[%s, %s)，观察时间在区间下限之后"
            % (observation.isoformat(), index,
               earliest.isoformat(), latest.isoformat()))
        if index < ordered[-1]:
            next_earliest, _, _ = by_index[ordered[ordered.index(index) + 1]]
            basis += "，且在下一运交运区间下限 %s 之前。" % (
                next_earliest.isoformat(),)
        else:
            basis += "；末运无下一运，区间开放。"
        return {
            "variant": CURRENT_PERIOD_VARIANT,
            "observation": observation.isoformat(),
            "method": "sanming",
            "status": "determined",
            "period_index": index,
            "candidate_period_indices": [index],
            "period_ganzhi": ganzhi,
            "basis": basis,
            "scope": ("当期运只按交运区间定位：只给区间与序号，不折算起运岁数，"
                                  "不给单点交运日期。"),
        }
    return {
        "variant": CURRENT_PERIOD_VARIANT,
        "observation": observation.isoformat(),
        "method": "sanming",
        "status": "handover_ambiguous",
        "period_index": None,
        "candidate_period_indices": list(possible),
        "period_ganzhi": None,
        "basis": ("观察时间 %s 落在交运不确定窗口内，第 %s 运均有可能："
                  "交运区间只给范围，不给单点日期，故不指定唯一当期运。"
                  % (observation.isoformat(),
                     "、".join(str(index) for index in possible))),
        "scope": ("当期运只按交运区间定位：只给区间与序号，不折算起运岁数，"
                  "不给单点交运日期。"),
    }


def current_period_basis_for_combine(located):
    """Basis string for ``combine()`` from a determined location.

    The ``dayun_compose_interval`` basis kind requires the basis to
    carry a handover interval (``[`` and ``)``); the located basis
    already does. Only a ``determined`` location may be passed to the
    engine -- ambiguous / unresolved / pre-first locations stay
    ``not_determined`` there.
    """
    if not isinstance(located, dict) \
            or located.get("status") != "determined":
        _fail("only a determined current period may be passed to "
              "the combination engine")
    basis = located.get("basis")
    if not isinstance(basis, str) or "[" not in basis or ")" not in basis:
        _fail("determined current period basis must carry a handover "
              "interval")
    return basis


# ---------------------------------------------------------------------------
# Shared row cleaning for combination structural relations (R7).
# ---------------------------------------------------------------------------

def _strip_relation_effect_verdict(row):
    """Return a public-bound copy of a relation row with no verdict.

    The combination engine's conditional rows carry existence /
    model-caliber labels in ``effect.verdict`` (e.g.
    ``stem_matches_established_pattern_god``) -- the engine marks
    them ``not_an_efficacy_verdict`` inside ``effect.basis`` -- but
    the public surface must not carry any verdict label at all
    (2026-12-05 adjudication item 5: structure facts and efficacy
    conclusions strictly separated; research data gains no public
    qualification by renaming or indirect projection). The
    projection drops the label here, on a copy, so the engine's own
    block is never mutated.

    Only engine-produced conditional verdicts are stripped: the
    verdict must be one of the engine's closed conditional-verdict
    labels (``CONDITIONAL_VERDICTS``) AND the row must carry the
    engine's ``not_an_efficacy_verdict`` marker. Any other non-None
    verdict is left in place so ``clean_combination_relation_row``
    below rejects it -- a forged verdict (e.g. "favorable") must
    still fail closed.
    """
    if not isinstance(row, dict):
        return row
    clean = copy.deepcopy(row)
    effect = clean.get("effect")
    if isinstance(effect, dict):
        verdict = effect.get("verdict")
        basis = effect.get("basis")
        if verdict in CONDITIONAL_VERDICTS and isinstance(basis, dict) \
                and basis.get("not_an_efficacy_verdict") is True:
            effect["verdict"] = None
    return clean


def clean_combination_relation_row(row):
    """Project one combination structural-relation row to public shape.

    Keeps the human-readable facts (sides, kind, detail, condition
    statements/status, effect verdict/status/reason) and drops every
    internal identifier (``rule_ids``). The effect verdict is always
    None (abstain) -- a row carrying any other verdict fails closed.
    """
    _require_mapping(row, "combination relation row")
    for key in ("id", "scope", "kind"):
        _require_str(row, key, "combination relation " + key)
    if row.get("scope") not in (
            "dayun_x_natal", "flow_x_natal", "dayun_x_flow",
            "dayun_x_flow_x_natal"):
        _fail("combination relation scope is not a known scope")
    period_index = row.get("period_index")
    if period_index is not None and type(period_index) is not int:
        _fail("combination relation period_index must be an integer "
              "or None")
    side_a = row.get("side_a")
    side_b = row.get("side_b")
    # Group rows (triple harmony / directional meeting) have no single
    # sides: they carry their members inside detail.member_sides.
    for side in (side_a, side_b):
        if side is None:
            continue
        _require_mapping(side, "relation side")
        for key in ("layer", "stem", "branch", "stem_ten_god"):
            if key not in side:
                _fail("combination relation side lacks " + key)
    detail = _require_mapping(row.get("detail"), "relation detail")
    conditions = row.get("conditions")
    if not isinstance(conditions, list):
        _fail("combination relation conditions must be a list")
    clean_conditions = []
    for condition in conditions:
        _require_mapping(condition, "relation condition")
        clean = {
            "id": _require_str(condition, "id", "condition id"),
            "statement": _require_str(
                condition, "statement", "condition statement"),
            "status": _require_str(
                condition, "status", "condition status"),
        }
        if isinstance(condition.get("basis"), str) \
                and condition["basis"]:
            clean["basis"] = condition["basis"]
        clean_conditions.append(clean)
    effect = _require_mapping(row.get("effect"), "relation effect")
    if effect.get("verdict") is not None:
        _fail("combination relation effect verdict must stay None")
    if effect.get("status") not in ("abstain", "conditional"):
        _fail("combination relation effect status is not known")
    return {
        "id": row["id"],
        "scope": row["scope"],
        "period_index": period_index,
        "side_a": copy.deepcopy(side_a),
        "side_b": copy.deepcopy(side_b),
        "kind": row["kind"],
        "detail": copy.deepcopy(detail),
        "conditions": clean_conditions,
        "effect": {
            "verdict": None,
            "status": effect["status"],
            "reason": _require_str(effect, "reason", "effect reason"),
        },
    }


def _clean_conditional_effect(entry):
    _require_mapping(entry, "conditional effect entry")
    conclusions = entry.get("conclusions")
    if not isinstance(conclusions, list):
        _fail("conditional effect entry lacks conclusions")
    clean_conclusions = []
    for conclusion in conclusions:
        _require_mapping(conclusion, "conditional conclusion")
        verdict = conclusion.get("verdict")
        if verdict not in CONDITIONAL_VERDICTS:
            _fail("unknown conditional conclusion verdict")
        clean_conclusions.append({
            "verdict": verdict,
            "side": conclusion.get("side"),
            "stem": conclusion.get("stem"),
            "ten_god": conclusion.get("ten_god"),
            "reason": _require_str(
                conclusion, "reason", "conditional conclusion reason"),
        })
    return {
        "relation_id": entry.get("relation_id"),
        "scope": _require_str(entry, "scope", "relation scope"),
        "kind": _require_str(entry, "kind", "relation kind"),
        "verdicts": list(entry.get("verdicts") or []),
        "conclusions": clean_conclusions,
    }


def public_relation_summary(summary):
    """Project a combination relation summary to public shape.

    The raw summary's ``scope_coverage`` key contains the substring
    "age" (``cover-age``), which the presentation layer's banned-key
    scan rejects for every key except the registered
    ``age_presentation`` flag -- so the public copy renames it to
    ``scope_counts``. The raw engine block is untouched.
    """
    if not isinstance(summary, dict):
        _fail("combination relation_summary must be a mapping")
    clean = copy.deepcopy(summary)
    if "scope_coverage" in clean:
        clean["scope_counts"] = clean.pop("scope_coverage")
    return clean


def _check_combination_governance(combination):
    """Fail closed unless the combination block is the governed shape."""
    _require_mapping(combination, "combination block")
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
    return effects, efficacy


def public_combination_summary(combination):
    """Project a ``combine()`` block to its public-safe summary (R7).

    Carries every scope of structural relations, the relation
    summary, the flow-year boundary check, the conditional
    conclusions and the efficacy registry state -- and nothing else.
    The engine's ``strength`` / ``pattern`` / ``xiyong`` consumption
    blocks are never projected.
    """
    effects, efficacy = _check_combination_governance(combination)
    conditional = effects.get("conditional_effects")
    if not isinstance(conditional, list):
        _fail("combination lacks conditional_effects")
    if effects.get("conditional_count") != len(conditional):
        _fail("combination conditional count drifted")
    relations = combination.get("structural_relations")
    if not isinstance(relations, list):
        _fail("combination lacks structural_relations")
    summary = public_relation_summary(combination.get("relation_summary"))
    if summary.get("total") != len(relations):
        _fail("combination relation summary total drifted")
    dayun = combination.get("dayun")
    if not isinstance(dayun, dict):
        _fail("combination lacks dayun block")
    mapping_detail = dayun.get("period_year_mapping_detail")
    if not isinstance(mapping_detail, dict):
        _fail("combination dayun lacks period_year_mapping_detail")
    # The engine's own start-age / single-date flags are dropped
    # here: the public shape carries no age or date key at all (the
    # detail's own note already states that neither is computed).
    clean_mapping_detail = {
        key: copy.deepcopy(value)
        for key, value in mapping_detail.items()
        if key not in ("start_age_computed",
                       "handover_single_date_computed")}
    flow = combination.get("flow_year")
    if not isinstance(flow, dict):
        _fail("combination lacks flow_year block")
    boundary_check = flow.get("boundary_check")
    if not isinstance(boundary_check, dict) \
            or "status" not in boundary_check:
        _fail("combination flow_year lacks boundary_check")
    verdict_rows = efficacy.get("conditional_verdicts")
    if not isinstance(verdict_rows, list):
        _fail("combination lacks conditional verdict rows")
    clean_verdicts = []
    for verdict_row in verdict_rows:
        _require_mapping(verdict_row, "conditional verdict row")
        if verdict_row.get("verdict") not in CONDITIONAL_VERDICTS:
            _fail("unknown conditional verdict")
        if verdict_row.get("treated_as_efficacy") is not False:
            _fail("conditional verdict must not be treated as efficacy")
        clean_verdicts.append({
            "verdict": verdict_row["verdict"],
            "occurrences": verdict_row.get("occurrences"),
            "treated_as_efficacy": False,
            "note": _require_str(
                verdict_row, "note", "conditional verdict note"),
        })
    return {
        "variant": COMBINATION_VARIANT,
        "overall_effect": None,
        "target_year": flow.get("target_year"),
        "dayun": {
            "current_period_index": dayun.get("current_period_index"),
            "current_period_basis": dayun.get("current_period_basis"),
            "current_period_basis_kind": dayun.get(
                "current_period_basis_kind"),
            "period_year_mapping": dayun.get("period_year_mapping"),
            "period_year_mapping_detail": clean_mapping_detail,
            "sequence_completeness": copy.deepcopy(
                dayun.get("sequence_completeness")),
        },
        "flow_year": {
            "target_year": flow.get("target_year"),
            "ganzhi": flow.get("ganzhi"),
            "stem": flow.get("stem"),
            "branch": flow.get("branch"),
            "stem_ten_god": flow.get("stem_ten_god"),
            "boundary_check": copy.deepcopy(boundary_check),
        },
        "structural_relations": [
            clean_combination_relation_row(
                _strip_relation_effect_verdict(row)) for row in relations],
        "relation_summary": summary,
        "effects": {
            "overall_effect": None,
            "all_abstained": effects.get("all_abstained"),
            "abstain_count": effects.get("abstain_count"),
            "conditional_count": effects.get("conditional_count"),
            "conditional_effects": [
                _clean_conditional_effect(entry)
                for entry in conditional],
            "verdict_counts": copy.deepcopy(
                effects.get("verdict_counts")),
            "cross_layer_efficacy": {
                "status": "no_reviewed_rules",
                "rules_registered": [],
                "overall_effect": None,
                "conditional_verdicts": clean_verdicts,
                "abstain_gaps": list(efficacy.get("abstain_gaps") or []),
                "note": _require_str(
                    efficacy, "note", "cross-layer efficacy note"),
            },
        },
        "scope": _require_str(combination, "scope", "combination scope"),
        "limitations": list(combination.get("limitations") or []),
    }


def scope_rows_for_presentation(combination, scope, limit=None):
    """Cleaned structural-relation rows of one scope, capped (R7).

    Returns ``{"total": n, "carried": m, "rows": [...]}``. The cap
    keeps presentation payloads bounded (mirrors the career
    presentation's 12-carried conditional conclusions); the total is
    always kept so the presentation never pretends the carried rows
    are all of them.
    """
    _check_combination_governance(combination)
    if scope not in _REMAINING_SCOPES + ("dayun_x_natal",):
        _fail("unknown combination scope: " + str(scope))
    relations = combination.get("structural_relations")
    if not isinstance(relations, list):
        _fail("combination lacks structural_relations")
    rows = [clean_combination_relation_row(
        _strip_relation_effect_verdict(row))
        for row in relations if row.get("scope") == scope]
    cap = MAX_SCOPE_ROWS_CARRIED if limit is None else limit
    return {
        "total": len(rows),
        "carried": min(len(rows), cap),
        "rows": rows[:cap],
    }


# ---------------------------------------------------------------------------
# R8: annual_xiyong existence对照 + flow_boundary intervals.
# ---------------------------------------------------------------------------

def public_annual_xiyong(annual_xiyong):
    """Project an ``evaluate_annual_xiyong`` block to public shape (R8).

    Only the existence对照: whether the flow stem matches a stem of
    each natal xiyong system. ``derivation`` and ``unified_verdict``
    must stay None -- this is NOT an annual-yongshen derivation
    (TJ-023.3 stays blocked). The fuyi modern candidate-stem list is
    dropped: the presence boolean plus the note carry the对照; the
    list itself is a research column.
    """
    _require_mapping(annual_xiyong, "annual_xiyong block")
    if annual_xiyong.get("variant") != ANNUAL_CONTRACT_VARIANT:
        _fail("annual_xiyong variant drifted")
    if annual_xiyong.get("derivation") is not None \
            or annual_xiyong.get("unified_verdict") is not None:
        _fail("annual_xiyong must not carry a derivation or a unified "
              "verdict (TJ-023.3 blocked)")
    references = annual_xiyong.get("flow_references")
    if not isinstance(references, dict):
        _fail("annual_xiyong lacks flow_references")
    for system in ("tiaohou", "bingyao", "fuyi", "pattern_yongshen"):
        if not isinstance(references.get(system), dict):
            _fail("annual_xiyong lacks %s reference" % system)
    fuyi = references["fuyi"]
    if "natal_fuyi_modern_candidate_stems" in fuyi:
        # Deliberate drop: the candidate-stem list is a research
        # column (Q2=C), never a public career/life field.
        fuyi = {key: copy.deepcopy(value)
                for key, value in fuyi.items()
                if key != "natal_fuyi_modern_candidate_stems"}
    call_structure = annual_xiyong.get("rule_call_structure")
    if not isinstance(call_structure, dict):
        _fail("annual_xiyong lacks rule_call_structure")
    return {
        "variant": ANNUAL_CONTRACT_VARIANT,
        "status": annual_xiyong.get("status"),
        "implemented": list(annual_xiyong.get("implemented") or []),
        "pending": list(annual_xiyong.get("pending") or []),
        "pending_reason": _require_str(
            annual_xiyong, "pending_reason", "annual_xiyong pending "
            "reason"),
        "flow_year": copy.deepcopy(annual_xiyong.get("flow_year")),
        "flow_references": {
            "tiaohou": copy.deepcopy(references["tiaohou"]),
            "bingyao": copy.deepcopy(references["bingyao"]),
            "fuyi": fuyi,
            "pattern_yongshen": copy.deepcopy(
                references["pattern_yongshen"]),
        },
        "rule_call_structure": copy.deepcopy(call_structure),
        "derivation": None,
        "unified_verdict": None,
        "scope": ("年度喜用存在性对照：只报流年干与原局四体系（扶抑、调候、"
                  "病药、格局用神）的同字存在性对照，不推演流年喜用"
                  "（TJ-023.3 阻塞）；存在性不等于作用效力。"),
    }


_FLOW_BOUNDARY_ROW_KEYS = (
    "gregorian_lichun_year", "start_inclusive", "end_exclusive",
    "ganzhi_in_interval", "year_stem", "year_branch",
    "ten_god_relative_to_natal_day_stem", "boundary_precision",
    "timezone", "calendar_provider",
)


def public_flow_boundary(flow_boundary):
    """Project an ``annual_lichun_boundaries`` block to public shape (R8).

    Keeps the Li Chun interval facts (instants, ganzhi, ten god) and
    drops the one-second probe fields and the ``None`` luck/efficacy
    placeholders. No boundary is derived here.
    """
    _require_mapping(flow_boundary, "flow_boundary block")
    if flow_boundary.get("variant") != FLOW_BOUNDARY_VARIANT:
        _fail("flow_boundary variant drifted")
    rows = flow_boundary.get("rows")
    if not isinstance(rows, list) or not rows:
        _fail("flow_boundary rows must be a non-empty list")
    clean_rows = []
    for row in rows:
        _require_mapping(row, "flow_boundary row")
        clean = {}
        for key in _FLOW_BOUNDARY_ROW_KEYS:
            if key not in row:
                _fail("flow_boundary row lacks " + key)
            clean[key] = copy.deepcopy(row[key])
        start = datetime.fromisoformat(clean["start_inclusive"])
        end = datetime.fromisoformat(clean["end_exclusive"])
        if start.tzinfo is None or end.tzinfo is None or not start < end:
            _fail("flow_boundary interval is not strictly increasing")
        clean_rows.append(clean)
    return {
        "variant": FLOW_BOUNDARY_VARIANT,
        "boundary_policy": _require_str(
            flow_boundary, "boundary_policy", "flow_boundary policy"),
        "calendar_provider": flow_boundary.get("calendar_provider"),
        "rows": clean_rows,
    }


# ---------------------------------------------------------------------------
# R12 projector (WITHDRAWN from public scenes 2026-12-05,
# adjudication item 4): retained as unwired capability only.
# ---------------------------------------------------------------------------

_BANNED_PUNISHMENT_KEYS = frozenset((
    "verdict", "efficacy", "effect", "valence", "degree", "score",
    "name", "names_except_none", "established", "broken", "auspicious",
    "inauspicious", "prediction",
))


def _check_no_banned_keys(value, label):
    if isinstance(value, dict):
        for key, item in value.items():
            if key in _BANNED_PUNISHMENT_KEYS:
                _fail(label + " carries a banned key: " + str(key))
            _check_no_banned_keys(item, label)
    elif isinstance(value, list):
        for item in value:
            _check_no_banned_keys(item, label)


def public_punishment_facts(branch_punishment_facts):
    """Project a branch punishment fact block (R12 projector,
    retained as unwired capability -- see module docstring).

    Keeps the three structural fact kinds (group configurations,
    directed pairs, self punishments) with internal ``evidence_refs``
    stripped, and ``names`` None. Any verdict / efficacy / degree /
    score / group-name key fails closed: punishment facts are not
    punishment efficacy.
    """
    _require_mapping(branch_punishment_facts, "punishment facts")
    if branch_punishment_facts.get("names") is not None:
        _fail("punishment facts must not carry group names")
    pairs = branch_punishment_facts.get("directed_pairs")
    groups = branch_punishment_facts.get("group_configurations")
    selfs = branch_punishment_facts.get("self_punishments")
    if not isinstance(pairs, list) or not isinstance(groups, list) \
            or not isinstance(selfs, list):
        _fail("punishment facts lack directed_pairs / "
              "group_configurations / self_punishments")
    clean_pairs = []
    for pair in pairs:
        _require_mapping(pair, "directed pair")
        allowed = {"actor_branch", "target_branch", "actor_pillar",
                   "target_pillar", "group_id", "attestation_grade"}
        if set(pair) - allowed - {"evidence_refs"}:
            _fail("directed pair carries an unknown key")
        clean_pairs.append({
            key: pair[key] for key in sorted(allowed) if key in pair})
    clean_groups = []
    for group in groups:
        _require_mapping(group, "group configuration")
        allowed = {"group_id", "members", "present_branches",
                   "present_pillars", "present_member_count",
                   "completeness"}
        if set(group) - allowed:
            _fail("group configuration carries an unknown key")
        if group.get("completeness") not in (
                "full", "partial", "single"):
            _fail("group configuration completeness is not known")
        clean_groups.append({
            key: copy.deepcopy(group[key])
            for key in sorted(allowed) if key in group})
    clean_selfs = []
    for item in selfs:
        _require_mapping(item, "self punishment")
        allowed = {"branch", "pillars"}
        if set(item) - allowed - {"evidence_refs"}:
            _fail("self punishment carries an unknown key")
        clean_selfs.append({
            key: copy.deepcopy(item[key])
            for key in sorted(allowed) if key in item})
    out = {
        "directed_pairs": clean_pairs,
        "group_configurations": clean_groups,
        "self_punishments": clean_selfs,
        "names": None,
        "scope": ("三刑结构事实：只报三刑组员在场、有向环边与自刑重见"
                  "三类结构事实，不报组名、不报成否、不报吉凶效价；"
                  "completeness 是在场档，不得读作刑之成立与否。"),
    }
    _check_no_banned_keys(out, "punishment facts")
    return out
