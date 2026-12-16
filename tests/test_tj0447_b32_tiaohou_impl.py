"""B3-2 调候效力试点条件性研究实现（E0447，TJ-031.37）专项。

R-T3-v1（tiaohou-sequence-support-v1）：原局调候序列中原局缺位的干
由大运干或流年干补位时效力成立；仅原典首选分量先行（Q4=A），备选
与分支分量暂缓，求值恒返 abstain / pending_golden。用户裁定
2026-12-06（Q1/Q2/Q3/Q4 = A/A/A/A）；证据
~/workspace/tj-quality-rectification/b3-2-tiaohou-pilot-evidence.md
（R-T3-v1，§1–§11）。

真实算例（与证据 §7 Golden 同源，不另造命盘）：

- A：男 1990-06-15 08:30 北京，庚午/壬午/辛亥/壬辰，日主辛、
  月支午，顺行；调候 辛×午 s153 [己1 藏干，壬2 透干]。
- B：女 1992-03-20 14:00 上海，壬申/癸卯/乙未/癸未，日主乙、
  月支卯，逆行；调候 乙×卯 s088 [丙1 缺位，癸2 透干]。
- C：女 1985-11-02 22:15 广州，乙丑/丙戌/乙巳/丁亥，日主乙、
  月支戌，顺行；调候 乙×戌 s095 [癸1 藏干]，无分支、无备选。
  大运干支序列为手推值，以 CYCLE 邻接算术自检（不依赖
  candidate_sequence，公开检出无密封数据时该函数不可运行）。

G-T3-6（分支正例）与 G-T3-7（备选正例）为合成 Golden（用户裁定
2026-12-06 10:09 第 5 条）：只用合成命盘，不收集真实个人出生资
料；构造方法见 SYNTHETIC_CHARTS（合成出生时刻经 pin 定历法重算
四柱与藏干，测试内自验证）。Q4=A 暂缓不变：求值恒返 abstain /
pending_golden，完整 verdict 为分量实现时再断言的期望。

显式研究入口隔离（用户裁定 2026-12-06 10:09 第 5 条）：R-T3-v1
仅经显式研究入口 evaluate_tiaohou_sequence_support 可达；默认
combine() 路径不调用、不含调候分量，overall_effect 恒 None；
研究效力不进入公开投影、AI 输入及用户报告（见 IsolationTests）。
合成夹具（明确标注 SYNTHETIC）只测求值分支逻辑，不作任何 Golden
断言——合成 Golden 例外，见 SyntheticGoldenTests。
"""
import asyncio
import copy
import json
import unittest
from datetime import datetime as _datetime

from lunar_python import Solar

from tianji_kb.ai_interpretation import interpret_scene
from tianji_kb.ai_interpret_prompts import extract_scenario_facts
from tianji_kb.bazi_combination_engine import (
    RULE_TIAOHOU_ASSESSMENT,
    RULE_TIAOHOU_SEQUENCE_SUPPORT,
    RULE_TIAOHOU_SEQUENCE_SUPPORT_VERSION,
    TIAOHOU_SUPPORT_STATUS,
    _tiaohou_system_from_statement,
    combine,
    cross_layer_effect_rules,
    evaluate_cross_layer_effect,
    evaluate_tiaohou_sequence_support,
)
from tianji_kb.bazi_tiaohou import tiaohou_lookup
from tianji_kb.bazi_xiyong_engine import evaluate_xiyong
from tianji_kb.calendar import calendar
from tianji_kb.career_presentation import _linkage_section
from tianji_kb.foundations import CYCLE
from tianji_kb.unified_compute import project_formal

CHARTS = {
    'A': dict(pillars=['庚午', '壬午', '辛亥', '壬辰'], day='辛',
              month='午', visible=['庚', '壬', '辛', '壬'],
              hidden=[['丁', '己'], ['丁', '己'], ['壬', '甲'],
                      ['戊', '乙', '癸']],
              dayun=['癸未', '甲申', '乙酉', '丙戌', '丁亥', '戊子',
                     '己丑', '庚寅'], step=1),
    'B': dict(pillars=['壬申', '癸卯', '乙未', '癸未'], day='乙',
              month='卯', visible=['壬', '癸', '乙', '癸'],
              hidden=[['庚', '壬', '戊'], ['乙'], ['己', '乙', '丁'],
                      ['己', '乙', '丁']],
              dayun=['壬寅', '辛丑', '庚子', '己亥', '戊戌', '丁酉',
                     '丙申', '乙未'], step=-1),
    'C': dict(pillars=['乙丑', '丙戌', '乙巳', '丁亥'], day='乙',
              month='戌', visible=['乙', '丙', '乙', '丁'],
              hidden=[['己', '癸', '辛'], ['戊', '辛', '丁'],
                      ['丙', '庚', '戊'], ['壬', '甲']],
              dayun=['丁亥', '戊子', '己丑', '庚寅', '辛卯', '壬辰',
                     '癸巳', '甲午'], step=1),
}

# 证据 §7 逐字期望：条目定位（source_section_id / quote_locator）。
LOCATORS = {
    'A': {'source_section_id': 'bazi.section.s153',
          'quote_locator': {'line': 979, 'char_start': 24621,
                            'char_end': 24695}},
    'B': {'source_section_id': 'bazi.section.s088',
          'quote_locator': {'line': 101, 'char_start': 5130,
                            'char_end': 5169}},
    'C': {'source_section_id': 'bazi.section.s095',
          'quote_locator': {'line': 147, 'char_start': 7163,
                            'char_end': 7180}},
    'bing_hai': {'source_section_id': 'bazi.section.s107',
                 'quote_locator': {'line': 310, 'char_start': 10933,
                                   'char_end': 10969}},
}

ANNUAL_PENDING_FIVE = [
    'annual_tiaohou_derivation', 'annual_bingyao_derivation',
    'annual_fuyi_derivation', 'annual_pattern_yongshen_derivation',
    'unified_annual_verdict',
]

# 合成 Golden（G-T3-6 / G-T3-7）构造方法：只用合成命盘，不收集真实
# 个人出生资料。构造步骤：(1) 取合成出生时刻（UTC+8）；(2) 经
# calendar()（pin 定历法适配器，lunar-python==1.4.8）重算四柱；
# (3) 经 EightChar.get*HideGan() 取藏干；(4) 经 tiaohou_lookup 核对
# 序列与分支应用；(5) 经 evaluate_xiyong 建调候体系；(6) 供给干取
# 流年 2023（癸卯）干癸。1994-06-14 与 1990-03-11 均避开 1986–
# 1991 夏令时段（1990 年 3 月无夏令时），时区固定 +08:00。
SYNTHETIC_CHARTS = {
    'G-T3-6': dict(
        datetime='1994-06-14T03:30:00+08:00',
        pillars=['甲戌', '庚午', '辛未', '庚寅'],
        visible=['甲', '庚', '辛', '庚'],
        hidden=[['戊', '辛', '丁'], ['丁', '己'], ['己', '丁', '乙'],
                ['甲', '丙', '戊']],
        day='辛', month='午', flow_year=2023, supply_stem='癸'),
    'G-T3-7': dict(
        datetime='1990-03-11T05:30:00+08:00',
        pillars=['庚午', '己卯', '乙亥', '己卯'],
        visible=['庚', '己', '乙', '己'],
        hidden=[['丁', '己'], ['乙'], ['壬', '甲'], ['乙']],
        day='乙', month='卯', flow_year=2023, supply_stem='癸'),
}


def _dayun_rows(key):
    chart = CHARTS[key]
    rows = [{'period_index': i + 1, 'candidate_ganzhi': ganzhi}
            for i, ganzhi in enumerate(chart['dayun'])]
    for first, second in zip(chart['dayun'], chart['dayun'][1:]):
        assert CYCLE[(CYCLE.index(first) + chart['step']) % 60] == second
    return rows


def _xiyong(key, flow_year):
    chart = CHARTS[key]
    lookup = tiaohou_lookup(chart['day'], chart['month'],
                            chart['visible'], chart['hidden'])
    return evaluate_xiyong(day_master=chart['day'],
                           month_branch=chart['month'],
                           pillars=chart['pillars'], tiaohou=lookup,
                           flow_year=flow_year)


def _tiaohou_system(key, flow_year):
    return _xiyong(key, flow_year)['systems']['tiaohou']


def _recompute_synthetic_chart(key):
    """经 pin 定历法重算合成时刻的四柱、显干与藏干（构造方法自验证）。"""
    chart = SYNTHETIC_CHARTS[key]
    moment = _datetime.fromisoformat(chart['datetime'])
    result = calendar(moment)
    pillars = [result['year_ganzhi'], result['month_ganzhi'],
               result['day_ganzhi'], result['hour_ganzhi']]
    solar = Solar.fromYmdHms(moment.year, moment.month, moment.day,
                              moment.hour, moment.minute, moment.second)
    eight = solar.getLunar().getEightChar()
    hidden = [[str(gan) for gan in eight.getYearHideGan()],
              [str(gan) for gan in eight.getMonthHideGan()],
              [str(gan) for gan in eight.getDayHideGan()],
              [str(gan) for gan in eight.getTimeHideGan()]]
    return pillars, [pillar[0] for pillar in pillars], hidden


def _synthetic_tiaohou_system(key):
    chart = SYNTHETIC_CHARTS[key]
    lookup = tiaohou_lookup(chart['day'], chart['month'],
                            chart['visible'], chart['hidden'])
    return evaluate_xiyong(day_master=chart['day'],
                           month_branch=chart['month'],
                           pillars=chart['pillars'], tiaohou=lookup,
                           flow_year=chart['flow_year'])['systems']['tiaohou']


def _combine(key, flow_year):
    chart = CHARTS[key]
    return combine(chart['pillars'], chart['day'], _dayun_rows(key),
                   flow_year, xiyong=_xiyong(key, flow_year))


def _synthetic_system(candidates, active_sequence, *,
                      status='matched', source_section_id=None,
                      quote_locator=None):
    """合成调候体系夹具（SYNTHETIC）：只测求值分支逻辑，不作 Golden
    断言。"""
    return {
        'system': 'tiaohou', 'status': 'presented',
        'candidates': list(candidates),
        'active_sequence': active_sequence,
        'basis': {'tiaohou_variant': 'bazi-tiaohou-lookup-v1',
                  'day_master': '乙', 'month_branch': '卯',
                  'status': status},
        'condition': {'quote': None, 'quote_locator': quote_locator,
                      'source_section_id': source_section_id,
                      'order_basis': None},
    }


class GoldenTests(unittest.TestCase):
    """证据 §7 Golden 逐例专项（G-T3-1～G-T3-5、G-T3-8，逐字断言）。"""

    def _assert_record(self, record, *, side, stem, verdict,
                       abstain_reason, sequence_order, sequence_kind,
                       natal_presence, canonical_first_still_absent,
                       locator_key, note=None):
        # 输出契约 §1.4：每条记录缺一不可。
        self.assertEqual(record['rule_id'],
                         RULE_TIAOHOU_SEQUENCE_SUPPORT)
        self.assertEqual(record['rule_version'],
                         RULE_TIAOHOU_SEQUENCE_SUPPORT_VERSION)
        self.assertEqual(record['side'], side)
        self.assertEqual(record['stem'], stem)
        self.assertEqual(record['verdict'], verdict)
        self.assertEqual(record['abstain_reason'], abstain_reason)
        self.assertEqual(record['sequence_order'], sequence_order)
        self.assertEqual(record['sequence_kind'], sequence_kind)
        self.assertEqual(record['natal_presence'], natal_presence)
        self.assertEqual(record['canonical_first_still_absent'],
                         canonical_first_still_absent)
        self.assertEqual(record['basis']['rule_ids'],
                         [RULE_TIAOHOU_ASSESSMENT])
        self.assertEqual(record['basis']['source_section_id'],
                         LOCATORS[locator_key]['source_section_id'])
        self.assertEqual(record['basis']['quote_locator'],
                         LOCATORS[locator_key]['quote_locator'])
        self.assertIs(record['research_only'], True)
        self.assertIs(record['public_enabled'], False)
        self.assertIs(record['ai_enabled'], False)
        # 用户裁定：跨层桥接推论暂无直接典籍定位依据，标注为研究假设。
        self.assertEqual(record['evidence_status'], 'research_hypothesis')
        self.assertEqual(record['note'], note)

    def test_g_t3_1_flow_2026_supplies_canonical_first(self):
        records = evaluate_tiaohou_sequence_support(
            _tiaohou_system('B', 2026),
            [{'side': 'flow_year', 'stem': '丙', 'target_year': 2026}])
        self.assertEqual(len(records), 1)
        self._assert_record(
            records[0], side={'side': 'flow_year', 'target_year': 2026},
            stem='丙', verdict='tiaohou_canonical_first_supplied',
            abstain_reason=None, sequence_order=1, sequence_kind='main',
            natal_presence='absent', canonical_first_still_absent=False,
            locator_key='B')

    def test_g_t3_2_dayun_7_supplies_canonical_first(self):
        records = evaluate_tiaohou_sequence_support(
            _tiaohou_system('B', 2026),
            [{'side': 'dayun', 'stem': '丙', 'period_index': 7}])
        self.assertEqual(len(records), 1)
        self._assert_record(
            records[0], side={'side': 'dayun', 'period_index': 7},
            stem='丙', verdict='tiaohou_canonical_first_supplied',
            abstain_reason=None, sequence_order=1, sequence_kind='main',
            natal_presence='absent', canonical_first_still_absent=False,
            locator_key='B')

    def test_g_t3_3_dayun_7_repeats_present_stem(self):
        records = evaluate_tiaohou_sequence_support(
            _tiaohou_system('A', 2026),
            [{'side': 'dayun', 'stem': '己', 'period_index': 7}])
        self.assertEqual(len(records), 1)
        self._assert_record(
            records[0], side={'side': 'dayun', 'period_index': 7},
            stem='己', verdict='abstain',
            abstain_reason='already_present_in_natal',
            sequence_order=1, sequence_kind='main',
            natal_presence='hidden', canonical_first_still_absent=False,
            locator_key='A')

    def test_g_t3_4_flow_2026_stem_not_in_sequence(self):
        records = evaluate_tiaohou_sequence_support(
            _tiaohou_system('A', 2026),
            [{'side': 'flow_year', 'stem': '丙', 'target_year': 2026}])
        self.assertEqual(len(records), 1)
        self._assert_record(
            records[0], side={'side': 'flow_year', 'target_year': 2026},
            stem='丙', verdict='abstain',
            abstain_reason='stem_not_in_active_sequence',
            sequence_order=None, sequence_kind='main',
            natal_presence=None, canonical_first_still_absent=False,
            locator_key='A')

    def test_g_t3_5_flow_2023_branch_not_applied(self):
        # A 盘 2023 流年癸：分支 wuyue_wu_ren_yong_gui 未应用（条件
        # 干壬透干在场），主序列生效；癸不在主序列内，abstain。
        records = evaluate_tiaohou_sequence_support(
            _tiaohou_system('A', 2023),
            [{'side': 'flow_year', 'stem': '癸', 'target_year': 2023}])
        self.assertEqual(len(records), 1)
        self._assert_record(
            records[0], side={'side': 'flow_year', 'target_year': 2023},
            stem='癸', verdict='abstain',
            abstain_reason='stem_not_in_active_sequence',
            sequence_order=None, sequence_kind='main',
            natal_presence=None, canonical_first_still_absent=False,
            locator_key='A')

    def test_g_t3_8_dayun_7_hidden_stem_repeats(self):
        records = evaluate_tiaohou_sequence_support(
            _tiaohou_system('C', 2026),
            [{'side': 'dayun', 'stem': '癸', 'period_index': 7}])
        self.assertEqual(len(records), 1)
        self._assert_record(
            records[0], side={'side': 'dayun', 'period_index': 7},
            stem='癸', verdict='abstain',
            abstain_reason='already_present_in_natal',
            sequence_order=1, sequence_kind='main',
            natal_presence='hidden', canonical_first_still_absent=False,
            locator_key='C')


class NotApplicableTests(unittest.TestCase):
    """not_applicable 前置（P1/P2/P3，证据 §1.3）。"""

    def test_yi_chou_entry_absent(self):
        # 乙×丑：条目在审定快照中不存在（C4 反例），不借他月条目。
        lookup = tiaohou_lookup(
            '乙', '丑', ['甲', '乙', '乙', '丙'],
            [['癸'], ['己', '癸', '辛'], ['乙'], ['癸']])
        self.assertEqual(lookup['status'], 'not_applicable')
        system = evaluate_xiyong(
            day_master='乙', month_branch='丑',
            pillars=['甲子', '乙丑', '乙卯', '丙子'],
            tiaohou=lookup, flow_year=2026)['systems']['tiaohou']
        self.assertEqual(system['status'], 'not_judgeable')
        records = evaluate_tiaohou_sequence_support(
            system, [{'side': 'flow_year', 'stem': '丙',
                      'target_year': 2026}])
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(record['verdict'], 'not_applicable')
        self.assertEqual(record['abstain_reason'], 'entry_absent')
        self.assertIsNone(record['sequence_order'])
        self.assertIsNone(record['sequence_kind'])
        self.assertIsNone(record['natal_presence'])
        self.assertIsNone(record['canonical_first_still_absent'])
        self.assertIsNone(record['basis']['source_section_id'])
        self.assertIsNone(record['basis']['quote_locator'])
        self.assertEqual(record['evidence_status'], 'research_hypothesis')

    def test_bing_hai_real_empty_sequence(self):
        # 丙×亥：条目已成立但序列为空（真实空序列用例），不拟制序列。
        lookup = tiaohou_lookup(
            '丙', '亥', ['甲', '丁', '丙', '甲'],
            [['癸'], ['壬', '甲'], ['甲', '丙', '戊'], ['己', '丁']])
        self.assertEqual(lookup['status'], 'matched')
        self.assertEqual(lookup['sequence'], [])
        system = evaluate_xiyong(
            day_master='丙', month_branch='亥',
            pillars=['甲子', '丁亥', '丙寅', '甲午'],
            tiaohou=lookup, flow_year=2026)['systems']['tiaohou']
        self.assertEqual(system['candidates'], [])
        records = evaluate_tiaohou_sequence_support(
            system, [{'side': 'flow_year', 'stem': '丙',
                      'target_year': 2026}])
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(record['verdict'], 'not_applicable')
        self.assertEqual(record['abstain_reason'], 'empty_sequence')
        self.assertEqual(record['sequence_kind'], 'main')
        self.assertEqual(record['basis']['source_section_id'],
                         LOCATORS['bing_hai']['source_section_id'])
        self.assertEqual(record['basis']['quote_locator'],
                         LOCATORS['bing_hai']['quote_locator'])

    def test_presence_undetermined_is_not_applicable(self):
        # SYNTHETIC：在场情况未确定（present_detail_unknown）时不
        # 作效力判断，记 not_applicable / presence_undetermined。
        system = _synthetic_system(
            [{'stem': '丙', 'order': 1,
              'presence': 'present_detail_unknown'}], 'main',
            source_section_id='bazi.section.s088',
            quote_locator={'line': 101, 'char_start': 5130,
                           'char_end': 5169})
        records = evaluate_tiaohou_sequence_support(
            system, [{'side': 'flow_year', 'stem': '丙',
                      'target_year': 2026}])
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(record['verdict'], 'not_applicable')
        self.assertEqual(record['abstain_reason'], 'presence_undetermined')
        self.assertEqual(record['sequence_order'], 1)
        self.assertEqual(record['natal_presence'],
                         'present_detail_unknown')


class PendingGoldenTests(unittest.TestCase):
    """Q4=A 暂缓分量：备选与分支求值恒返 abstain / pending_golden。"""

    def test_alternative_supply_is_pending_golden(self):
        # SYNTHETIC：备选干（order 2）原局缺位、大运/流年供给——
        # 备选分量暂缓（G-T3-7 合成 Golden 已钉），不判效力；首选仍
        # 缺位须载明。
        system = _synthetic_system(
            [{'stem': '丙', 'order': 1, 'presence': 'absent'},
             {'stem': '癸', 'order': 2, 'presence': 'absent'}], 'main',
            source_section_id='bazi.section.s088',
            quote_locator={'line': 101, 'char_start': 5130,
                           'char_end': 5169})
        records = evaluate_tiaohou_sequence_support(
            system, [{'side': 'flow_year', 'stem': '癸',
                      'target_year': 2026}])
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(record['verdict'], 'abstain')
        self.assertEqual(record['abstain_reason'], 'pending_golden')
        self.assertEqual(record['sequence_order'], 2)
        self.assertEqual(record['sequence_kind'], 'main')
        self.assertEqual(record['natal_presence'], 'absent')
        self.assertIs(record['canonical_first_still_absent'], True)
        self.assertIn('G-T3-7', record['note'])

    def test_branch_supply_is_pending_golden(self):
        # SYNTHETIC：分支有效序列干原局缺位、大运/流年供给——分支
        # 分量暂缓（G-T3-6 合成 Golden 已钉），不判效力。
        system = _synthetic_system(
            [{'stem': '癸', 'order': 1, 'presence': 'absent'}],
            'branch:wuyue_wu_ren_yong_gui',
            source_section_id='bazi.section.s153',
            quote_locator={'line': 979, 'char_start': 24621,
                           'char_end': 24695})
        records = evaluate_tiaohou_sequence_support(
            system, [{'side': 'dayun', 'stem': '癸', 'period_index': 7}])
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(record['verdict'], 'abstain')
        self.assertEqual(record['abstain_reason'], 'pending_golden')
        self.assertEqual(record['sequence_order'], 1)
        self.assertEqual(record['sequence_kind'],
                         'branch:wuyue_wu_ren_yong_gui')
        self.assertEqual(record['natal_presence'], 'absent')
        self.assertIn('G-T3-6', record['note'])

class SyntheticGoldenTests(unittest.TestCase):
    """合成 Golden（G-T3-6 / G-T3-7）：只用合成命盘，不收集真实个人
    出生资料。构造方法见 SYNTHETIC_CHARTS；测试内重算四柱与藏干自
    验证。Q4=A 暂缓不变：求值恒返 abstain / pending_golden；完整
    verdict（tiaohou_alternative_supplied + 各自限定）为分量实现时
    再断言的期望，记于各例注释与实现说明。"""

    def _assert_record(self, record, *, sequence_order, sequence_kind,
                       canonical_first_still_absent, locator_key, note_key):
        self.assertEqual(record['rule_id'],
                         RULE_TIAOHOU_SEQUENCE_SUPPORT)
        self.assertEqual(record['rule_version'],
                         RULE_TIAOHOU_SEQUENCE_SUPPORT_VERSION)
        self.assertEqual(record['side'],
                         {'side': 'flow_year', 'target_year': 2023})
        self.assertEqual(record['stem'], '癸')
        self.assertEqual(record['verdict'], 'abstain')
        self.assertEqual(record['abstain_reason'], 'pending_golden')
        self.assertEqual(record['sequence_order'], sequence_order)
        self.assertEqual(record['sequence_kind'], sequence_kind)
        self.assertEqual(record['natal_presence'], 'absent')
        self.assertIs(record['canonical_first_still_absent'],
                      canonical_first_still_absent)
        self.assertEqual(record['basis']['rule_ids'],
                         [RULE_TIAOHOU_ASSESSMENT])
        self.assertEqual(record['basis']['source_section_id'],
                         LOCATORS[locator_key]['source_section_id'])
        self.assertEqual(record['basis']['quote_locator'],
                         LOCATORS[locator_key]['quote_locator'])
        self.assertIs(record['research_only'], True)
        self.assertIs(record['public_enabled'], False)
        self.assertIs(record['ai_enabled'], False)
        # 用户裁定：跨层桥接推论暂无直接典籍定位依据，标注为研究假设。
        self.assertEqual(record['evidence_status'], 'research_hypothesis')
        self.assertIn(note_key, record['note'])
        self.assertNotIn('待补', record['note'])

    def test_construction_recomputes_documented_chart(self):
        # 构造方法自验证：历法重算的四柱、显干与藏干与文档值逐字一致。
        for key in ('G-T3-6', 'G-T3-7'):
            with self.subTest(chart=key):
                pillars, visible, hidden = _recompute_synthetic_chart(key)
                chart = SYNTHETIC_CHARTS[key]
                self.assertEqual(pillars, chart['pillars'])
                self.assertEqual(visible, chart['visible'])
                self.assertEqual(hidden, chart['hidden'])

    def test_g_t3_6_branch_synthetic_golden(self):
        # 1994-06-14 03:30 +08:00：辛×午，壬缺位（透干+藏干皆无），
        # 分支 wuyue_wu_ren_yong_gui 应用，分支序列 [己1 藏干，癸2
        # 缺位]；流年 2023 癸供给。分量实现时期望 verdict
        # tiaohou_alternative_supplied + “癸力小”限定，
        # sequence_kind = branch:wuyue_wu_ren_yong_gui；Q4=A 暂缓，
        # 当前恒返 abstain / pending_golden。
        system = _synthetic_tiaohou_system('G-T3-6')
        self.assertEqual(system['active_sequence'],
                         'branch:wuyue_wu_ren_yong_gui')
        self.assertEqual(
            [(candidate['stem'], candidate['order'],
              candidate['presence'])
             for candidate in system['candidates']],
            [('己', 1, 'hidden'), ('癸', 2, 'absent')])
        records = evaluate_tiaohou_sequence_support(
            system, [{'side': 'flow_year', 'stem': '癸',
                      'target_year': 2023}])
        self.assertEqual(len(records), 1)
        self._assert_record(
            records[0], sequence_order=2,
            sequence_kind='branch:wuyue_wu_ren_yong_gui',
            canonical_first_still_absent=False, locator_key='A',
            note_key='G-T3-6')

    def test_g_t3_7_alternative_synthetic_golden(self):
        # 1990-03-11 05:30 +08:00：乙×卯，序列 [丙1 缺位，癸2 缺
        # 位]，无分支应用；流年 2023 癸供给。分量实现时期望 verdict
        # tiaohou_alternative_supplied，须载明
        # canonical_first_still_absent = true（备选的效力是备选的效
        # 力，不得表述为“调候已完备”或“首选已得”）；Q4=A 暂缓，当
        # 前恒返 abstain / pending_golden。
        system = _synthetic_tiaohou_system('G-T3-7')
        self.assertEqual(system['active_sequence'], 'main')
        self.assertEqual(
            [(candidate['stem'], candidate['order'],
              candidate['presence'])
             for candidate in system['candidates']],
            [('丙', 1, 'absent'), ('癸', 2, 'absent')])
        self.assertEqual(system['branches']['applied'], [])
        records = evaluate_tiaohou_sequence_support(
            system, [{'side': 'flow_year', 'stem': '癸',
                      'target_year': 2023}])
        self.assertEqual(len(records), 1)
        self._assert_record(
            records[0], sequence_order=2, sequence_kind='main',
            canonical_first_still_absent=True, locator_key='B',
            note_key='G-T3-7')

    def test_deferred_components_still_registered(self):
        # 两分量仍登记为暂缓（待分量实现，不因 Golden 已钉而改口）。
        registry = cross_layer_effect_rules()
        entry = registry['rules_registered'][0]
        self.assertEqual(entry['deferred_components'],
                         ['alternative', 'branch'])


class RegistryTests(unittest.TestCase):
    """注册表形态与 evaluate_cross_layer_effect（D-01 更新后）。"""

    def test_registry_lists_only_r_t3(self):
        registry = cross_layer_effect_rules()
        self.assertEqual(registry['status'], TIAOHOU_SUPPORT_STATUS)
        self.assertEqual(registry['rules_count'], 1)
        self.assertEqual(len(registry['rules_registered']), 1)
        self.assertEqual(registry['rules_registered'][0]['rule_id'],
                         RULE_TIAOHOU_SEQUENCE_SUPPORT)
        self.assertEqual(len(registry['candidate_gaps']), 6)
        self.assertNotIn(
            RULE_TIAOHOU_SEQUENCE_SUPPORT,
            {gap['rule_id'] for gap in registry['candidate_gaps']})

    def test_registered_rule_answers_registered(self):
        result = evaluate_cross_layer_effect(
            RULE_TIAOHOU_SEQUENCE_SUPPORT)
        self.assertIsNone(result['verdict'])
        self.assertEqual(result['status'], 'registered')
        self.assertIsNone(result['gap'])

    def test_remaining_gaps_still_abstain(self):
        for gap in cross_layer_effect_rules()['candidate_gaps']:
            with self.subTest(rule=gap['rule_id']):
                result = evaluate_cross_layer_effect(gap['rule_id'])
                self.assertIsNone(result['verdict'])
                self.assertEqual(result['status'], 'abstain')

    def test_unregistered_rule_abstains_not_invented(self):
        result = evaluate_cross_layer_effect('not_a_registered_rule')
        self.assertIsNone(result['verdict'])
        self.assertEqual(result['status'], 'abstain')
        self.assertEqual(result['gap'], 'TJ-017.2-unregistered_rule')

    def test_malformed_inputs_fail_closed(self):
        with self.assertRaises(ValueError):
            evaluate_tiaohou_sequence_support(None, [])
        with self.assertRaises(ValueError):
            evaluate_tiaohou_sequence_support(
                _tiaohou_system('B', 2026),
                [{'side': 'dayun', 'stem': '丙'}])
        with self.assertRaises(ValueError):
            evaluate_tiaohou_sequence_support(
                _tiaohou_system('B', 2026),
                [{'side': 'flow_year', 'stem': '丙', 'target_year': 'x'}])
        with self.assertRaises(ValueError):
            evaluate_cross_layer_effect('')
        with self.assertRaises(ValueError):
            evaluate_cross_layer_effect(
                RULE_TIAOHOU_SEQUENCE_SUPPORT, context=[])


class CombineIntegrationTests(unittest.TestCase):
    """显式研究入口隔离（用户裁定 2026-12-06 10:09 第 5 条）：默认
    combine() 不调用 R-T3-v1、不含调候分量，overall_effect 恒 None；
    研究效力仅经显式研究入口 evaluate_tiaohou_sequence_support 可
    达；unified_verdict 恒 None；年度 pending 5 项不变。"""

    def _assert_default_combine_has_no_tiaohou(self, output):
        self.assertIsNone(output['overall_effect'])
        self.assertIsNone(output['effects']['overall_effect'])
        efficacy = output['effects']['cross_layer_efficacy']
        self.assertEqual(efficacy['status'], 'no_reviewed_rules')
        self.assertEqual(efficacy['rules_registered'], [])
        self.assertIsNone(efficacy['overall_effect'])
        self.assertNotIn('tiaohou_sequence_support', efficacy)
        self.assertNotIn('R-T3', output['scope'])
        # TJ-031.43: the constant-None field name stays internal;
        # limitations state the refusal in plain words (the field
        # itself is asserted None above).
        self.assertIn('综合效力暂不可判',
                      ' '.join(output['limitations']))
        self.assertNotIn('overall_effect',
                         ' '.join(output['limitations']))

    def test_explicit_research_entry_triggers_for_b_chart(self):
        # 研究功能未撤回：显式研究入口对 B 盘 2026 仍触发恰 2 条记
        # 录（第 7 运丙申与流年丙午）；默认 combine() 不触发。
        system = _tiaohou_system('B', 2026)
        supplies = ([{'side': 'dayun',
                      'stem': row['candidate_ganzhi'][0],
                      'period_index': row['period_index']}
                     for row in _dayun_rows('B')]
                    + [{'side': 'flow_year', 'stem': '丙',
                        'target_year': 2026}])
        records = evaluate_tiaohou_sequence_support(system, supplies)
        supplied = [record for record in records
                    if record['verdict']
                    == 'tiaohou_canonical_first_supplied']
        self.assertEqual(len(supplied), 2)
        self.assertEqual(
            [(record['side'], record['stem']) for record in supplied],
            [({'side': 'dayun', 'period_index': 7}, '丙'),
             ({'side': 'flow_year', 'target_year': 2026}, '丙')])
        self.assertTrue(all(record['evidence_status']
                            == 'research_hypothesis'
                            for record in supplied))
        # 其余 7 条均为 abstain（供给干不在序列内）。
        others = [record for record in records
                  if record['verdict'] == 'abstain']
        self.assertEqual(len(others), 7)
        self.assertTrue(all(record['abstain_reason']
                            == 'stem_not_in_active_sequence'
                            for record in others))

    def test_b_chart_2026_default_combine_carries_no_tiaohou(self):
        output = _combine('B', 2026)
        self._assert_default_combine_has_no_tiaohou(output)
        # 红线：统一裁决恒 None，年度 pending 5 项不变。
        self.assertIsNone(output['xiyong']['unified_verdict'])
        self.assertEqual(
            output['xiyong']['annual_xiyong']['pending'],
            ANNUAL_PENDING_FIVE)

    def test_a_chart_2026_default_combine_stays_none(self):
        output = _combine('A', 2026)
        self._assert_default_combine_has_no_tiaohou(output)
        self.assertIsNone(output['xiyong']['unified_verdict'])
        self.assertEqual(
            output['xiyong']['annual_xiyong']['pending'],
            ANNUAL_PENDING_FIVE)

    def test_legacy_lookup_input_is_ignored_by_default_combine(self):
        # 未传入 xiyong、只传原始 lookup 时，默认 combine() 仍不求
        # 值 R-T3（适配器只供显式研究入口）；overall 恒 None。
        chart = CHARTS['A']
        lookup = tiaohou_lookup(chart['day'], chart['month'],
                                chart['visible'], chart['hidden'])
        output = combine(chart['pillars'], chart['day'],
                         _dayun_rows('A'), 2026, tiaohou=lookup)
        self._assert_default_combine_has_no_tiaohou(output)
        # 适配器仍贯通 source_section_id（显式研究入口路径）。
        system = _tiaohou_system_from_statement(lookup)
        records = evaluate_tiaohou_sequence_support(
            system, [{'side': 'flow_year', 'stem': '壬',
                      'target_year': 2026}])
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]['verdict'], 'abstain')
        self.assertEqual(records[0]['abstain_reason'],
                         'already_present_in_natal')
        self.assertEqual(
            records[0]['basis']['source_section_id'],
            LOCATORS['A']['source_section_id'])

    def test_no_tiaohou_input_means_no_tiaohou(self):
        chart = CHARTS['B']
        output = combine(chart['pillars'], chart['day'],
                         _dayun_rows('B'), 2026)
        self._assert_default_combine_has_no_tiaohou(output)


class IsolationTests(unittest.TestCase):
    """隔离验证（用户裁定 2026-12-06 10:09 第 5 条）：研究效力不进
    入公开投影、AI 输入及用户报告。拼接的研究分量取返工前 combine()
    的旧形态（调候单体系分量），用于证实各构造器拒绝/排除它。"""

    def _spliced_research_component(self):
        system = _tiaohou_system('B', 2026)
        records = evaluate_tiaohou_sequence_support(
            system, [{'side': 'dayun', 'stem': '丙', 'period_index': 7},
                     {'side': 'flow_year', 'stem': '丙',
                      'target_year': 2026}])
        supplied = [record for record in records
                    if record['verdict']
                    == 'tiaohou_canonical_first_supplied']
        self.assertEqual(len(supplied), 2)
        return {
            'component': 'tiaohou_support',
            'rule_id': RULE_TIAOHOU_SEQUENCE_SUPPORT,
            'rule_version': RULE_TIAOHOU_SEQUENCE_SUPPORT_VERSION,
            'scope': 'tiaohou_only',
            'supplied_verdicts': ['tiaohou_canonical_first_supplied'],
            'records': copy.deepcopy(supplied),
            'evidence_status': 'research_hypothesis',
        }

    def _spliced_combination(self):
        output = copy.deepcopy(_combine('B', 2026))
        component = self._spliced_research_component()
        output['overall_effect'] = copy.deepcopy(component)
        output['effects']['overall_effect'] = copy.deepcopy(component)
        efficacy = output['effects']['cross_layer_efficacy']
        efficacy['status'] = TIAOHOU_SUPPORT_STATUS
        efficacy['rules_registered'] = [
            cross_layer_effect_rules()['rules_registered'][0]]
        efficacy['overall_effect'] = copy.deepcopy(component)
        efficacy['tiaohou_sequence_support'] = {
            'rule_id': RULE_TIAOHOU_SEQUENCE_SUPPORT,
            'rule_version': RULE_TIAOHOU_SEQUENCE_SUPPORT_VERSION,
            'evidence_status': 'research_hypothesis',
            'records': copy.deepcopy(component['records']),
            'supplied_count': len(component['records']),
            'note': 'spliced for isolation test',
        }
        return output

    def test_user_report_rejects_spliced_research_component(self):
        # 用户报告构造器（career _linkage_section）对含研究效力的
        # combine() 输出 fail-closed。
        with self.assertRaises(ValueError):
            _linkage_section(self._spliced_combination(), '')
        # 对照：未拼接的默认 combine() 输出正常构建。
        section = _linkage_section(_combine('B', 2026), '')
        self.assertEqual(section['id'], 'natal_luck_linkage')

    def test_public_projection_excludes_research(self):
        # 公开投影 project_formal 只输出 allowlist 字段；拼接的研究
        # 效力字段永不进入。
        chart = CHARTS['B']
        pillars = [{'name': name, 'ganzhi': ganzhi,
                    'stem': {'value': ganzhi[0], 'ten_god': '比肩'},
                    'branch': {'value': ganzhi[1], 'hidden_stems': []}}
                   for name, ganzhi in zip(
                       ('year', 'month', 'day', 'hour'),
                       chart['pillars'])]
        assembly = {
            'birth_value': '1992-03-20T14:00:00+08:00',
            'zone': None,
            'research_only': True,
            'public_enabled': False,
            'ai_enabled': False,
            'target_year': 2026,
            'chart': {'pillars': pillars,
                      'day_master': {'stem': '乙', 'element': '木',
                                     'polarity': '阴'},
                      'month_branch': '卯',
                      'ganzhi': list(chart['pillars'])},
            'flow_year': {'year': 2026, 'ganzhi': '丙午', 'stem': '丙',
                          'branch': '午'},
            'combination': self._spliced_combination(),
            'overall_effect': self._spliced_research_component(),
            'tiaohou_sequence_support':
                self._spliced_research_component()['records'],
        }
        formal = project_formal(assembly)
        self.assertEqual(set(formal),
                         {'birth_value', 'zone', 'target_year', 'chart',
                          'flow_year'})
        dumped = json.dumps(formal, ensure_ascii=False)
        for forbidden in ('tiaohou', 'research_hypothesis', 'R-T3',
                          'tiaohou_support', 'combination'):
            self.assertNotIn(forbidden, dumped)

    def test_ai_input_excludes_research(self):
        # AI 输入构造器 extract_scenario_facts 只取 *_presentation
        # 键；拼接的研究效力字段一律丢弃。
        result = {
            'career_presentation': {'variant': 'career-presentation-v1',
                                    'sections': []},
            'combination': self._spliced_combination(),
            'overall_effect': self._spliced_research_component(),
            'tiaohou_sequence_support':
                self._spliced_research_component()['records'],
            'cross_layer_efficacy': {
                'status': TIAOHOU_SUPPORT_STATUS,
                'rules_registered': [
                    cross_layer_effect_rules()['rules_registered'][0]],
            },
        }
        facts = extract_scenario_facts(result)
        self.assertEqual(set(facts), {'career_presentation'})
        dumped = json.dumps(facts, ensure_ascii=False)
        for forbidden in ('tiaohou', 'research_hypothesis', 'R-T3',
                          'tiaohou_support', 'combination'):
            self.assertNotIn(forbidden, dumped)
        # 经真实 AI 入口 interpret_scene（ai_enabled=False，零模型
        # 调用）：basis 同样不含研究效力字段。
        outcome = asyncio.run(interpret_scene('career', result))
        self.assertEqual(outcome['status'], 'not_enabled')
        self.assertEqual(outcome['model_calls'], 0)
        self.assertEqual(set(outcome['basis']), {'career_presentation'})


if __name__ == '__main__':
    unittest.main()
