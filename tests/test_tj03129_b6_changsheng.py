"""B6 长生逐格取证接入测试（TJ-031.29 / E0438）。

Offline assembled acceptance only (NOT public CI): the suite runs
with ``PYTHONPATH=src python -m unittest
tests.test_tj03129_b6_changsheng``. It needs no sealed data — all
evidence is in public registered modules
(``bazi_sanming_juan2_collation.STEM_COVERAGE``,
``bazi_changsheng_table``, ``bazi_changsheng_compute``).

Coverage:
- Per-stem evidence: settled 甲/丙/庚/壬 carry source + version +
  locatable text (quote + char locator); conflict 乙/丁/戊/己/辛/
  癸 carry two named branches plus a conflict id; unregistered is
  now empty (甲/乙 were re-evidenced from the TJ-018-A collation,
  not filled from common opinion).
- Computation entry ``bazi-changsheng-per-chart-v1`` (research_only):
  settled cells compute the twelve-palace stage per pillar;
  conflict / unregistered cells return explicit missing entries
  (``stage=None`` with branches / conflict id / gap) — never a
  computed stage, never an empty value.
- Golden ``tests/golden_tj03129_b6_changsheng.json``: palace
  sequences hand-derived independently (changsheng sentence +
  twelve-palace order + yang-stem forward walk); death / lu
  cross-checks; two real-chart cases (1927-05-12 丙 settled,
  1981-12-21 癸 conflict) and branch-level cases.
- No public wiring: no engine or scenario module imports the
  computation entry; ``overall_effect`` and the F4 single-cell
  path are untouched (F4 still goes through FORM_BING_YIN).
"""
import json
import unittest
from pathlib import Path

from tianji_kb import bazi_changsheng_compute as compute
from tianji_kb import bazi_changsheng_table as table_reg
from tianji_kb.foundations import BRANCHES, STEMS

ROOT = Path(__file__).resolve().parents[1]

GOLDEN = json.loads(
    (ROOT / 'tests' / 'golden_tj03129_b6_changsheng.json'
     ).read_text('utf-8'))


class TableEvidenceTests(unittest.TestCase):
    def test_table_validates_and_gaps_match(self):
        result = table_reg.validate_changsheng_table()
        self.assertTrue(result['valid'], result['checks'])
        self.assertEqual(result['checks']['stems_covered'], 10)
        self.assertTrue(
            result['checks']['settled_have_evidence'], result['checks'])
        self.assertTrue(
            result['checks']['computation_declared_research_only'],
            result['checks'])

    def test_settled_cells_are_jia_bing_geng_ren(self):
        table = table_reg.CHANGSHENG_TABLE
        settled = {s: c['changsheng_branch'] for s, c in table.items()
                   if c['status'] == 'settled'}
        self.assertEqual(settled, GOLDEN['settled_changsheng_branch'])
        for stem in settled:
            self.assertTrue(table[stem]['anchors'], stem)
            self.assertTrue(table[stem]['register_ref'], stem)
            self.assertIsNone(table[stem]['conflict_id'], stem)
            self.assertIsNone(table[stem]['gap'], stem)

    def test_settled_cells_carry_locatable_evidence(self):
        table = table_reg.CHANGSHENG_TABLE
        for stem, cell in table.items():
            if cell['status'] != 'settled':
                continue
            self.assertTrue(cell.get('evidence'), stem)
            for ev in cell['evidence']:
                self.assertTrue(ev.get('source_id'), stem)
                self.assertTrue(ev.get('quote'), stem)
                locator = ev.get('locator') or {}
                self.assertIn('char_start', locator, stem)
                self.assertIn('char_end', locator, stem)
                self.assertLess(locator['char_start'],
                                locator['char_end'], stem)

    def test_jia_evidence_is_the_per_stem_sentence(self):
        cell = table_reg.CHANGSHENG_TABLE['甲']
        by_ref = {ev['quote_ref']: ev for ev in cell['evidence']}
        self.assertEqual(by_ref['stem-coverage.jia.sheng']['quote'],
                         '长生于亥')
        self.assertEqual(
            by_ref['stem-coverage.jia.sheng']['locator'],
            {'char_start': 39053, 'char_end': 39057})
        self.assertEqual(by_ref['stem-coverage.jia.si']['quote'],
                         '故甲木死于午')
        # 五行级 agrees with the stem-level sentence: no conflict.
        self.assertIn('木生在亥',
                      by_ref['sf.sisheng']['quote'])

    def test_yi_is_conflict_with_two_named_branches(self):
        cell = table_reg.CHANGSHENG_TABLE['乙']
        self.assertEqual(cell['status'], 'conflict')
        self.assertEqual(cell['conflict_id'],
                         'sanming-juan2.yi-changsheng')
        self.assertEqual(
            sorted(b['branch'] for b in cell['branches']),
            GOLDEN['conflict_branches']['乙'])
        self.assertEqual(
            {b['branch']: b['system'] for b in cell['branches']},
            {'午': '阴阳分判', '亥': '五行统摄'})
        conflict = table_reg.YI_CHANGSHENG_CONFLICT
        self.assertEqual(conflict['conflict_id'],
                         'sanming-juan2.yi-changsheng')
        self.assertIsNone(conflict['adjudication'])
        self.assertTrue(conflict['internal_tensions'])
        # The stem-level death sentence contradicts branch B (亥):
        # branch B would put death at 午, the sentence says 亥.
        self.assertTrue(any('死于亥' in t or '死亥' in t
                            for t in conflict['internal_tensions']))

    def test_conflict_cells_match_golden(self):
        table = table_reg.CHANGSHENG_TABLE
        conflicts = {s: c for s, c in table.items()
                     if c['status'] == 'conflict'}
        self.assertEqual(
            {s: sorted(b['branch'] for b in c['branches'])
             for s, c in conflicts.items()},
            GOLDEN['conflict_branches'])
        self.assertEqual(
            {s: c['conflict_id'] for s, c in conflicts.items()},
            GOLDEN['conflict_ids'])
        for stem, cell in conflicts.items():
            self.assertIsNone(cell['changsheng_branch'], stem)

    def test_unregistered_is_empty(self):
        table = table_reg.CHANGSHENG_TABLE
        unregistered = [s for s, c in table.items()
                        if c['status'] == 'unregistered']
        self.assertEqual(unregistered, GOLDEN['unregistered'])

    def test_table_exposes_no_query_function(self):
        self.assertFalse(hasattr(table_reg, 'changsheng_branch'))
        self.assertFalse(hasattr(table_reg, 'lookup'))
        self.assertFalse(hasattr(table_reg, 'changsheng_of'))
        self.assertFalse(hasattr(table_reg, 'changsheng_stage'))


class ComputeEntryTests(unittest.TestCase):
    def test_entry_is_research_only(self):
        self.assertEqual(compute.CHANGSHENG_COMPUTE_ID,
                         'bazi-changsheng-per-chart-v1')
        self.assertEqual(
            compute.CHANGSHENG_COMPUTE_ID,
            table_reg.CHANGSHENG_TABLE_COMPUTATION)
        self.assertEqual(
            compute.CHANGSHENG_COMPUTE_ENGINE_CONSUMPTION,
            table_reg.CHANGSHENG_TABLE_ENGINE_CONSUMPTION)
        self.assertTrue(compute.CHANGSHENG_COMPUTE_RESEARCH_ONLY)
        self.assertFalse(compute.CHANGSHENG_COMPUTE_PUBLIC_ENABLED)
        self.assertFalse(compute.CHANGSHENG_COMPUTE_AI_ENABLED)

    def test_compute_validates(self):
        result = compute.validate_changsheng_compute()
        self.assertTrue(result['valid'], result['checks'])
        self.assertTrue(result['checks']['settled_cross_checks_pass'],
                        result['checks'])
        self.assertTrue(
            result['checks']['non_settled_cells_have_no_sequence'],
            result['checks'])

    def test_palace_sequences_match_golden(self):
        for stem, expected in \
                GOLDEN['settled_palace_sequences'].items():
            self.assertEqual(
                compute.palace_sequence_for_settled_stem(stem),
                expected, stem)
            self.assertEqual(set(expected), set(BRANCHES), stem)
            self.assertEqual(sorted(expected.values()),
                             sorted(GOLDEN['palace_stages']), stem)

    def test_cross_checks_match_golden(self):
        self.assertEqual(compute.SETTLED_CROSS_CHECKS,
                         GOLDEN['settled_cross_checks'])

    def test_changsheng_stage_settled_cell(self):
        entry = compute.changsheng_stage('甲', '亥')
        self.assertEqual(entry['status'], 'settled')
        self.assertEqual(entry['stage'], '长生')
        self.assertEqual(entry['stage_grade'], 'per_stem_listed')
        self.assertEqual(entry['changsheng_branch'], '亥')
        self.assertEqual(entry['palace_index'], 0)
        # A derived stage is framework_derived, never a sentence.
        entry = compute.changsheng_stage('甲', '午')
        self.assertEqual(entry['stage'], '死')
        self.assertEqual(entry['stage_grade'], 'framework_derived')
        self.assertEqual(entry['palace_index'], 7)

    def test_changsheng_stage_conflict_cell_is_explicitly_missing(self):
        for stem in ('乙', '丁', '戊', '己', '辛', '癸'):
            for branch in ('子', '午'):
                entry = compute.changsheng_stage(stem, branch)
                self.assertEqual(entry['status'], 'conflict', stem)
                self.assertIsNone(entry['stage'], stem)
                self.assertIsNone(entry['palace_index'], stem)
                self.assertIsNone(entry['stage_grade'], stem)
                self.assertIsNone(entry['changsheng_branch'], stem)
                self.assertEqual(entry['conflict_id'],
                                 GOLDEN['conflict_ids'][stem], stem)
                self.assertEqual(
                    sorted(b['branch']
                           for b in entry['conflict_branches']),
                    GOLDEN['conflict_branches'][stem], stem)
                self.assertTrue(entry['research_only'], stem)

    def test_per_chart_cases_match_golden(self):
        for case in GOLDEN['per_chart_cases']:
            result = compute.per_chart_changsheng(
                case['day_master_stem'], case['branches'])
            self.assertEqual(result['status'],
                             case['expected_status'], case['case_id'])
            self.assertEqual(result['computed'],
                             case['expected_computed'], case['case_id'])
            self.assertEqual(result['missing'],
                             case['expected_missing'], case['case_id'])
            self.assertEqual(
                [p['stage'] for p in result['pillars']],
                case['expected_stages'], case['case_id'])
            self.assertEqual(
                [p['pillar'] for p in result['pillars']],
                ['year', 'month', 'day', 'hour'], case['case_id'])
            self.assertTrue(result['research_only'], case['case_id'])

    def test_per_chart_conflict_day_master_is_all_missing(self):
        result = compute.per_chart_changsheng(
            '乙', ['午', '卯', '亥', '子'])
        self.assertEqual(result['status'], 'conflict')
        self.assertEqual(result['computed'], 0)
        self.assertEqual(result['missing'], 4)
        self.assertTrue(all(p['stage'] is None
                            for p in result['pillars']))
        self.assertEqual(result['conflict_id'],
                         'sanming-juan2.yi-changsheng')
        # The missing reason travels with every pillar entry.
        self.assertTrue(all(p['conflict_id'] ==
                            'sanming-juan2.yi-changsheng'
                            for p in result['pillars']))

    def test_per_chart_accepts_dict_branches(self):
        result = compute.per_chart_changsheng(
            '丙', {'year': '卯', 'month': '巳', 'day': '午',
                   'hour': '午'})
        self.assertEqual([p['stage'] for p in result['pillars']],
                         ['沐浴', '临官', '帝旺', '帝旺'])

    def test_invalid_inputs_fail_closed(self):
        with self.assertRaises(ValueError):
            compute.changsheng_stage('甲木', '寅')
        with self.assertRaises(ValueError):
            compute.changsheng_stage('甲', '寅卯')
        with self.assertRaises(ValueError):
            compute.changsheng_stage('', '寅')
        with self.assertRaises(ValueError):
            compute.changsheng_stage('甲', '')
        with self.assertRaises(ValueError):
            compute.changsheng_stage('甲', '子丑')
        with self.assertRaises(ValueError):
            compute.palace_sequence_for_settled_stem('乙')
        with self.assertRaises(ValueError):
            compute.per_chart_changsheng('丙', ['卯', '巳', '午'])
        with self.assertRaises(ValueError):
            compute.per_chart_changsheng(
                '丙', ['卯', '巳', '午', '午', '子'])
        with self.assertRaises(ValueError):
            compute.per_chart_changsheng('丙', ['卯', '巳', '午', 'X'])

    def test_no_engine_or_scenario_module_consumes_the_entry(self):
        for rel in ('src/tianji_kb/bazi_strength_engine.py',
                    'src/tianji_kb/bazi_adjudication.py',
                    'src/tianji_kb/scenario_engine.py',
                    'src/tianji_kb/public_projection.py',
                    'src/tianji_kb/bazi_strength_public.py'):
            src = (ROOT / rel).read_text('utf-8')
            self.assertNotIn('bazi_changsheng_compute', src, rel)
            self.assertNotIn('bazi_changsheng_table', src, rel)
        # The F4 single-cell path is untouched: it still goes through
        # the fire morphology register, not the table or the entry.
        adjudication = (ROOT / 'src' / 'tianji_kb'
                        / 'bazi_adjudication.py').read_text('utf-8')
        self.assertIn('strength_assessment_changsheng', adjudication)


if __name__ == '__main__':
    unittest.main()
