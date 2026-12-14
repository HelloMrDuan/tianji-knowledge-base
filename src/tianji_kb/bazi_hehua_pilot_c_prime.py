"""P-D1 合化 C′ 研究试点求值（research_only）。

用户集中裁定（2026-12-06，第 4 条）：P-D1 原则接受 C′ 作为研究试点。
实现依据：``~/workspace/tj-quality-rectification/b5-hehua-evidence.md``
（B5 合化证据与 P-D1 裁定包），裁定文本见该文档 §4.1，Golden 两层
期望见 §3.2/§3.3。

C′ 口径（§4.1 第 1–10 条）：
1. 主口径 F1（逐对月条件）；月集与阻字以登记为准（下表转录自
   ``bazi_hehua_rules.HEHUA_PAIRS``，018-C 登记；转录漂移由专项
   测试逐项核对——本模块不 import 任何登记模块，登记模块“不被任何
   可执行路径 import”的治理边界保持不变）。
2. 对象限定：只取日干合；非日干合只报干合在场事实，不进入化气判定。
3. 月条件：月支 ∈ 该对本局月集或其次一月。戊癸本局月集暂取已解
   [午，戌]，其次巳；传本“丙午戌”之丙仍为 ``unresolved_token``
   （B2），凡判定须以丙字解析为前提的输入一律 abstain。
4. 阻字与有二：阻字采用 F1 妬合字集；「间之」取在场读法（柱有即
   阻断）。F3“有二则化”仅限甲己对适用，且月条件仍为必要条件——
   有二仅在月条件满足时作补强，不单独成立化。F3 妬化字集不作阻字，
   仅登记为分恋提示。F1 附加项（受气临官、喜时）为加细，可作补强
   说明，不得单独成立化。
5. F4 地位：逐月横看表仅作分歧对照与证据保留，不作判定输入。
6. F2：暂不采用；待 B3（旺气与根气/有气可执行定义）补齐后复议。
7. F5/F6：未登记，不入本裁定。8. HX/从化象：对象不同，不入本裁定。
9. 司令：不是任何已登记表述的条件要素。10. 范围：只覆盖天干五合
   化气成立；六合/三合化气须与 B3 第 5、6 条一并裁定，不得默认延及。

两层期望（§3.1/§3.2/§3.3，不得混同）：
- 第 (i) 层（公开面，现行状态）：对任何输入，
  ``hehua_establishment`` 恒返 ``unresolved``、
  ``transformation_status`` 为 ``unresolved``；本试点不改变该状态，
  不修改 ``hehua_establishment``，不修改 ``overall_effect``（恒 None）。
- 第 (ii) 层（研究试点）：本模块按“推荐 C′下期望”列求值；输出恒
  带 ``research_only=True``、``public=False``、``ai=False``，零调用方
  （生产代码中不得 import 本模块；公开投影不得透传本模块输出）。

跨层边界：本试点只评估原局日干合。流年干合的月条件归属（原局月支
vs 流年月支）登记无明文、待 P-D1/B3-5 明确（§6 第 4 项），故跨层
输入一律拒绝（``layer`` 参数仅接受 ``'natal'``）。
"""

from .foundations import BRANCHES, STEMS

PILOT_VARIANT = 'bazi-hehua-pilot-c-prime-v1'
PILOT_ADJUDICATION = 'P-D1-C-prime'
PILOT_SCOPE = 'tianji_wuhe_transformation_only'

# --- F1 逐对月条件表（C′ 主口径）---------------------------------------
# 转录自 bazi_hehua_rules.HEHUA_PAIRS（018-C 登记，逐项对应）；
# ``element`` 为名册化元素（表字段，不判断化成）；``primary_months``／
# ``secondary_months`` 为 F1 本局月集／其次一月（月支）；
# ``blocker_stem_f1`` 为 C′ 采用的阻字集；``blocker_stem_f3_duhua``
# 为 F3 妬化字（不作阻字，仅作分恋提示）；戊癸另有未审记号。
_PILOT_F1_PAIRS = (
    {'pair': '甲己', 'stems': ('甲', '己'), 'element': '土',
     'primary_months': ('辰', '戌', '丑', '未'),
     'secondary_months': ('午',),
     'blocker_stem_f1': '戊',
     'blocker_stem_f3_duhua': '乙',
     'condition_quote': 'smhq.jiaji_cond'},
    {'pair': '乙庚', 'stems': ('乙', '庚'), 'element': '金',
     'primary_months': ('巳', '酉', '丑'),
     'secondary_months': ('申',),
     'blocker_stem_f1': '甲',
     'blocker_stem_f3_duhua': '辛',
     'condition_quote': 'smhq.yigeng_cond'},
    {'pair': '丙辛', 'stems': ('丙', '辛'), 'element': '水',
     'primary_months': ('申', '子', '辰'),
     'secondary_months': ('亥',),
     'blocker_stem_f1': '丁',
     'blocker_stem_f3_duhua': '丁',
     'condition_quote': 'smhq.bingxin_cond'},
    {'pair': '丁壬', 'stems': ('丁', '壬'), 'element': '木',
     'primary_months': ('亥', '卯', '未'),
     'secondary_months': ('寅',),
     'blocker_stem_f1': '丙',
     'blocker_stem_f3_duhua': '丙',
     'condition_quote': 'smhq.dingren_cond'},
    {'pair': '戊癸', 'stems': ('戊', '癸'), 'element': '火',
     'primary_as_transmitted': '丙午戌',
     'primary_months': ('午', '戌'),
     'primary_unresolved_token': '丙',
     'secondary_months': ('巳',),
     'blocker_stem_f1': '己',
     'blocker_stem_f3_duhua': '壬',
     'condition_quote': 'smhq.wugui_cond'},
)
_PILOT_F1_BY_STEMS = {
    frozenset(pair['stems']): pair for pair in _PILOT_F1_PAIRS}
_PILOT_F1_BY_DAY_STEM = {
    pair['stems'][0]: pair for pair in _PILOT_F1_PAIRS}
_PILOT_F1_BY_DAY_STEM.update({
    pair['stems'][1]: pair for pair in _PILOT_F1_PAIRS})

# --- F4 分歧对照：逐月横看表化月集合（仅作对照，不作判定输入）---------
# 转录自 HEHUA_CONDITION_VARIANTS monthly-table-states divergence
# （018-C 登记）；月序为农历月（正月=1 … 十二月=12），月支见下表。
# ``transform_months`` 为 F4 作“化”之月；``other_element_months``
# 为 F4 化他元素之月（C4）。登记键名用传本形（甲己作“甲巳”）。
_PILOT_F4_REFERENCE = {
    '甲己': {'transform_months': (7, 9, 11, 12),
             'other_element_months': (10,)},
    '乙庚': {'transform_months': (1, 2, 7, 12),
             'other_element_months': (10, 11)},
    '丙辛': {'transform_months': (3, 10),
             'other_element_months': (4, 11)},
    '丁壬': {'transform_months': (1, 2, 6, 7, 10, 11),
             'other_element_months': (4, 5, 9)},
    '戊癸': {'transform_months': (1, 2, 3, 4, 9, 12),
             'other_element_months': (7, 11)},
}
_MONTH_BRANCHES = ('寅', '卯', '辰', '巳', '午', '未',
                   '申', '酉', '戌', '亥', '子', '丑')
_PILLAR_NAMES = ('year', 'month', 'day', 'hour')

# 戊癸妬合字取己是校定读法（传本形“柱有巳字”，§1.5 注记 2）；
# 巳在干名槽读己、在支位为真义——本试点只在干位查阻字，不读支。
_UNRESOLVED_TOKEN_BING = '丙'


def _fail(message):
    raise ValueError(message)


def _validate_pillars(stems, branches, day_stem):
    if type(stems) not in (list, tuple) or len(stems) != 4 \
            or any(type(s) is not str or s not in STEMS for s in stems):
        _fail('hehua pilot requires four heavenly stems')
    if type(day_stem) is not str or day_stem not in STEMS:
        _fail('hehua pilot requires an explicit day master stem')
    if stems[2] != day_stem:
        _fail('day_stem must equal the day pillar stem')
    if type(branches) not in (list, tuple) or len(branches) != 4 \
            or any(type(b) is not str for b in branches):
        _fail('hehua pilot requires four earthly branches')
    if branches[1] == _UNRESOLVED_TOKEN_BING:
        return 'abstain_unresolved_token'
    if any(b not in BRANCHES for b in branches):
        _fail('hehua pilot requires four earthly branches')
    return None


def _pair_presence(stems):
    """干合对在场（名册事实，与 bazi_hehua_rules.pair_presence 同表）。

    只报在场事实，不作化气成立判断——命中≠化成（r005 红线）。
    """
    out = []
    for pair in _PILOT_F1_PAIRS:
        first, second = pair['stems']
        pillars = [name for name, stem in zip(_PILLAR_NAMES, stems)
                   if stem in (first, second)]
        present_stems = {stem for stem in stems
                         if stem in (first, second)}
        if present_stems == {first, second}:
            out.append({'pair': pair['pair'], 'stems': pair['stems'],
                        'element': pair['element'],
                        'pillars': pillars})
    return out


def _extras_for(pair_name, stems, branches):
    """F1 附加项（受气临官／喜时）补强说明（§4.1 第 4 条）。

    只作补强说明，不得单独成立化。定义未钉住的附加项（戊癸“寅午戌
    生人见丁巳”中“生人”指月支还是年支，登记未钉）一律记
    ``not_evaluated``，不猜读。
    """
    if pair_name == '甲己':
        return [
            {'name': '受气临官：柱有巳亥',
             'status': 'present' if any(b in ('巳', '亥') for b in branches)
                       else 'absent',
             'quote': 'smhq.jiaji_cond'},
            {'name': '喜时：戊辰时',
             'status': 'present' if stems[3] == '戊' and branches[3] == '辰'
                       else 'absent',
             'quote': 'smhq.jiaji_xi'},
        ]
    if pair_name == '戊癸':
        return [
            {'name': '受气临官：寅午戌生人见丁巳',
             'status': 'not_evaluated',
             'note': '“生人”指月支还是年支，登记未钉；不猜读，不作补强。',
             'quote': 'smhq.wugui_cond'},
        ]
    return []


def _abstain_result(stems, branches, day_stem, reason):
    return {
        'variant': PILOT_VARIANT,
        'adjudication': PILOT_ADJUDICATION,
        'scope': PILOT_SCOPE,
        'research_only': True, 'public': False, 'ai': False,
        'day_stem': day_stem,
        'month_branch': branches[1],
        'pair': None, 'element': None,
        'verdict': 'abstain',
        'reason': reason,
        'public_establishment': 'unresolved',
        'public_note': ('公开面 hehua_establishment 恒为 unresolved，'
                        '本试点不改变该状态（第 (i) 层断言不变）。'),
    }


def evaluate_hehua_c_prime_pilot(stems, branches, day_stem, *,
                                 layer='natal'):
    """P-D1 C′ 研究试点求值（第 (ii) 层期望）。

    ``stems``／``branches`` 为年／月／日／时四柱（原局）；``day_stem``
    须等于日柱干（``stems[2]``）。``layer`` 仅接受 ``'natal'``——跨层
    （流年干合）月条件归属未定，本试点拒绝跨层输入。

    返回 verdict：``'transformed'``（化）／``'not_transformed'``（不化）
    ／``'not_present'``（无干合对）／``'presence_only_not_judged'``
    （仅有非日干合对，只报在场事实）／``'abstain'``（须以丙字解析为
    前提的输入）。本函数不调用、不修改 ``hehua_establishment``；其
    返回是研究试点结论，不是公开口径（发布须另行裁定）。
    """
    if layer != 'natal':
        _fail('hehua pilot only evaluates natal day-stem combinations: '
              'cross-layer month attribution is undetermined (P-D1/B3-5)')
    abstain = _validate_pillars(stems, branches, day_stem)
    if abstain == 'abstain_unresolved_token':
        return _abstain_result(
            stems, branches, day_stem,
            '月支输入为未审记号「丙」（018-C unresolved_token，B2）：'
            '判定须以丙字解析为前提，一律 abstain；不得把丙读作月支，'
            '不得默认为午戌以外之月。')

    month_branch = branches[1]
    month_number = _MONTH_BRANCHES.index(month_branch) + 1
    present = _pair_presence(stems)
    day_pair = _PILOT_F1_BY_DAY_STEM[day_stem]
    partner = (day_pair['stems'][1] if day_pair['stems'][0] == day_stem
               else day_pair['stems'][0])
    partner_present = partner in stems

    base = {
        'variant': PILOT_VARIANT,
        'adjudication': PILOT_ADJUDICATION,
        'scope': PILOT_SCOPE,
        'research_only': True, 'public': False, 'ai': False,
        'day_stem': day_stem,
        'month_branch': month_branch,
        'pair': day_pair['pair'] if partner_present else None,
        'element': day_pair['element'] if partner_present else None,
        'pair_presence': present,
        'public_establishment': 'unresolved',
        'public_note': ('公开面 hehua_establishment 恒为 unresolved，'
                        '本试点不改变该状态（第 (i) 层断言不变）。'),
        'f2_status': 'deferred_pending_b3',
        'f2_note': ('F2（旺气通则）暂不采用：核心要素“旺气”无可执行定义'
                    '（P12/B3），待 B3 定义补齐后复议；本试点不输出旺气判断。'),
    }

    if not partner_present:
        if present:
            return dict(base, verdict='presence_only_not_judged',
                        reason=('仅有非日干合对在场（%s），按对象限定'
                                '只报在场事实，不进入化气判定（§4.1 第 2 条）。'
                                % '、'.join(p['pair'] for p in present)))
        return dict(base, verdict='not_present',
                    reason='无干合对在场，不进入化气判定。')

    if month_branch in day_pair['primary_months']:
        month_kind = 'primary'
    elif month_branch in day_pair['secondary_months']:
        month_kind = 'secondary'
    else:
        month_kind = None
    month_satisfied = month_kind is not None

    blocker = day_pair['blocker_stem_f1']
    blocker_present = blocker in stems
    duhua = day_pair['blocker_stem_f3_duhua']
    duhua_present = duhua in stems
    # F3“有二则化”仅限甲己对：合神／日干重见（P9）仅作补强。
    you_er_present = False
    if day_pair['pair'] == '甲己':
        you_er_present = (stems.count(partner) >= 2
                          or stems.count(day_stem) >= 2)
    f4 = _PILOT_F4_REFERENCE[day_pair['pair']]
    f4_reference = {
        'transform_month': month_number in f4['transform_months'],
        'other_element_month': month_number in f4['other_element_months'],
        'note': ('F4 分歧对照：逐月横看表化月集合与 F1 月集五对全部分歧'
                 '（C1）；仅作对照与证据保留，不作判定输入，不输出为结论。'),
    }
    citations = [day_pair['condition_quote']]
    if you_er_present:
        citations.append('smhq.erzehua')
    if duhua_present:
        citations.append('smhq.duhua')

    detail = {
        'month_condition': {
            'satisfied': month_satisfied, 'kind': month_kind,
            'primary_months': list(day_pair['primary_months']),
            'secondary_months': list(day_pair['secondary_months']),
            # 戊癸传本“丙午戌”之丙仍为 unresolved_token（B2）：
            # 已解 [午，戌]＋其次巳的判定不以丙字解析为前提（G-D5），
            # 丙字本身仍未审——此处如实携带，不默认、不读作月支。
            'unresolved_token': day_pair.get('primary_unresolved_token'),
        },
        'blocker': {
            'stem': blocker, 'present': blocker_present,
            'reading': 'present_in_pillars',
            'note': '「间之」取在场读法：柱有即阻断（§4.1 第 4 条）。',
        },
        'you_er': {
            'applies': day_pair['pair'] == '甲己',
            'present': you_er_present,
            'role': 'reinforcement_only',
            'note': ('有二仅限甲己对、仅在月条件满足时作补强，'
                     '不单独成立化（§4.1 第 4 条）。'),
        },
        'f3_duhua': {
            'stem': duhua, 'present': duhua_present,
            'role': 'note_only_not_a_blocker',
            'note': 'F3 妬化字仅登记为分恋提示，不作阻字，不阻断。',
        },
        'extras': _extras_for(day_pair['pair'], stems, branches),
        'f4_reference': f4_reference,
        'citations': citations,
    }

    if not month_satisfied:
        return {**base, **detail, 'verdict': 'not_transformed',
                'reason': ('C′试点：%s日干合，月支%s不在 F1 月集'
                            '%s／其次%s内，不化（§4.1 第 3 条；'
                            '月条件为必要条件）。'
                            % (day_pair['pair'], month_branch,
                               '、'.join(day_pair['primary_months']),
                               '、'.join(day_pair['secondary_months'])))}
    if blocker_present:
        return {**base, **detail, 'verdict': 'not_transformed',
                'reason': ('C′试点：%s日干合，月支%s在 F1 月集内，'
                            '但 F1 阻字%s在场（在场读法），不化'
                            '（§4.1 第 4 条）。'
                            % (day_pair['pair'], month_branch, blocker))}
    return {**base, **detail, 'verdict': 'transformed',
            'reason': ('C′试点：%s日干合，月支%s在 F1%s月集内、'
                        '无 F1 阻字%s，化%s（研究试点结论，非公开口径；'
                        '发布须另行裁定）。'
                        % (day_pair['pair'], month_branch,
                           '本局' if month_kind == 'primary' else '其次',
                           blocker, day_pair['element']))}
