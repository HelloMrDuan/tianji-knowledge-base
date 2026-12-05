"""跨盘三合口径与事实层（TJ-031.33 / B7-A）。

研究级事实定义（research_only / public_enabled=False /
ai_enabled=False）。本模块只定义「两人三柱之间能否成局」的口
径并输出结构事实，不输出任何效力结论，不接任何公开场景
（公开化须另行裁定）。

口径 v1（cross-chart-triple-harmony-v1）：

* 组表：沿用单盘三合表 ``BRANCH_TRIPLE_HARMONIES`` 的四组
  （申子辰水 / 亥卯未木 / 寅午戌火 / 巳酉丑金）。组表是共享的
  支组合数据，口径是新增的跨盘 scope 规则——单盘 scope 内成组
  判定不得直接挪用为跨盘成局。
* 成局（cross-chart formed）：某组的三支在两人八支并集中全部
  出现，且三支分属两人（每人至少贡献一支），且任一人单独四支
  内不含该组全部三支。
* 归属：成局归属两人共同（``attribution: 'pair'``），不归属任
  何一方；逐人列出贡献支与柱位（年/月/日/时）。
* 单盘成局排除：若一人单独已含三支，该组记为单盘三合
  （``single_chart_only``），不记为跨盘成局——避免把单盘事实
  重复算作跨盘事实。两人都单独成局时亦然。
* 未成局：在场组态只报 presence（并集计 full/partial/single/
  absent），不成局不报成局；partial（并集 2 支）与 single
  （并集 1 支）均为在场事实，不是成局；absent（0 支）明示缺位。
* 同支重复不补数：同一支在两人中重复出现仍只算一支；三支必须
  互不相同。
* 效力：无。成局是否产生任何效力未裁定（TJ-017.2），``effect``
  恒 None、``effect_status`` 恒 ``'not_adjudicated'``；不输出评
  分、吉凶、程度、名目。

输入须为真实排盘输出的两组四柱地支（年/月/日/时支）；非法输
入 fail-closed（ValueError），不降级猜测。
"""

from .bazi_combination_engine import BRANCH_TRIPLE_HARMONIES
from .foundations import BRANCHES

CROSS_CHART_TRIPLE_HARMONY_ID = 'bazi-cross-chart-triple-harmony-v1'
CROSS_CHART_TRIPLE_HARMONY_RESEARCH_ONLY = True
CROSS_CHART_TRIPLE_HARMONY_PUBLIC_ENABLED = False
CROSS_CHART_TRIPLE_HARMONY_AI_ENABLED = False

PILLAR_NAMES = ('year', 'month', 'day', 'hour')
_PERSON_KEYS = ('person_a', 'person_b')


def _validate_branches(branches, label):
    if not isinstance(branches, (list, tuple)) or len(branches) != 4:
        raise ValueError(label + ' must be four earthly branches')
    if any(not isinstance(b, str) or len(b) != 1 or b not in BRANCHES
           for b in branches):
        raise ValueError(label + ' has an invalid earthly branch')
    return list(branches)


def _contribution(branches, members):
    """Distinct member branches a person contributes, with pillars."""
    contributed = []
    pillars = {}
    for member in members:
        found = [PILLAR_NAMES[k] for k in range(4)
                 if branches[k] == member]
        if found:
            contributed.append(member)
            pillars[member] = found
    return contributed, pillars


def cross_chart_triple_harmonies(person_a_branches, person_b_branches):
    """Return cross-chart triple-harmony facts for two charts.

    ``person_a_branches`` / ``person_b_branches`` are the
    year/month/day/hour earthly branches of two real charts. Only
    structural presence facts are returned: which groups are formed
    across the two charts (joint attribution), which are complete
    within one chart alone, and the presence configuration of every
    group. No effect, verdict, valence, degree or score is ever
    emitted.
    """
    branches = {
        'person_a': _validate_branches(
            person_a_branches, 'person_a_branches'),
        'person_b': _validate_branches(
            person_b_branches, 'person_b_branches'),
    }
    formed = []
    single_chart_only = []
    group_configurations = []
    for members, element in BRANCH_TRIPLE_HARMONIES:
        members = list(members)
        contributions = {}
        pillar_map = {}
        for key in _PERSON_KEYS:
            contributed, pillars = _contribution(branches[key], members)
            contributions[key] = contributed
            pillar_map[key] = pillars
        present = sorted(
            set(contributions['person_a']) | set(contributions['person_b']),
            key=members.index)
        present_count = len(present)
        if present_count == 3:
            completeness = 'full'
        elif present_count == 2:
            completeness = 'partial'
        elif present_count == 1:
            completeness = 'single'
        else:
            completeness = 'absent'
        complete_within = [
            key for key in _PERSON_KEYS
            if len(contributions[key]) == 3]
        split = bool(contributions['person_a']) \
            and bool(contributions['person_b'])
        is_formed = completeness == 'full' and split \
            and not complete_within
        record = {
            'element': element,
            'members': members,
            'present_branches': present,
            'present_member_count': present_count,
            'completeness': completeness,
            'split_across_persons': split,
            'complete_within': complete_within,
            'cross_chart_formed': is_formed,
        }
        group_configurations.append(record)
        if is_formed:
            formed.append({
                'element': element,
                'members': members,
                'attribution': 'pair',
                'contributions': {
                    'person_a': list(contributions['person_a']),
                    'person_b': list(contributions['person_b']),
                },
                'pillars': {
                    'person_a': dict(pillar_map['person_a']),
                    'person_b': dict(pillar_map['person_b']),
                },
            })
        elif complete_within:
            single_chart_only.append({
                'element': element,
                'members': members,
                'complete_within': list(complete_within),
                'contributions': {
                    'person_a': list(contributions['person_a']),
                    'person_b': list(contributions['person_b']),
                },
            })
    return {
        'formed': formed,
        'single_chart_only': single_chart_only,
        'group_configurations': group_configurations,
        'effect': None,
        'effect_status': 'not_adjudicated',
        'research_only': True,
        'public_enabled': False,
        'ai_enabled': False,
    }
