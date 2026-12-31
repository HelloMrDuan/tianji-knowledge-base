"""Sealed-only exact seventh-batch source and API acceptance; run only after authorization and actual private Canonical assembly."""
import hashlib
import unittest
from pathlib import Path
from fastapi.testclient import TestClient
from tianji_kb.api import create_app
from tianji_kb.knowledge import validate_knowledge
from tianji_kb.operations.dream_knowledge import retrieve
from test_menglin_seventh_batch_matcher import CASES, PREFIX
ROOT=Path(__file__).resolve().parents[1]
SOURCE='dream.source.menglin-harvard-v7'
QUOTES={'big_fish_leaps_in_basin': ('大魚躍盆水中', '大鱼在盆水中跳跃'), 'bath_towel_on_door': ('洗澡挂帨巾於門上', '洗澡后挂浴巾于门上'), 'blanket_worn_as_clothing': ('披被作衣裳', '披被子当衣服'), 'mattress_used_as_quilt': ('將褥作被', '把褥子当被子盖'), 'raise_cups_facing_each_other': ('舉杯相向', '与人相对举杯')}

class MenglinSeventhRealTests(unittest.TestCase):
    def test_exact_source_order_and_five_scene_extension(self):
        model=validate_knowledge(ROOT);b=next(b for b in model['bundles'] if b['domain']=='dream')
        self.assertEqual(len(b['terms']),63);self.assertEqual(len(b['rules']),63)
        ids=[t['id'] for t in b['terms']];self.assertEqual(ids[-5:],[PREFIX+k for k in QUOTES]);self.assertEqual(len(set(ids)),63)
        concept=next(c for c in b['concepts'] if c['id']=='dream.concept.traditional_variant_v1');self.assertEqual(concept['attributes']['reviewed_term_ids'],ids)
        source=model['sources'][SOURCE];self.assertEqual(source['pdf_sha256'],'1894b6747f7018112454d14515d5e81e42be6d43a41a0176bb99acbb8eaf55fe');self.assertEqual(source['evidence_level'],'C');self.assertTrue(source['public_domain']);self.assertIsNone(source['commit'])
        body=(ROOT/source['content_path']).read_bytes();self.assertEqual(hashlib.sha256(body).hexdigest(),source['sha256'])
        for term,(quote,label) in zip(b['terms'][-5:],QUOTES.values()):
            self.assertEqual(term['attributes']['scene'],label);self.assertEqual(term['source_refs'][0]['source_id'],SOURCE);self.assertEqual(term['source_refs'][0]['original_text'],quote);self.assertEqual(term['attributes']['original_text_short_quote'],quote);self.assertIn(quote.encode('utf-8'),body);self.assertFalse(term['attributes']['ai_enabled']);self.assertFalse(term['attributes']['public_enabled'])
    def test_new_exact_scenes_and_near_misses_both_routes(self):
        client=TestClient(create_app(admin_read_token='sealed-fixture'));scenarios=[]
        # Three negatives for the *new* scene intentionally preserve older
        # exact cultural matches. Pin their old identities, and use the
        # validated sealed records for their prior exact quote and scene.
        model=validate_knowledge(ROOT);bundle=next(b for b in model['bundles'] if b['domain']=='dream')
        old_by_id={t['id']:t for t in bundle['terms'][:58]}
        legacy={'梦见群鱼游水':'dream.term.fish','梦见铺被褥':PREFIX+'lay_bedding','梦见钓到一条大鱼':PREFIX+'caught_big_fish'}
        for key,(positives,negatives) in CASES.items():
            scenarios.extend((text,(key,)) for text in positives);scenarios.extend((text,()) for text in negatives)
        scenarios.append(('我梦见披被作衣裳，然后我又梦见将褥作被',('blanket_worn_as_clothing','mattress_used_as_quilt')))
        for text,keys in scenarios:
            with self.subTest(text=text):
                ids=[PREFIX+k for k in keys]
                expected=[(QUOTES[k][0],QUOTES[k][1],'C') for k in keys]
                if text in legacy:
                    self.assertFalse(keys)
                    old=old_by_id[legacy[text]]['attributes']
                    ids=[legacy[text]];expected=[(old['original_text_short_quote'],old['scene'],'C')]
                out=retrieve(text);self.assertEqual([c['term_id'] for c in out['interpretation_candidates']],ids);self.assertFalse(out['ai_enabled']);self.assertFalse(out['public_enabled'])
                self.assertEqual([(c['original_text_short_quote'],c['scene'],c['evidence_level']) for c in out['interpretation_candidates']],expected)
                for candidate,key in zip(out['interpretation_candidates'],keys):
                    quote,label=QUOTES[key];self.assertEqual(candidate['original_text_short_quote'],quote);self.assertEqual(candidate['scene'],label);self.assertEqual(candidate['evidence_level'],'C');self.assertFalse(candidate['personal_prediction']);refs=[out['evidence'][ref] for ref in candidate['evidence_ids']];self.assertTrue(any(ref['original_text']==quote and ref['locator'] for ref in refs));
                    for hit in candidate['input_matches']:
                        for span in hit['input_spans']:self.assertEqual(text[span['start']:span['end']],span['text'])
                for url,field in (('/api/v1/dream/culture','matches'),('/api/v1/dream/interpret','symbols')):
                    resp=client.post(url,json={'dream_text':text});self.assertEqual(resp.status_code,200);self.assertEqual(resp.headers['cache-control'],'no-store');data=resp.json();self.assertFalse(data['ai_enabled']);self.assertFalse(data['personal_prediction']);self.assertEqual([(row['short_quote'],row['scene'],row['evidence_level'])for row in data[field]],expected);
                    for forbidden in ('data/canonical/','source_id','input_spans','pdf_sha256'):self.assertNotIn(forbidden,resp.text)
if __name__=='__main__':unittest.main()
