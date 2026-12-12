"""地支刑表登记（TJ-031.33 / B7-A：逐对取证登记）。

研究级登记（research_only / public_enabled=False /
ai_enabled=False）。本文件登记的刑表以 E0267 审定登记为据：唯一
原典出处是《三命通会》卷二《论三刑》（018-B 校勘续册登记，整节
[71874, 74856)，校勘记 35 条、引文 11 条），跨书见证为滴天髓阐微
s021（其枚举文字与三命总结句逐字同文；其立场斥机械套刑为俗谬，
见证与立场分开登记）。《子平真诠》、神峰、穷通他节等已登记窗口
中无三刑组表，不另行补登。

登记口径（事实层，与效力层严格分两步）：

* 只登记 7 条入切片有向对（等级 A×6＋等级 B×1 卯→子；等级 B
  须随事实逐行输出，不得与 A 混同）。组名（无恩/恃势/无礼）在节
  内即有正文与《三车一览》互换冲突，未裁定——本表不输出任何组
  名，只用序数立组（一刑/二刑/三刑）。
* 未→丑（等级 C）**未找到依据**：三命侧只见于含未决字的残句
  （校勘记 smxing-anomaly-71984，不入引文、不可逐字引用），仅有
  s021 逐字枚举与「未为刑上」的框架暗示——三者皆非三命
  exposition 的可引明文。故该边登记为证据缺口（in_slice False），
  不入表、不补边；解锁属证据工程（校勘定字或找到可引见证），
  非流派裁定。
* 组内其余 6 条有序对是「非边」（方案本身不含，数起句单向计数
  为据），与「缺见证」严格区分：非边永不输出、永不登记为缺口。
* 自刑集（辰午酉亥）：同一自刑支见于两个或以上柱位才成事实，
  单柱出现不报；集是按「同类组内无刑者」定义的结构集合，不是
  与三组并列的第四组名目。
* 效力未裁定：本表只登记刑的结构事实依据；刑是否产生任何效力
  归 TJ-017.2 管辖，另行裁定。本表不输出任何刑效力结论；
  ``combine()`` 的 ``punishment_status()`` 仍登记未评估状态，
  直至效力另行裁定。

本表为字面数据，不 import E0267 审定登记模块：E0267 审定批的
「零消费方接线」钉子（tests/test_tj0123_sanxing_fact.py）只允许
极少数列名文件引用审定登记；本表与审定登记的一致性（逐对的
组、方向、等级、引文、缺口、非边、自刑集）由
tests/test_tj03133_b7_punishment_cross_chart.py 逐项核对——登记
漂移即测试失败，不静默改表。

已登记的相关事实（只作边界，不作刑表替代）：
* ``bazi.concept.conflict_three_punishments``：三刑跨流派争议未
  解；``bazi_root_conditions`` 的 root 层明言刑依显式任氏口径不
  机械消根（``punishment_policy`` =
  ``not_applied_in_selected_ren_school``），``punishment_status``
  恒 unresolved。
* 强度引擎 ``interaction_conditions``（Q3-A）只记录合/冲/害（冲/
  害/六合只记录、不扣分；天干五合与地支三合因化气未决而弃判）；
  刑的效力未裁定，故不产生任何刑效力记录，``score_adjustment_total``
  恒 0。
"""

PUNISHMENT_TABLE_ID = 'bazi-branch-punishment-table-v1'
PUNISHMENT_TABLE_RESEARCH_ONLY = True
PUNISHMENT_TABLE_PUBLIC_ENABLED = False
PUNISHMENT_TABLE_AI_ENABLED = False
PUNISHMENT_TABLE_STATUS = 'registered_research_only'

# 刑表：逐对取证登记。evidence_refs 的每一项须解析到 018-B 登记
# 引文（sm3.*）或 Canonical Section 钉定（bazi.section.s021），
# 由测试逐项核对；未找到依据的对不进本表，见 evidence_gap。
PUNISHMENT_TABLE = {
    'table_id': PUNISHMENT_TABLE_ID,
    'registration': {
        'adjudication_register': 'bazi-sanxing-fact-adjudication-v1',
        'adjudication_event': 'E0267',
        'source': {
            'source_id': 'bazi.source.sanmingtonghui',
            'title': '《三命通会》卷二《论三刑》',
            'snapshot': 'daizhigev20',
            'snapshot_sha256': '00e2a7db8bb59b259b99938033bb1bb77947e04a'
                               '15dafc111e62b59378010c86',
            'section_id': 'sanming.juan2.sanxing',
            'locator': {'char_start': 71874, 'char_end': 74856},
            'collation_register': 'sanming-juan2-collation-register-v1',
            'collation_task': 'TJ-018-B',
        },
        'cross_book_witness': {
            'section_id': 'bazi.section.s021',
            'source_id': 'bazi.source.ditiansui-spouse',
            'role': 'cross-book witness only, not an independent '
                    'group-table source; its stance rejects '
                    'mechanical punishment',
        },
        'research_only': True,
        'public_enabled': False,
        'ai_enabled': False,
        'effect_status': 'not_adjudicated',
        'naming_policy': 'no group names are emitted: naming is '
                         'conflict_unadjudicated for groups 2/3; '
                         'groups are identified by ordinal only',
    },
    'groups': [
        {
            'group_id': 'sanxing-group-1',
            'ordinal_label': '一刑',
            'members': ['子', '卯'],
            'cycle': ['子', '卯'],
            'naming_status': 'uncontested_within_section',
            'evidence_refs': ['sm3.enum_opening', 'sm3.summary_groups',
                              'sm3.counting_method'],
        },
        {
            'group_id': 'sanxing-group-2',
            'ordinal_label': '二刑',
            'members': ['寅', '巳', '申'],
            'cycle': ['寅', '巳', '申'],
            'naming_status': 'conflict_unadjudicated',
            'evidence_refs': ['sm3.enum_opening', 'sm3.summary_groups',
                              'sm3.counting_method', 'sm3.wuen_core'],
        },
        {
            'group_id': 'sanxing-group-3',
            'ordinal_label': '三刑',
            'members': ['丑', '戌', '未'],
            'cycle': ['丑', '戌', '未'],
            'naming_status': 'conflict_unadjudicated',
            'evidence_refs': ['sm3.enum_opening', 'sm3.summary_groups',
                              'sm3.counting_method'],
        },
    ],
    # 入切片有向对 7 条（等级 A×6＋等级 B×1）。等级 B（卯→子）须
    # 随事实逐行输出，不得与等级 A 混同。
    'directed_pairs': [
        {
            'actor': '子', 'target': '卯', 'group_id': 'sanxing-group-1',
            'attestation_grade': 'A',
            'attestation': '三命正文枚举引文逐字「子刑卯」',
            'evidence_refs': ['sm3.enum_opening', 'sm3.houyue_bracket'],
            'in_slice': True,
        },
        {
            'actor': '卯', 'target': '子', 'group_id': 'sanxing-group-1',
            'attestation_grade': 'B',
            'attestation': '三命数起句计数链「数自卯顺至子」＋阐微 '
                           's021 逐字枚举「卯刑子」＋018-B 引文注记'
                           '所引正文「所以卯刑子」三重支持',
            'evidence_refs': ['sm3.counting_method', 'bazi.section.s021'],
            'in_slice': True,
        },
        {
            'actor': '寅', 'target': '巳', 'group_id': 'sanxing-group-2',
            'attestation_grade': 'A',
            'attestation': '三命正文枚举引文逐字「寅刑巳」；'
                           'sm3.wuen_core 另给机制释文（寅中甲木刑'
                           '巳中戊土）',
            'evidence_refs': ['sm3.enum_opening', 'sm3.houyue_bracket',
                              'sm3.wuen_core'],
            'in_slice': True,
        },
        {
            'actor': '巳', 'target': '申', 'group_id': 'sanxing-group-2',
            'attestation_grade': 'A',
            'attestation': '三命正文枚举引文逐字「巳刑申」',
            'evidence_refs': ['sm3.enum_opening'],
            'in_slice': True,
        },
        {
            'actor': '申', 'target': '寅', 'group_id': 'sanxing-group-2',
            'attestation_grade': 'A',
            'attestation': '三命正文枚举引文逐字「申刑寅」',
            'evidence_refs': ['sm3.enum_opening'],
            'in_slice': True,
        },
        {
            'actor': '丑', 'target': '戌', 'group_id': 'sanxing-group-3',
            'attestation_grade': 'A',
            'attestation': '三命正文枚举引文逐字「丑刑戌」',
            'evidence_refs': ['sm3.enum_opening', 'sm3.houyue_bracket'],
            'in_slice': True,
        },
        {
            'actor': '戌', 'target': '未', 'group_id': 'sanxing-group-3',
            'attestation_grade': 'A',
            'attestation': '三命正文枚举引文逐字「戌刑未」',
            'evidence_refs': ['sm3.enum_opening'],
            'in_slice': True,
        },
    ],
    # 未找到依据的对：登记为证据缺口，不入 directed_pairs，不补边。
    'evidence_gap': {
        'actor': '未', 'target': '丑', 'group_id': 'sanxing-group-3',
        'attestation_grade': 'C',
        'in_slice': False,
        'finding': '未找到依据：三命可引明文缺位。只见于含未决字'
                   '的残句（校勘记 smxing-anomaly-71984，不入引文、'
                   '不可逐字引用）；跨书见证 s021 逐字枚举「未刑丑」'
                   '属斥谬语境、「未为刑上」为框架暗示，三者皆非'
                   '三命 exposition 的可引明文。',
        'blocker': 'blocked_by_evidence_gap：解锁需先行校勘定字'
                   '（残句「寅」字）或找到可引见证，属证据工程'
                   '而非流派裁定',
        'evidence_refs': ['bazi.section.s021', 'sm3.houyue_bracket'],
    },
    # 非边：方案本身不含的有序对，不是缺口，永不输出、永不登记为缺口。
    'non_edges': [
        ['巳', '寅'], ['申', '巳'], ['寅', '申'],
        ['戌', '丑'], ['未', '戌'], ['丑', '未'],
    ],
    'self_punishment': {
        'set_id': 'sanxing-self',
        'members': ['辰', '午', '酉', '亥'],
        'configuration': '同一自刑支在命盘中见于两个或以上柱位',
        'evidence_refs': ['sm3.enum_opening', 'sm3.enum_group4_partial',
                          'sm3.zixing_definition'],
    },
}

PUNISHMENT_GAPS = {
    'canonical_table': 'foundations_v1.json earthly_branch_relations '
                       'has no punishment key (clashes / '
                       'triple_harmonies / directional_meetings / '
                       'six_harmonies / harms only)',
    'registered_conflict': 'bazi.concept.conflict_three_punishments '
                           '(punishment_policy='
                           'not_applied_in_selected_ren_school; '
                           'punishment_status unresolved)',
    'engine_effect': 'interaction_conditions emits no punishment '
                     'records; Q3-A record-only does not extend to '
                     'punishment effect (effect unadjudicated)',
    'evidence_gap': '未→丑未找到依据：三命可引明文缺位（残句 '
                    'smxing-anomaly-71984 不入引文），登记在案但'
                    '不入表、不补边；解锁属证据工程',
    'non_edges_are_not_gaps': '组内其余 6 条有序对为方案非边（数起句'
                              '单向计数为据），不是缺见证，永不登记'
                              '为缺口',
    'evidence_registered': [
        'source + version + locatable text for each of the 7 '
        'in-slice directed pairs (see PUNISHMENT_TABLE)',
        'registration of the grouping table before any fact layer',
        'separate adjudication before any effect rule',
    ],
}


def validate_punishment_registration():
    """Validate the registered punishment table (B7-A).

    Checks the table's own shape: id/status/flags, 7 in-slice
    directed pairs with grades A x6 + B x1, the evidence gap for
    未->丑 named as unfounded (not in the table), non-edges disjoint
    from pairs, self-punishment members, and no group names anywhere
    in the table data. Cross-register parity with the E0267
    adjudication register is enforced by the B7 test suite, not here
    (this module must not import the adjudication register).
    """
    import json

    checks = {
        'table_is_dict': isinstance(PUNISHMENT_TABLE, dict),
        'table_id': isinstance(PUNISHMENT_TABLE, dict)
            and PUNISHMENT_TABLE.get('table_id')
            == PUNISHMENT_TABLE_ID,
        'status_registered_research_only':
            PUNISHMENT_TABLE_STATUS == 'registered_research_only',
        'research_only': PUNISHMENT_TABLE_RESEARCH_ONLY is True
            and PUNISHMENT_TABLE_PUBLIC_ENABLED is False
            and PUNISHMENT_TABLE_AI_ENABLED is False,
        'effect_not_adjudicated':
            isinstance(PUNISHMENT_TABLE, dict)
            and PUNISHMENT_TABLE.get('registration', {}).get(
                'effect_status') == 'not_adjudicated',
    }
    if not isinstance(PUNISHMENT_TABLE, dict):
        return {'valid': False, 'checks': checks}
    pairs = PUNISHMENT_TABLE.get('directed_pairs', [])
    in_slice = [p for p in pairs if p.get('in_slice')]
    grades = [p.get('attestation_grade') for p in in_slice]
    checks['seven_in_slice_pairs'] = len(in_slice) == 7
    checks['grades_a6_b1'] = grades.count('A') == 6 \
        and grades.count('B') == 1
    checks['grade_b_is_mao_to_zi'] = any(
        p.get('actor') == '卯' and p.get('target') == '子'
        for p in in_slice if p.get('attestation_grade') == 'B')
    checks['every_pair_has_refs'] = all(
        p.get('evidence_refs') for p in in_slice)
    group_ids = {g['group_id']
                 for g in PUNISHMENT_TABLE.get('groups', [])}
    checks['pairs_within_groups'] = all(
        p.get('group_id') in group_ids for p in in_slice)
    gap = PUNISHMENT_TABLE.get('evidence_gap', {})
    checks['gap_is_wei_to_chou_unfounded'] = (
        gap.get('actor') == '未' and gap.get('target') == '丑'
        and gap.get('attestation_grade') == 'C'
        and gap.get('in_slice') is False
        and '未找到依据' in gap.get('finding', ''))
    checks['gap_not_in_pairs'] = (
        gap.get('actor'), gap.get('target')) not in {
            (p.get('actor'), p.get('target')) for p in in_slice}
    non_edges = {tuple(x)
                 for x in PUNISHMENT_TABLE.get('non_edges', [])}
    checks['six_non_edges_disjoint_from_pairs'] = (
        len(non_edges) == 6
        and not (non_edges & {
            (p.get('actor'), p.get('target')) for p in in_slice}))
    checks['self_punishment_members'] = list(
        PUNISHMENT_TABLE.get('self_punishment', {}).get('members', [])) \
        == ['辰', '午', '酉', '亥']
    table_text = json.dumps(PUNISHMENT_TABLE, ensure_ascii=False)
    checks['no_group_names_in_table'] = not any(
        name in table_text for name in ('无恩', '恃势', '无礼'))
    return {'valid': all(checks.values()), 'checks': checks}
