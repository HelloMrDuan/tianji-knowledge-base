"""Real deterministic public projection checks."""
import unittest
import os
import json
from unittest.mock import patch
from fastapi.testclient import TestClient
from tianji_kb.api import create_app


def _phase2_occurrences(value, key=None):
    """(key, value) pairs carrying 'bazi.phase2.' anywhere below value.

    The key is the dict key (or enclosing list field) the string sits
    under, so the caller can allow only the reviewed registry fields.
    """
    if isinstance(value, str):
        if 'bazi.phase2.' in value:
            yield key, value
    elif isinstance(value, dict):
        for child_key, item in value.items():
            yield from _phase2_occurrences(item, child_key)
    elif isinstance(value, list):
        for item in value:
            yield from _phase2_occurrences(item, key)


class ZiweiCalendarProjectionTests(unittest.TestCase):
    # Public-only focus: execute the actual time adapter, then exercise
    # response_for and public projection with an explicitly empty synthetic
    # chart. Never fake a sealed Ziwei chart or access private lookup tables.
    def test_ziwei_actual_year_survives_projection_alongside_reference(self):
        from tianji_kb.engine import prepare_inputs
        from tianji_kb.api import response_for, ExecuteResponse
        from tianji_kb.public_projection import project_execution
        for value, actual, reference in (
            ("2024-02-05T12:00:00+08:00", "癸卯", "甲辰"),
            ("2023-01-23T12:00:00+08:00", "癸卯", "壬寅"),
            ("2024-02-03T12:00:00+08:00", "癸卯", "癸卯"),
            ("2024-02-10T12:00:00+08:00", "甲辰", "甲辰"),
        ):
            with self.subTest(value=value):
                prepared, calendar = prepare_inputs("ziwei", {
                    "value": value, "year_boundary": "lunar-new-year"})
                raw = dict(domain="ziwei", variant="quanshu-lunar-iztro-mutagen-v1",
                           mode="production", deterministic=True, result={},
                           rule_matches=[], trace=[], evidence={}, scope="公开呈现实验",
                           unresolved=[], input_calendar=calendar)
                public = ExecuteResponse.model_validate(
                    project_execution(response_for(raw).model_dump())).model_dump()
                self.assertEqual(public["calendar"]["ziwei_year_ganzhi"], actual)
                self.assertEqual(public["calendar"]["ziwei_year_ganzhi"], prepared["year_ganzhi"])
                self.assertEqual(public["calendar"]["year_ganzhi"], reference)
                self.assertEqual(public["calendar"]["ziwei_year_boundary"], "lunar-new-year")
                self.assertEqual(public["chart"], {})
                self.assertEqual(public["calendar"], calendar)
                # Legacy response without this additive fact must not
                # synthesize one at the projection boundary.
                raw["input_calendar"] = {k: v for k, v in calendar.items()
                                         if k != "ziwei_year_ganzhi"}
                legacy = project_execution(response_for(raw).model_dump())
                self.assertNotIn("ziwei_year_ganzhi", legacy["calendar"])
                self.assertEqual(legacy["calendar"]["year_ganzhi"], reference)


class ProjectionSmoke(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client=cls.enterClassContext(TestClient(create_app()))

    def test_bazi_public_result_matches_detailed_facts(self):
        body={'domain':'bazi','input':{'value':'2000-01-07T12:00:00+08:00'},'explain':False}
        full=self.client.post('/api/v1/execute',json=body)
        safe=self.client.post('/api/v1/public/execute',json=body)
        self.assertEqual(safe.status_code,200,safe.text)
        self.assertEqual(full.json()['chart'],safe.json()['chart'])
        self.assertEqual(safe.json()['chart']['day_master']['stem'],'甲')
        self.assertEqual(safe.headers['cache-control'],'no-store')
        for row in safe.json()['evidence'].values():
            self.assertEqual(set(row),{'classic_title','original_text','evidence_level',
                                       'classic_title_excerpt','original_text_excerpt'})
            self.assertLessEqual(len(row['original_text']),120)
        self.assertTrue(all(set(row)=={'step'} for row in safe.json()['trace']))
        self.assertEqual(self.client.post('/api/v1/public/execute',
                         json={**body,'mode':'research'}).status_code,422)

    def test_annual_scenario_keeps_calculation_but_projects_evidence(self):
        body={'scenario_id':'yearly','input':{
            'birth_value':'2000-01-07T12:00:00+08:00','target_year':2027}}
        original=self.client.post('/api/v1/scenarios/execute',json=body)
        safe=self.client.post('/api/v1/scenarios/public',json=body)
        self.assertEqual(safe.status_code,200,safe.text)
        # Result facts are unchanged; internal Rule/Evidence IDs are deliberately
        # replaced by response-local opaque IDs in the public projection.
        detailed, public = original.json(), safe.json()
        self.assertEqual(detailed['result']['natal'], public['result']['natal'])
        self.assertEqual(detailed['result']['target_year'], public['result']['target_year'])
        self.assertEqual(detailed['result']['release_scope'],
                         public['result']['release_scope'])
        before = detailed['result']['annual_branch_interactions']
        after = public['result']['annual_branch_interactions']
        for fact in ('flow_branch', 'natal_branches_checked', 'evaluated_pairs',
                     'counts', 'interpretation_allowed', 'limitations'):
            if fact in before:
                self.assertEqual(before[fact], after[fact])
        self.assertEqual(len(before['hits']), len(after['hits']))
        for source, displayed in zip(before['hits'], after['hits']):
            for key in ('flow_branch', 'natal_branch', 'natal_pillar',
                        'relation_type', 'branches', 'traditional_result_element'):
                if key in source:
                    self.assertEqual(source[key], displayed[key])
            self.assertTrue(displayed['rule_id'].startswith('R'))
            self.assertTrue(all(eid.startswith('E') for eid in displayed['evidence_ids']))
        serialized = json.dumps(public, ensure_ascii=False)
        for private_ref in detailed['evidence']:
            self.assertNotIn(private_ref, serialized)
        for rule in detailed['rule_matches']:
            self.assertNotIn(rule['rule_id'], serialized)
        self.assertNotIn('bazi.phase2.', serialized)
        self.assertEqual(public['result']['target_year']['ganzhi'], '丁未')
        self.assertEqual(safe.headers['cache-control'],'no-store')
        for row in safe.json()['evidence'].values():
            self.assertEqual(set(row),{'classic_title','original_text','evidence_level',
                                       'classic_title_excerpt','original_text_excerpt'})
        self.assertEqual(self.client.post('/api/v1/scenarios/public',
            json={'scenario_id':'dream','input':{}}).status_code,422)


    def test_public_bazi_internal_rule_and_evidence_ids_not_exposed(self):
        body={'domain':'bazi','input':{'value':'2000-01-07T12:00:00+08:00'},'explain':False}
        detailed=self.client.post('/api/v1/execute',json=body)
        public=self.client.post('/api/v1/public/execute',json=body)
        self.assertEqual(public.status_code,200,public.text)
        original=detailed.json()
        projected=public.json()
        serialized=json.dumps(projected,ensure_ascii=False)
        for identifier in original['evidence']:
            self.assertNotIn(identifier,serialized)
        for match in original['rule_matches']:
            self.assertNotIn(match['rule_id'],serialized)
        self.assertTrue(all(key.startswith('E') for key in projected['evidence']))
        self.assertTrue(all(row['rule_id'].startswith('R')
                            for row in projected['rule_matches'] if row.get('rule_id')))
        self.assertTrue(all(step['step'].startswith('计算步骤 ')
                            for step in projected['trace']))

    def test_public_compatibility_matrix_uses_opaque_identifiers(self):
        body={'scenario_id':'compatibility','input':{
            'person_a_birth_value':'2000-01-07T12:00:00+08:00',
            'person_b_birth_value':'2000-02-01T12:00:00+08:00'}}
        detailed=self.client.post('/api/v1/scenarios/execute',json=body)
        projected=self.client.post('/api/v1/scenarios/public',json=body)
        self.assertEqual(projected.status_code,200,projected.text)
        full, safe=detailed.json(),projected.json()
        self.assertEqual(full['result']['person_a']['day_master'],
                         safe['result']['person_a']['day_master'])
        matrix=safe['result']['relation_evidence_matrix']
        self.assertTrue(matrix)
        for item in matrix:
            self.assertTrue(all(ref.startswith('R') for ref in item['derived_from_rule_ids']))
            self.assertTrue(all(ref.startswith('E') for ref in item['evidence_ids']))
        serialized=json.dumps(safe,ensure_ascii=False)
        for identifier in full['evidence']:
            self.assertNotIn(identifier,serialized)
        # The matrix and the presentation's relations section carry
        # only public R aliases: the compat presentation translates
        # each cross-matrix hit's rule id through the evidence
        # matrix's first-encounter mapping (the same mapping the
        # projection assigns). The only 'bazi.phase2.' occurrences
        # left in the envelope are the reviewed registry ids inside
        # the embedded xiyong presentations (phase2_step_id /
        # consumed_rule_ids), which public_boundary.py explicitly
        # keeps by design -- a raw rule id in any other field is
        # still a leak.
        for key in ("relation_evidence_matrix", "cross_relation_matrix"):
            self.assertNotIn(
                'bazi.phase2.',
                json.dumps(safe['result'][key], ensure_ascii=False))
        relations = safe['result']['compatibility_presentation'][
            'sections'][1]
        self.assertNotIn(
            'bazi.phase2.', json.dumps(relations, ensure_ascii=False))
        for found_key, found_value in _phase2_occurrences(safe):
            self.assertIn(found_key,
                          ('phase2_step_id', 'consumed_rule_ids'),
                          found_value)

    def test_projection_strips_injected_private_paths_in_nested_results(self):
        from tianji_kb.public_projection import project_execution
        internal={
            'domain':'test','chart':{
                'ganzhi':'丁未','canonical_path':'data/canonical/secret.json',
                'sections':[{'derived_from_rule_ids':['private.rule'],
                             'evidence_ids':['private-ref'],
                             'source_refs':[{'path':'internal'}],
                             'sha256':'abc',
                'trace':[{'inputs':{'private_token':'nested'}}],
                'evidence':{'private-ref':{'source_id':'private-id'}}}]},
            'evidence':{'private-ref':{
                'classic_title':'校勘文本',
                'original_text':'已经审核的短引',
                'canonical_path':'data/canonical/secret.json',
                'evidence_level':'C'}},
            'rule_matches':[{'rule_id':'private.rule','matched':True,
                             'evidence_ids':['private-ref']}],
            'trace':[{'rule_id':'private.rule','inputs':{'private_token':'do not publish'}}],
        }
        public=project_execution(internal)
        serialized=json.dumps(public,ensure_ascii=False)
        for forbidden in ('data/canonical','private.rule','private-ref','private-id',
                          'private_token','source_refs','sha256'):
            self.assertNotIn(forbidden,serialized)
        self.assertEqual(public['chart']['ganzhi'],'丁未')
        self.assertEqual(public['chart']['sections'][0]['derived_from_rule_ids'],['R01'])
        self.assertEqual(public['chart']['sections'][0]['evidence_ids'],['E01'])
        self.assertEqual(public['rule_matches'][0]['evidence_ids'],['E01'])
        self.assertEqual(internal['evidence']['private-ref']['canonical_path'],
                         'data/canonical/secret.json')

    def test_sealed_detailed_execution_needs_internal_configuration(self):
        body={'domain':'bazi','input':{'value':'2000-01-07T12:00:00+08:00'}}
        with patch.dict(os.environ,{'TIANJI_RUNTIME_MODE':'sealed'},clear=True):
            client=TestClient(create_app())
            self.assertEqual(client.post('/api/v1/execute',json=body).status_code,503)
            self.assertEqual(client.post('/api/v1/scenarios/execute',
                json={'scenario_id':'yearly','input':{}}).status_code,503)
        with patch.dict(os.environ,{'TIANJI_RUNTIME_MODE':'sealed',
                                      'TIANJI_INTERNAL_EXECUTE_TOKEN':'restricted'},clear=True):
            client=TestClient(create_app())
            self.assertEqual(client.post('/api/v1/execute',json=body).status_code,401)
            self.assertEqual(client.post('/api/v1/scenarios/execute',
                json={'scenario_id':'yearly','input':{}}).status_code,401)


class ReviewedRuleProjectionTests(unittest.TestCase):
    """Public projection-only fixtures; no sealed engine or source quotes.

    The spouse-palace 覆核 cases are in test_romance_spouse_year_structure
    (2026 clash, 2028 no approved pair). The identity / candidate cases
    are in test_romance_spouse_star_pairing (CASE_H, C, F, G).
    These fixtures carry only the relevant envelope blocks and synthetic
    evidence records. They are not a second computation of the charts.
    """

    _PAIR_RULES = (
        'bazi.phase2.branch_six_harmonies',
        'bazi.phase2.branch_six_harms',
        'bazi.phase2.branch_six_clashes',
    )
    _PALACE_RULE = 'bazi.phase2.spouse_palace_day_branch'
    _LENS_RULE = 'bazi.phase2.spouse_star_lens'

    def _fixture(self, day_hit=True, role=None, pairing_state='paired'):
        import copy
        harmony, harm, clash = self._PAIR_RULES
        declarations = [harmony, harm, clash, self._PALACE_RULE, self._LENS_RULE]
        # Opaque synthetic evidence keys; no sealed material.
        by_rule = {rule: 'fixture-citation-%d' % (i + 1)
                   for i, rule in enumerate(declarations)}
        evidence = {eid: {
            'classic_title': 'Synthetic test fixture',
            'original_text': 'Fixture only; not a source quotation',
            'evidence_level': 'C',
        } for eid in by_rule.values()}
        hit = {
            'relation_type': 'clash', 'rule_id': clash,
            'flow_branch': '午', 'natal_pillar': 'day',
            'natal_branch': '子', 'branches': ['午', '子'],
            'evidence_ids': [by_rule[clash]],
        }
        palace = {
            'natal_day_branch': '子',
            'target_year_branch': '午' if day_hit else '申',
            'pairs_checked': 1, 'relations': [hit] if day_hit else [],
            'evidence_ids': [by_rule[self._PALACE_RULE]] +
                            ([by_rule[clash]] if day_hit else []),
            'reviewed_rule_ids': [self._PALACE_RULE, *self._PAIR_RULES],
            'interpretation_allowed': False,
        }
        annual = {
            'flow_branch': palace['target_year_branch'],
            'pairs_checked': 4, 'relations': copy.deepcopy(palace['relations']),
            'evidence_ids': [by_rule[r] for r in self._PAIR_RULES],
            'reviewed_rule_ids': list(self._PAIR_RULES),
            'interpretation_allowed': False,
        }
        result = {
            'spouse_palace_year_relations': palace,
            'annual_branch_relations': annual,
            'release_scope': 'xianchi_structure_only',
        }
        if role is not None:
            # The selected pairing facts below are the approved CASE_H
            # (male identity + hidden harmony) and CASE_C (female harm).
            # No chart-completeness or calendar assertion is made here.
            pairings = []
            if pairing_state == 'paired':
                selected_rule = harmony if role == 'male' else harm
                if role == 'male':
                    pairings.append({
                        'position_kind': 'visible', 'pillar': 'hour',
                        'relation': 'same_branch', 'rule_id': None,
                        'evidence_ids': [by_rule[self._LENS_RULE]],
                    })
                pairings.append({
                    'position_kind': 'hidden',
                    'pillar': 'year' if role == 'male' else 'month',
                    'relation': 'six_harmony' if role == 'male' else 'harm',
                    'rule_id': selected_rule,
                    'evidence_ids': [by_rule[selected_rule]],
                })
            rules = [self._LENS_RULE] + [
                row['rule_id'] for row in pairings if row['rule_id'] is not None]
            result['spouse_star_year_pairing'] = {
                'traditional_role': role, 'pairing_state': pairing_state,
                'pairs_checked': 0 if pairing_state == 'no_candidates' else 2,
                'pairings': pairings, 'reviewed_rule_ids': rules,
                'evidence_ids': [by_rule[rule] for rule in rules],
                'interpretation_allowed': False,
            }
        env = {
            'scenario_id': 'romance', 'status': 'production_limited',
            'public_release': False, 'deterministic': True,
            'result': result, 'trace': [], 'evidence': evidence,
            'rule_matches': [
                {'rule_id': 'bazi.scenario.' + key, 'matched': True,
                 'kind': 'scenario_composition', 'evidence_ids': value['evidence_ids']}
                for key, value in result.items() if isinstance(value, dict)
            ],
        }
        return env, by_rule

    def _assert_binding(self, raw, safe, by_rule, expected):
        from tianji_kb.public_boundary import scan_public_envelope
        # Independently specified first-registration map; not derived
        # by invoking the projection's private alias helper.
        ealias = {eid: 'E%02d' % (i + 1) for i, eid in enumerate(by_rule.values())}
        self.assertEqual(set(safe['evidence']), set(ealias.values()))
        self.assertEqual(scan_public_envelope(safe), [])
        for section, before in raw['result'].items():
            if not isinstance(before, dict):
                continue
            after = safe['result'][section]
            self.assertEqual(after['reviewed_rule_ids'],
                             [expected[key] for key in before['reviewed_rule_ids']])
            self.assertEqual(after['evidence_ids'],
                             [ealias[eid] for eid in before['evidence_ids']])
            key = 'pairings' if section == 'spouse_star_year_pairing' else 'relations'
            self.assertEqual(len(before[key]), len(after[key]))
            for source, shown in zip(before[key], after[key]):
                self.assertEqual(shown['rule_id'],
                                 expected[source['rule_id']] if source['rule_id'] else None)
                if shown['rule_id'] is not None:
                    self.assertIn(shown['rule_id'], after['reviewed_rule_ids'])
                self.assertEqual(shown['evidence_ids'],
                                 [ealias[eid] for eid in source['evidence_ids']])
                self.assertTrue(set(shown['evidence_ids']) <= set(safe['evidence']))
                self.assertEqual({k:v for k,v in source.items()
                                  if k not in ('rule_id','evidence_ids')},
                                 {k:v for k,v in shown.items()
                                  if k not in ('rule_id','evidence_ids')})
            self.assertEqual({k:v for k,v in before.items()
                              if k not in (key,'reviewed_rule_ids','evidence_ids')},
                             {k:v for k,v in after.items()
                              if k not in (key,'reviewed_rule_ids','evidence_ids')})
            self.assertIs(after['interpretation_allowed'], False)
        self.assertNotIn('bazi.phase2.', json.dumps(safe, ensure_ascii=False))
        self.assertEqual(
            [row['evidence_ids'] for row in safe['rule_matches']],
            [[ealias[eid] for eid in row['evidence_ids']]
             for row in raw['rule_matches']])

    def test_romance_reviewed_rule_lists_bind_hit_and_no_hit(self):
        from tianji_kb.public_projection import project_execution
        harmony, harm, clash = self._PAIR_RULES
        for hit, order in (
            (True, (clash, self._PALACE_RULE, harmony, harm)),
            (False, (self._PALACE_RULE, harmony, harm, clash)),
        ):
            with self.subTest(day_hit=hit):
                raw, citations = self._fixture(day_hit=hit)
                safe = project_execution(raw)
                expected = {k:'R%02d' % (i+1) for i,k in enumerate(order)}
                self._assert_binding(raw, safe, citations, expected)
                self.assertNotIn('spouse_star_year_pairing', safe['result'])

    def test_explicit_role_pairing_reviewed_rules_keep_identity_and_empty_cases(self):
        import copy
        from tianji_kb.public_projection import project_execution
        harmony, harm, clash = self._PAIR_RULES
        order = (clash, self._PALACE_RULE, harmony, harm, self._LENS_RULE)
        expected = {k:'R%02d' % (i+1) for i,k in enumerate(order)}
        for role, state in (('male','paired'), ('female','paired'),
                            ('female','no_candidates'), ('female','no_pair_hits')):
            with self.subTest(role=role, state=state):
                raw, citations = self._fixture(role=role, pairing_state=state)
                snapshot = copy.deepcopy(raw)
                safe = project_execution(raw)
                self._assert_binding(raw, safe, citations, expected)
                self.assertEqual(raw, snapshot)
                self.assertEqual(safe, project_execution(raw))

    def test_life_roleless_romance_uses_same_registry_as_preceding_yearly(self):
        import copy
        from tianji_kb.public_projection import project_execution
        harmony, harm, clash = self._PAIR_RULES
        for hit in (True, False):
            with self.subTest(day_hit=hit):
                raw, citations = self._fixture(day_hit=hit)
                life = copy.deepcopy(raw)
                life['scenario_id'] = 'life'
                life['result'] = {
                    'yearly': {'annual_branch_interactions': {
                        'rule_ids': list(self._PAIR_RULES),
                        'hits': copy.deepcopy(raw['result']['annual_branch_relations']['relations']),
                    }},
                    # life calls _romance without a traditional role, even
                    # when its own (career/dayun) role is supplied.
                    'romance': raw['result'],
                    'release_scope': 'deterministic_aggregate_only',
                }
                safe = project_execution(life)
                self.assertEqual(safe['result']['yearly']['annual_branch_interactions']['rule_ids'],
                                 ['R01','R02','R03'])
                expected = {harmony:'R01', harm:'R02', clash:'R03',
                            self._PALACE_RULE:'R04'}
                nested = dict(safe, result=safe['result']['romance'])
                self._assert_binding(raw, nested, citations, expected)
                self.assertNotIn('spouse_star_year_pairing', nested['result'])
                self.assertNotIn('bazi.phase2.', json.dumps(safe, ensure_ascii=False))

    def test_malformed_reviewed_rule_field_is_withheld_without_fact_loss(self):
        import copy
        from tianji_kb.public_projection import project_execution
        raw, _ = self._fixture()
        for malformed in (self._PAIR_RULES[0], None,
                          {'raw': self._PAIR_RULES[0]},
                          [self._PAIR_RULES[0], {}],
                          [self._PAIR_RULES[0], None],
                          [self._PAIR_RULES[0], ''], ['  \t'], [1]):
            with self.subTest(value=malformed):
                source = copy.deepcopy(raw)
                del source['result']['spouse_palace_year_relations']['reviewed_rule_ids']
                expected = project_execution(source)
                source['result']['spouse_palace_year_relations']['reviewed_rule_ids'] = malformed
                self.assertEqual(project_execution(source), expected)
        source = copy.deepcopy(raw)
        source['result']['spouse_palace_year_relations']['reviewed_rule_ids'] = []
        self.assertEqual(project_execution(source)['result']
                         ['spouse_palace_year_relations']['reviewed_rule_ids'], [])

    def test_reviewed_rule_list_diagnostics_are_strict_and_scoped(self):
        from tianji_kb.public_boundary import scan_public_envelope
        for rejected in ([self._PAIR_RULES[0]], ['E01'], ['R01\n'], ['  '],
                         [None], [1], 'R01', {'id':'R01'}, None,
                         ['fixture-sensitive-id'], 'fixture-sensitive-id'):
            with self.subTest(value=rejected):
                env = {'result': {'reviewed_rule_ids': rejected},
                       'evidence': {'E01': {}}}
                violations = scan_public_envelope(env)
                self.assertTrue(violations)
                self.assertNotIn('fixture-sensitive-id', str(violations))
                self.assertNotIn(self._PAIR_RULES[0], str(violations))
        # Keep the already approved strength/xiyong registry names as-is.
        for accepted in ([], ['R01','R123']):
            with self.subTest(value=accepted):
                env = {'result': {'reviewed_rule_ids': accepted,
                                  'phase2_step_id': self._PAIR_RULES[0],
                                  'consumed_rule_ids': [self._PAIR_RULES[0]]},
                       'evidence': {'E01': {}}}
                self.assertEqual(scan_public_envelope(env), [])

