"""P-D1 合化 C′ 研究试点专项测试（E0448，TJ-031.38）。

依据：``b5-hehua-evidence.md`` §3 Golden（§3.2 意见不一致 13 例、
§3.3 一致对照 2 例、§3.4 负例 G-N1/G-N2/G-N3）与 §4.1 裁定文本。

两层期望（§3.1，不得混同），本文件分两组断言：
- 第 (i) 层（公开面）：``hehua_establishment`` 对任何输入恒返
  ``unresolved``——``PublicLayerUnchangedTest`` 逐例钉死；试点落地
  不改变该状态。
- 第 (ii) 层（研究试点）：``evaluate_hehua_c_prime_pilot`` 按
  “推荐 C′下期望”列求值——``Golden*Test`` 逐例断言。

未落地的 Golden（诚实说明，不冒充）：
- G-D9a/G-D9b：旺气约定是假设性前提（旺气无可执行定义，P12/B3），
  两例不产生可执行断言，只证明 C3 架构分歧存在——本文件不为其
  写断言。
- G-N2（六合命中效力未评估）：六合行 ``transformation_effectiveness_assessed``
  恒 False 已由既有测试 ``test_tj0427_romance_presentation.py`` 钉死；
  本文件只断言试点不对六合作任何判定（无干合对时返 ``not_present``）。
- G-N3 的 ``transformation_status == 'not_present'`` 属
  ``bazi_action_conditions.py`` 既有层（:434-435），本批不改该模块、
  不另立重型调用；本文件只断言试点自身的 ``not_present``。
"""

import ast
import unittest
from pathlib import Path

from tianji_kb import bazi_hehua_pilot_c_prime as pilot
from tianji_kb import bazi_hehua_rules as rules
from tianji_kb import bazi_sanming_juan2_hehua_collation as collation


def _run(stems, branches, day_stem):
    return pilot.evaluate_hehua_c_prime_pilot(stems, branches, day_stem)


# Golden 柱面（年／月／日／时）：(stems, branches, day_stem, verdict, element)
# element 为该对名册化元素（表字段，不判断化成）：不化时仍为该对元素，
# 化／不化只由 verdict 承载。
GOLDEN_DISAGREEMENT = [
    # G-D1 甲己辰月：化土（单见不阻化，见 test_gd1_single_occurrence）。
    (('庚', '壬', '甲', '己'), ('子', '辰', '午', '卯'), '甲',
     'transformed', '土'),
    # G-D2 甲己申月：不化（F4 化土，F1 为准）。
    (('庚', '壬', '甲', '己'), ('子', '申', '午', '卯'), '甲',
     'not_transformed', '土'),
    # G-D3 乙庚巳月：化金。
    (('壬', '戊', '乙', '庚'), ('子', '巳', '未', '辰'), '乙',
     'transformed', '金'),
    # G-D4 乙庚寅月：不化（F4 化金，F1 为准）。
    (('壬', '戊', '乙', '庚'), ('子', '寅', '未', '辰'), '乙',
     'not_transformed', '金'),
    # G-D5 戊癸午月：化火（丙字未解不影响午）。
    (('甲', '庚', '戊', '癸'), ('子', '午', '辰', '酉'), '戊',
     'transformed', '火'),
    # G-D6 戊癸寅月：不化。
    (('甲', '庚', '戊', '癸'), ('子', '寅', '辰', '酉'), '戊',
     'not_transformed', '火'),
    # G-D7 丁壬申月：不化（F4 多两化月，F1 为准）。
    (('甲', '庚', '丁', '壬'), ('子', '申', '卯', '辰'), '丁',
     'not_transformed', '木'),
    # G-D8a 甲己戌月有戊：不化（F1 阻字为准；有二不绕过月条件与阻字）。
    (('己', '戊', '甲', '己'), ('戌', '戌', '午', '卯'), '甲',
     'not_transformed', '土'),
    # G-D8b 甲己戌月有乙无戊：化土（F3 妬化字不作阻字）。
    (('己', '乙', '甲', '己'), ('戌', '戌', '午', '卯'), '甲',
     'transformed', '土'),
    # G-D10a 丁壬巳月：不化（F4 化火≠名册木，化他格不采纳）。
    (('甲', '庚', '丁', '壬'), ('子', '巳', '卯', '辰'), '丁',
     'not_transformed', '木'),
    # G-D10b 乙庚亥月：不化（F4 化木≠名册金，化他格不采纳）。
    (('壬', '戊', '乙', '庚'), ('子', '亥', '未', '辰'), '乙',
     'not_transformed', '金'),
]

GOLDEN_CONTROL = [
    # G-D11a 戊癸巳月（其次月）：化火。
    (('甲', '庚', '戊', '癸'), ('子', '巳', '辰', '酉'), '戊',
     'transformed', '火'),
    # G-D11b 丁壬亥月：化木。
    (('甲', '庚', '丁', '壬'), ('子', '亥', '卯', '辰'), '丁',
     'transformed', '木'),
]

GOLDEN_IDS_DISAGREEMENT = [
    'G-D1', 'G-D2', 'G-D3', 'G-D4', 'G-D5', 'G-D6', 'G-D7', 'G-D8a',
    'G-D8b', 'G-D10a', 'G-D10b',
]
GOLDEN_IDS_CONTROL = ['G-D11a', 'G-D11b']


class PilotTableTranscriptionTest(unittest.TestCase):
    """试点表与登记逐项一致（转录漂移核对；登记为准）。"""

    def test_f1_table_matches_registration(self):
        registered = {p['pair']: p for p in rules.HEHUA_PAIRS}
        self.assertEqual(set(pilot._PILOT_F1_PAIRS[i]['pair']
                             for i in range(5)),
                         set(registered))
        for row in pilot._PILOT_F1_PAIRS:
            reg = registered[row['pair']]
            for key in ('stems', 'element', 'primary_months',
                        'secondary_months', 'blocker_stem_f1',
                        'blocker_stem_f3_duhua', 'condition_quote'):
                self.assertEqual(row[key], reg[key],
                                 (row['pair'], key))
        wugui = next(r for r in pilot._PILOT_F1_PAIRS
                     if r['pair'] == '戊癸')
        reg_wugui = registered['戊癸']
        self.assertEqual(wugui['primary_as_transmitted'],
                         reg_wugui['primary_as_transmitted'])
        self.assertEqual(wugui['primary_unresolved_token'],
                         reg_wugui['primary_unresolved_token'])

    def test_f4_reference_matches_divergence_registration(self):
        branch = next(
            b for b in collation.HEHUA_CONDITION_VARIANTS['branches']
            if b['branch_id'] == 'monthly-table-states')
        div = branch['divergence']
        key_map = {'甲己': '甲巳', '乙庚': '乙庚', '丙辛': '丙辛',
                   '丁壬': '丁壬', '戊癸': '戊癸'}
        for pair_name, ref in pilot._PILOT_F4_REFERENCE.items():
            reg = div[key_map[pair_name]]
            self.assertEqual(list(ref['transform_months']),
                             reg['table_transform_months'], pair_name)
            self.assertEqual(list(ref['other_element_months']),
                             reg['table_other_element_months'], pair_name)


class GoldenDisagreementTest(unittest.TestCase):
    """§3.2 意见不一致 11 例：C′下期望（F1 为准）。"""

    def test_verdicts_and_elements(self):
        for case_id, case in zip(GOLDEN_IDS_DISAGREEMENT,
                                 GOLDEN_DISAGREEMENT):
            stems, branches, day_stem, verdict, element = case
            with self.subTest(case=case_id):
                out = _run(stems, branches, day_stem)
                self.assertEqual(out['verdict'], verdict)
                self.assertEqual(out['element'], element)
                self.assertTrue(out['research_only'])
                self.assertFalse(out['public'])
                self.assertFalse(out['ai'])
                self.assertEqual(out['public_establishment'], 'unresolved')
                self.assertEqual(out['f2_status'], 'deferred_pending_b3')

    def test_gd1_single_occurrence_still_transforms(self):
        # “一不能化仍还本位”读作单见时 F3 不给化支持，不等于 F1 不化：
        # G-D1 单见己、无有二，F1 月条件满足即化土。
        stems, branches, day_stem = GOLDEN_DISAGREEMENT[0][:3]
        out = _run(stems, branches, day_stem)
        self.assertEqual(out['verdict'], 'transformed')
        self.assertFalse(out['you_er']['present'])
        self.assertEqual(out['month_condition']['kind'], 'primary')

    def test_gd5_bing_token_carried_not_resolved(self):
        stems, branches, day_stem = GOLDEN_DISAGREEMENT[4][:3]
        out = _run(stems, branches, day_stem)
        self.assertEqual(out['verdict'], 'transformed')
        self.assertEqual(out['month_condition']['unresolved_token'], '丙')
        self.assertEqual(out['month_condition']['primary_months'],
                         ['午', '戌'])

    def test_gd8a_blocker_beats_you_er(self):
        stems, branches, day_stem = GOLDEN_DISAGREEMENT[7][:3]
        out = _run(stems, branches, day_stem)
        self.assertEqual(out['verdict'], 'not_transformed')
        self.assertTrue(out['blocker']['present'])
        self.assertEqual(out['blocker']['stem'], '戊')
        self.assertTrue(out['you_er']['present'])
        self.assertEqual(out['you_er']['role'], 'reinforcement_only')
        self.assertFalse(out['f3_duhua']['present'])

    def test_gd8b_duhua_note_not_blocker(self):
        stems, branches, day_stem = GOLDEN_DISAGREEMENT[8][:3]
        out = _run(stems, branches, day_stem)
        self.assertEqual(out['verdict'], 'transformed')
        self.assertTrue(out['f3_duhua']['present'])
        self.assertEqual(out['f3_duhua']['stem'], '乙')
        self.assertEqual(out['f3_duhua']['role'], 'note_only_not_a_blocker')
        self.assertTrue(out['you_er']['present'])

    def test_gd2_f4_reference_is_contrast_only(self):
        stems, branches, day_stem = GOLDEN_DISAGREEMENT[1][:3]
        out = _run(stems, branches, day_stem)
        self.assertEqual(out['verdict'], 'not_transformed')
        self.assertTrue(out['f4_reference']['transform_month'])
        self.assertIn('不作判定输入', out['f4_reference']['note'])

    def test_gd10a_f4_other_element_month_recorded(self):
        stems, branches, day_stem = GOLDEN_DISAGREEMENT[9][:3]
        out = _run(stems, branches, day_stem)
        self.assertEqual(out['verdict'], 'not_transformed')
        self.assertFalse(out['f4_reference']['transform_month'])
        self.assertTrue(out['f4_reference']['other_element_month'])


class PairCoverageTest(unittest.TestCase):
    """五对全覆盖：Golden 未含丙辛例，此处按 F1 表补一例化／一例阻断。

    非 Golden 断言（§3 无丙辛案例），只验证求值路径对第五对同样生效。
    """

    def test_bingxin_primary_month_transforms(self):
        stems = ('甲', '壬', '丙', '辛')
        branches = ('子', '申', '午', '卯')
        out = _run(stems, branches, '丙')
        self.assertEqual(out['verdict'], 'transformed')
        self.assertEqual(out['element'], '水')
        self.assertEqual(out['month_condition']['kind'], 'primary')

    def test_bingxin_blocker_ding_blocks(self):
        stems = ('丁', '壬', '丙', '辛')
        branches = ('子', '申', '午', '卯')
        out = _run(stems, branches, '丙')
        self.assertEqual(out['verdict'], 'not_transformed')
        self.assertEqual(out['blocker']['stem'], '丁')
        self.assertTrue(out['blocker']['present'])


class GoldenControlTest(unittest.TestCase):
    """§3.3 一致对照 2 例：F1 与 F4 一致，C′下期望仍按 F1。”"""

    def test_verdicts_and_elements(self):
        for case_id, case in zip(GOLDEN_IDS_CONTROL, GOLDEN_CONTROL):
            stems, branches, day_stem, verdict, element = case
            with self.subTest(case=case_id):
                out = _run(stems, branches, day_stem)
                self.assertEqual(out['verdict'], verdict)
                self.assertEqual(out['element'], element)

    def test_gd11a_secondary_month_transforms(self):
        stems, branches, day_stem = GOLDEN_CONTROL[0][:3]
        out = _run(stems, branches, day_stem)
        self.assertEqual(out['month_condition']['kind'], 'secondary')
        self.assertEqual(out['month_condition']['unresolved_token'], '丙')


class GoldenNegativeTest(unittest.TestCase):
    """§3.4 负例：两层期望不得混同；试点不延及六合／三合。"""

    def test_gn1_same_input_two_layers(self):
        # G-N1 核心负例：同一输入，公开面恒 unresolved，试点按 C′求值。
        stems, branches, day_stem = GOLDEN_CONTROL[0][:3]
        public = rules.hehua_establishment(
            rules.raw_transcription(stems, branches, day_stem))
        self.assertEqual(public['establishment'], 'unresolved')
        self.assertEqual(public['transformation_status'], 'unresolved')
        out = _run(stems, branches, day_stem)
        self.assertEqual(out['verdict'], 'transformed')
        self.assertEqual(out['element'], '火')

    def test_gn1_gd1_public_unresolved_pilot_transformed(self):
        stems, branches, day_stem = GOLDEN_DISAGREEMENT[0][:3]
        public = rules.hehua_establishment(
            rules.raw_transcription(stems, branches, day_stem))
        self.assertEqual(public['establishment'], 'unresolved')
        self.assertEqual(_run(stems, branches, day_stem)['verdict'],
                         'transformed')

    def test_gn3_no_pair_pilot_not_present(self):
        # 资料一原局：庚午／壬午／辛亥／壬辰，无干合。
        stems = ('庚', '壬', '辛', '壬')
        branches = ('午', '午', '亥', '辰')
        out = _run(stems, branches, '辛')
        self.assertEqual(out['verdict'], 'not_present')
        public = rules.hehua_establishment(
            rules.raw_transcription(stems, branches, '辛'))
        self.assertEqual(public['establishment'], 'unresolved')

    def test_gn2_no_extension_to_branch_harmony(self):
        # 支有午未六合、干无合对：试点不作任何六合判定，返 not_present。
        stems = ('庚', '壬', '辛', '壬')
        branches = ('午', '未', '亥', '辰')
        out = _run(stems, branches, '辛')
        self.assertEqual(out['verdict'], 'not_present')
        self.assertEqual(out['scope'],
                         'tianji_wuhe_transformation_only')


class AbstainAndScopeTest(unittest.TestCase):
    """§4.1 第 3 条（丙字 abstain）、第 2 条（对象限定）、跨层拒绝。"""

    def test_abstain_unresolved_token_bing_wugui(self):
        stems = ('甲', '庚', '戊', '癸')
        branches = ('子', '丙', '辰', '酉')
        out = _run(stems, branches, '戊')
        self.assertEqual(out['verdict'], 'abstain')
        self.assertIn('unresolved_token', out['reason'])

    def test_abstain_unresolved_token_bing_other_pair(self):
        stems = ('庚', '壬', '甲', '己')
        branches = ('子', '丙', '午', '卯')
        out = _run(stems, branches, '甲')
        self.assertEqual(out['verdict'], 'abstain')

    def test_wugui_blocker_uses_calibrated_reading_ji(self):
        # 戊癸阻字取己是校定读法（传本形“柱有巳字”）；己在场即阻断。
        # 若误用传本巳字作阻字，本例会错判为化火。
        stems = ('己', '庚', '戊', '癸')
        branches = ('子', '巳', '辰', '酉')
        out = _run(stems, branches, '戊')
        self.assertEqual(out['month_condition']['kind'], 'secondary')
        self.assertEqual(out['blocker']['stem'], '己')
        self.assertTrue(out['blocker']['present'])
        self.assertEqual(out['verdict'], 'not_transformed')

    def test_presence_only_non_day_stem_pair(self):
        # 仅有非日干合对（甲己在年／时干，日干丙不在其中）：只报在场事实。
        stems = ('甲', '乙', '丙', '己')
        branches = ('子', '辰', '午', '卯')
        out = _run(stems, branches, '丙')
        self.assertEqual(out['verdict'], 'presence_only_not_judged')
        self.assertEqual([p['pair'] for p in out['pair_presence']],
                         ['甲己'])

    def test_cross_layer_refused(self):
        stems, branches, day_stem = GOLDEN_DISAGREEMENT[0][:3]
        with self.assertRaises(ValueError):
            pilot.evaluate_hehua_c_prime_pilot(
                stems, branches, day_stem, layer='flow_year')
        with self.assertRaises(ValueError):
            pilot.evaluate_hehua_c_prime_pilot(
                stems, branches, day_stem, layer='flow_month')

    def test_malformed_inputs_refused(self):
        stems, branches, day_stem = GOLDEN_DISAGREEMENT[0][:3]
        with self.assertRaises(ValueError):
            _run(stems[:3], branches, day_stem)
        with self.assertRaises(ValueError):
            _run(('庚', '壬', '甲', 'X'), branches, day_stem)
        with self.assertRaises(ValueError):
            _run(stems, branches, '壬')
        with self.assertRaises(ValueError):
            _run(stems, branches[:3], day_stem)
        with self.assertRaises(ValueError):
            _run(stems, ('丙', '辰', '午', '卯'), day_stem)


class ExtrasTest(unittest.TestCase):
    """§4.1 第 4 条：F1 附加项只作补强说明，不得单独成立化。"""

    def test_jiaji_extras_present_but_blocked(self):
        # 受气临官（亥）与喜时（戊辰时）皆在场，但阻字戊在场 → 不化。
        stems = ('己', '壬', '甲', '戊')
        branches = ('亥', '辰', '午', '辰')
        out = _run(stems, branches, '甲')
        self.assertEqual(out['verdict'], 'not_transformed')
        extras = {e['name']: e['status'] for e in out['extras']}
        self.assertEqual(extras['受气临官：柱有巳亥'], 'present')
        self.assertEqual(extras['喜时：戊辰时'], 'present')

    def test_jiaji_extras_present_and_transformed(self):
        stems = ('己', '壬', '甲', '己')
        branches = ('亥', '辰', '午', '卯')
        out = _run(stems, branches, '甲')
        self.assertEqual(out['verdict'], 'transformed')
        extras = {e['name']: e['status'] for e in out['extras']}
        self.assertEqual(extras['受气临官：柱有巳亥'], 'present')
        self.assertEqual(extras['喜时：戊辰时'], 'absent')
        self.assertTrue(out['you_er']['present'])

    def test_wugui_extra_not_evaluated(self):
        stems, branches, day_stem = GOLDEN_DISAGREEMENT[4][:3]
        out = _run(stems, branches, day_stem)
        self.assertEqual(out['verdict'], 'transformed')
        self.assertEqual(len(out['extras']), 1)
        self.assertEqual(out['extras'][0]['status'], 'not_evaluated')


class PublicLayerUnchangedTest(unittest.TestCase):
    """第 (i) 层：公开面 hehua_establishment 恒 unresolved（本批不动）。"""

    def test_public_constants_unchanged(self):
        self.assertEqual(rules.HEHUA_ESTABLISHMENT_STATUS, 'unresolved')
        self.assertEqual(rules.ESTABLISHMENT_RULES, ())
        out = rules.hehua_establishment()
        self.assertEqual(out['establishment'], 'unresolved')
        self.assertEqual(out['transformation_status'], 'unresolved')

    def test_public_unresolved_for_every_golden_input(self):
        cases = (GOLDEN_DISAGREEMENT + GOLDEN_CONTROL)
        for stems, branches, day_stem, _v, _e in cases:
            with self.subTest(pillars=stems):
                public = rules.hehua_establishment(
                    rules.raw_transcription(stems, branches, day_stem))
                self.assertEqual(public['establishment'], 'unresolved')
                self.assertEqual(public['transformation_status'],
                                 'unresolved')

    def test_pilot_imports_no_registration_module(self):
        root = Path(__file__).resolve().parents[1]
        tree = ast.parse(
            (root / 'src' / 'tianji_kb'
             / 'bazi_hehua_pilot_c_prime.py').read_text(
                encoding='utf-8'))
        imported = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                imported.update(a.name for a in node.names)
            elif isinstance(node, ast.ImportFrom):
                imported.add(node.module or '')
        for name in imported:
            self.assertNotIn('bazi_hehua_rules', name)
            self.assertNotIn('bazi_hehua_fact_adjudication', name)
            self.assertNotIn('hehua_collation', name)

    def test_no_production_module_imports_pilot(self):
        root = Path(__file__).resolve().parents[1] / 'src' / 'tianji_kb'
        offenders = []
        for path in root.glob('*.py'):
            if path.name == 'bazi_hehua_pilot_c_prime.py':
                continue
            if 'bazi_hehua_pilot_c_prime' in path.read_text(
                    encoding='utf-8'):
                offenders.append(path.name)
        self.assertEqual(offenders, [])


if __name__ == '__main__':
    unittest.main()
