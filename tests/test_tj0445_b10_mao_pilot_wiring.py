"""TJ-031.35 / B10 (E0445)：卯月试点 research_only 接线。

用户 2026-12-05 21:19 裁定 B10=A：维持 Q4=C 暂缓（其余 9 月证据
准备继续暂缓），仅把已登记授权的 ``mao_siling_pilot`` 接入
``unified_compute`` 研究层调用链（``_live_pilot`` +
``research['pilots']['mao_pilot']``），不进公开面、不接强度 /
格局 / 喜用；巳月试点维持 research_only，寅月裁定（C+E）不外推。

夹具说明：排盘（``cached_execute``）与强度 / 格局 / 调候 / 病药 /
喜用 / 大运 / 组合引擎沿用 test_tj0427_unified_compute 的 stub
模式（公开工作树无密封运行时）；``_live_pilot`` 不 mock——卯月
试点只依赖钉定 provider（lunar-python==1.4.8）节气表回放与已登记
矩阵，走真实代码。司令段期望直接取自试点登记口径（甲段
[t0, t0+7d)，乙段 [t0+7d, 春分)，2024 惊蛰 2024-03-05T10:22:45
+08:00、2025 惊蛰 2025-03-05T16:07:18+08:00），不是跑实现反推。
"""

from __future__ import annotations

import copy
import json
import unittest
from unittest import mock

from tianji_kb import unified_compute as uc
from tianji_kb.public_projection import project_execution

MAO_JIA_BIRTH = '2024-03-11T10:00:00+08:00'
MAO_YI_BIRTH = '2024-03-15T12:00:00+08:00'
YIN_BIRTH = '2024-02-11T16:27:07+08:00'

MAO_GANZHI = ['乙巳', '丁卯', '丙午', '丁酉']
YIN_GANZHI = ['甲辰', '丙寅', '乙巳', '甲申']


def _pillars_for(ganzhi_list, day_stem):
    return [
        {'name': name, 'ganzhi': ganzhi,
         'stem': {'value': ganzhi[0], 'ten_god': '比肩'},
         'branch': {'value': ganzhi[1], 'hidden_stems': []}}
        for name, ganzhi in zip(('year', 'month', 'day', 'hour'),
                                ganzhi_list)]


def _research_block(variant):
    return {'variant': variant, 'research_only': True,
            'public_enabled': False, 'ai_enabled': False}


def _fake_dayun_timeline():
    return {'variant': 'dayun-classical-composition-v1',
            'status': 'converted', 'traditional_role': 'male',
            'sequence': {'rows': []}, 'sequence_time_alignment': []}


def _fake_flow_boundary():
    return {'variant': 'bazi-annual-lichun-boundary-v1',
            'day_master': '丙', 'rows': []}


class MaoPilotWiringTests(unittest.TestCase):
    """卯月试点经 research 层可调用，公开信封内无试点结果。"""

    def setUp(self):
        uc.clear_unified_compute_cache()
        self.strength_mock = mock.Mock(
            side_effect=lambda *a, **k: dict(
                _research_block(uc.PIN_STRENGTH_ENGINE_VARIANT),
                marker='strength'))

        def fake_cached_execute(domain, inputs, allow_research=False):
            birth = inputs['value']
            ganzhi = YIN_GANZHI if birth == YIN_BIRTH else MAO_GANZHI
            day_stem = '乙' if birth == YIN_BIRTH else '丙'
            return {
                'result': {
                    'pillars': _pillars_for(ganzhi, day_stem),
                    'day_master': {'stem': day_stem, 'element': '木',
                                   'polarity': '阴'},
                },
                'trace': [], 'rule_matches': [], 'evidence': {},
            }

        self.patchers = [
            mock.patch.object(uc, 'cached_execute',
                              side_effect=fake_cached_execute),
            mock.patch('tianji_kb.bazi_core.ten_god',
                       return_value='比肩'),
            mock.patch(
                'tianji_kb.bazi_strength_engine.assess_strength',
                self.strength_mock),
            mock.patch(
                'tianji_kb.bazi_pattern_engine.evaluate_all',
                side_effect=lambda *a, **k: dict(
                    _research_block(uc.PIN_PATTERN_ENGINE_VARIANT),
                    marker='pattern')),
            mock.patch(
                'tianji_kb.bazi_tiaohou.tiaohou_lookup',
                return_value={'variant': 'tiaohou-qiongtong-v1'}),
            mock.patch(
                'tianji_kb.bazi_bingyao.bingyao_lookup',
                return_value={'variant': 'bingyao-shenfeng-v1'}),
            mock.patch(
                'tianji_kb.bazi_xiyong_engine.evaluate_xiyong',
                side_effect=lambda *a, **k: dict(
                    _research_block(uc.PIN_XIYONG_ENGINE_VARIANT),
                    unified_verdict=None, systems={})),
            mock.patch(
                'tianji_kb.bazi_dayun_compose.classical_dayun_timeline',
                side_effect=lambda *a, **k: copy.deepcopy(
                    _fake_dayun_timeline())),
            mock.patch(
                'tianji_kb.bazi_annual_reference'
                '.annual_lichun_boundaries',
                side_effect=lambda *a, **k: copy.deepcopy(
                    _fake_flow_boundary())),
            mock.patch(
                'tianji_kb.bazi_combination_engine.combine',
                side_effect=lambda *a, **k: dict(
                    _research_block(uc.PIN_COMBINATION_ENGINE_VARIANT),
                    overall_effect=None)),
        ]
        for patcher in self.patchers:
            patcher.start()

    def tearDown(self):
        for patcher in reversed(self.patchers):
            patcher.stop()
        uc.clear_unified_compute_cache()

    def test_mao_birth_research_layer_carries_computed_pilot(self):
        assembly = uc.assemble_birth(MAO_JIA_BIRTH)
        self.assertEqual(assembly['chart']['month_branch'], '卯')
        pilots = assembly['research']['pilots']
        self.assertEqual(pilots['note'], 'mao_pilot_computed')
        self.assertIsNone(pilots['yin_pilot'])
        self.assertIsNone(pilots['si_pilot'])
        mao = pilots['mao_pilot']
        self.assertEqual(mao['variant'], 'bazi-siling-mao-pilot-v1')
        self.assertEqual(mao['status'], 'computed')
        self.assertEqual(mao['commander'], '甲')
        self.assertEqual(mao['month_branch'], '卯')
        self.assertIsNone(mao['determination'])
        self.assertTrue(mao['research_only'])
        self.assertFalse(mao['public_enabled'])
        self.assertFalse(mao['ai_enabled'])
        # 试点 limitations（精度警戒 / 不确定类）随结果附带。
        self.assertTrue(mao['limitations'])
        self.assertTrue(any('春分' in item for item in mao['limitations']))
        # 研究裁剪原样携带；强度引擎未消费卯月试点（B10 只验调用链）。
        trim = uc.trim_for_bazi_profile(assembly)
        self.assertEqual(
            trim['research']['pilots']['mao_pilot']['commander'], '甲')
        _, strength_kwargs = self.strength_mock.call_args
        self.assertNotIn('siling_mao_pilot', strength_kwargs)

    def test_segment_follows_birth_instant(self):
        # ±1 秒段界翻转 + 跨年：分日司令段随出生瞬时变化，非固定查表。
        cases = [
            ('2024-03-08T12:00:00+08:00', '甲'),
            ('2024-03-12T10:22:44+08:00', '甲'),
            ('2024-03-12T10:22:45+08:00', '乙'),
            ('2024-03-15T12:00:00+08:00', '乙'),
            ('2025-03-08T12:00:00+08:00', '甲'),
            ('2025-03-15T12:00:00+08:00', '乙'),
        ]
        for birth, commander in cases:
            with self.subTest(birth=birth):
                pilot, note = uc._live_pilot(birth, '卯')
                self.assertEqual(note, 'mao_pilot_computed')
                self.assertEqual(pilot['commander'], commander)
                self.assertEqual(pilot['status'], 'computed')
        # 乙段经完整装配层同样可达。
        assembly = uc.assemble_birth(MAO_YI_BIRTH)
        self.assertEqual(
            assembly['research']['pilots']['mao_pilot']['commander'], '乙')

    def test_mao_pilot_absent_from_public_envelopes(self):
        for birth in (MAO_JIA_BIRTH, MAO_YI_BIRTH):
            with self.subTest(birth=birth):
                assembly = uc.assemble_birth(birth)
                formal = uc.project_formal(assembly)
                self.assertEqual(set(formal),
                                 set(uc.FORMAL_PROJECTION_TOP_KEYS))
                dumped = json.dumps(formal, sort_keys=True,
                                    ensure_ascii=False)
                self.assertNotIn('mao_pilot', dumped)
                self.assertNotIn('bazi-siling-mao-pilot-v1', dumped)
        # 场景公开投影：真实试点块整体剥离。
        pilot, _ = uc._live_pilot(MAO_JIA_BIRTH, '卯')
        self.assertEqual(pilot['commander'], '甲')
        payload = {'evidence': {}, 'rule_matches': [], 'trace': [],
                   'chart': {'siling_mao_pilot': pilot},
                   'result': {'siling_mao_pilot': pilot}}
        projected = project_execution(payload)
        self.assertNotIn('siling_mao_pilot', projected['chart'])
        self.assertNotIn('siling_mao_pilot', projected['result'])
        self.assertNotIn('bazi-siling-mao-pilot-v1',
                         json.dumps(projected, sort_keys=True,
                                    ensure_ascii=False))

    def test_non_mao_months_carry_no_mao_pilot(self):
        assembly = uc.assemble_birth(YIN_BIRTH)
        pilots = assembly['research']['pilots']
        self.assertIsNone(pilots['mao_pilot'])
        self.assertIsNone(pilots['si_pilot'])
        self.assertEqual(pilots['note'], 'yin_pilot_computed')
        self.assertIsNotNone(pilots['yin_pilot'])
        pilot, note = uc._live_pilot('2024-06-11T10:00:00+08:00', '午')
        self.assertIsNone(pilot)
        self.assertEqual(note, 'month_not_piloted')


if __name__ == '__main__':
    unittest.main()
