"""Provisional fifth-batch pure matcher: no Canonical admission or API claim."""
import unittest
from tianji_kb.operations import dream_knowledge as d
from test_menglin_first_batch_matcher import CASES as FIRST
from test_menglin_second_batch_matcher import CASES as SECOND
from test_menglin_third_batch_matcher import THIRD_CASES
from test_menglin_fourth_batch_matcher import SPECS as FOURTH
from test_tj03155_dream_matching import ACCEPTANCE_19

PREFIX = 'dream.term.menglin_'
CASES = {
    'face_to_face_weeping': (
        ('梦见和人对坐流泪', '我梦见自己跟一个人面对面坐着流泪',
         '梦到自己与一位人相对而坐落泪', '我梦见我和人对坐哭着流泪'),
        ('梦见哭了', '梦见一个人对坐流泪', '梦见与人坐着流泪',
         '梦见跟人并排坐着流泪', '梦见和人对坐但没有流泪',
         '梦见我独自坐着落泪', '梦见朋友和人对坐流泪',
         '梦见我和人对坐，他在流泪', '梦见我和人对坐',
         '梦见与人对坐流泪的电影', '醒来后和人对坐流泪',
         '梦见我和人对坐，流泪'),
    ),
    'cry_aloud_tears_flowing': (
        ('梦见自己放声大哭泪流满面', '我梦见我放声大哭且涕泪交垂',
         '梦到自己大声哭泣并且眼泪直流', '我梦见放声哭泣而且泪水直流'),
        ('梦见放声大哭', '梦见大哭无泪', '梦见放声大哭但没有眼泪',
         '梦见默默落泪', '梦见流泪', '梦见痛哭', '梦见小孩子放声大哭泪流满面',
         '梦见朋友放声大哭泪流满面', '梦见听见有人放声大哭',
         '梦见放声大哭泪流满面的演员', '梦见我放声大哭，泪流满面',
         '梦见我放声大哭，她泪流满面', '醒来后放声大哭泪流满面'),
    ),
}
def hits(text):
    clauses=d._narrative_clauses(text)
    return {key:out for key in CASES if (out:=d._scene_matches(
        PREFIX+key, {'scene':'梦境','scene_aliases':['梦见','哭','流泪']}, clauses))}
class MenglinFifthMatcherTests(unittest.TestCase):
    def test_exact_positives_and_spans(self):
        for key,(positives,_) in CASES.items():
            for text in positives:
                with self.subTest(key=key,text=text):
                    result=hits(text); self.assertEqual(list(result),[key])
                    self.assertEqual(len(result[key]),1)
                    self.assertEqual(result[key][0]['method'],'bounded_menglin5_scene_after_dream_frame')
                    for span in result[key][0]['input_spans']:
                        self.assertEqual(text[span['start']:span['end']],span['text'])
    def test_wrong_reported_uncertain_and_retracted(self):
        for key,(positives,negatives) in CASES.items():
            variants=list(negatives)
            for text in positives:
                stem=text.removeprefix('我').removeprefix('梦见').removeprefix('梦到')
                variants.extend(['没梦见'+stem,'朋友梦见'+stem,'听说朋友梦见'+stem,
                    '梦见可能'+stem,'如果梦见'+stem,'现实中'+stem,
                    '梦见'+stem+'，其实没有发生','梦见'+stem+'，后来只是想象',
                    '朋友梦见其他事，梦见'+stem])
            for text in variants:
                with self.subTest(key=key,text=text): self.assertEqual(hits(text),{})
    def test_independent_self_dreams_preserve_two_distinct_scenes(self):
        for text in ('我梦见和人对坐流泪，后来我又梦见自己放声大哭泪流满面',
                     '我梦见和人对坐流泪，然后我梦见自己放声大哭泪流满面',
                     '我梦见和人对坐流泪然后我梦见自己放声大哭泪流满面'):
            with self.subTest(text=text):
                result=hits(text); self.assertEqual(list(result),list(CASES))
                spans=[result[k][0]['input_spans'][0] for k in CASES]
                self.assertLess(spans[0]['end'],spans[1]['start'])
                for s in spans: self.assertEqual(text[s['start']:s['end']],s['text'])
    def test_all_existing_public_fixtures_no_new_matches(self):
        old=[t for t,_ in ACCEPTANCE_19]
        for group in (FIRST,SECOND,THIRD_CASES):
            old.extend(t for groups in group.values() for bucket in groups for t in bucket)
        for _,positives,negatives in FOURTH.values(): old.extend(positives+negatives)
        for t in old:
            with self.subTest(t=t): self.assertEqual(hits(t),{})
if __name__=='__main__': unittest.main()
