"""TJ-031.57 dream batch 2a: ten-theme RAW exhaustive audit, six narrow
scenes admitted verbatim (12 -> 18). Golden runs real retrieve() plus the
public /api/v1/dream/culture flow. Requires assembled sealed runtime.
Marriage/pregnancy/exam stay closed (batch04, not rechecked); generic
blood/flood/seeing-dragon/single-fish closed full-text in batch05 doc.
"""
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

from tianji_kb.api import create_app
from tianji_kb.knowledge import validate_knowledge
from tianji_kb.operations.dream_knowledge import retrieve

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = "/api/v1/dream/culture"
NEW = {
    'dream.term.tooth_fall': '齿自落者父母凶',
    'dream.term.tiger_house': '虎入宅中官职重',
    'dream.term.coffin_house': '将棺入宅禄位至',
    'dream.term.rain_road': '行路逢雨有酒食',
    'dream.term.fire_door': '天火烧门主凶事',
    'dream.term.snake_water': '蛇行水内主迁荣',
}


def _ids(out):
    return [c['term_id'] for c in out['interpretation_candidates']]


class Batch2aAdmissionTests(unittest.TestCase):
    def test_reviewed_set_grows_twelve_to_eighteen(self):
        model = validate_knowledge(ROOT)
        bundle = next(b for b in model['bundles'] if b['domain'] == 'dream')
        self.assertEqual(len(bundle['terms']), 43)
        self.assertEqual(len(bundle['rules']), 43)
        concept = next(c for c in bundle['concepts']
                       if c['id'] == 'dream.concept.traditional_variant_v1')
        ids = concept['attributes']['reviewed_term_ids']
        self.assertEqual(len(ids), 43)
        self.assertEqual(ids[12:18], list(NEW))

    def test_positives_hit_exact_quote_c_evidence_no_prediction(self):
        cases = [
            ('我梦见自己掉牙齿', 'dream.term.tooth_fall'),
            ('我梦见牙齿自己掉了', 'dream.term.tooth_fall'),
            ('我梦见一只老虎跑进我家', 'dream.term.tiger_house'),
            ('我梦见虎入宅中', 'dream.term.tiger_house'),
            ('我梦见棺材被抬进我家', 'dream.term.coffin_house'),
            ('我梦见将棺入宅', 'dream.term.coffin_house'),
            ('我梦见在路上遇到雨', 'dream.term.rain_road'),
            ('我梦见行路逢雨', 'dream.term.rain_road'),
            ('我梦见天火烧了我家门', 'dream.term.fire_door'),
            ('我梦见天火烧门', 'dream.term.fire_door'),
            ('我梦见一条蛇在水里游', 'dream.term.snake_water'),
            ('我梦见蛇行水内', 'dream.term.snake_water'),
        ]
        for text, term in cases:
            with self.subTest(text=text):
                out = retrieve(text)
                self.assertEqual(_ids(out), [term])
                cand = out['interpretation_candidates'][0]
                self.assertEqual(cand['original_text_short_quote'], NEW[term])
                self.assertEqual(cand['evidence_level'], 'C')
                self.assertFalse(cand['personal_prediction'])
                refs = [out['evidence'][e] for e in cand['evidence_ids']]
                self.assertTrue(any(r['original_text'] == NEW[term] for r in refs))

    def test_bare_entities_and_closed_generics_do_not_match(self):
        for text in ('我梦见老虎', '我梦见棺材', '梦见下雨', '梦见着火了',
                     '我梦见大水淹了房子', '梦见龙', '我梦见一条鱼',
                     '梦见流血', '梦见蛇', '梦见钱', '梦见死人',
                     '我梦见结婚了', '我梦见怀孕了', '梦见考试'):
            with self.subTest(text=text):
                self.assertEqual(_ids(retrieve(text)), [])

    def test_negation_third_person_reported_abstain(self):
        for text in ('我没有梦见自己掉牙齿', '朋友梦见蛇在水里游',
                     '听说有人梦见老虎跑进他家', '我没有梦见蛇'):
            with self.subTest(text=text):
                out = retrieve(text)
                self.assertEqual(out['interpretation_candidates'], [])

    def test_nineteen_acceptance_texts_before_after(self):
        # Batch1 result 1/19 (flying); batch2a adds snake-water + tooth = 3/19.
        texts = ['我梦见一条蛇在水里游', '我梦见紫色气球飘过图书馆屋顶',
                 '我没有梦见蛇', '我梦见自己掉牙齿', '我梦见自己在天上飞',
                 '我梦见大水淹了房子', '我梦见一条鱼', '我梦见结婚了',
                 '梦见死人', '我梦见怀孕了', '梦见蛇', '梦见龙', '梦见钱',
                 '梦见着火了', '梦见下雨', '梦见棺材', '梦见流血',
                 '梦见老虎', '梦见考试']
        hits = [t for t in texts if _ids(retrieve(t))]
        self.assertEqual(hits, ['我梦见一条蛇在水里游', '我梦见自己掉牙齿',
                                '我梦见自己在天上飞'])


class Batch2aPublicApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(create_app(admin_read_token="test-token"))

    def test_public_api_new_scene_and_closed_generic(self):
        r = self.client.post(PUBLIC, json={"dream_text": "我梦见一条蛇在水里游"})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertTrue(r.json()['matches'])
        r = self.client.post(PUBLIC, json={"dream_text": "梦见流血"})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json()['matches'], [])


if __name__ == '__main__':
    unittest.main()
