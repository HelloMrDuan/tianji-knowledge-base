"""TJ-031.33 (B7-A) 刑表逐对登记与跨盘三合口径测试。

Pure-local, no sealed data: the punishment table is literal
registration data in ``bazi_branch_punishment`` and the cross-chart
function consumes only the single-chart triple-harmony group table.
Run in the worktree with
``PYTHONPATH=src python -m unittest
tests.test_tj03133_b7_punishment_cross_chart``.

Coverage:
* 刑表登记：7 条入切片有向对（等级 A×6＋等级 B×1），逐对的组、
  方向、等级与引文；未→丑明示「未找到依据」（证据缺口，不入
  表）；6 条非边是方案缺席不是缺口；自刑集；无组名输出；全部
  evidence_refs 可解析到 018-B 登记引文或 Canonical Section 钉
  定；与 E0267 审定登记逐项一致（漂移即失败）。
* 跨盘三合口径：成局（分属两人、归属两人共同）、单盘成局排除、
  未成局（partial/single/absent 明示）、同支重复不补数、非法输
  入 fail-closed；效力恒 None / not_adjudicated；research_only，
  不进公开面。
"""

import json
import unittest

from tianji_kb import bazi_branch_punishment as punishment_reg
from tianji_kb import bazi_sanming_juan2_sanxing_collation as collation
from tianji_kb import bazi_sanxing_fact_adjudication as adj
from tianji_kb.bazi_cross_chart_triple_harmony import (
    CROSS_CHART_TRIPLE_HARMONY_ID,
    cross_chart_triple_harmonies,
)


class PunishmentTableRegistrationTests(unittest.TestCase):
    def test_table_registered_research_only(self):
        self.assertEqual(punishment_reg.PUNISHMENT_TABLE_ID,
                         'bazi-branch-punishment-table-v1')
        self.assertEqual(punishment_reg.PUNISHMENT_TABLE_STATUS,
                         'registered_research_only')
        self.assertIsNotNone(punishment_reg.PUNISHMENT_TABLE)
        self.assertTrue(punishment_reg.PUNISHMENT_TABLE_RESEARCH_ONLY)
        self.assertFalse(punishment_reg.PUNISHMENT_TABLE_PUBLIC_ENABLED)
        self.assertFalse(punishment_reg.PUNISHMENT_TABLE_AI_ENABLED)
        table = punishment_reg.PUNISHMENT_TABLE
        self.assertEqual(table['table_id'],
                         punishment_reg.PUNISHMENT_TABLE_ID)
        registration = table['registration']
        self.assertEqual(registration['adjudication_event'], 'E0267')
        self.assertEqual(registration['effect_status'],
                         'not_adjudicated')
        source = registration['source']
        self.assertEqual(source['source_id'],
                         'bazi.source.sanmingtonghui')
        self.assertEqual(source['section_id'], 'sanming.juan2.sanxing')
        self.assertEqual(source['locator'],
                         {'char_start': 71874, 'char_end': 74856})
        self.assertEqual(source['collation_task'], 'TJ-018-B')
        self.assertEqual(registration['cross_book_witness']['section_id'],
                         'bazi.section.s021')

    def test_seven_directed_pairs_with_grades(self):
        pairs = [p for p in
                 punishment_reg.PUNISHMENT_TABLE['directed_pairs']
                 if p['in_slice']]
        self.assertEqual(len(pairs), 7)
        grades = [p['attestation_grade'] for p in pairs]
        self.assertEqual(grades.count('A'), 6)
        self.assertEqual(grades.count('B'), 1)
        by_pair = {(p['actor'], p['target']): p for p in pairs}
        self.assertEqual(
            set(by_pair),
            {('子', '卯'), ('卯', '子'), ('寅', '巳'), ('巳', '申'),
             ('申', '寅'), ('丑', '戌'), ('戌', '未')})
        grade_b = by_pair[('卯', '子')]
        self.assertEqual(grade_b['attestation_grade'], 'B')
        self.assertEqual(grade_b['group_id'], 'sanxing-group-1')
        groups = {g['group_id']: g for g in
                  punishment_reg.PUNISHMENT_TABLE['groups']}
        for pair in pairs:
            members = groups[pair['group_id']]['members']
            self.assertIn(pair['actor'], members)
            self.assertIn(pair['target'], members)
            self.assertTrue(pair['evidence_refs'])
            self.assertTrue(pair['attestation'])

    def test_unregistered_pair_explicit_gap(self):
        table = punishment_reg.PUNISHMENT_TABLE
        gap = table['evidence_gap']
        self.assertEqual((gap['actor'], gap['target']), ('未', '丑'))
        self.assertEqual(gap['group_id'], 'sanxing-group-3')
        self.assertEqual(gap['attestation_grade'], 'C')
        self.assertIs(gap['in_slice'], False)
        self.assertIn('未找到依据', gap['finding'])
        self.assertIn('blocked_by_evidence_gap', gap['blocker'])
        pairs = {(p['actor'], p['target']) for p in
                 table['directed_pairs']}
        self.assertNotIn(('未', '丑'), pairs)

    def test_non_edges_are_scheme_absences_not_gaps(self):
        table = punishment_reg.PUNISHMENT_TABLE
        non_edges = {tuple(x) for x in table['non_edges']}
        self.assertEqual(len(non_edges), 6)
        self.assertEqual(non_edges, {
            ('巳', '寅'), ('申', '巳'), ('寅', '申'),
            ('戌', '丑'), ('未', '戌'), ('丑', '未')})
        pairs = {(p['actor'], p['target']) for p in
                 table['directed_pairs']}
        self.assertFalse(non_edges & pairs)
        gap = table['evidence_gap']
        self.assertNotIn((gap['actor'], gap['target']), non_edges)
        # Intra-group ordered pairs partition exactly: 8 cycle edges
        # (7 in slice + 1 gap) + 6 non-edges = 14.
        groups = table['groups']
        all_ordered = set()
        for group in groups:
            for a in group['members']:
                for b in group['members']:
                    if a != b:
                        all_ordered.add((a, b))
        self.assertEqual(len(all_ordered), 14)
        self.assertEqual(
            pairs | {(gap['actor'], gap['target'])} | non_edges,
            all_ordered)

    def test_self_punishment_registered(self):
        row = punishment_reg.PUNISHMENT_TABLE['self_punishment']
        self.assertEqual(row['members'], ['辰', '午', '酉', '亥'])
        self.assertIn('两个或以上柱位', row['configuration'])
        self.assertIn('sm3.zixing_definition', row['evidence_refs'])

    def test_no_group_names_in_table(self):
        text = json.dumps(punishment_reg.PUNISHMENT_TABLE,
                          ensure_ascii=False)
        for name in ('无恩', '恃势', '无礼'):
            self.assertNotIn(name, text)

    def test_evidence_refs_resolve(self):
        quote_ids = {q['id'] for q in collation.COLLATION_QUOTES}
        section_ids = {s['section_id']
                       for s in adj.SEALED_SECTION_PINS}
        resolvable = quote_ids | section_ids
        table = punishment_reg.PUNISHMENT_TABLE
        refs = []
        for group in table['groups']:
            refs.extend(group['evidence_refs'])
        for pair in table['directed_pairs']:
            refs.extend(pair['evidence_refs'])
        refs.extend(table['evidence_gap']['evidence_refs'])
        refs.extend(table['self_punishment']['evidence_refs'])
        self.assertTrue(refs)
        for ref in refs:
            with self.subTest(ref=ref):
                self.assertIn(ref, resolvable)

    def test_parity_with_adjudication_register(self):
        """The table must match the E0267 register pair by pair.

        The registration module deliberately does not import the
        adjudication register (zero-consumer-wiring pin); this test
        is the anti-drift lock instead.
        """
        table = punishment_reg.PUNISHMENT_TABLE
        adj_pairs = [p for p in adj.DIRECTED_PAIR_TABLE
                     if p['in_slice']]
        table_pairs = table['directed_pairs']
        self.assertEqual(len(table_pairs), len(adj_pairs))
        by_pair = {(p['actor'], p['target']): p for p in table_pairs}
        for row in adj_pairs:
            with self.subTest(pair=(row['actor'], row['target'])):
                mine = by_pair[(row['actor'], row['target'])]
                self.assertEqual(mine['group_id'], row['group_id'])
                self.assertEqual(mine['attestation_grade'],
                                 row['attestation_grade'])
                self.assertEqual(mine['evidence_refs'],
                                 row['evidence_refs'])
        excluded = [p for p in adj.DIRECTED_PAIR_TABLE
                    if not p['in_slice']]
        self.assertEqual(len(excluded), 1)
        gap = table['evidence_gap']
        self.assertEqual((gap['actor'], gap['target']),
                         (excluded[0]['actor'], excluded[0]['target']))
        self.assertEqual(gap['attestation_grade'],
                         excluded[0]['attestation_grade'])
        self.assertEqual(
            {tuple(x) for x in table['non_edges']},
            {tuple(x) for x in adj.NON_EDGE_REGISTER['pairs']})
        self.assertEqual(table['self_punishment']['members'],
                         list(adj.GROUP_TABLE['self_punishment']
                              ['members']))
        for group in table['groups']:
            adj_group = next(
                g for g in adj.GROUP_TABLE['groups']
                if g['group_id'] == group['group_id'])
            self.assertEqual(group['members'], adj_group['members'])
            self.assertEqual(group['cycle'], adj_group['cycle'])
            self.assertEqual(group['evidence_refs'],
                             adj_group['evidence_refs'])
        self.assertEqual(
            table['registration']['source']['snapshot_sha256'],
            adj.SANXING_ADJUDICATION_REGISTER['source_snapshot']
            ['sanming_sha256'])
        section = next(
            s for s in collation.COLLATION_SECTIONS
            if s['section_id'] == 'sanming.juan2.sanxing')
        self.assertEqual(
            table['registration']['source']['locator'],
            section['locator'])

    def test_validate_registration(self):
        result = punishment_reg.validate_punishment_registration()
        self.assertTrue(result['valid'], result['checks'])
        self.assertTrue(all(result['checks'].values()))
        original = punishment_reg.PUNISHMENT_TABLE_STATUS
        punishment_reg.PUNISHMENT_TABLE_STATUS = 'unregistered'
        try:
            tampered = punishment_reg.validate_punishment_registration()
            self.assertFalse(tampered['valid'])
        finally:
            punishment_reg.PUNISHMENT_TABLE_STATUS = original


class CrossChartTripleHarmonyTests(unittest.TestCase):
    def test_formed_two_plus_one_split(self):
        # A: 申子 (year/month); B: 辰 (year) -> water, joint.
        out = cross_chart_triple_harmonies(
            ['申', '子', '寅', '卯'], ['辰', '午', '未', '酉'])
        self.assertEqual(len(out['formed']), 1)
        formed = out['formed'][0]
        self.assertEqual(formed['element'], '水')
        self.assertEqual(formed['members'], ['申', '子', '辰'])
        self.assertEqual(formed['attribution'], 'pair')
        self.assertEqual(formed['contributions'],
                         {'person_a': ['申', '子'],
                          'person_b': ['辰']})
        self.assertEqual(formed['pillars'],
                         {'person_a': {'申': ['year'], '子': ['month']},
                          'person_b': {'辰': ['year']}})
        self.assertEqual(out['single_chart_only'], [])

    def test_formed_one_plus_two_split(self):
        out = cross_chart_triple_harmonies(
            ['申', '寅', '卯', '午'], ['子', '辰', '未', '酉'])
        self.assertEqual(
            [(f['element'], f['members']) for f in out['formed']],
            [('水', ['申', '子', '辰'])])
        self.assertEqual(out['formed'][0]['contributions'],
                         {'person_a': ['申'],
                          'person_b': ['子', '辰']})

    def test_formed_shared_member_branch(self):
        # 子 is present in both charts; still a 2+2 split, formed.
        out = cross_chart_triple_harmonies(
            ['申', '子', '寅', '卯'], ['子', '辰', '午', '未'])
        self.assertEqual(len(out['formed']), 1)
        self.assertEqual(out['formed'][0]['contributions'],
                         {'person_a': ['申', '子'],
                          'person_b': ['子', '辰']})

    def test_two_groups_formed_at_once(self):
        # Water 申子+辰 and fire 寅+午戌, both cross-chart.
        out = cross_chart_triple_harmonies(
            ['申', '子', '寅', '卯'], ['辰', '午', '戌', '亥'])
        self.assertEqual(
            sorted(f['element'] for f in out['formed']), ['水', '火'])

    def test_single_chart_complete_is_not_cross_chart(self):
        # A alone holds all of 申子辰; B holds none of them.
        out = cross_chart_triple_harmonies(
            ['申', '子', '辰', '卯'], ['寅', '午', '未', '酉'])
        self.assertEqual(out['formed'], [])
        self.assertEqual(len(out['single_chart_only']), 1)
        only = out['single_chart_only'][0]
        self.assertEqual(only['element'], '水')
        self.assertEqual(only['complete_within'], ['person_a'])

    def test_both_alone_complete_stays_single_chart(self):
        out = cross_chart_triple_harmonies(
            ['申', '子', '辰', '卯'], ['申', '子', '辰', '午'])
        self.assertEqual(out['formed'], [])
        self.assertEqual(
            out['single_chart_only'][0]['complete_within'],
            ['person_a', 'person_b'])

    def test_partial_is_presence_not_formation(self):
        out = cross_chart_triple_harmonies(
            ['申', '子', '寅', '卯'], ['午', '酉', '亥', '丑'])
        self.assertEqual(out['formed'], [])
        water = next(g for g in out['group_configurations']
                     if g['element'] == '水')
        self.assertEqual(water['completeness'], 'partial')
        self.assertEqual(water['present_branches'], ['申', '子'])
        self.assertIs(water['cross_chart_formed'], False)

    def test_partial_single_and_absent_are_explicit(self):
        out = cross_chart_triple_harmonies(
            ['申', '子', '寅', '寅'], ['午', '午', '酉', '酉'])
        configs = {g['element']: g for g in out['group_configurations']}
        self.assertEqual(len(configs), 4)
        # Water: 申子 (both from A) -> partial, no split.
        # Wood: no member present -> absent. Fire: 寅午 -> partial.
        # Metal: 酉 only -> single.
        self.assertEqual(configs['水']['completeness'], 'partial')
        self.assertEqual(configs['水']['present_branches'], ['申', '子'])
        self.assertIs(configs['水']['split_across_persons'], False)
        self.assertEqual(configs['木']['completeness'], 'absent')
        self.assertEqual(configs['木']['present_branches'], [])
        self.assertEqual(configs['火']['completeness'], 'partial')
        self.assertEqual(configs['火']['present_branches'], ['寅', '午'])
        self.assertEqual(configs['金']['completeness'], 'single')
        self.assertEqual(configs['金']['present_branches'], ['酉'])
        self.assertEqual(out['formed'], [])

    def test_repeated_branch_does_not_complete_group(self):
        # 申 appears three times across the pair; 子/辰 never appear.
        out = cross_chart_triple_harmonies(
            ['申', '申', '寅', '卯'], ['申', '午', '未', '酉'])
        self.assertEqual(out['formed'], [])
        water = next(g for g in out['group_configurations']
                     if g['element'] == '水')
        self.assertEqual(water['completeness'], 'single')
        self.assertEqual(water['present_branches'], ['申'])

    def test_invalid_inputs_fail_closed(self):
        for bad_a, bad_b in (
                (['申', '子', '辰'], ['午', '未', '酉', '亥']),
                (['申', '子', '辰', '卯'], ['午', '未', '酉']),
                (['申', '子', '辰', 'X'], ['午', '未', '酉', '亥']),
                (['申', '子', '辰', '卯'], ['午', '未', '酉', '亥', '子']),
                ('申子辰卯', ['午', '未', '酉', '亥']),
                (None, ['午', '未', '酉', '亥']),
                (['申', '子', '辰', '卯'], None),
        ):
            with self.subTest(bad_a=bad_a, bad_b=bad_b):
                with self.assertRaises(ValueError):
                    cross_chart_triple_harmonies(bad_a, bad_b)

    def test_no_effect_and_research_only(self):
        out = cross_chart_triple_harmonies(
            ['申', '子', '寅', '卯'], ['辰', '午', '未', '酉'])
        self.assertIsNone(out['effect'])
        self.assertEqual(out['effect_status'], 'not_adjudicated')
        self.assertIs(out['research_only'], True)
        self.assertIs(out['public_enabled'], False)
        self.assertIs(out['ai_enabled'], False)
        self.assertEqual(CROSS_CHART_TRIPLE_HARMONY_ID,
                         'bazi-cross-chart-triple-harmony-v1')
        text = json.dumps(out, ensure_ascii=False)
        self.assertNotIn('score', text)
        for formed in out['formed']:
            self.assertNotIn('score', json.dumps(formed))
            self.assertNotIn('verdict', json.dumps(formed))


if __name__ == '__main__':
    unittest.main()
