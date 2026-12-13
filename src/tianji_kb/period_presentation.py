"""Plain-language presentations for the four period scenarios (TJ-031.36 / E0446).

The daily / weekly / monthly / yearly scenarios compute real
deterministic facts (day stems, ten gods, xianchi hits, reviewed
branch pairs) but had no presentation object, so the AI layer could
not interpret them: ``extract_scenario_facts`` only carries
presentation keys, never raw charts, rule ids, evidence maps or
traces. These builders organize the already-computed facts into
one small readable presentation per scene -- a short summary plus
a few sections of plain-Chinese lines, each with its basis text,
the scenario's own limitations, and an explicit undecided list.

Rules this module follows (ai-input-structure.md §0.3-§0.4, §3.2):

- Only facts the scenario already computed are organized here;
  nothing is recomputed and no new judgment is added.
- No ``rule_id``, ``evidence_ids``, ``trace`` or raw pillar objects
  ever enter a presentation. The only evidence carried is the list
  of classical titles (``sources``) taken from the scenario
  evidence map, for the model to repeat -- never to invent.
- Undecided items and limitations travel with the facts; a
  presentation that dropped them would let the model free-wheel.
- Condensation over enumeration: the weekly page lists its 7 days
  in one line each; the monthly page never dumps up to 31 days --
  it carries counts and hit dates only, so the prompt stays
  readable and inside the 6000-character fact cap.
- The following are never presented as decided, in any scene:
  overall cross-layer effect, annual yongshen derivation, hehua
  establishment / efficacy, changsheng per-chart computation,
  liuyue (solar-term month) facts, liuri linkage facts, cross-chart
  sanhe / branch punishment, compatibility verdicts, romance
  linkage to strength / pattern / xiyong / dayun, start-age
  numbers, marriage dates / true-love judgments, luck / yi-ji /
  yingqi outputs, scores, wealth amounts, lifespan or health
  diagnoses, and -- for yearly -- the current dayun position
  (this scenario does not compute dayun at all).
"""
import copy

_VARIANT = "ziping-structural-v1"

# Reviewed branch-pair kinds, rendered in plain Chinese. The engine
# carries these as English keys; a presentation never leaks the keys.
_RELATION_LABELS = {
    "six_harmony": "六合",
    "harm": "六害",
    "clash": "六冲",
}

_PILLAR_LABELS = {
    "year": "年柱",
    "month": "月柱",
    "day": "日柱",
    "hour": "时柱",
}

# Undecided items shared by the three day-window scenes. Each names
# a dimension the scenario limitations already state as unadjudicated;
# the list is a boundary, not a fact to be filled in later by the model.
_DAY_WINDOW_UNDECIDED = [
    "旺衰",
    "喜用",
    "大运",
    "流月",
    "三合、刑、破、合化效力",
    "时辰变化",
    "择日与应期",
]


def _sources(evidence):
    """Distinct classical titles from the scenario evidence map.

    Titles only -- never evidence ids, never original text. An empty
    or malformed map yields an empty list, never a crash.
    """
    titles = []
    for record in (evidence or {}).values():
        if not isinstance(record, dict):
            continue
        title = record.get("classic_title")
        if isinstance(title, str) and title.strip() \
                and title.strip() not in titles:
            titles.append(title.strip())
    return titles


def _limitations(limitations):
    """A defensive copy of the scenario's own limitation lines."""
    if not isinstance(limitations, list):
        raise ValueError("period presentation requires a limitations list")
    lines = [line for line in limitations
             if isinstance(line, str) and line.strip()]
    if not lines:
        raise ValueError("period presentation requires non-empty limitations")
    return list(lines)


def _ganzhi_text(ganzhi):
    """A ganzhi as one plain string, e.g. ``丙午``.

    The engine carries ganzhi as a two-character string (calendar
    ``day_ganzhi``, flow-year/month ganzhi); a ``(stem, branch)``
    pair is also accepted. Anything else fails closed.
    """
    if isinstance(ganzhi, str) and len(ganzhi) == 2:
        return ganzhi
    if isinstance(ganzhi, (list, tuple)) and len(ganzhi) == 2 \
            and all(isinstance(part, str) and len(part) == 1
                    for part in ganzhi):
        return "".join(ganzhi)
    raise ValueError("period presentation requires a two-part ganzhi")


def _branch_lines(structure, flow_branch):
    """Condensed reviewed-pair lines for one flow branch.

    One count line, one short line per hit (flow branch + natal
    pillar + plain relation name), then the boundary line. Hit rows
    carry ``rule_id`` / ``evidence_ids`` / ``traditional_result_element``
    in the engine; none of those are copied here -- the six-harmony
    result element is deliberately left out because its efficacy is
    unassessed (``transformation_effectiveness_assessed=False``).
    """
    if not isinstance(structure, dict):
        raise ValueError("period presentation requires a branch structure")
    counts = structure.get("counts") or {}
    hits = structure.get("hits") or []
    total = sum(int(counts.get(kind, 0) or 0)
                for kind in _RELATION_LABELS)
    lines = []
    if total:
        lines.append(
            f"已审配对共 {total} 处：六合 "
            f"{int(counts.get('six_harmony', 0) or 0)} 处、六害 "
            f"{int(counts.get('harm', 0) or 0)} 处、六冲 "
            f"{int(counts.get('clash', 0) or 0)} 处。")
        for hit in hits:
            if not isinstance(hit, dict):
                continue
            relation = _RELATION_LABELS.get(hit.get("relation_type"))
            if relation is None:
                continue
            pillar = _PILLAR_LABELS.get(
                hit.get("natal_pillar"), hit.get("natal_pillar") or "")
            branch = hit.get("natal_branch") or ""
            lines.append(f"{flow_branch}与{pillar}{branch}：{relation}。")
    else:
        lines.append("与原局四柱没有已审六合、六害、六冲配对。")
    lines.append("以上只列已审成对结构，不推断作用强弱；"
                 "三合、刑、破、合化效力未裁定。")
    return lines


def _base(title, summary, sections, evidence, limitations, undecided):
    return {
        "variant": _VARIANT,
        "title": title,
        "status": "presented",
        "summary": summary,
        "sections": sections,
        "sources": _sources(evidence),
        "limitations": _limitations(limitations),
        "undecided": list(undecided),
    }


def _require(mapping, key):
    value = mapping.get(key)
    if value is None or value == "":
        raise ValueError(f"period presentation is missing {key}")
    return value


def build_daily_presentation(result, evidence, limitations, *,
                             day_basis, branch_basis):
    """Organize one already-computed ``_daily`` result for AI input."""
    if not isinstance(result, dict):
        raise ValueError("daily presentation requires a scenario result")
    target = result.get("target_day") or {}
    natal = result.get("natal") or {}
    day_master = (natal.get("day_master") or {}).get("stem")
    if not isinstance(day_master, str) or not day_master:
        raise ValueError("daily presentation requires a natal day master")
    date = _require(target, "date")
    ganzhi = _ganzhi_text(_require(target, "ganzhi"))
    stem = _require(target, "stem")
    branch = _require(target, "branch")
    ten_god = _require(target, "stem_ten_god")
    group_label = target.get("structure_group_label") or ""
    xianchi = result.get("xianchi") or {}
    activation = xianchi.get("target_day_activation") or {}
    year_basis = activation.get("year_branch_basis") or {}
    day_basis_row = activation.get("day_branch_basis") or {}

    def _hit_line(basis_row, basis_name):
        target_branch = basis_row.get("target_branch")
        matched = basis_row.get("matched") is True
        if not isinstance(target_branch, str) or not target_branch:
            raise ValueError(
                "daily presentation requires a xianchi target branch")
        return (f"咸池{basis_name}目标为{target_branch}，当日地支{branch}，"
                f"{'命中' if matched else '未命中'}。")

    xianchi_lines = [
        _hit_line(year_basis, "年支"),
        _hit_line(day_basis_row, "日支"),
        "命中只表示固定查表结构相同，不等同于当天一定有桃花或感情事件。",
    ]
    branch_structure = result.get("day_branch_interactions") or {}
    branch_lines = _branch_lines(branch_structure, branch)
    counts = branch_structure.get("counts") or {}
    pair_total = sum(int(counts.get(kind, 0) or 0)
                     for kind in _RELATION_LABELS)
    hit_count = sum(1 for row in (year_basis, day_basis_row)
                    if row.get("matched") is True)
    summary = (
        f"{date}为{ganzhi}；日干{stem}相对日主{day_master}为{ten_god}"
        f"{'（' + group_label + '）' if group_label else ''}。"
        f"咸池命中{hit_count}处；当日地支与原局四柱的已审配对共{pair_total}处。"
    )
    sections = [
        {"id": "target_day", "title": "当日干支",
         "lines": [
             f"目标日{date}，干支{ganzhi}。",
             f"日干{stem}相对日主{day_master}为{ten_god}"
             f"{'，归入' + group_label + '一组' if group_label else ''}。",
         ],
         "basis": day_basis},
        {"id": "xianchi", "title": "咸池",
         "lines": xianchi_lines, "basis": day_basis},
        {"id": "branch_interactions", "title": "当日地支与原局",
         "lines": branch_lines, "basis": branch_basis},
    ]
    return _base("今日结构", summary, sections, evidence, limitations,
                 _DAY_WINDOW_UNDECIDED)


def _period_counts_sentence(days):
    """``财星 2 天、官杀 1 天……`` from per-day group labels only."""
    counts = {}
    order = []
    for day in days:
        label = day.get("structure_group_label")
        if not isinstance(label, str) or not label:
            continue
        if label not in counts:
            counts[label] = 0
            order.append(label)
        counts[label] += 1
    if not order:
        return "十神分组出现次数未统计。"
    return "十神分组出现次数：" + "、".join(
        f"{label} {counts[label]} 天" for label in order) + "。"


def _period_summary_lines(days, summary):
    """Counts + hit dates, never per-hit engine rows."""
    lines = [_period_counts_sentence(days)]
    xianchi_dates = summary.get("xianchi_hit_dates") or []
    if xianchi_dates:
        rendered = []
        for row in xianchi_dates:
            if not isinstance(row, dict) or not row.get("date"):
                continue
            try:
                ganzhi_text = _ganzhi_text(row.get("ganzhi"))
            except ValueError:
                ganzhi_text = ""
            rendered.append(f"{row.get('date')}（{ganzhi_text}）")
        if rendered:
            lines.append(f"咸池命中{len(rendered)}日：{'、'.join(rendered)}。")
        else:
            lines.append("咸池没有命中日。")
    else:
        lines.append("咸池没有命中日。")
    branch_counts = summary.get("branch_relation_counts") or {}
    total = sum(int(branch_counts.get(kind, 0) or 0)
                for kind in _RELATION_LABELS)
    lines.append(
        f"流日地支与原局四柱的已审配对共 {total} 处：六合 "
        f"{int(branch_counts.get('six_harmony', 0) or 0)} 处、六害 "
        f"{int(branch_counts.get('harm', 0) or 0)} 处、六冲 "
        f"{int(branch_counts.get('clash', 0) or 0)} 处。")
    lines.append("一周/一月内十神结构出现次数只是日期分布，不代表某类力量"
                 "更旺、更吉或更凶。")
    return lines


def _period_day_lines(days):
    """One short line per day: date, ganzhi, ten god, hit markers."""
    lines = []
    for day in days:
        date = day.get("date") or ""
        ganzhi = day.get("ganzhi")
        try:
            ganzhi_text = _ganzhi_text(ganzhi)
        except ValueError:
            ganzhi_text = ""
        ten_god = day.get("stem_ten_god") or ""
        label = day.get("structure_group_label") or ""
        markers = []
        if day.get("xianchi_hit_count"):
            markers.append(f"咸池命中{day['xianchi_hit_count']}处")
        interactions = day.get("branch_interactions") or {}
        counts = interactions.get("counts") or {}
        hits = sum(int(counts.get(kind, 0) or 0)
                   for kind in _RELATION_LABELS)
        if hits:
            markers.append(f"地支配对{hits}处")
        line = (f"{date} {ganzhi_text}，日干{ten_god}"
                f"{'（' + label + '）' if label else ''}"
                + (f"；{ '、'.join(markers)}" if markers else ""))
        lines.append(line)
    return lines


def _build_period_presentation(kind, result, evidence, limitations, *,
                               day_basis, branch_basis):
    if not isinstance(result, dict):
        raise ValueError("period presentation requires a scenario result")
    period = result.get("week") or result.get("month") or {}
    days = period.get("days") or []
    if not days:
        raise ValueError("period presentation requires at least one day")
    summary_data = result.get("summary") or {}
    if kind == "weekly":
        title = "本周结构"
        span = (f"{period.get('start_date')}至{period.get('end_date')}"
                f"共{len(days)}日")
    else:
        title = "本月结构"
        span = (f"{period.get('target_month')}共"
                f"{period.get('day_count', len(days))}日")
    summary = (f"{span}；{_period_counts_sentence(days)}"
               f"咸池命中{len(summary_data.get('xianchi_hit_dates') or [])}日。")
    sections = [
        {"id": "period_summary", "title": "周期汇总",
         "lines": _period_summary_lines(days, summary_data),
         "basis": day_basis},
    ]
    if kind == "weekly":
        sections.append(
            {"id": "days", "title": "七日结构",
             "lines": _period_day_lines(days), "basis": day_basis})
    else:
        branch_dates = summary_data.get("branch_relation_dates") or []
        if branch_dates:
            lines = []
            for row in branch_dates:
                if not isinstance(row, dict) or not row.get("date"):
                    continue
                relations = row.get("relations") or []
                count = len([item for item in relations
                             if isinstance(item, dict)])
                try:
                    ganzhi_text = _ganzhi_text(row.get("ganzhi"))
                except ValueError:
                    ganzhi_text = ""
                lines.append(f"{row.get('date')}（{ganzhi_text}）："
                             f"地支配对{count}处。")
            if lines:
                sections.append(
                    {"id": "branch_dates", "title": "地支配对日期",
                     "lines": lines, "basis": branch_basis})
    return _base(title, summary, sections, evidence, limitations,
                 _DAY_WINDOW_UNDECIDED)


def build_weekly_presentation(result, evidence, limitations, *,
                              day_basis, branch_basis):
    """Organize one already-computed ``_weekly`` result for AI input."""
    return _build_period_presentation(
        "weekly", result, evidence, limitations,
        day_basis=day_basis, branch_basis=branch_basis)


def build_monthly_presentation(result, evidence, limitations, *,
                               day_basis, branch_basis):
    """Organize one already-computed ``_monthly`` result for AI input."""
    return _build_period_presentation(
        "monthly", result, evidence, limitations,
        day_basis=day_basis, branch_basis=branch_basis)


def build_yearly_presentation(result, evidence, limitations, *,
                              year_basis, branch_basis):
    """Organize one already-computed ``_yearly`` result for AI input.

    Yearly carries no dayun: the backend flow-year computation does
    not know the current period, so the presentation says so plainly
    instead of borrowing a dayun position from another page's cache
    (cross-request splicing is forbidden by ai-input-structure.md
    §3.2 rule 2).
    """
    if not isinstance(result, dict):
        raise ValueError("yearly presentation requires a scenario result")
    target = result.get("target_year") or {}
    natal = result.get("natal") or {}
    day_master = (natal.get("day_master") or {}).get("stem")
    if not isinstance(day_master, str) or not day_master:
        raise ValueError("yearly presentation requires a natal day master")
    year = _require(target, "year")
    ganzhi = _ganzhi_text(_require(target, "ganzhi"))
    stem = _require(target, "stem")
    branch = _require(target, "branch")
    ten_god = _require(target, "stem_ten_god")
    branch_structure = result.get("annual_branch_interactions") or {}
    branch_lines = _branch_lines(branch_structure, branch)
    counts = branch_structure.get("counts") or {}
    pair_total = sum(int(counts.get(kind, 0) or 0)
                     for kind in _RELATION_LABELS)
    summary = (
        f"{year}年流年干支{ganzhi}；流年天干{stem}相对日主{day_master}为"
        f"{ten_god}。流年地支与原局四柱的已审配对共{pair_total}处；"
        "本场景不计算大运，当期运位置暂不可判。"
    )
    sections = [
        {"id": "target_year", "title": "流年干支",
         "lines": [
             f"目标年{year}年，流年干支{ganzhi}。",
             f"流年天干{stem}相对日主{day_master}为{ten_god}。",
             "流年干支以目标年7月1日为参考日取定。",
         ],
         "basis": year_basis},
        {"id": "branch_interactions", "title": "流年地支与原局",
         "lines": branch_lines, "basis": branch_basis},
        {"id": "dayun", "title": "大运",
         "lines": [
             "本场景不计算大运；当期运位置暂不可判。",
             "大运与原局、流年的相互作用效力未裁定。",
         ],
         "basis": "大运不在本场景计算范围内。"},
    ]
    undecided = [
        "大运与原局、流年的相互作用效力",
        "流年喜用推演",
        "年度应期",
        "桃花、婚恋、事业、财富、健康或事件应期判断",
    ]
    return _base("流年结构", summary, sections, evidence, limitations,
                 undecided)


# Backwards-compatible alias for the shared period builder (tests and
# future callers that only know the period kind).
def build_period_presentation(kind, result, evidence, limitations, *,
                              day_basis, branch_basis):
    """Dispatch to the weekly / monthly builder by ``kind``."""
    if kind == "weekly":
        return build_weekly_presentation(
            result, evidence, limitations,
            day_basis=day_basis, branch_basis=branch_basis)
    if kind == "monthly":
        return build_monthly_presentation(
            result, evidence, limitations,
            day_basis=day_basis, branch_basis=branch_basis)
    raise ValueError(f"unsupported period kind: {kind}")
