"""Prospective exact boat-scene matcher, no sealed content/admission claim."""
import unittest
from tianji_kb.operations import dream_knowledge as d
from test_menglin_first_batch_matcher import CASES as FIRST
from test_menglin_second_batch_matcher import CASES as SECOND
from test_menglin_third_batch_matcher import THIRD_CASES
from test_menglin_fourth_batch_matcher import SPECS as FOURTH
from test_menglin_fifth_batch_matcher import CASES as FIFTH
from test_tj03155_dream_matching import ACCEPTANCE_19
PREFIX='dream.term.menglin_'
CASES = {'boat_inside_room': (('梦见我在房间里坐船', '我梦见在屋内乘船', '梦到自己在房内乘舟'), ('梦见坐船', '梦见船在屋里', '梦见我在屋内看船', '梦见屋里没坐船', '梦见我在户外乘船')), 'boat_watch_sun_moon': (('梦见我乘船看日月', '我梦见坐船观看太阳和月亮', '梦到自己乘舟时看到太阳与月亮'), ('梦见乘船看太阳', '梦见坐船看月亮', '梦见乘船载日月', '梦见坐船看星星', '梦见站岸边看日月')), 'board_boat_cross_ferry': (('梦见登舟渡关津', '我梦见上船后渡过古代关津', '梦到自己登船通过关津'), ('梦见坐船过河', '梦见在关津走路', '梦见上船没渡过关津', '梦见看别人过关津', '梦见只到渡口')), 'drink_on_boat': (('梦见我在船上喝酒', '我梦见舟中饮酒', '梦到自己在船中饮酒'), ('梦见喝酒', '梦见坐船', '梦见在船上喝水', '梦见朋友在船上喝酒', '梦见船上有一瓶酒')), 'lie_in_small_boat': (('梦见我躺在小船里', '我梦见自己卧在一叶小舟中', '梦到躺在一艘小船上'), ('梦见我坐在小船里', '梦见小船', '梦见我躺在大船上', '梦见我站在小船上', '梦见有人躺在小船上')), 'cabin_leak_wets_clothes': (('梦见船舱漏水弄湿我的衣服', '我梦见船舱里漏水并打湿了衣服', '梦到船舱水漏沾湿我的衣服'), ('梦见船舱漏水', '梦见我衣服湿了', '梦见下雨弄湿衣服', '梦见船舱漏水但衣服没湿', '梦见船舱漏水弄湿鞋子')), 'capsized_river_rescued_ashore': (('梦见我在江里翻船后被另一艘船救上岸', '我梦见江中覆舟随后由另一条船救扶登岸', '梦到自己在江中船翻了然后被别的船救到岸上'), ('梦见江里翻船', '梦见在河里翻船被另一艘船救上岸', '梦见在江里翻船后自己游上岸', '梦见江里翻船后被另一艘船救上船', '梦见江里翻船后被人拉上岸', '梦见江里翻船后被另一艘船救上岸但其实没翻船')), 'favorable_sail_reaches_shore': (('梦见顺帆达岸', '我梦见乘帆船顺风到岸', '梦到自己坐帆船顺风抵达岸边'), ('梦见坐帆船', '梦见乘船靠岸', '梦见乘帆船顺风但没有靠岸', '梦见乘帆船逆风靠岸', '梦见开车顺风抵达岸边'))}

def hits(text):
    clauses=d._narrative_clauses(text)
    return {key:out for key in CASES if (out:=d._scene_matches(PREFIX+key,{'scene':'梦境','scene_aliases':['梦见','船']}, clauses))}

class MenglinSixthCandidateTests(unittest.TestCase):
    def test_exact_positives_no_cross_match(self):
        for key,(positives,_) in CASES.items():
            for text in positives:
                with self.subTest(key=key,text=text):
                    result=hits(text);self.assertEqual(list(result),[key]);self.assertEqual(len(result[key]),1)
                    self.assertEqual(result[key][0]['method'],'bounded_menglin6_scene_after_dream_frame')
                    for span in result[key][0]['input_spans']:self.assertEqual(text[span['start']:span['end']],span['text'])
    def test_missing_conditions_reported_negated_and_retracted(self):
        for key,(positives,negatives) in CASES.items():
            variants=list(negatives)
            for text in positives:
                stem=text.removeprefix('我').removeprefix('梦见').removeprefix('梦到')
                variants.extend(['没梦见'+stem,'朋友梦见'+stem,'听说朋友梦见'+stem,'梦见可能'+stem,'如果梦见'+stem,'现实中'+stem,
                                 '梦见'+stem+'，其实没有发生','梦见'+stem+'，后来只是想象','朋友梦见其他事，梦见'+stem])
            for text in variants:
                with self.subTest(key=key,text=text):self.assertEqual(hits(text),{})
    def test_independent_explicit_first_person_not_same_scene(self):
        for text in ['我梦见我在房间里坐船，然后我又梦见舟中饮酒','我梦见我在房间里坐船然后我梦见舟中饮酒']:
            result=hits(text);self.assertEqual(list(result),['boat_inside_room','drink_on_boat']);a,b=[r[0]['input_spans'][0] for r in result.values()];self.assertLess(a['end'],b['start'])
    def test_old_public_fixtures_unchanged(self):
        old=[t for t,_ in ACCEPTANCE_19]
        for group in (FIRST,SECOND,THIRD_CASES,FIFTH):old.extend(t for groups in group.values() for bucket in groups for t in bucket)
        for _,positives,negatives in FOURTH.values():old.extend(positives+negatives)
        for text in old:
            with self.subTest(text=text):self.assertEqual(hits(text),{})
if __name__=='__main__':unittest.main()
