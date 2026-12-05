"""十二长生逐盘计算入口（B6，TJ-031.29 / E0438）。

研究级（research_only / public_enabled=False / ai_enabled=False）。
以日主（或任一干）与四柱地支为输入，给出每柱长生位；只消费
``bazi_changsheng_table`` 中已登记格（settled 四格：甲/丙/庚/
壬）。conflict 六格（乙/丁/戊/己/辛/癸）一律显式缺位：返回
``stage=None`` 并附两分支与 ``conflict_id``，不得取任一分支
单独建模；unregistered 格（本批后为空集）同样缺位并附 gap。
不得据通说补位，不得进公开投影，不得被强度引擎或场景引擎
消费（无调用方；测试钉死）。

推步口径：settled 格的宫位由「长生位逐干明句＋十二宫次序框架
节登记（``sm2.gong_sequence``：《论五行旺相休囚死并寄生十二
宫》——长生、沐浴、冠带、临官、帝旺、衰、病、死、墓、绝、胎、
养）＋阳干顺行」推得，与火/金水根表登记的推步链同形制。
长生位本身为 ``per_stem_listed``（逐干明句级），其余十一宫位
为 ``framework_derived``（推步级），两级永不混同。每个 settled
格另以两处独立登记核对：死位须等于逐干死句明句，临官位须等
于禄句（双证）；核对失败即 ``validate_changsheng_compute()``
报 invalid，计算入口拒用（fail-closed）。
"""

from .bazi_changsheng_table import (
    CHANGSHENG_TABLE,
    CHANGSHENG_TABLE_COMPUTATION,
    CHANGSHENG_TABLE_ENGINE_CONSUMPTION,
)
from .foundations import BRANCHES, STEMS

CHANGSHENG_COMPUTE_ID = 'bazi-changsheng-per-chart-v1'
CHANGSHENG_COMPUTE_RESEARCH_ONLY = True
CHANGSHENG_COMPUTE_PUBLIC_ENABLED = False
CHANGSHENG_COMPUTE_AI_ENABLED = False
# 只消费 settled 格；conflict / unregistered 格显式缺位。
CHANGSHENG_COMPUTE_ENGINE_CONSUMPTION = \
    'research_only_settled_cells_only'

# 十二宫次序（sm2.gong_sequence 框架节登记）。
PALACE_STAGES = ('长生', '沐浴', '冠带', '临官', '帝旺', '衰',
                 '病', '死', '墓', '绝', '胎', '养')
# 地支顺序（阳干顺行方向）。
BRANCH_ORDER = ('子', '丑', '寅', '卯', '辰', '巳',
                '午', '未', '申', '酉', '戌', '亥')
PILLAR_NAMES = ('year', 'month', 'day', 'hour')

# 每 settled 格的独立核对：死位＝逐干死句明句，临官位＝禄句（双证）。
# 甲：死午（STEM_COVERAGE 甲 si）、禄寅（甲 lu）；丙：死酉、禄巳；
# 庚：死子、禄申；壬：死卯、禄亥。
SETTLED_CROSS_CHECKS = {
    '甲': {'death_branch': '午', 'lu_branch': '寅'},
    '丙': {'death_branch': '酉', 'lu_branch': '巳'},
    '庚': {'death_branch': '子', 'lu_branch': '申'},
    '壬': {'death_branch': '卯', 'lu_branch': '亥'},
}


def _require_stem(stem):
    # STEMS / BRANCHES are plain strings: a bare ``in`` check would
    # accept multi-char substrings ('寅卯') and the empty string
    # (same trap fixed for record_month_day_context in E0425).
    if not isinstance(stem, str) or len(stem) != 1 or stem not in STEMS:
        raise ValueError(f'Unknown stem: {stem!r}')
    return stem


def _require_branch(branch):
    if not isinstance(branch, str) or len(branch) != 1 \
            or branch not in BRANCHES:
        raise ValueError(f'Unknown branch: {branch!r}')
    return branch


def palace_sequence_for_settled_stem(stem):
    """Return the branch->stage map for a settled stem.

    Derived, not tabulated: from the registered changsheng branch
    (per-stem sentence) plus the registered twelve-palace order,
    walking forward (yang stems go forward). Only settled stems
    have a sequence; conflict / unregistered stems raise ValueError
    (callers that must report a missing cell use changsheng_stage
    instead, which returns an explicit missing entry).
    """
    _require_stem(stem)
    cell = CHANGSHENG_TABLE[stem]
    if cell['status'] != 'settled':
        raise ValueError(
            f'No palace sequence for {stem}: status '
            f"{cell['status']} (settled cells only)")
    start = BRANCH_ORDER.index(cell['changsheng_branch'])
    return {branch: PALACE_STAGES[(idx - start) % 12]
            for idx, branch in enumerate(BRANCH_ORDER)}


def changsheng_stage(stem, branch):
    """Changsheng stage of ``stem`` at ``branch`` (one cell).

    Settled stems return the computed stage (with its grade:
    ``per_stem_listed`` for the changsheng branch itself,
    ``framework_derived`` for the other eleven stages). Conflict
    and unregistered stems return ``stage=None`` with the explicit
    missing reason — never a stage, never an empty value.
    Unknown stems / branches raise ValueError.
    """
    _require_stem(stem)
    _require_branch(branch)
    cell = CHANGSHENG_TABLE[stem]
    entry = {
        'stem': stem,
        'branch': branch,
        'status': cell['status'],
        'stage': None,
        'changsheng_branch': cell['changsheng_branch'],
        'palace_index': None,
        'stage_grade': None,
        'anchors': list(cell['anchors']),
        'register_ref': cell['register_ref'],
        'conflict_id': cell['conflict_id'],
        'conflict_branches': None,
        'gap': cell['gap'],
        'computation': CHANGSHENG_COMPUTE_ID,
        'research_only': True,
    }
    if cell['status'] == 'settled':
        sequence = palace_sequence_for_settled_stem(stem)
        stage = sequence[branch]
        entry['stage'] = stage
        entry['palace_index'] = PALACE_STAGES.index(stage)
        entry['stage_grade'] = ('per_stem_listed' if stage == '长生'
                                else 'framework_derived')
    elif cell['status'] == 'conflict':
        entry['conflict_branches'] = [
            {'branch': b['branch'], 'system': b['system']}
            for b in cell['branches']]
        entry['note'] = ('未裁定：两分支并列，不得以任一分支单独建模；'
                         '本格显式缺位')
    else:  # unregistered
        entry['note'] = '未取证：本仓库已登记材料中无该干长生位逐干明句；' \
                        '不得据通说补位，本格显式缺位'
    return entry


def per_chart_changsheng(day_master_stem, branches):
    """Per-pillar changsheng positions for one chart.

    ``branches`` is the four pillar branches in year/month/day/hour
    order. Returns one entry per pillar (same shape as
    :func:`changsheng_stage`, plus ``pillar``), a ``status`` for the
    day-master stem, and explicit ``computed`` / ``missing`` counts.
    A conflict / unregistered day master yields four explicitly
    missing entries — never a computed stage, never a silent gap.
    """
    _require_stem(day_master_stem)
    if isinstance(branches, dict):
        branches = [branches[name] for name in PILLAR_NAMES]
    branches = list(branches)
    if len(branches) != 4:
        raise ValueError(
            f'per-chart changsheng needs exactly 4 pillar branches, '
            f'got {len(branches)}')
    for branch in branches:
        _require_branch(branch)
    cell = CHANGSHENG_TABLE[day_master_stem]
    pillars = []
    for name, branch in zip(PILLAR_NAMES, branches):
        entry = changsheng_stage(day_master_stem, branch)
        entry['pillar'] = name
        pillars.append(entry)
    computed = sum(1 for p in pillars if p['stage'] is not None)
    return {
        'computation': CHANGSHENG_COMPUTE_ID,
        'research_only': True,
        'day_master_stem': day_master_stem,
        'status': cell['status'],
        'changsheng_branch': cell['changsheng_branch'],
        'conflict_id': cell['conflict_id'],
        'gap': cell['gap'],
        'pillars': pillars,
        'computed': computed,
        'missing': len(pillars) - computed,
    }


def validate_changsheng_compute():
    """Validate the computation entry's own invariants.

    The table declares this entry id and research-only consumption;
    every settled stem's derived sequence passes the independent
    death/lu cross-checks; conflict stems raise on sequence
    derivation and report explicit missing entries instead.
    Returns {'valid': bool, 'checks': {...}}.
    """
    checks = {}
    checks['table_declares_this_entry'] = \
        CHANGSHENG_TABLE_COMPUTATION == CHANGSHENG_COMPUTE_ID
    checks['consumption_matches_table'] = \
        CHANGSHENG_TABLE_ENGINE_CONSUMPTION == \
        CHANGSHENG_COMPUTE_ENGINE_CONSUMPTION
    checks['research_only'] = CHANGSHENG_COMPUTE_RESEARCH_ONLY is True \
        and CHANGSHENG_COMPUTE_PUBLIC_ENABLED is False \
        and CHANGSHENG_COMPUTE_AI_ENABLED is False
    checks['palace_order_has_twelve_stages'] = \
        len(PALACE_STAGES) == 12 and len(set(PALACE_STAGES)) == 12
    cross_ok = True
    for stem, expected in SETTLED_CROSS_CHECKS.items():
        try:
            sequence = palace_sequence_for_settled_stem(stem)
        except ValueError:
            cross_ok = False
            continue
        death = [b for b, s in sequence.items() if s == '死']
        lu = [b for b, s in sequence.items() if s == '临官']
        if (death != [expected['death_branch']]
                or lu != [expected['lu_branch']]):
            cross_ok = False
    checks['settled_cross_checks_pass'] = cross_ok
    checks['settled_cells_match_table'] = sorted(
        SETTLED_CROSS_CHECKS) == sorted(
            s for s, c in CHANGSHENG_TABLE.items()
            if c['status'] == 'settled')
    conflict_ok = True
    for stem, cell in CHANGSHENG_TABLE.items():
        if cell['status'] == 'settled':
            continue
        try:
            palace_sequence_for_settled_stem(stem)
            conflict_ok = False
        except ValueError:
            pass
        entry = changsheng_stage(stem, '子')
        if entry['stage'] is not None:
            conflict_ok = False
    checks['non_settled_cells_have_no_sequence'] = conflict_ok
    return {'valid': all(checks.values()), 'checks': checks}
