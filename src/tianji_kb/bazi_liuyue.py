"""Flow-month (solar-term month) facts (B1, TJ-031.26, E0435).

Research-only fact layer: solar-term month intervals, month ganzhi,
month-stem ten god, month-stem x natal-stem five-combination/same-stem,
month-branch x natal-branch reviewed pair relations, and xianchi month
hits (boolean only). No strength, no useful-god derivation, no luck,
no auspicious/inauspicious wording, no择日.

Adjudication basis (user 2026-12-05 21:19, B1-1/B1-2 = A, Q1-Q5 = A):
- Q1: a month interval is [term instant, next term instant),
  left-closed right-open, Asia/Shanghai, provider seconds.
- Q2: the month-stem ten god is a fact listing only ("本月干为某十神"),
  with no strength or luck judgement attached.
- Q3: cross-layer linkage is fact listing only (pairing hits and
  presence facts); it produces no conditional conclusions and never
  touches ``overall_effect``.
- Q4: the solar-term month is a separate view; ``_monthly``'s
  Gregorian-month aggregation is untouched by this module. Wiring is
  P1, not this batch.
- Q5: a Chou month belongs to the Li Chun year before it (the flow
  year); year 2099's Chou month fails closed because there is no next
  Li Chun inside the provider range.

Interval definition per branch (start term -> end term; the "某月含节
+气" attribution is the registered T1 header, ``sm.t1_table`` in
``bazi_siling_matrix``; the [start, next) algorithm itself is the Q1
adjudication, not a classical registration): 寅 [立春，惊蛰）, 卯
[惊蛰，清明）, 辰 [清明，立夏）, 巳 [立夏，芒种）, 午 [芒种，小暑）,
未 [小暑，立秋）, 申 [立秋，白露）, 酉 [白露，寒露）, 戌 [寒露，立冬）,
亥 [立冬，大雪）, 子 [大雪，小寒）, 丑 [小寒，次年立春）.

Month stems follow the registered wuhudun sequence (``wuhudun_proof``
in ``bazi_fire_morphology``: 甲/己年寅月丙、乙/庚年寅月戊、丙/辛年寅
月庚、丁/壬年寅月壬、戊/癸年寅月甲；子月干与寅月干同干）.
"""

from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from lunar_python import Solar

from .bazi_core import reviewed_branch_pair_relations, stem_five_combination
from .bazi_xiyong_engine import ten_god_for as ten_god
from .calendar import PROVIDER
from .calendar_tz import calendar_for_zone
from .calendar_provider_guard import provider_identity
from .foundations import BRANCHES, CYCLE, STEMS

VARIANT = "bazi-liuyue-facts-v1"

_CHINA = ZoneInfo("Asia/Shanghai")
_PROVIDER_TERM_ZONE = timezone(timedelta(hours=8))
_MIN_YEAR = 1900
_MAX_YEAR = 2098  # a Chou month needs next year's Li Chun; provider ends 2099
_SECONDS_PER_DAY = 24 * 60 * 60
# Sanity envelope for one solar-term month (same family as the siling
# pilot's 25..40 day window between adjacent jie instants).
_WINDOW_MIN_SECONDS = 25 * _SECONDS_PER_DAY
_WINDOW_MAX_SECONDS = 40 * _SECONDS_PER_DAY

# Provider-verified term windows (month, first day, last day). Derived
# from actual pinned-provider output across 13 years (1900, 1924, 1950,
# 1975, 2000, 2024-2027, 2050, 2075, 2098, 2099): every term fell in
# exactly one month with the day spread shown; each window is the
# observed spread widened by one day on each side. 立春 (2, 2, 6) and
# 惊蛰 (3, 5, 7) match the windows already registered in
# bazi_siling_pilot._TERM_WINDOWS.
_TERM_WINDOWS = {
    "立春": (2, 2, 6), "雨水": (2, 17, 21), "惊蛰": (3, 5, 7),
    "春分": (3, 19, 22), "清明": (4, 3, 6), "谷雨": (4, 18, 22),
    "立夏": (5, 4, 7), "小满": (5, 19, 23), "芒种": (6, 4, 7),
    "夏至": (6, 20, 23), "小暑": (7, 5, 9), "大暑": (7, 21, 24),
    "立秋": (8, 6, 9), "处暑": (8, 21, 25), "白露": (9, 6, 9),
    "秋分": (9, 21, 24), "寒露": (10, 7, 10), "霜降": (10, 22, 25),
    "立冬": (11, 6, 9), "小雪": (11, 21, 24), "大雪": (12, 5, 9),
    "冬至": (12, 20, 23), "小寒": (1, 4, 7), "大寒": (1, 18, 22),
}

# branch -> (start term, start year offset, end term, end year offset).
# The year offsets are relative to the flow year the month belongs to:
# 子 starts in December of the flow year, 丑 starts in January of the
# next Gregorian year and ends at next year's Li Chun.
_MONTH_TERMS = {
    "寅": ("立春", 0, "惊蛰", 0), "卯": ("惊蛰", 0, "清明", 0),
    "辰": ("清明", 0, "立夏", 0), "巳": ("立夏", 0, "芒种", 0),
    "午": ("芒种", 0, "小暑", 0), "未": ("小暑", 0, "立秋", 0),
    "申": ("立秋", 0, "白露", 0), "酉": ("白露", 0, "寒露", 0),
    "戌": ("寒露", 0, "立冬", 0), "亥": ("立冬", 0, "大雪", 0),
    "子": ("大雪", 0, "小寒", 1), "丑": ("小寒", 1, "立春", 1),
}

# 五虎遁：flow-year stem -> 寅月 stem (wuhudun_proof).
_YIN_STEM_BY_YEAR_STEM = {
    "甲": "丙", "己": "丙", "乙": "戊", "庚": "戊", "丙": "庚",
    "辛": "庚", "丁": "壬", "壬": "壬", "戊": "甲", "癸": "甲",
}

# Reviewed branch-relation rule ids, the same table
# ``_annual_branch_structure`` cites in scenario_engine.py.
BRANCH_RELATION_RULE_IDS = {
    "six_harmony": "bazi.phase2.branch_six_harmonies",
    "harm": "bazi.phase2.branch_six_harms",
    "clash": "bazi.phase2.branch_six_clashes",
}

PILLAR_NAMES = ("year", "month", "day", "hour")

_LIMITATIONS = (
    "流月事实层只陈列结构事实（节气月区间、月干支、月干十神、配对命中、咸池命中）；"
    "不输出本月吉凶、宜忌、应期或运势评分，不推演流月喜用/忌神。",
    "月干十神只是已审十神规则的直接应用；月支不作十神，月支藏干不纳入流月。",
    "节气月起讫算法 [节 instant，下一节 instant） 为用户裁定的程序口径（B1 Q1=A），"
    "T1 表头只登记归属，不登记起讫算法；不得用司令分日推导流月，也不得用流月推导司令。",
    "流月与流年/大运的组合只做事实陈列，不产生条件结论，不碰 overall_effect。",
    "公历月聚合（_monthly）与节气月是两种口径，不得复用 YYYY-MM 冒充节气月。",
)


def _fail(message):
    raise ValueError(message)


def _require_year(year):
    if type(year) is not int or not _MIN_YEAR <= year <= _MAX_YEAR:
        _fail("flow_month year must be an integer %d..%d" % (_MIN_YEAR, _MAX_YEAR))


def _require_branch(value, label):
    if type(value) is not str or len(value) != 1 or value not in BRANCHES:
        _fail("%s must be one earthly branch" % label)


def _require_stem(value, label):
    if type(value) is not str or len(value) != 1 or value not in STEMS:
        _fail("%s must be one heavenly stem" % label)


def _provider_jie_instant(year, term_name):
    """Replay one Jie instant from the pinned provider's annual table.

    Mirrors ``bazi_annual_reference._li_chun_of`` /
    ``bazi_siling_pilot._provider_jie_instant``: the provider's wall
    output is fixed UTC+08:00, checked against the
    provider-verified term window, and any anomaly fails closed; there
    is no fallback source. The table for ``year`` carries the Chinese
    name of every term of that year except 冬至 (whose Chinese-named
    entry in that table belongs to the previous year), so the table for
    ``year + 1`` is also tried and the entry is accepted only when its
    own year equals the requested year.
    """
    provider_identity()
    if term_name not in _TERM_WINDOWS:
        _fail("unknown solar term %r" % (term_name,))
    for table_year in (year, year + 1):
        table = Solar.fromYmd(table_year, 7, 1).getLunar().getJieQiTable()
        term = table.get(term_name)
        if term is None or term.getYear() != year:
            continue
        instant = datetime.strptime(term.toYmdHms(), "%Y-%m-%d %H:%M:%S")
        instant = instant.replace(tzinfo=_PROVIDER_TERM_ZONE)
        month, first_day, last_day = _TERM_WINDOWS[term_name]
        if instant.year != year or instant.month != month \
                or not first_day <= instant.day <= last_day:
            _fail("%s outside its expected window" % term_name)
        # Preserve the actual absolute instant while displaying the
        # Shanghai civil offset (including historical DST).
        return instant.astimezone(_CHINA)
    _fail("Pinned calendar has no %s term for %d" % (term_name, year))


def _calendar_at_instant(observation):
    # Read the same absolute instant's term attribution with a concrete
    # civil offset, so a DST fold cannot be silently guessed by the audit.
    # The provider boundaries are whole seconds; the frozen calendar
    # has always read only year/month/day/hour/minute/second. Flooring
    # this provider probe keeps that precision without affecting the
    # actual (possibly fractional) instant used to test containment.
    local = observation.astimezone(_CHINA).replace(microsecond=0)
    return calendar_for_zone(local.isoformat(), "Asia/Shanghai")


def _wuhudun_month_stem(flow_year, month_branch):
    """Month stem from the flow-year stem via the wuhudun sequence."""
    year_stem = CYCLE[(flow_year - 4) % 60][0]
    yin_stem = _YIN_STEM_BY_YEAR_STEM[year_stem]
    # Month order wraps past 亥: 子 is 10 steps after 寅, 丑 11 steps.
    offset = (BRANCHES.index(month_branch) - BRANCHES.index("寅")) % 12
    return STEMS[(STEMS.index(yin_stem) + offset) % 10]


def flow_month_interval(year, month_branch):
    """Solar-term month interval for a flow year and a month branch.

    ``year`` is the flow year the month belongs to (Q5 A: a Chou month
    belongs to the Li Chun year before it, so ``flow_month_interval
    (2026, '丑')`` is the Chou month of the 丙午 flow year, running
    from 小寒 2027-01-05 to 立春 2027-02-04). Returns the interval
    plus the month ganzhi; the shape is the contract B2's
    ``resolve_flow_month`` hook reads (``ganzhi``, ``start_inclusive``,
    ``end_exclusive`` as ISO strings).

    Cross-checks (all must pass, else ValueError): the provider's
    month ganzhi at start+1s, at the midpoint and at end-1s must equal
    the interval ganzhi; the provider's year ganzhi at start+1s must
    equal the flow-year ganzhi; the interval length must fall inside
    the 25..40 day envelope.
    """
    _require_year(year)
    _require_branch(month_branch, "month_branch")
    start_term, start_offset, end_term, end_offset = _MONTH_TERMS[month_branch]
    start = _provider_jie_instant(year + start_offset, start_term)
    end = _provider_jie_instant(year + end_offset, end_term)
    start_utc = start.astimezone(timezone.utc)
    end_utc = end.astimezone(timezone.utc)
    if not start_utc < end_utc:
        _fail("flow-month interval is not strictly increasing")
    ganzhi = _wuhudun_month_stem(year, month_branch) + month_branch
    expected_year_ganzhi = CYCLE[(year - 4) % 60]
    checks = []
    for name, probe in (
        ("sampling_start", start_utc + timedelta(seconds=1)),
        ("sampling_midpoint", start_utc + (end_utc - start_utc) / 2),
        ("sampling_end", end_utc - timedelta(seconds=1)),
    ):
        got = _calendar_at_instant(probe)["month_ganzhi"]
        checks.append({"name": name, "passed": got == ganzhi,
                       "month_ganzhi": got})
        if got != ganzhi:
            _fail("Calendar month ganzhi disagrees with flow-month "
                  "ganzhi at %s" % name)
    year_got = _calendar_at_instant(start_utc + timedelta(seconds=1))["year_ganzhi"]
    checks.append({"name": "flow_year_agreement", "passed": year_got == expected_year_ganzhi,
                   "year_ganzhi": year_got})
    if year_got != expected_year_ganzhi:
        _fail("Calendar year ganzhi disagrees with flow-year ganzhi")
    length = (end_utc - start_utc).total_seconds()
    checks.append({"name": "interval_length",
                   "passed": _WINDOW_MIN_SECONDS <= length <= _WINDOW_MAX_SECONDS,
                   "seconds": length})
    if not _WINDOW_MIN_SECONDS <= length <= _WINDOW_MAX_SECONDS:
        _fail("flow-month interval length outside the 25..40 day envelope")
    return {
        "variant": VARIANT,
        "month_branch": month_branch,
        "ganzhi": ganzhi,
        "stem": ganzhi[0],
        "branch": ganzhi[1],
        "start_inclusive": start.isoformat(),
        "end_exclusive": end.isoformat(),
        "start_term": start_term,
        "end_term": end_term,
        "flow_year": year,
        "flow_year_ganzhi": expected_year_ganzhi,
        "calendar_provider": PROVIDER,
        "boundary_precision": "provider_seconds",
        "timezone": "Asia/Shanghai",
        "checks": checks,
        "research_only": True,
        "public_enabled": False,
        "ai_enabled": False,
        "scope": ("仅节气月区间、月干支与日主十神等结构事实；不作旺衰喜忌、"
                  "吉凶宜忌、应期或综合判断。"),
        "limitations": list(_LIMITATIONS),
    }


def flow_month_facts(day_master, year, month_branch):
    """Month facts that need no natal input: interval + stem ten god.

    ``ten_god`` here is ``bazi_xiyong_engine.ten_god_for``, the local
    implementation documented as the same determination as
    ``bazi_core.ten_god``; it needs no sealed canonical file, so this
    function runs in a public checkout (same precedent as B2's
    ``flow_year_for_observation``).
    """
    _require_stem(day_master, "day_master")
    interval = flow_month_interval(year, month_branch)
    return {
        "variant": VARIANT,
        "day_master": day_master,
        "interval": interval,
        "month_ganzhi": interval["ganzhi"],
        "month_stem": interval["stem"],
        "month_branch": interval["branch"],
        "month_stem_ten_god": ten_god(day_master, interval["stem"]),
        "research_only": True,
        "public_enabled": False,
        "ai_enabled": False,
        "scope": interval["scope"],
    }


def flow_month_natal_linkage(day_master, year, month_branch, *,
                             natal_stems=None, natal_branches=None,
                             xianchi_targets=None):
    """Flow-month x natal fact listing (no conclusions).

    ``natal_stems`` / ``natal_branches`` are the four natal pillar
    stems / branches in year/month/day/hour order; each section is
    computed only when its input is given, so callers that only need
    the xianchi booleans do not need the sealed canonical file.
    Returns, per natal pillar, the month-stem five-combination fact
    and same-stem flag, the reviewed month-branch pair relations, and
    (when ``xianchi_targets`` is given as ``{"year_branch": ...,
    "day_branch": ...}`` taken from the natal ``xianchi_lookup``) the
    two boolean xianchi month hits. The stem-combination and
    branch-relation rows read the reviewed canonical tables through
    ``bazi_core`` and so need the sealed canonical file; the xianchi
    hits are pure boolean comparisons of caller-supplied targets and
    need no sealed data.

    Branch rows carry ``rule_id`` but no ``evidence_ids``: evidence
    citation binding is the scenario layer's job (as
    ``scenario_engine._annual_branch_structure`` does for the same
    relations); ``evidence_binding`` says so explicitly. Six-harmony
    rows carry ``transformation_effectiveness_assessed: False`` (B5
    undecided); no row carries any luck, strength or efficacy verdict.
    """
    _require_stem(day_master, "day_master")
    if natal_stems is not None and (
            not isinstance(natal_stems, (list, tuple)) or len(natal_stems) != 4
            or any(type(s) is not str or len(s) != 1 or s not in STEMS
                   for s in natal_stems)):
        _fail("natal_stems must be four heavenly stems")
    if natal_branches is not None and (
            not isinstance(natal_branches, (list, tuple)) or len(natal_branches) != 4
            or any(type(b) is not str or len(b) != 1 or b not in BRANCHES
                   for b in natal_branches)):
        _fail("natal_branches must be four earthly branches")
    if xianchi_targets is not None:
        if not isinstance(xianchi_targets, dict):
            _fail("xianchi_targets must be a mapping")
        for key in ("year_branch", "day_branch"):
            if key in xianchi_targets:
                _require_branch(xianchi_targets[key], "xianchi_targets[%r]" % key)
    facts = flow_month_facts(day_master, year, month_branch)
    month_stem = facts["month_stem"]
    month_branch_value = facts["month_branch"]
    stem_rows = []
    for pillar, natal_stem in zip(PILLAR_NAMES, natal_stems or ()):
        combo = stem_five_combination(month_stem, natal_stem)
        stem_rows.append({
            "natal_pillar": pillar,
            "natal_stem": natal_stem,
            "month_stem": month_stem,
            "five_combination": combo,
            "same_stem": month_stem == natal_stem,
        })
    branch_rows = []
    for pillar, natal_branch in zip(PILLAR_NAMES, natal_branches or ()):
        for relation in reviewed_branch_pair_relations(
                month_branch_value, natal_branch):
            row = {
                "relation_type": relation["kind"],
                "rule_id": BRANCH_RELATION_RULE_IDS[relation["kind"]],
                "flow_branch": month_branch_value,
                "natal_pillar": pillar,
                "natal_branch": natal_branch,
                "branches": list(relation["branches"]),
                "evidence_binding": "pending_scenario_layer",
            }
            if relation["kind"] == "six_harmony":
                row["traditional_result_element"] = relation[
                    "traditional_result_element"]
                row["transformation_effectiveness_assessed"] = False
            branch_rows.append(row)
    xianchi = None
    if xianchi_targets is not None:
        xianchi = {
            "year_target_branch": xianchi_targets.get("year_branch"),
            "year_target_hit": (xianchi_targets.get("year_branch") is not None
                                and month_branch_value == xianchi_targets["year_branch"]),
            "day_target_branch": xianchi_targets.get("day_branch"),
            "day_target_hit": (xianchi_targets.get("day_branch") is not None
                               and month_branch_value == xianchi_targets["day_branch"]),
        }
    return {
        "variant": VARIANT,
        "day_master": day_master,
        "month": facts,
        "stem_rows": stem_rows,
        "branch_rows": branch_rows,
        "xianchi_month": xianchi,
        "research_only": True,
        "public_enabled": False,
        "ai_enabled": False,
        "scope": facts["scope"],
    }


def flow_months_overlapping(window_start, window_end):
    """Solar-term months overlapping one half-open window (TJ-031.40).

    The Gregorian month and the solar-term month are two different
    conventions (B1 Q4): a Gregorian month window typically overlaps
    two flow months, split by the jie instant inside it. This
    enumerates every ``flow_month_interval`` overlapping
    ``[window_start, window_end)`` in order, so the monthly scenario
    can list the real flow-month facts beside its Gregorian
    aggregation without ever dressing the Gregorian month up as a
    solar-term month.

    Fail-closed checks: both bounds timezone-aware and strictly
    increasing; the first interval contains ``window_start`` and its
    ganzhi agrees with the calendar month ganzhi there; consecutive
    intervals are contiguous (each start equals the previous end);
    the last interval reaches ``window_end``. Out-of-range windows
    (flow year outside 1900..2098) raise ValueError from
    ``flow_month_interval`` -- the caller degrades that dimension to
    unresolved instead of fabricating months.
    """
    for label, bound in (("window_start", window_start),
                         ("window_end", window_end)):
        if not isinstance(bound, datetime) or bound.tzinfo is None \
                or bound.utcoffset() is None:
            _fail("%s must be a timezone-aware datetime" % label)
    start_utc = window_start.astimezone(timezone.utc)
    end_utc = window_end.astimezone(timezone.utc)
    if not start_utc < end_utc:
        _fail("overlap window is not strictly increasing")
    if end_utc - start_utc > timedelta(days=62):
        _fail("overlap window exceeds two flow months")
    month_ganzhi = _calendar_at_instant(window_start)["month_ganzhi"]
    month_branch = month_ganzhi[1]
    china_start = window_start.astimezone(_CHINA)
    first = None
    last_error = None
    for year in (china_start.year, china_start.year - 1):
        try:
            interval = flow_month_interval(year, month_branch)
        except ValueError as exc:
            last_error = exc
            continue
        start = datetime.fromisoformat(interval["start_inclusive"])
        end = datetime.fromisoformat(interval["end_exclusive"])
        if interval["ganzhi"] != month_ganzhi:
            # The other candidate flow year carries this branch with a
            # different stem; only the containing interval must agree
            # with the calendar (resolve_flow_month precedent).
            last_error = ValueError(
                "flow month interval ganzhi disagrees with the "
                "calendar month ganzhi at the window start")
            continue
        if start.astimezone(timezone.utc) <= start_utc < end.astimezone(timezone.utc):
            first = interval
            break
        last_error = ValueError(
            "no containing flow-month interval at the window start")
    if first is None:
        raise last_error or ValueError(
            "no containing flow-month interval at the window start")
    months = [first]
    while datetime.fromisoformat(months[-1]["end_exclusive"]).astimezone(timezone.utc) < end_utc:
        if len(months) >= 4:
            _fail("overlap window spans too many flow months")
        prev = months[-1]
        next_branch = BRANCHES[
            (BRANCHES.index(prev["branch"]) + 1) % 12]
        # The flow year rolls over at 寅 (Li Chun): 丑 belongs to the
        # previous flow year, the following 寅 to the next.
        next_year = prev["flow_year"] + (1 if next_branch == "寅" else 0)
        interval = flow_month_interval(next_year, next_branch)
        if interval["start_inclusive"] != prev["end_exclusive"]:
            _fail("flow-month intervals are not contiguous")
        months.append(interval)
    return months
