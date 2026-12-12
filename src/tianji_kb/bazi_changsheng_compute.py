"""十二长生逐盘计算入口（B6，TJ-031.32 / E0441）。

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
于禄句（双证）。核对在计算入口内执行（fail-closed）：登记值
异常（状态未知、长生位缺失/非法、核对登记缺失、conflict 格
结构异常）或死/禄交叉核对不合时，入口抛 ``ValueError`` 拒绝
计算，不产生任何宫位；独立 validator 只把同一检查报为
invalid。入口与 validator 共享纯检查函数，互不调用，无递归。

分支甲条件性研究试点（2026-12-06 用户批准，比较文档 §9.1）：
计算入口另立试点函数（``palace_sequence_for_pilot_stem`` /
``changsheng_stage_pilot`` / ``per_chart_changsheng_pilot``，入口
``bazi-changsheng-pilot-branch-a-v1``），只覆盖 conflict 六格
（乙/丁/戊/己/辛/癸），用分支甲值（乙午、丁酉、戊寅、己酉、
辛子、癸卯）；已确定的甲/丙/庚/壬四格不动，基础入口对六格
仍显式缺位（冲突分支仍未决）。试点亦 research_only，不进
公开投影，不被任何引擎消费（无调用方）。六格帝旺位按宫序推
步登记为 ``framework_derived``，永不表述为明句。己格理据依
赖丁生酉——丁取酉后理据成立（见 ``JI_DING_LINKAGE``），丁
将来若另有处置须复核理据强度（生句本身不受影响）。丁形态
继续 ``blocked_by_conflict``，不得据试点口径提前建形态；试
点晋升公开须另行裁定。试点入口同为 fail-closed：试点登记值
与表内阴阳分判分支不一致、表状态不再为 conflict、或死/禄/
帝旺核对不合时，入口抛 ``ValueError`` 拒绝计算。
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


def _is_branch(value):
    return isinstance(value, str) and len(value) == 1 \
        and value in BRANCHES


def _derive_sequence(start_branch, direction):
    """Pure palace-sequence derivation (no registration access).

    Walks the registered twelve-palace order from the changsheng
    branch: ``forward`` for yang stems, ``reverse`` for yin stems
    under the branch-A pilot caliber. Callers validate the
    registration first; this helper only derives.
    """
    start = BRANCH_ORDER.index(start_branch)
    if direction == 'forward':
        return {branch: PALACE_STAGES[(idx - start) % 12]
                for idx, branch in enumerate(BRANCH_ORDER)}
    return {branch: PALACE_STAGES[(start - idx) % 12]
            for idx, branch in enumerate(BRANCH_ORDER)}


def _cross_check_failures(sequence, expected):
    """Pure death/lu cross-check: failure strings, empty = pass.

    Shared by the computation entries (which refuse to compute on
    any failure) and the independent validators (which report the
    same failure as invalid), so the two can never drift apart.
    Neither path calls the other, so there is no recursion.
    """
    failures = []
    death = [b for b, s in sequence.items() if s == '死']
    if death != [expected['death_branch']]:
        failures.append(
            f'death branch {death} != registered death sentence '
            f"{expected['death_branch']}")
    lu = [b for b, s in sequence.items() if s == '临官']
    if lu != [expected['lu_branch']]:
        failures.append(
            f'lu （临官） branch {lu} != registered lu sentence '
            f"{expected['lu_branch']}")
    return failures


# Value-bearing registration keys every cell must carry; a cell
# missing any of them is a registration anomaly, not a reportable
# entry.
_CELL_KEYS = ('status', 'changsheng_branch', 'branches', 'anchors',
              'register_ref', 'conflict_id', 'gap')


def _registered_cell(stem):
    cell = CHANGSHENG_TABLE.get(stem)
    if cell is None or not isinstance(cell, dict) \
            or any(key not in cell for key in _CELL_KEYS):
        raise ValueError(
            f'Registration anomaly for {stem}: no well-formed '
            f'changsheng cell registered; refusing to compute')
    return cell


def _require_settled_sequence(stem):
    """Fail-closed gate for the settled computation entry.

    Returns the derived palace sequence only when the registered
    cell is structurally sound AND the derived sequence passes the
    independent death/lu cross-checks. Any registration anomaly —
    non-settled status, missing/invalid changsheng branch, missing
    cross-check registration — or a death/lu mismatch raises
    ValueError and no stage is computed.
    """
    cell = _registered_cell(stem)
    if cell['status'] != 'settled':
        raise ValueError(
            f'No palace sequence for {stem}: status '
            f"{cell['status']} (settled cells only)")
    branch = cell['changsheng_branch']
    if not _is_branch(branch):
        raise ValueError(
            f'Registration anomaly for {stem}: settled cell '
            f'changsheng_branch {branch!r} is not a branch; '
            f'refusing to compute')
    expected = SETTLED_CROSS_CHECKS.get(stem)
    if expected is None:
        raise ValueError(
            f'Registration anomaly for {stem}: settled cell has no '
            f'death/lu cross-check registration; '
            f'refusing to compute')
    sequence = _derive_sequence(branch, 'forward')
    failures = _cross_check_failures(sequence, expected)
    if failures:
        raise ValueError(
            f'Cross-check anomaly for {stem}: '
            + '; '.join(failures) + '; refusing to compute')
    return sequence


def _require_missing_cell(stem):
    """Fail-closed gate for explicit-missing entries.

    Conflict / unregistered cells compute no stage, but the entry
    still reports their registration; a structurally anomalous
    registration (unknown status, wrong branch list, a stray
    changsheng branch) is refused rather than reported as a
    well-formed missing entry.
    """
    cell = _registered_cell(stem)
    status = cell['status']
    if status == 'conflict':
        branches = cell['branches']
        sound = cell['changsheng_branch'] is None \
            and isinstance(branches, list) and len(branches) == 2 \
            and bool(cell['conflict_id']) \
            and all(isinstance(b, dict) and _is_branch(b.get('branch'))
                    and bool(b.get('system')) for b in branches)
        if not sound:
            raise ValueError(
                f'Registration anomaly for {stem}: conflict cell '
                f'must carry exactly two named branches, a '
                f'conflict_id and no changsheng_branch; '
                f'refusing to report')
    elif status == 'unregistered':
        if not (cell['changsheng_branch'] is None
                and cell['branches'] is None and cell['gap']):
            raise ValueError(
                f'Registration anomaly for {stem}: unregistered '
                f'cell must carry a gap and no branch; '
                f'refusing to report')
    else:
        raise ValueError(
            f'Registration anomaly for {stem}: unknown status '
            f'{status!r}; refusing to report')
    return cell


def palace_sequence_for_settled_stem(stem):
    """Return the branch->stage map for a settled stem.

    Derived, not tabulated: from the registered changsheng branch
    (per-stem sentence) plus the registered twelve-palace order,
    walking forward (yang stems go forward). Only settled stems
    have a sequence; conflict / unregistered stems raise ValueError
    (callers that must report a missing cell use changsheng_stage
    instead, which returns an explicit missing entry). A settled
    cell whose registration is anomalous or whose derived sequence
    fails the death/lu cross-checks also raises ValueError — the
    entry refuses to compute (fail-closed).
    """
    _require_stem(stem)
    return _require_settled_sequence(stem)


def changsheng_stage(stem, branch):
    """Changsheng stage of ``stem`` at ``branch`` (one cell).

    Settled stems return the computed stage (with its grade:
    ``per_stem_listed`` for the changsheng branch itself,
    ``framework_derived`` for the other eleven stages). Conflict
    and unregistered stems return ``stage=None`` with the explicit
    missing reason — never a stage, never an empty value.
    Unknown stems / branches raise ValueError, as does any
    registration anomaly or death/lu cross-check failure
    (fail-closed: the entry refuses rather than computing or
    reporting from a corrupted registration).
    """
    _require_stem(stem)
    _require_branch(branch)
    cell = _registered_cell(stem)
    sequence = None
    if cell['status'] == 'settled':
        sequence = _require_settled_sequence(stem)
    else:
        _require_missing_cell(stem)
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
    if sequence is not None:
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
    cell = _registered_cell(day_master_stem)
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
        cell = CHANGSHENG_TABLE.get(stem) or {}
        branch = cell.get('changsheng_branch')
        if cell.get('status') != 'settled' or not _is_branch(branch):
            cross_ok = False
            continue
        sequence = _derive_sequence(branch, 'forward')
        if _cross_check_failures(sequence, expected):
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
        try:
            entry = changsheng_stage(stem, '子')
        except ValueError:
            # Anomalous registration: the entry refuses, which the
            # validator reports as invalid rather than propagating.
            conflict_ok = False
            continue
        if entry['stage'] is not None:
            conflict_ok = False
    checks['non_settled_cells_have_no_sequence'] = conflict_ok
    return {'valid': all(checks.values()), 'checks': checks}


# ---- 分支甲条件性研究试点（六格，2026-12-06 用户批准）----
# 口径：比较文档 b6-six-stems-comparison.md §9.1——六格统一以
# 分支甲（阴阳分判）作为条件性研究试点建模口径。试点不是裁定：
# 表登记仍为 conflict（两分支并列），体例原则仍未裁定，试点晋
# 升公开须另行裁定。

CHANGSHENG_PILOT_ID = 'bazi-changsheng-pilot-branch-a-v1'
CHANGSHENG_PILOT_RESEARCH_ONLY = True
CHANGSHENG_PILOT_PUBLIC_ENABLED = False
CHANGSHENG_PILOT_AI_ENABLED = False
CHANGSHENG_PILOT_ENGINE_CONSUMPTION = \
    'research_only_pilot_branch_a_only'

# 分支甲长生位（§9.1 批准口径）：乙午、丁酉、戊寅、己酉、辛子、癸卯。
PILOT_BRANCH_A = {'乙': '午', '丁': '酉', '戊': '寅',
                  '己': '酉', '辛': '子', '癸': '卯'}
# 宫序方向：阳干顺行，阴干逆行（比较文档各格宫序验算）。
PILOT_DIRECTIONS = {'乙': 'reverse', '丁': 'reverse', '戊': 'forward',
                    '己': 'reverse', '辛': 'reverse', '癸': 'reverse'}
# 三锚点核对：死位＝逐干死句明句，临官位＝禄句（双证）；与 settled
# 格同形制，断言不得放宽（TJ-010.3）。
PILOT_CROSS_CHECKS = {
    '乙': {'death_branch': '亥', 'lu_branch': '卯'},
    '丁': {'death_branch': '寅', 'lu_branch': '午'},
    '戊': {'death_branch': '酉', 'lu_branch': '巳'},
    '己': {'death_branch': '寅', 'lu_branch': '午'},
    '辛': {'death_branch': '巳', 'lu_branch': '酉'},
    '癸': {'death_branch': '申', 'lu_branch': '子'},
}
# 帝旺位：宫序推步所得，framework_derived，永不表述为明句
# （比较文档 §10 #3；六格均无逐干逐字句）。
PILOT_DIWANG = {'乙': '寅', '丁': '巳', '戊': '午',
                '己': '巳', '辛': '申', '癸': '亥'}
# 每格取舍依据（随行标注，§9.1）：干级明句自洽点＋分支乙冲突点
# ＋证据等级。引文定位见比较文档 §11.3 引文索引。
PILOT_BASIS = {
    '乙': {
        'changsheng_anchor': 'stem-coverage.yi.sheng',
        'death_anchor': 'stem-coverage.yi.si',
        'lu_anchor': 'stem-coverage.yi.lu',
        'rationale': '干级三句自洽：生午、死亥、禄卯，同属午起阴干'
                     '逆行宫序',
        'branch_b_conflict': '分支乙无干级明句；其宫序死午与逐干死句'
                             '「故乙木死于亥」直接冲突，临官寅与禄卯冲突',
        'evidence_grade': 'stem_sentence_three',
    },
    '丁': {
        'changsheng_anchor': 'sm2.ding_sheng',
        'death_anchor': 'sm2.ding_shengsi',
        'lu_anchor': 'sm2.ding_lu',
        'rationale': '三命逐干两见＋神峰楠曰同读，跨书干级互证',
        'branch_b_conflict': '分支乙无干级明句；神峰内部自相分歧'
                             '（四生寅 vs 楠曰酉）；分支乙下寅同时为长生位'
                             '与死位，同一支不能两义',
        'evidence_grade': 'stem_sentence_two_plus_cross_book',
    },
    '戊': {
        'changsheng_anchor': 'sm.wu_shengsi',
        'death_anchor': 'sm.wu_shengsi',
        'lu_anchor': 'sm.wu_lu',
        'rationale': '逐干明句＋理据＋作者论曰设问驳斥三层齐备',
        'branch_b_conflict': '分支乙行级四表自洽但无干级明句；其宫序死卯'
                             '与死句「死于酉」冲突，临官亥与禄巳冲突',
        'evidence_grade': 'stem_sentence_plus_rationale_plus_lun_yue',
    },
    '己': {
        'changsheng_anchor': 'sm.ji_shengsi',
        'death_anchor': 'sm.ji_shengsi',
        'lu_anchor': 'sm.ji_lu',
        'rationale': '生死合句＋论曰“巳土生于酉明矣”＋禄句三重支撑；'
                     '理据依赖丁生酉（见 ding_linkage）',
        'branch_b_conflict': '分支乙无干级明句；其宫序死卯与死句「死于寅」'
                             '冲突，临官亥与禄午冲突',
        'evidence_grade':
            'stem_sentence_plus_rationale_conditional_on_ding',
    },
    '辛': {
        'changsheng_anchor': 'sm.xin_sheng',
        'death_anchor': 'sm.xin_shengsi',
        'lu_anchor': 'sm.xin_lu',
        'rationale': '三句干级明句自洽（生子、死巳、禄酉）',
        'branch_b_conflict': '分支乙核心主张与逐干死句构成同一支的直接'
                             '对立（巳既死又生），六格中最强的反证形态',
        'evidence_grade': 'stem_sentence_three',
    },
    '癸': {
        'changsheng_anchor': 'sm.gui_shengsi',
        'death_anchor': 'sm.gui_shengsi',
        'lu_anchor': 'sm.gui_lu',
        'rationale': '生死合句＋禄句两句自洽（无独立生句，证据强度略'
                     '弱于辛）',
        'branch_b_conflict': '分支乙同样与死句构成同一支的直接对立'
                             '（申既死又生）',
        'evidence_grade': 'stem_sentence_two',
    },
}
# 己格丁联动（比较文档 §5.2）：己段理据以“丁火生于酉”立论，与丁
# conflict 的分支甲同读；丁取酉后理据成立。丁将来若另有处置，己
# 分支甲的理据强度须复核——己段生死合句本身不依赖该理据，理据动
# 摇不牵连生句。戊/己同 conflict 同进同退（§9.4）。
JI_DING_LINKAGE = (
    '己格理据依赖丁生酉：己段理据「至于酉地丁火而生丁火既生己土'
    '亦能生也」以“丁火生于酉”立论，与丁 conflict 的分支甲同读；'
    '丁取酉后理据成立。丁 conflict 将来若另有处置，己分支甲的理据'
    '强度须复核——己段生死合句「故己土生于酉而死于寅」本身不依赖'
    '该理据，理据动摇不牵连生句。'
)


def _require_pilot_sequence(stem):
    """Fail-closed gate for the branch-A pilot entry.

    Returns the derived palace sequence only when the pilot
    registration is sound: the branch-A value matches the table's
    阴阳分判 branch, the table status is still ``conflict``, the
    direction / basis / diwang registrations are present, and the
    derived sequence passes the death/lu cross-checks and the
    diwang check. Any anomaly raises ValueError and no pilot stage
    is computed.
    """
    if stem not in PILOT_BRANCH_A:
        raise ValueError(
            f'No pilot palace sequence for {stem}: pilot stems only')
    branch = PILOT_BRANCH_A[stem]
    direction = PILOT_DIRECTIONS.get(stem)
    if not _is_branch(branch) \
            or direction not in ('forward', 'reverse') \
            or stem not in PILOT_BASIS:
        raise ValueError(
            f'Registration anomaly for {stem}: pilot branch / '
            f'direction / basis registration unsound; '
            f'refusing to compute')
    cell = _registered_cell(stem)
    if cell['status'] != 'conflict':
        raise ValueError(
            f'Registration anomaly for {stem}: pilot requires the '
            f"table status to stay 'conflict', got "
            f"{cell['status']!r}; refusing to compute")
    branch_a = [b for b in (cell['branches'] or [])
                if isinstance(b, dict)
                and b.get('system') == '阴阳分判']
    if len(branch_a) != 1 or branch_a[0].get('branch') != branch:
        raise ValueError(
            f'Registration anomaly for {stem}: pilot branch-A '
            f'value {branch!r} does not match the table '
            f'阴阳分判 registration; refusing to compute')
    expected = PILOT_CROSS_CHECKS.get(stem)
    if expected is None:
        raise ValueError(
            f'Registration anomaly for {stem}: pilot cell has no '
            f'death/lu cross-check registration; '
            f'refusing to compute')
    sequence = _derive_sequence(branch, direction)
    failures = _cross_check_failures(sequence, expected)
    if failures:
        raise ValueError(
            f'Cross-check anomaly for {stem}: '
            + '; '.join(failures) + '; refusing to compute')
    diwang = PILOT_DIWANG.get(stem)
    if not _is_branch(diwang) or sequence[diwang] != '帝旺':
        raise ValueError(
            f'Registration anomaly for {stem}: pilot diwang '
            f'{diwang!r} is not the derived 帝旺 branch; '
            f'refusing to compute')
    return sequence


def palace_sequence_for_pilot_stem(stem):
    """Return the branch->stage map for a pilot stem (branch A).

    Derived, not tabulated: from the registered branch-A changsheng
    branch (comparison doc §9.1) plus the registered twelve-palace
    order, walking forward for 戊 (yang stem) and backward for
    乙/丁/己/辛/癸 (yin stems). Only the six pilot stems have a
    sequence; settled / unregistered stems raise ValueError (the
    base entry covers settled stems; the pilot never re-derives
    them). A pilot registration anomaly or a death/lu/diwang
    cross-check failure also raises ValueError — the entry refuses
    to compute (fail-closed).
    """
    _require_stem(stem)
    return _require_pilot_sequence(stem)


def changsheng_stage_pilot(stem, branch):
    """Changsheng stage of ``stem`` at ``branch`` under the branch-A
    pilot.

    Pilot stems return the derived stage (grade ``per_stem_listed``
    for the changsheng branch itself, ``framework_derived`` for the
    other eleven stages), plus the derived diwang branch (always
    ``framework_derived``), the pilot basis, and — for 己 — the 丁
    linkage note. The table status stays ``conflict`` and both
    branches stay listed: the pilot is a conditional research
    caliber, not an adjudication. Settled / unregistered stems
    raise ValueError. Unknown stems / branches raise ValueError,
    as does any pilot registration anomaly or cross-check failure
    (fail-closed).
    """
    _require_stem(stem)
    _require_branch(branch)
    sequence = _require_pilot_sequence(stem)
    cell = _registered_cell(stem)
    stage = sequence[branch]
    entry = {
        'stem': stem,
        'branch': branch,
        'status': cell['status'],
        'pilot': 'branch_a_conditional',
        'pilot_id': CHANGSHENG_PILOT_ID,
        'stage': stage,
        'changsheng_branch': PILOT_BRANCH_A[stem],
        'palace_index': PALACE_STAGES.index(stage),
        'stage_grade': ('per_stem_listed' if stage == '长生'
                        else 'framework_derived'),
        'diwang_branch': PILOT_DIWANG[stem],
        'diwang_grade': 'framework_derived',
        'anchors': list(cell['anchors']),
        'register_ref': cell['register_ref'],
        'conflict_id': cell['conflict_id'],
        'conflict_branches': [
            {'branch': b['branch'], 'system': b['system']}
            for b in cell['branches']],
        'pilot_basis': dict(PILOT_BASIS[stem]),
        'computation': CHANGSHENG_PILOT_ID,
        'research_only': True,
    }
    if stem == '己':
        entry['ding_linkage'] = JI_DING_LINKAGE
    return entry


def per_chart_changsheng_pilot(day_master_stem, branches):
    """Per-pillar pilot changsheng positions for one chart.

    ``branches`` is the four pillar branches in year/month/day/hour
    order. Returns one pilot entry per pillar (same shape as
    :func:`changsheng_stage_pilot`, plus ``pillar``), the pilot
    markers, and explicit ``computed`` / ``missing`` counts. A
    settled / unregistered day master raises ValueError — the pilot
    covers only the six conflict stems; use the base entry for
    settled stems.
    """
    _require_stem(day_master_stem)
    _require_pilot_sequence(day_master_stem)
    if isinstance(branches, dict):
        branches = [branches[name] for name in PILLAR_NAMES]
    branches = list(branches)
    if len(branches) != 4:
        raise ValueError(
            f'pilot per-chart changsheng needs exactly 4 pillar '
            f'branches, got {len(branches)}')
    for branch in branches:
        _require_branch(branch)
    cell = _registered_cell(day_master_stem)
    pillars = []
    for name, branch in zip(PILLAR_NAMES, branches):
        entry = changsheng_stage_pilot(day_master_stem, branch)
        entry['pillar'] = name
        pillars.append(entry)
    computed = sum(1 for p in pillars if p['stage'] is not None)
    return {
        'computation': CHANGSHENG_PILOT_ID,
        'pilot': 'branch_a_conditional',
        'research_only': True,
        'day_master_stem': day_master_stem,
        'status': cell['status'],
        'changsheng_branch': PILOT_BRANCH_A[day_master_stem],
        'diwang_branch': PILOT_DIWANG[day_master_stem],
        'diwang_grade': 'framework_derived',
        'conflict_id': cell['conflict_id'],
        'pillars': pillars,
        'computed': computed,
        'missing': len(pillars) - computed,
    }


def validate_changsheng_pilot():
    """Validate the branch-A pilot's own invariants.

    The pilot is research-only; it covers exactly the six conflict
    stems; its branch-A values match the table's 阴阳分判 branch;
    every pilot sequence passes the independent death/lu
    cross-checks; the registered diwang branch is the sequence's
    帝旺 stage; settled stems raise on pilot functions; the base
    entry still returns explicit missing entries for pilot stems
    (the conflict is still undecided); the table status stays
    ``conflict``; 己 carries the 丁 linkage note. Returns
    {'valid': bool, 'checks': {...}}.
    """
    checks = {}
    checks['pilot_declared_research_only'] = \
        CHANGSHENG_PILOT_RESEARCH_ONLY is True \
        and CHANGSHENG_PILOT_PUBLIC_ENABLED is False \
        and CHANGSHENG_PILOT_AI_ENABLED is False
    checks['pilot_covers_six_conflict_stems'] = \
        sorted(PILOT_BRANCH_A) == sorted(
            s for s, c in CHANGSHENG_TABLE.items()
            if c['status'] == 'conflict')
    branch_a_ok = True
    for stem in PILOT_BRANCH_A:
        cell = CHANGSHENG_TABLE.get(stem) or {}
        branch_a = [b for b in (cell.get('branches') or [])
                    if isinstance(b, dict)
                    and b.get('system') == '阴阳分判']
        if len(branch_a) != 1 \
                or branch_a[0].get('branch') != PILOT_BRANCH_A[stem]:
            branch_a_ok = False
    checks['pilot_branches_match_table_branch_a'] = branch_a_ok
    checks['pilot_directions_cover_all'] = \
        set(PILOT_DIRECTIONS) == set(PILOT_BRANCH_A) \
        and set(PILOT_DIRECTIONS.values()) <= {'forward', 'reverse'}
    cross_ok = True
    diwang_ok = True
    for stem in PILOT_BRANCH_A:
        branch = PILOT_BRANCH_A[stem]
        direction = PILOT_DIRECTIONS.get(stem)
        if not _is_branch(branch) \
                or direction not in ('forward', 'reverse'):
            cross_ok = False
            diwang_ok = False
            continue
        sequence = _derive_sequence(branch, direction)
        expected = PILOT_CROSS_CHECKS.get(stem)
        if expected is None \
                or _cross_check_failures(sequence, expected):
            cross_ok = False
        diwang = PILOT_DIWANG.get(stem)
        if not _is_branch(diwang) or sequence[diwang] != '帝旺':
            diwang_ok = False
    checks['pilot_cross_checks_pass'] = cross_ok
    checks['pilot_diwang_match_sequences'] = diwang_ok
    settled_ok = True
    for stem in ('甲', '丙', '庚', '壬'):
        try:
            palace_sequence_for_pilot_stem(stem)
            settled_ok = False
        except ValueError:
            pass
        try:
            changsheng_stage_pilot(stem, '子')
            settled_ok = False
        except ValueError:
            pass
    checks['settled_stems_raise_on_pilot'] = settled_ok

    def _base_entry_missing(stem):
        try:
            return changsheng_stage(stem, '子')['stage'] is None
        except ValueError:
            # Anomalous registration: entry refuses; validator
            # reports invalid instead of propagating.
            return False

    checks['base_entry_still_missing_for_pilot_stems'] = all(
        _base_entry_missing(stem) for stem in PILOT_BRANCH_A)
    checks['table_status_still_conflict'] = all(
        (CHANGSHENG_TABLE.get(stem) or {}).get('status')
        == 'conflict'
        for stem in PILOT_BRANCH_A)
    try:
        checks['ji_carries_ding_linkage'] = (
            changsheng_stage_pilot('己', '酉').get('ding_linkage')
            == JI_DING_LINKAGE
            and 'ding_linkage'
            not in changsheng_stage_pilot('乙', '午'))
    except ValueError:
        checks['ji_carries_ding_linkage'] = False
    return {'valid': all(checks.values()), 'checks': checks}
