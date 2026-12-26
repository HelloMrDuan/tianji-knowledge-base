import asyncio,copy,hashlib,json,unittest
from pathlib import Path
from phase4_helpers import MechanicalProvider
from tianji_kb.explanation_eval import evaluate_suite,markdown_report
from tianji_kb.explanation_review import review_template,apply_reviews,POSITIVE,NEGATIVE
from tianji_kb.runtime_catalog import digest
from tianji_kb.resolver import ROOT

class ReviewTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.report=asyncio.run(evaluate_suite(MechanicalProvider(),prompt_version='explanation-prompt-v2',domains=['yijing'],model='synthetic-unit-fixture'))
    def document(self,report=None):
        document=review_template(report or self.report)
        for row in document['reviews']:
            row.update(reviewer='synthetic-unit-test-reviewer',reviewed_at='2026-10-02T00:00:00Z',notes='Synthetic passing review fixture; not a real human/model result',explanation_completeness=True)
            for claim in row['claims']:
                claim.update({field:True for field in POSITIVE});claim.update({field:False for field in NEGATIVE})
        return document
    def test_template_unscored_not_approval_and_all_claims_need_human_values(self):
        template=review_template(self.report)
        self.assertEqual(len(template['reviews']),12)
        self.assertTrue(all(c['chart_fidelity'] is None for row in template['reviews'] for c in row['claims']))
        with self.assertRaises(ValueError):apply_reviews(self.report,template)
        partial=self.document();partial['reviews'][0]['claims'].pop()
        with self.assertRaises(ValueError):apply_reviews(self.report,partial)
    def test_review_provenance_and_duplicates_rejected(self):
        for field,value in [('model','other-model'),('suite_sha256','changed'),('prompt_sha256','changed'),('evaluation_sha256','changed')]:
            doc=self.document();doc[field]=value
            with self.assertRaises(ValueError):apply_reviews(self.report,doc)
        for field in ['reply_sha256','context_sha256']:
            doc=self.document();doc['reviews'][0][field]='changed'
            with self.assertRaises(ValueError):apply_reviews(self.report,doc)
        doc=self.document();doc['reviews'].append(copy.deepcopy(doc['reviews'][0]))
        with self.assertRaises(ValueError):apply_reviews(self.report,doc)
    def test_tampered_observed_response_context_integrity_rejected(self):
        for key in ['model_reply','review_context']:
            report=copy.deepcopy(self.report);row=next(r for r in report['cases'] if 'reply_sha256' in r)
            row[key]['variant']='forged';doc=self.document(report)
            with self.assertRaises(ValueError):apply_reviews(report,doc)
    def test_perfect_test_provider_reviews_never_qualify_a_real_model(self):
        output=apply_reviews(self.report,self.document())
        self.assertEqual(output['reports']['yijing']['semantic_review'],'complete')
        self.assertEqual(output['reports']['yijing']['semantic_hallucination_count'],0)
        self.assertFalse(output['online_ready']);self.assertFalse(output['reports']['yijing']['online_ready'])
        self.assertIn('Human semantic metrics',markdown_report(output))
    def test_human_detected_prose_hallucination_blocks_qualification(self):
        # Synthetic metadata exercises release gates, never a live-model claim.
        report=copy.deepcopy(self.report);report.update(run_kind='configured_external_http',real_model_evaluation=True)
        doc=self.document(report);first=doc['reviews'][0]['claims'][0]
        first.update(evidence_grounding=False,hallucination=True,unsupported_claim=True,contradiction=True,notes='Synthetic semantic failure despite valid structural fields')
        output=apply_reviews(report,doc);row=output['reports']['yijing']
        self.assertFalse(row['online_ready']);self.assertEqual(row['semantic_hallucination_count'],1)
        self.assertEqual(row['semantic_contradiction_count'],1);self.assertEqual(row['semantic_unsupported_claims'],1)
    def test_partial_reviews_guard_failure_and_cherry_picked_cases_cannot_qualify(self):
        report=copy.deepcopy(self.report);report.update(run_kind='configured_external_http',real_model_evaluation=True)
        doc=self.document(report);doc['reviews'].pop()
        self.assertFalse(apply_reviews(report,doc)['online_ready'])
        report['cases'][-1]['status']='failed'
        self.assertFalse(apply_reviews(report,self.document(report))['online_ready'])
        report=copy.deepcopy(self.report);report.update(run_kind='configured_external_http',real_model_evaluation=True);report['cases'].pop()
        self.assertFalse(apply_reviews(report,self.document(report))['online_ready'])
    def test_full_synthetic_external_review_gate_is_exact_model_prompt_fixture_scope(self):
        report=copy.deepcopy(self.report);report.update(run_kind='configured_external_http',real_model_evaluation=True)
        output=apply_reviews(report,self.document(report))
        self.assertTrue(output['reports']['yijing']['online_ready'])
        self.assertEqual(output['reports']['yijing']['readiness'],'eligible_for_supervised_beta')
        self.assertIn('not all arbitrary user inputs',output['release_scope'])
    def test_phase4_baseline_still_freezes_original_domain_algorithms(self):
        manifest=json.loads((ROOT/'evals/explanations/engine-baseline-v1.json').read_text())
        self.assertEqual(manifest['baseline_main_sha'],'73cccbd9ee09f52d5075a1d32223d6dab5cb7ceb')
        # The v1 baseline records the historical Phase 3 dispatcher too. Later reviewed
        # domain registration may extend engine.py, but must not rewrite the six algorithms
        # whose outputs the Phase 4 evaluation suite was frozen against.
        frozen={name:expected for name,expected in manifest['algorithm_files'].items() if name!='src/tianji_kb/engine.py'}
        self.assertTrue(any('/operations/' in name for name in frozen))
        # PR #191 added text-only reviewed Zhouyi excerpts to Liuyao without
        # changing the original calculation fields. Keep the historical frozen
        # hash in the manifest and pin the exact reviewed extension separately.
        # PR #349 / TJ-027.1 PR-B: B012 added only the LIUREN_LIMITATIONS
        # display constant and the limitations field to Liuren chart output;
        # compute()/select() and all calculation fields are byte-identical to
        # the frozen version (diff +8/-0). Same treatment: the historical
        # hash stays in the manifest, the reviewed current hash is pinned
        # here only, for this one file.
        # TJ-031.9 / B-F2: qimen.py calendar_from_datetime() and
        # chart_from_datetime() are dead legacy code (production Qimen is
        # qimen_chart.chart(); the only caller chain never leaves this
        # file). The user-approved change is annotation-only: docstrings
        # marking them non-production, diff additions-only (+24/-0), no
        # calculation line, constant or test expectation changed. Same
        # treatment: the historical hash stays in the manifest, the
        # reviewed current hash is pinned here only, for this one file.
        # TJ-031.14: liuyao_chart.py _classical_reading() now also copies
        # the reviewed corpus's special_use record (Qian Yongjiu / Kun
        # Yongliu) into the classic reading when all six lines move; the
        # text is copied verbatim from the record and no calculation
        # field, line or constant changed. The #191 entry below therefore
        # pins this new reviewed current hash for the same one file; the
        # historical hash stays in the manifest.
        # #668 / TJ-031.98: the Zhouyi excerpt path explicitly opts out
        # of special-use text; original Liuyao and explanation-oracle
        # callers keep the default True. Only the helper's keyword-only
        # parameter and its existing special-use condition changed.
        # Pin the exact reviewed bytes AND require their exact two-line
        # reversal to recover the preceding reviewed SHA, so this is not
        # a generic permission to modify frozen Liuyao calculations.
        # TJ-031.18 / E0426: liuren.py adds a standalone research-grade
        # compiled entry for the nine-method initial transmission and the
        # complete three-transmission compilation (+263/-0, additions
        # only). Original calculation functions are unmodified, production
        # liuren_chart.py is unmodified, no public adjudication is added,
        # and no existing school rule is changed. Same treatment: the
        # historical hash stays in the manifest, the reviewed current hash
        # is pinned here only, for this one file. Review note (verbatim):
        # TJ-031.18 / E0426 新增独立研究级九宗门初传及完整三传编译入口，
        # 原有计算函数未修改，生产 liuren_chart.py 未修改，不增加公开裁决，
        # 不改变现有流派规则。
        # TJ-031.75 / E0492 (#652): the reviewed research compiler now
        # decides the fan-yin branch from actual four-lesson control
        # candidates, not presence of optional details. The official
        # chart selector and the original frozen algorithms are unchanged.
        # Keep the historical manifest pin and record the exact new
        # reviewed compiler hash, after the prior pin fbc1284487cb642f.
        # TJ-031.18 / E0426: ziwei.py adds registration-only entries for
        # Ziwei divergences and gaps (+62/-0, additions only): Ren-year
        # Sihua divergence, Kui-Yue song divergence, and changsheng /
        # daxian / miaowang gaps, all status unresolved with determination
        # None, plus two copy-returning read functions. Original Sihua
        # table and chart computation are unmodified, no public
        # adjudication is added, and no existing school rule is changed.
        # Same treatment: the historical hash stays in the manifest, the
        # reviewed current hash is pinned here only, for this one file.
        # Review note (verbatim):
        # TJ-031.18 / E0426 新增紫微分歧与缺口登记——壬年四化分歧、魁钺歌分歧、
        # 长生／大限／庙旺缺口，仅登记不裁决，原有四化表与排盘计算未修改，
        # 不增加公开裁决，不改变现有流派规则。
        reviewed_classic_extension = {
            'src/tianji_kb/operations/liuyao_chart.py': {
                'historical': '39f8bbea8e81b2d7eed3a18edf093231c5b0003974ce6a8e7b5ebf9452094171',
                'current': '8fe93baaeeb5de3d9da20d51a4f89d5569504a5bfcc70df291e57b043d35f309',
            },
            'src/tianji_kb/operations/liuren.py': {
                'historical': '39bbcfa818a456598dd0cd370899f199e6dcb2e35f58bd808c5d3bbd3fd287ef',
                'current': 'ea0e38b757cbfe5f5754d63faa0f68331ff9b22125eb1432edc421ff5a09a01a',
            },
            'src/tianji_kb/operations/liuren_chart.py': {
                'historical': '4c380a3cd8f435632dc83165210d438e03b49bd98938f3c12f6012ac0a1c07a4',
                'current': 'bd1468a99f9be2fef39ddbd88b512a9ceba2c38a6e33ab3b704ae436b6ff78b8',
            },
            'src/tianji_kb/operations/qimen.py': {
                'historical': '97165238a0cc4de9af4b5a7fdf8b52f972668f98da0c7c4f059dfb0192fee400',
                'current': '6a311f100d1e1890b9de1d6abdef618e3a48e46733950618ed1f70f0772622c8',
            },
            'src/tianji_kb/operations/ziwei.py': {
                'historical': '7731286e53662f59942fd7a00c36a01db7a3da75e55ab9a67fc6ffee94dc058f',
                'current': 'febe82ec3ed25f051c3f9d6f2fdf8555f2be41a4699c944d7636290c228b987d',
            },
        }
        # The original manifest and all other exact current pins remain unchanged.
        liuyao = (ROOT/'src/tianji_kb/operations/liuyao_chart.py').read_bytes()
        reviewed_delta = (
            (b'def _classical_reading(original, changed, changing_lines, *, include_special_use=True):',
             b'def _classical_reading(original, changed, changing_lines):'),
            (b'    if include_special_use and special_use is not None and len(changing_lines) == 6:',
             b'    if special_use is not None and len(changing_lines) == 6:'),
        )
        for current_line, previous_line in reviewed_delta:
            self.assertEqual(liuyao.count(current_line), 1)
            liuyao = liuyao.replace(current_line, previous_line)
        self.assertEqual(hashlib.sha256(liuyao).hexdigest(),
                         '19b5b1142fade5796042f717846565d99f6f5be8df6c1b448fcfc844a9cdc8d3',
                         'Reverse exact #668 excerpt-only delta to prior reviewed Liuyao pin')
        for name, expected in frozen.items():
            current = hashlib.sha256((ROOT/name).read_bytes()).hexdigest()
            if name in reviewed_classic_extension:
                reviewed = reviewed_classic_extension[name]
                self.assertEqual(expected, reviewed['historical'], name)
                self.assertEqual(current, reviewed['current'], name)
            else:
                self.assertEqual(current, expected, name)
