"""B6 长生分支甲条件性研究试点测试（TJ-031.32 / E0442）。

Offline assembled acceptance only (NOT public CI): the suite runs
with ``PYTHONPATH=src python -m unittest
tests.test_tj03132_b6_changsheng_pilot``. It needs no sealed data —
all evidence is in public registered modules
(``bazi_changsheng_table``, ``bazi_changsheng_compute``,
``bazi_fire_morphology.DING_BLOCK``) and the comparison document
``tj-quality-rectification/b6-six-stems-comparison.md`` §9.1
(user-approved 2026-12-06: branch A as the conditional research
pilot caliber for the six conflict stems).

Coverage:
- Pilot entry ``bazi-changsheng-pilot-branch-a-v1`` (research_only):
  the six conflict stems (乙/丁/戊/己/辛/癸) compute the
  twelve-palace stage per pillar from their branch-A changsheng
  branch (乙午、丁酉、戊寅、己酉、辛子、癸卯); the settled four
  (甲/丙/庚/壬) are untouched and raise on pilot functions.
- Golden ``tests/golden_tj03132_b6_changsheng_pilot.json``: palace
  sequences hand-derived independently (branch-A changsheng
  sentence + twelve-palace order + yin-stem reverse / yang-stem
  forward walk); death / lu cross-checks; diwang positions derived
  from the palace order only (``framework_derived``, never a
  sentence); per-chart cases.
- The conflict is still undecided: the table status stays
  ``conflict`` for all six stems, the base entry still returns
  explicit missing entries (``stage=None``), the branch-B
  alternative stays listed, and 丁 morphology stays
  ``blocked_by_conflict`` — the pilot is a conditional research
  caliber, not an adjudication. Promotion to public needs a
  separate adjudication.
- 己 carries the 丁 linkage note: its rationale depends on 丁生酉;
  丁 takes 酉 so the rationale holds; if 丁 is disposed otherwise
  the rationale strength must be re-checked (the sheng sentence
  itself is unaffected).
- No public wiring: no engine or scenario module imports the
  computation entry (pilot included); ``overall_effect`` is
  untouched.
- Entry fail-closed (pre-review supplement): a tampered pilot /
  table registration value or a broken death/lu/diwang cross-check
  makes the pilot entry itself refuse (ValueError) — not only the
  independent validator report invalid. The approved branch-A
  values themselves are unchanged.
"""
import json
import unittest
from pathlib import Path
from unittest import mock

from tianji_kb import bazi_changsheng_compute as compute
from tianji_kb import bazi_changsheng_table as table_reg
from tianji_kb.bazi_fire_morphology import DING_BLOCK
from tianji_kb.foundations import BRANCHES

ROOT = Path(__file__).resolve().parents[1]

GOLDEN = json.loads(
    (ROOT / 'tests' / 'golden_tj03132_b6_changsheng_pilot.json'
     ).read_text('utf-8'))

PILOT_STEMS = ('乙', '丁', '戊', '己', '辛', '癸')
SETTLED_STEMS = ('甲', '丙', '庚', '壬')


class PilotEntryTests(unittest.TestCase):
    def test_pilot_is_research_only(self):
        self.assertEqual(compute.CHANGSHENG_PILOT_ID,
                         'bazi-changsheng-pilot-branch-a-v1')
        self.assertTrue(compute.CHANGSHENG_PILOT_RESEARCH_ONLY)
        self.assertFalse(compute.CHANGSHENG_PILOT_PUBLIC_ENABLED)
        self.assertFalse(compute.CHANGSHENG_PILOT_AI_ENABLED)
        # The table's settled-only declaration is unchanged: the
        # pilot is a separate entry, not a change of the table.
        self.assertEqual(
            table_reg.CHANGSHENG_TABLE_ENGINE_CONSUMPTION,
            'research_only_settled_cells_only')
        self.assertEqual(
            compute.CHANGSHENG_PILOT_ENGINE_CONSUMPTION,
            'research_only_pilot_branch_a_only')

    def test_pilot_validates(self):
        result = compute.validate_changsheng_pilot()
        self.assertTrue(result['valid'], result['checks'])
        self.assertTrue(result['checks']['pilot_cross_checks_pass'],
                        result['checks'])
        self.assertTrue(result['checks']['pilot_diwang_match_sequences'],
                        result['checks'])
        self.assertTrue(
            result['checks']['base_entry_still_missing_for_pilot_stems'],
            result['checks'])
        self.assertTrue(result['checks']['table_status_still_conflict'],
                        result['checks'])

    def test_pilot_branch_a_values_match_golden_and_table(self):
        self.assertEqual(compute.PILOT_BRANCH_A,
                         GOLDEN['pilot_branch_a'])
        self.assertEqual(compute.PILOT_DIRECTIONS,
                         GOLDEN['pilot_directions'])
        table = table_reg.CHANGSHENG_TABLE
        for stem in PILOT_STEMS:
            branch_a = [b for b in table[stem]['branches']
                        if b['system'] == '阴阳分判']
            self.assertEqual(len(branch_a), 1, stem)
            self.assertEqual(branch_a[0]['branch'],
                             compute.PILOT_BRANCH_A[stem], stem)

    def test_pilot_palace_sequences_match_golden(self):
        for stem, expected in \
                GOLDEN['pilot_palace_sequences'].items():
            self.assertEqual(
                compute.palace_sequence_for_pilot_stem(stem),
                expected, stem)
            self.assertEqual(set(expected), set(BRANCHES), stem)
            self.assertEqual(sorted(expected.values()),
                             sorted(GOLDEN['pilot_palace_sequences']
                                    ['乙'].values()), stem)

    def test_pilot_cross_checks_match_golden(self):
        self.assertEqual(compute.PILOT_CROSS_CHECKS,
                         GOLDEN['pilot_cross_checks'])
        for stem, expected in GOLDEN['pilot_cross_checks'].items():
            sequence = compute.palace_sequence_for_pilot_stem(stem)
            death = [b for b, s in sequence.items() if s == '死']
            lu = [b for b, s in sequence.items() if s == '临官']
            self.assertEqual(death, [expected['death_branch']], stem)
            self.assertEqual(lu, [expected['lu_branch']], stem)

    def test_pilot_diwang_is_framework_derived_never_a_sentence(self):
        self.assertEqual(compute.PILOT_DIWANG, GOLDEN['pilot_diwang'])
        for stem in PILOT_STEMS:
            diwang = compute.PILOT_DIWANG[stem]
            entry = compute.changsheng_stage_pilot(stem, diwang)
            self.assertEqual(entry['stage'], '帝旺', stem)
            self.assertEqual(entry['stage_grade'],
                             'framework_derived', stem)
            self.assertEqual(entry['diwang_branch'], diwang, stem)
            self.assertEqual(entry['diwang_grade'],
                             'framework_derived', stem)
            # The changsheng branch itself is the only
            # per_stem_listed grade; diwang is never one.
            changsheng = compute.PILOT_BRANCH_A[stem]
            entry = compute.changsheng_stage_pilot(stem, changsheng)
            self.assertEqual(entry['stage'], '长生', stem)
            self.assertEqual(entry['stage_grade'],
                             'per_stem_listed', stem)

    def test_changsheng_stage_pilot_marks(self):
        table = table_reg.CHANGSHENG_TABLE
        for stem in PILOT_STEMS:
            entry = compute.changsheng_stage_pilot(
                stem, compute.PILOT_BRANCH_A[stem])
            self.assertEqual(entry['status'], 'conflict', stem)
            self.assertEqual(entry['pilot'], 'branch_a_conditional',
                             stem)
            self.assertEqual(entry['pilot_id'],
                             compute.CHANGSHENG_PILOT_ID, stem)
            self.assertEqual(entry['computation'],
                             compute.CHANGSHENG_PILOT_ID, stem)
            self.assertTrue(entry['research_only'], stem)
            self.assertEqual(entry['conflict_id'],
                             table[stem]['conflict_id'], stem)
            self.assertEqual(
                {b['branch']: b['system']
                 for b in entry['conflict_branches']},
                {b['branch']: b['system']
                 for b in table[stem]['branches']}, stem)
            self.assertEqual(entry['anchors'],
                             list(table[stem]['anchors']), stem)

    def test_pilot_basis_carried_per_stem(self):
        for stem in PILOT_STEMS:
            entry = compute.changsheng_stage_pilot(
                stem, compute.PILOT_BRANCH_A[stem])
            basis = entry['pilot_basis']
            self.assertTrue(basis['rationale'], stem)
            self.assertTrue(basis['changsheng_anchor'], stem)
            self.assertTrue(basis['death_anchor'], stem)
            self.assertTrue(basis['lu_anchor'], stem)
            self.assertTrue(basis['branch_b_conflict'], stem)
            self.assertTrue(basis['evidence_grade'], stem)
            self.assertEqual(basis,
                             compute.PILOT_BASIS[stem], stem)

    def test_ji_carries_ding_linkage_only(self):
        entry = compute.changsheng_stage_pilot('己', '酉')
        self.assertIn('ding_linkage', entry)
        self.assertIn('丁火生于酉', entry['ding_linkage'])
        self.assertIn('复核', entry['ding_linkage'])
        self.assertIn('本身不依赖', entry['ding_linkage'])
        self.assertEqual(entry['ding_linkage'],
                         compute.JI_DING_LINKAGE)
        for stem in ('乙', '丁', '戊', '辛', '癸'):
            entry = compute.changsheng_stage_pilot(
                stem, compute.PILOT_BRANCH_A[stem])
            self.assertNotIn('ding_linkage', entry, stem)

    def test_per_chart_pilot_cases_match_golden(self):
        for case in GOLDEN['pilot_per_chart_cases']:
            result = compute.per_chart_changsheng_pilot(
                case['day_master_stem'], case['branches'])
            self.assertEqual(result['pilot'], 'branch_a_conditional',
                             case['case_id'])
            self.assertEqual(result['status'], 'conflict',
                             case['case_id'])
            self.assertEqual(result['computed'], 4, case['case_id'])
            self.assertEqual(result['missing'], 0, case['case_id'])
            self.assertEqual(
                [p['stage'] for p in result['pillars']],
                case['expected_stages'], case['case_id'])
            self.assertEqual(
                [p['pillar'] for p in result['pillars']],
                ['year', 'month', 'day', 'hour'], case['case_id'])
            self.assertTrue(result['research_only'], case['case_id'])
            self.assertEqual(
                result['changsheng_branch'],
                GOLDEN['pilot_branch_a'][case['day_master_stem']],
                case['case_id'])
            self.assertEqual(
                result['diwang_branch'],
                GOLDEN['pilot_diwang'][case['day_master_stem']],
                case['case_id'])
            self.assertEqual(result['diwang_grade'],
                             'framework_derived', case['case_id'])

    def test_per_chart_pilot_accepts_dict_branches(self):
        result = compute.per_chart_changsheng_pilot(
            '乙', {'year': '午', 'month': '卯', 'day': '亥',
                   'hour': '子'})
        self.assertEqual([p['stage'] for p in result['pillars']],
                         ['长生', '临官', '死', '病'])


class ConflictStillUndecidedTests(unittest.TestCase):
    def test_table_status_still_conflict_for_six_stems(self):
        table = table_reg.CHANGSHENG_TABLE
        for stem in PILOT_STEMS:
            self.assertEqual(table[stem]['status'], 'conflict', stem)
            self.assertIsNone(table[stem]['changsheng_branch'], stem)
            self.assertEqual(len(table[stem]['branches']), 2, stem)

    def test_base_entry_still_explicitly_missing_for_six_stems(self):
        for stem in PILOT_STEMS:
            for branch in ('子', '午'):
                entry = compute.changsheng_stage(stem, branch)
                self.assertEqual(entry['status'], 'conflict', stem)
                self.assertIsNone(entry['stage'], stem)
                self.assertIsNone(entry['palace_index'], stem)
                self.assertIsNone(entry['stage_grade'], stem)
                self.assertIsNone(entry['changsheng_branch'], stem)
                self.assertTrue(entry['research_only'], stem)

    def test_base_per_chart_conflict_day_master_still_all_missing(self):
        result = compute.per_chart_changsheng(
            '乙', ['午', '卯', '亥', '子'])
        self.assertEqual(result['status'], 'conflict')
        self.assertEqual(result['computed'], 0)
        self.assertEqual(result['missing'], 4)
        self.assertTrue(all(p['stage'] is None
                            for p in result['pillars']))

    def test_yi_conflict_adjudication_still_none(self):
        conflict = table_reg.YI_CHANGSHENG_CONFLICT
        self.assertEqual(conflict['conflict_id'],
                         'sanming-juan2.yi-changsheng')
        self.assertIsNone(conflict['adjudication'])

    def test_ding_morphology_still_blocked_by_conflict(self):
        self.assertEqual(DING_BLOCK['status'], 'blocked_by_conflict')
        self.assertEqual(DING_BLOCK['conflict_id'],
                         'sanming-juan2.ding-changsheng')
        self.assertTrue(DING_BLOCK['research_only'])


class SettledStemsUntouchedTests(unittest.TestCase):
    def test_settled_changsheng_branches_unchanged(self):
        table = table_reg.CHANGSHENG_TABLE
        settled = {s: c['changsheng_branch'] for s, c in table.items()
                   if c['status'] == 'settled'}
        self.assertEqual(settled, {'甲': '亥', '丙': '寅',
                                   '庚': '巳', '壬': '申'})
        for stem in SETTLED_STEMS:
            self.assertEqual(
                compute.palace_sequence_for_settled_stem(stem)[
                    settled[stem]],
                '长生', stem)

    def test_base_compute_still_validates(self):
        result = compute.validate_changsheng_compute()
        self.assertTrue(result['valid'], result['checks'])


class PilotFailClosedTests(unittest.TestCase):
    def test_pilot_functions_reject_settled_stems(self):
        for stem in SETTLED_STEMS:
            with self.assertRaises(ValueError):
                compute.palace_sequence_for_pilot_stem(stem)
            with self.assertRaises(ValueError):
                compute.changsheng_stage_pilot(stem, '子')
            with self.assertRaises(ValueError):
                compute.per_chart_changsheng_pilot(
                    stem, ['子', '丑', '寅', '卯'])

    def test_pilot_invalid_inputs_fail_closed(self):
        with self.assertRaises(ValueError):
            compute.changsheng_stage_pilot('乙木', '寅')
        with self.assertRaises(ValueError):
            compute.changsheng_stage_pilot('乙', '寅卯')
        with self.assertRaises(ValueError):
            compute.changsheng_stage_pilot('', '寅')
        with self.assertRaises(ValueError):
            compute.changsheng_stage_pilot('乙', '')
        with self.assertRaises(ValueError):
            compute.per_chart_changsheng_pilot(
                '乙', ['午', '卯', '亥'])
        with self.assertRaises(ValueError):
            compute.per_chart_changsheng_pilot(
                '乙', ['午', '卯', '亥', '子', '丑'])
        with self.assertRaises(ValueError):
            compute.per_chart_changsheng_pilot(
                '乙', ['午', '卯', '亥', 'X'])

    def test_no_engine_or_scenario_module_consumes_the_pilot(self):
        for rel in ('src/tianji_kb/bazi_strength_engine.py',
                    'src/tianji_kb/bazi_adjudication.py',
                    'src/tianji_kb/scenario_engine.py',
                    'src/tianji_kb/public_projection.py',
                    'src/tianji_kb/bazi_strength_public.py'):
            src = (ROOT / rel).read_text('utf-8')
            self.assertNotIn('bazi_changsheng_compute', src, rel)
            self.assertNotIn('bazi_changsheng_table', src, rel)
            self.assertNotIn(compute.CHANGSHENG_PILOT_ID, src, rel)


class PilotRegistrationAnomalyFailClosedTests(unittest.TestCase):
    """Entry-side fail-closed for the pilot: registration /
    cross-check anomalies make the pilot entry refuse, not only
    the validator fail. Tampering is in-memory only
    (mock.patch.dict restores); approved values are unchanged."""

    def test_tampered_pilot_branch_refuses_entry(self):
        # 乙 approved branch-A 午； tamper to the branch-B value 亥.
        with mock.patch.dict(compute.PILOT_BRANCH_A, {'乙': '亥'}):
            with self.assertRaises(ValueError):
                compute.palace_sequence_for_pilot_stem('乙')
            with self.assertRaises(ValueError):
                compute.changsheng_stage_pilot('乙', '午')
            with self.assertRaises(ValueError):
                compute.per_chart_changsheng_pilot(
                    '乙', ['午', '卯', '亥', '子'])
            result = compute.validate_changsheng_pilot()
            self.assertFalse(result['valid'], result['checks'])
        self.assertEqual(
            compute.changsheng_stage_pilot('乙', '午')['stage'],
            '长生')

    def test_tampered_table_branch_a_refuses_entry(self):
        cell = table_reg.CHANGSHENG_TABLE['丁']
        branches = [dict(b) for b in cell['branches']]
        for b in branches:
            if b['system'] == '阴阳分判':
                b['branch'] = '寅'
        with mock.patch.dict(cell, {'branches': branches}):
            with self.assertRaises(ValueError):
                compute.changsheng_stage_pilot('丁', '酉')

    def test_broken_death_cross_check_refuses_entry(self):
        with mock.patch.dict(compute.PILOT_CROSS_CHECKS['辛'],
                             {'death_branch': '子'}):
            with self.assertRaises(ValueError):
                compute.palace_sequence_for_pilot_stem('辛')
            with self.assertRaises(ValueError):
                compute.changsheng_stage_pilot('辛', '子')

    def test_broken_lu_cross_check_refuses_entry(self):
        with mock.patch.dict(compute.PILOT_CROSS_CHECKS['癸'],
                             {'lu_branch': '卯'}):
            with self.assertRaises(ValueError):
                compute.per_chart_changsheng_pilot(
                    '癸', ['卯', '子', '申', '亥'])

    def test_tampered_diwang_refuses_entry(self):
        with mock.patch.dict(compute.PILOT_DIWANG, {'戊': '卯'}):
            with self.assertRaises(ValueError):
                compute.changsheng_stage_pilot('戊', '寅')

    def test_table_status_no_longer_conflict_refuses_entry(self):
        cell = table_reg.CHANGSHENG_TABLE['己']
        with mock.patch.dict(cell, {'status': 'settled'}):
            with self.assertRaises(ValueError):
                compute.changsheng_stage_pilot('己', '酉')
            result = compute.validate_changsheng_pilot()
            self.assertFalse(result['valid'], result['checks'])
        self.assertEqual(
            compute.changsheng_stage_pilot('己', '酉')['stage'],
            '长生')


if __name__ == '__main__':
    unittest.main()
