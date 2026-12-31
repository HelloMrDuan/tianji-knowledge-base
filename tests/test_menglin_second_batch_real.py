"""Sealed-only real regression: original 24 reviewed scenes and both public routes; exact third/fourth extension identity."""
import unittest
from pathlib import Path
from fastapi.testclient import TestClient
from tianji_kb.api import create_app
from tianji_kb.operations.dream_knowledge import retrieve
from tianji_kb.knowledge import validate_knowledge
from test_menglin_first_batch_real import OLD, QUOTES as FIRST_QUOTES
from test_menglin_first_batch_matcher import CASES as FIRST, PREFIX
from test_menglin_second_batch_matcher import CASES as SECOND
from test_menglin_fourth_batch_matcher import SPECS as FOURTH

ROOT=Path(__file__).resolve().parents[1]
QUOTES={'sudden_strong_wind':'忽起大風','eaves_water_freezes':'簷水滴成冰',
        'deceased_thought':'凡夢已故者或懷思所感'}
# Old sources are not replicated here. These are the fixed public Golden
# narratives and quotes; only sealed actual runtime can verify them.
OLD_CASES=(
 ('snake','蛇咬人主得大财','我梦见一条蛇咬住我的手','梦见蛇游走','梦见蛇'),
 ('water','自在水中大吉利','我梦见我在水里感到很自在','梦见洪水','梦见大水'),
 ('fire','身在火中贵人扶','我梦见我站在火里','梦见大火','梦见着火'),
 ('flying','飞上天富贵大吉','我梦见我飞向天空','梦见鸟飞上天','梦见坐飞机'),
 ('falling','身坠井中疾病凶','我梦见我掉进井里','梦见杯子掉进井里','梦见从山崖坠落'),
 ('dragon','乘龙入水有贵位','我梦见我骑着一条龙进入河里','梦见龙','梦见龙飞上天'),
 ('fish','群鱼游水主有财','我梦见一群鱼在水里游','梦见鱼','梦见一条鱼'),
 ('house','屋宅更新主大吉','我梦见我家的房子正在翻修','梦见房子','梦见房屋漏水'),
 ('family','兄弟相打大吉利','我梦见我的两个兄弟在打架','梦见兄弟聊天','梦见父母'),
 ('money','拾得钱物皆大吉','我梦见我捡到了钱','梦见钱','梦见钱包'),
 ('death','见人死自死皆吉','我梦见自己死了','我梦见儿子死了','我梦见爷爷去世了'),
 ('revival','死人复活主有信','我梦见死人复活了','梦见死人','梦见已故亲人'),
 ('tooth_fall','齿自落者父母凶','我梦见自己掉牙齿','梦见牙齿','梦见刷牙'),
 ('tiger_house','虎入宅中官职重','我梦见一只老虎跑进我家','梦见老虎','梦见老虎在山上'),
 ('coffin_house','将棺入宅禄位至','我梦见棺材被抬进我家','梦见棺材','梦见棺材在路边'),
 ('rain_road','行路逢雨有酒食','我梦见在路上遇到雨','梦见下雨','梦见在家看雨'),
 ('fire_door','天火烧门主凶事','我梦见天火烧了我家门','梦见火','梦见壁炉生火'),
 ('snake_water','蛇行水内主迁荣','我梦见一条蛇在水里游','梦见蛇在草地','梦见水里有鱼'),
)
assert tuple(r[0] for r in OLD_CASES)==OLD

def rows():
    for slug,quote,positive,*wrong in OLD_CASES:
        yield 'dream.term.'+slug,quote,positive,True
        for text in (*wrong,'我没有'+positive.removeprefix('我'),'朋友'+positive.removeprefix('我')):
            yield 'dream.term.'+slug,quote,text,False
    for cases,quotes in ((FIRST,FIRST_QUOTES),(SECOND,QUOTES)):
        for slug,(pos,wrong,negative) in cases.items():
            for text in pos+wrong+negative:
                yield PREFIX+slug,quotes[slug],text,text in pos

class MenglinSecondRealTests(unittest.TestCase):
    def test_exact_source_policy_old24_prefix_and_new19_extension(self):
        model=validate_knowledge(ROOT)
        b=next(b for b in model['bundles'] if b['domain']=='dream')
        ids=['dream.term.'+k for k in OLD]+[PREFIX+k for k in FIRST_QUOTES]+[PREFIX+k for k in QUOTES]
        # The original ordered 24 remain the prefix; the third and fourth batches are exact extensions.
        ids += [
            'dream.term.menglin_cat_catches_mouse',
            'dream.term.menglin_cat_swallows_live_fish',
            'dream.term.menglin_dog_bites_person',
            'dream.term.menglin_dogs_bite_each_other',
            'dream.term.menglin_dog_speaks',
            'dream.term.menglin_sow_gives_birth',
            'dream.term.menglin_child_rides_horse',
            'dream.term.menglin_swallow_dances_between_beams',
            'dream.term.menglin_swallow_nests_woods',
            'dream.term.menglin_caught_big_fish',
            'dream.term.menglin_fish_flying_sky',
            'dream.term.menglin_fear_thunder_cover_ears',
            'dream.term.menglin_walking_dew_wets_clothes_shoes',
            'dream.term.menglin_snow_falls_on_body',
            'dream.term.menglin_lie_in_snow',
            'dream.term.menglin_lie_on_chair',
            'dream.term.menglin_lay_bedding',
            'dream.term.menglin_hall_collapses',
            'dream.term.menglin_outsider_sits_as_hall_host',
            'dream.term.menglin_imperial_exam_list',
            'dream.term.menglin_house_interior_fire',
            'dream.term.menglin_neighbor_fire_spreads_to_own_room',
            'dream.term.menglin_carry_torch_while_walking',
            'dream.term.menglin_thief_enters_room_and_leaves',
            'dream.term.menglin_face_to_face_weeping',
            'dream.term.menglin_cry_aloud_tears_flowing',
        ]
        ids += ['dream.term.menglin_boat_inside_room', 'dream.term.menglin_boat_watch_sun_moon', 'dream.term.menglin_board_boat_cross_ferry', 'dream.term.menglin_drink_on_boat', 'dream.term.menglin_lie_in_small_boat', 'dream.term.menglin_cabin_leak_wets_clothes', 'dream.term.menglin_capsized_river_rescued_ashore', 'dream.term.menglin_favorable_sail_reaches_shore']
        ids += ['dream.term.menglin_big_fish_leaps_in_basin', 'dream.term.menglin_bath_towel_on_door', 'dream.term.menglin_blanket_worn_as_clothing', 'dream.term.menglin_mattress_used_as_quilt', 'dream.term.menglin_raise_cups_facing_each_other']
        self.assertEqual([t['id'] for t in b['terms']],ids)
        concept=next(c for c in b['concepts'] if c['id']=='dream.concept.traditional_variant_v1')
        self.assertEqual(concept['attributes']['reviewed_term_ids'],ids)
        self.assertEqual(len(b['rules']),63)
        self.assertTrue(all(rule['execution_status']=='partially_structured' for rule in b['rules']))
        self.assertTrue(all(not t['attributes']['ai_enabled'] and not t['attributes']['public_enabled'] for t in b['terms']))
        for key in ('v2','v4','v6'):
            s=model['sources']['dream.source.menglin-harvard-'+key]
            self.assertTrue(s['public_domain'])
            self.assertEqual(s['provenance_kind'],'library_scan')
            self.assertEqual(s['evidence_level'],'C')
            self.assertIsNone(s['commit'])
        classic=next(c for c in b['classics'] if c['id']=='dream.classic.menglin_xuanjie')
        self.assertEqual(classic['body_stage'],'quarantine')
        self.assertEqual(classic['source_ids'],['dream.source.menglin-harvard-'+key for key in ('v2','v6','v4','v9','v10','v7','v8')])

    def test_exact_spans_source_binding_and_both_endpoints(self):
        client=TestClient(create_app(admin_read_token='sealed-fixture'))
        tested=0
        for term,quote,text,expected in rows():
            with self.subTest(term=term,text=text):
                result=retrieve(text)
                candidates=result['interpretation_candidates']
                # The explicit old-revival phrase was already a valid cultural
                # lookup in the formal 21-scene corpus. This is a negative only
                # for the new thought scene, not for the separately existing
                # revival match; pin the exact legacy result instead of hiding it.
                legacy_revival = text == '梦见已故母亲，非常思念她，死者复活'
                expected_ids = [term] if expected else (['dream.term.revival'] if legacy_revival else [])
                self.assertEqual([item['term_id'] for item in candidates],expected_ids)
                if legacy_revival:
                    self.assertEqual(candidates[0]['original_text_short_quote'],'死人复活主有信')
                    self.assertEqual(candidates[0]['evidence_level'],'C')
                    self.assertFalse(candidates[0]['personal_prediction'])
                self.assertFalse(result['ai_enabled'])
                self.assertFalse(result['public_enabled'])
                if expected:
                    item=candidates[0];self.assertEqual(item['original_text_short_quote'],quote)
                    self.assertEqual(item['evidence_level'],'C');self.assertFalse(item['personal_prediction'])
                    for hit in item['input_matches']:
                        for span in hit['input_spans']:
                            self.assertEqual(text[span['start']:span['end']],span['text'])
                    refs=[result['evidence'][r] for r in item['evidence_ids']]
                    self.assertTrue(any(r['original_text']==quote for r in refs))
                    if term.startswith(PREFIX):
                        self.assertEqual(refs[0]['classic_title'],'梦林玄解')
                        self.assertTrue(all(r['commit'] is None and r['sha256'] and r['locator'] for r in refs))
                for url,field in (('/api/v1/dream/culture','matches'),('/api/v1/dream/interpret','symbols')):
                    response=client.post(url,json={'dream_text':text})
                    self.assertEqual(response.status_code,200)
                    data=response.json()
                    self.assertFalse(data['personal_prediction']);self.assertFalse(data['ai_enabled'])
                    self.assertEqual(response.headers['cache-control'],'no-store')
                    self.assertEqual(len(data[field]),len(expected_ids))
                    if legacy_revival:
                        self.assertEqual(data[field][0]['short_quote'],'死人复活主有信')
                        self.assertEqual(data[field][0]['evidence_level'],'C')
                    if expected:
                        row=data[field][0];self.assertEqual(row['short_quote'],quote)
                        self.assertEqual(row['evidence_level'],'C')
                        self.assertTrue(all(x and x in text for x in row['matched_texts']))
                        if term.startswith(PREFIX):self.assertEqual(row['source_title'],'梦林玄解')
                    for forbidden in ('data/canonical/','source_id','input_spans','pdf_sha256'):
                        self.assertNotIn(forbidden,response.text)
                    tested+=1
        self.assertEqual(tested,376)

    def test_fourth_batch_exact_policy_and_real_cultural_routes(self):
        # Pure matcher success is not proof of reachability: assert the actual
        # source-reviewed policy, retrieval, published result, and refusal.
        client = TestClient(create_app(admin_read_token='sealed-fixture'))
        ids = {PREFIX + key for key in FOURTH}
        labels = {'科举看榜', '自家屋内起火', '邻火延烧自家', '持火把行路', '盗贼入室后离开'}
        checked = 0
        for key, (_, positives, negatives) in FOURTH.items():
            for text in positives + negatives:
                expected = {PREFIX + key} if text in positives else set()
                if key == 'neighbor_fire_spreads_to_own_room' and text == '梦见我家屋内起火':
                    expected = {PREFIX + 'house_interior_fire'}
                with self.subTest(key=key, text=text):
                    out = retrieve(text)
                    rows = [x for x in out['interpretation_candidates'] if x['term_id'] in ids]
                    self.assertEqual({x['term_id'] for x in rows}, expected)
                    self.assertFalse(out['ai_enabled'])
                    for row in rows:
                        self.assertFalse(row['personal_prediction'])
                        self.assertEqual(row['evidence_level'], 'C')
                        refs = [out['evidence'][eid] for eid in row['evidence_ids']]
                        self.assertTrue(any(ref['original_text'] == row['original_text_short_quote'] for ref in refs))
                        self.assertEqual(refs[0]['classic_title'], '梦林玄解')
                        self.assertTrue(all(ref['sha256'] and ref['locator'] for ref in refs))
                    for route, field in (('/api/v1/dream/culture', 'matches'),
                                         ('/api/v1/dream/interpret', 'symbols')):
                        response = client.post(route, json={'dream_text': text})
                        self.assertEqual(response.status_code, 200)
                        self.assertEqual(response.headers['cache-control'], 'no-store')
                        data = response.json()
                        self.assertFalse(data['ai_enabled'])
                        self.assertFalse(data['personal_prediction'])
                        if expected:
                            self.assertEqual(len(data[field]), 1)
                            self.assertEqual(data[field][0]['scene'], rows[0]['scene'])
                            self.assertEqual(data[field][0]['short_quote'], rows[0]['original_text_short_quote'])
                            self.assertEqual(data[field][0]['source_title'], '梦林玄解')
                        self.assertEqual({x['scene'] for x in data[field] if x['scene'] in labels}, {r['scene'] for r in rows})
                        self.assertTrue(all(x['evidence_level'] == 'C' for x in data[field] if x['scene'] in labels))
                        for forbidden in ('data/canonical/', 'source_id', 'input_spans', 'pdf_sha256'):
                            self.assertNotIn(forbidden, response.text)
                    checked += 1
        self.assertEqual(checked, 40)
