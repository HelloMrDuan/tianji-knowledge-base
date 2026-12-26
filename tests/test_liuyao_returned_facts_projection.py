"""Public-only fixture: already-returned palace/line facts, never infer a chart."""
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
from tianji_kb.api import create_app


class LiuyaoReturnedFactsProjectionTests(unittest.TestCase):
    def test_public_projection_retains_both_independent_palace_objects_and_flags(self):
        original = dict(palace='坤', element='土', sequence='三世', shi=3, ying=6)
        changed = dict(palace='震', element='木', sequence='四世', shi=4, ying=1)
        lines = [dict(position=1, moving=True, empty=True, month_break=True,
                      changed_relative_to_original_palace='兄弟'),
                 dict(position=2, moving=False, empty=False, month_break=False),
                 dict(position=3, moving=False, empty=False)]
        raw = dict(domain='liuyao', variant='jingfang-eight-palaces-v1',
                   mode='production', result=dict(palace=original, changed_palace=changed,
                                                  lines=lines, changing_lines=[1]),
                   trace=[], rule_matches=[], evidence={}, scope='合成结构', unresolved=[])
        with TestClient(create_app()) as client, patch('tianji_kb.api.execute', return_value=raw):
            reply = client.post('/api/v1/public/execute', json={
                'domain': 'liuyao', 'variant': raw['variant'], 'mode': 'production',
                'input': {'value': '2000-01-07T12:00:00+08:00','yao_values':[9,7,7,8,8,8]},
                'explain': False,
            })
        self.assertEqual(reply.status_code, 200)
        body = reply.json()
        self.assertEqual(body['chart']['palace'], original)
        self.assertEqual(body['chart']['changed_palace'], changed)
        self.assertEqual(body['chart']['lines'], lines)
        self.assertNotIn('month_break', body['chart']['lines'][2])
        self.assertEqual(body['explanation_status'], 'disabled')
