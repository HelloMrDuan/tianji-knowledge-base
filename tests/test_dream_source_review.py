"""An acquired dream book must never become a reviewed claim implicitly."""
import copy
from pathlib import Path
import unittest
from unittest.mock import patch

from tianji_kb.engine import PROVIDERS
from tianji_kb.knowledge import read_json, validate_knowledge
from tianji_kb.product_coverage import build_product_coverage
from tianji_kb.scenario_engine import registry, _EXECUTORS

ROOT = Path(__file__).resolve().parents[1]


class DreamSourceReviewTests(unittest.TestCase):
    def test_quarantine_does_not_create_engine_evidence_or_ready_claims(self):
        report = build_product_coverage(ROOT)
        dream = report['dream']
        self.assertEqual(dream['status'], 'NOT_BUILT')
        self.assertEqual(dream['knowledge_stage'], 'PARTIAL')
        self.assertEqual(report['_audit']['reviewed_dream_retrieval']['reviewed_scene_count'], 24)
        self.assertTrue(report['_audit']['reviewed_dream_retrieval']['helper_available'])
        self.assertEqual(dream['ready_claims'], [])
        self.assertFalse(dream['public_enabled'])
        self.assertFalse(dream['ai_enabled'])
        self.assertNotIn('dream', PROVIDERS)
        self.assertNotIn('dream', _EXECUTORS)
        self.assertFalse(next(s for s in registry() if s['id'] == 'dream')['public_release'])
        # TJ-013.1 普查同步：登记 bazi.source.qiongtong（《穷通宝鉴》，C 级）后
        # 来源普查由 C:92 变 C:93（登记表共 99 条）。此处是治理登记后的钉值
        # 同步，非放宽断言；断言仍要求普查与登记表逐级精确相等。
        # TJ-013 普查同步：登记 bazi.source.shenfeng（《神峰通考》，C 级）后
        # 来源普查由 C:94 变 C:95（登记表共 101 条，TJ-017.1 登记
        # 《三命通会》daizhigev20 全文快照为新 C 级 Source），同上口径。
        # TJ-018.3 P1 普查同步：登记 bazi.source.sanmingtonghui-applied
        # （《三命通会》正式应用文本，C 级）后来源普查由 C:95 变 C:96
        # （登记表共 102 条），同上口径。
        # TJ-012.3 普查同步：登记 bazi.source.zipingzhenquan
        # （《子平真詮》1925 上海世界圖書館版，C 级）后来源普查由 C:96 变 C:97
        # （登记表共 103 条），同上口径。
        # 2026-12-26 梦林玄解新登记两分册C级同谱系来源：103→105、C97→99，D6不变；旧来源不变。
        # 2026-12-27 三命四条维持109/103；梦林第二批+1、八宅+2、六壬+2，独立C级来源合计109→114、C103→108，D6不变。
        self.assertEqual(report['_audit']['source_grades'], {'C': 108, 'D': 6})
        self.assertTrue((ROOT / 'data/canonical/dream/phase1_knowledge.json').exists())
        candidate = next(c for c in report['_audit']['staged_source_candidates']
                         if c['source_path'] == '易藏/术数/周公解梦.txt')
        self.assertEqual(candidate['evidence_level'], 'D')
        self.assertEqual(candidate['review_status'], 'pending')
        self.assertFalse(candidate['promotion_allowed'])
        self.assertFalse(candidate['body_saved_to_quarantine'])

    def test_related_symbols_and_absence_do_not_masquerade_as_coverage(self):
        audit = read_json(ROOT / 'data/quarantine/public_domain_snapshots/daizhigev20/zhougong_dream_candidates.json')
        by_id = {r['id']: r for r in audit['candidates']}
        self.assertEqual(len(by_id), 17)
        for key in ('deceased', 'pregnancy', 'marriage', 'work', 'exam'):
            self.assertEqual(by_id[key]['match_scope'], 'related_only')
        self.assertEqual(by_id['chased']['match_scope'], 'not_found')
        self.assertIsNone(by_id['chased']['exact_anchor'])
        self.assertIsNone(by_id['chased']['raw_unicode_offset'])
        for item in by_id.values():
            self.assertFalse(item['production_allowed'])
            if item['id'] in {'snake','water','fire','flying','falling','dragon','fish','house','family','money','death','deceased'}:
                self.assertTrue(item['interpretation'])
                self.assertEqual(item['confidence'], 'medium')
                self.assertEqual(item['review_status'], 'approved_cultural_excerpt')
                self.assertEqual(item['evidence_level'], 'C')
            else:
                self.assertIsNone(item['interpretation'])
                self.assertEqual(item['confidence'], 'unconfirmed')
        self.assertEqual(audit['summary']['confirmed_interpretations'], 18)

    def test_existing_validator_rejects_candidate_metadata_as_classical_evidence(self):
        # Pretend to promote the D metadata and cite a metadata string as a
        # classical Section. The existing validator must still stop this.
        source_file = ROOT / 'config/knowledge_sources.json'
        sources = read_json(source_file)
        sid = 'bazi.source.dream-candidate-forgery'
        path = 'data/quarantine/phase1_candidates/daizhigev20/4a6d6f2088825f132521d848c2ea86cf9c9a7620/0c7b0823265c4ff00465f833e0be28f1bf0f2175.json'
        import hashlib
        source = copy.deepcopy(sources['sources'][0])
        source.update(source_id=sid, content_path=path, content_format='json',
                      sha256=hashlib.sha256((ROOT / path).read_bytes()).hexdigest(),
                      evidence_level='D')
        sources['sources'].append(source)
        bundle = copy.deepcopy(read_json(ROOT / 'data/canonical/bazi/phase1_knowledge.json'))
        classic = bundle['classics'][0]
        classic['source_ids'] = classic.get('source_ids', []) + [sid]
        section = next(s for s in bundle['sections'] if s['classic_id'] == classic['id'])
        section.update(source_id=sid, text='易藏/术数/周公解梦.txt')
        original = read_json
        with patch('tianji_kb.knowledge.read_json', side_effect=lambda p: sources if p == source_file else original(p)):
            with self.assertRaisesRegex(ValueError, 'Unreviewed source in canonical section'):
                validate_knowledge(ROOT, [bundle])
