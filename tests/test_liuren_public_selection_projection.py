"""Public-only synthetic structural fixture; no sealed sources or new divination."""
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
from tianji_kb.api import create_app


class LiurenSelectionPublicProjectionTests(unittest.TestCase):
    def test_returned_selection_unmodified_and_selection_evidence_linked_by_public_aliases(self):
        # Deliberately synthetic data, not historical evidence or an engine result.
        selection = {
            'control_candidates': ['亥', '酉'],
            'lower_controls_upper': True,
            'distinct_uppers': 4,
            'selection_method': '涉害',
            'depths': {'亥': 3, '酉': 0},
            'earth_positions': {'亥': '丑', '酉': '亥'},
        }
        raw = {
            'domain': 'liuren', 'variant': 'daquan-nine-methods-lodged-stems-v1',
            'mode': 'production', 'scope': '合成结构', 'unresolved': [],
            'result': {'method': '涉害', 'selection': selection},
            'trace': [],
            'rule_matches': [
                {'rule_id': 'synthetic.other', 'kind': 'executed_calculation',
                 'matched': True, 'evidence_ids': ['synthetic.general']},
                {'rule_id': 'synthetic.selection', 'kind': 'executed_calculation',
                 'matched': True, 'evidence_ids': ['synthetic.method', 'synthetic.broken']},
                {'rule_id': 'synthetic.selection', 'kind': 'algorithm_selection',
                 'matched': True, 'evidence_ids': ['synthetic.method', 'synthetic.broken']},
            ],
            'evidence': {
                'synthetic.general': {'classic_title': '合成其他步骤', 'original_text': '不属本法',
                                      'evidence_level': 'C'},
                'synthetic.method': {'classic_title': '合成取传依据', 'original_text': '长' * 130,
                                    'evidence_level': 'C', 'source_path': 'private-fixture-test-only'},
            },
        }
        with TestClient(create_app()) as client, patch('tianji_kb.api.execute', return_value=raw):
            response = client.post('/api/v1/public/execute', json={
                'domain': 'liuren', 'variant': raw['variant'], 'mode': 'production',
                'input': {'value': '2025-02-27T01:30:00+08:00'}, 'explain': False,
            })
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body['chart']['selection'], selection)
        other, execution, matched = body['rule_matches']
        self.assertEqual(matched['kind'], 'algorithm_selection')
        self.assertEqual(matched['rule_id'], execution['rule_id'])
        self.assertNotEqual(other['rule_id'], matched['rule_id'])
        self.assertEqual(execution['evidence_ids'], matched['evidence_ids'])
        self.assertEqual(len(matched['evidence_ids']), 1)  # unbound ID stripped
        ref = body['evidence'][matched['evidence_ids'][0]]
        self.assertEqual(ref['original_text'], '长' * 120)
        self.assertTrue(ref['original_text_excerpt'])
        self.assertFalse(ref['classic_title_excerpt'])
        self.assertEqual(ref['evidence_level'], 'C')
        self.assertNotIn('source_path', ref)
        self.assertNotIn('synthetic.', response.text)
        self.assertNotIn('private-fixture-test-only', response.text)
        self.assertEqual(body['explanation_status'], 'disabled')
