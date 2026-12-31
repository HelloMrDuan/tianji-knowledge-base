"""Prospective exact household-scene matcher only; no sealed admission claim."""
import unittest
from tianji_kb.operations import dream_knowledge as d
from test_menglin_first_batch_matcher import CASES as FIRST
from test_menglin_second_batch_matcher import CASES as SECOND
from test_menglin_third_batch_matcher import THIRD_CASES
from test_menglin_fourth_batch_matcher import SPECS as FOURTH
from test_menglin_fifth_batch_matcher import CASES as FIFTH
from test_menglin_sixth_batch_matcher import CASES as SIXTH
from test_tj03155_dream_matching import ACCEPTANCE_19
PREFIX='dream.term.menglin_'
CASES = {'big_fish_leaps_in_basin': (('梦见一条大鱼在水盆里跳跃', '我梦见看到大鱼在盆里的水中跃动', '梦到大鱼跃盆水中'), ('梦见大鱼', '梦见群鱼游水', '梦见钓到一条大鱼', '梦见小鱼在水盆里跳跃', '梦见大鱼在河里跳跃', '梦见大鱼在水盆里游泳', '梦见大鱼从池塘跳进盆里')), 'bath_towel_on_door': (('梦见我洗澡后把浴巾挂在门上', '梦见洗澡挂帨巾于门上', '梦到自己沐浴后把毛巾挂在门上'), ('梦见洗澡', '梦见把浴巾挂在门上', '梦见洗澡后把浴巾挂在墙上', '梦见洗澡后把衣服挂在门上', '梦见妈妈洗澡后把浴巾挂在门上', '梦见洗澡后没把浴巾挂在门上')), 'blanket_worn_as_clothing': (('梦见披被作衣裳', '我梦见我披着被子当衣服穿', '梦到自己把被子披在身上当衣裳穿'), ('梦见披着被子', '梦见盖被子', '梦见穿衣服', '梦见铺被褥', '梦见把衣服当作被子盖', '梦见朋友披着被子当衣服穿')), 'mattress_used_as_quilt': (('梦见将褥作被', '我梦见把褥子当被子盖', '梦到自己把床褥当作被子盖'), ('梦见盖被子', '梦见铺褥子', '梦见把被子当褥子铺', '梦见把床单当被子盖', '梦见别人把褥子当被子盖', '梦见把褥子当被子但没有盖')), 'raise_cups_facing_each_other': (('梦见举杯相向', '我梦见和人面对面举杯', '梦到自己与一个人相对举起杯子'), ('梦见举杯', '梦见喝酒', '梦见和人聊天', '梦见和人面对面坐着', '梦见两个人举杯相向', '梦见和人背对着举杯', '梦见和人面对面没有举杯'))}

def hits(text):
    clauses=d._narrative_clauses(text)
    return {key:out for key in CASES if (out:=d._scene_matches(PREFIX+key,{'scene':'梦境','scene_aliases':['梦见','物品']}, clauses))}

class MenglinSeventhCandidateTests(unittest.TestCase):
    def test_exact_positives_no_cross_match(self):
        for key,(positives,_) in CASES.items():
            for text in positives:
                with self.subTest(key=key,text=text):
                    result=hits(text);self.assertEqual(list(result),[key]);self.assertEqual(len(result[key]),1)
                    self.assertEqual(result[key][0]['method'],'bounded_menglin7_scene_after_dream_frame')
                    for span in result[key][0]['input_spans']:self.assertEqual(text[span['start']:span['end']],span['text'])
    def test_incomplete_reported_negated_hypothetical_retracted(self):
        for key,(positives,negatives) in CASES.items():
            variants=list(negatives)
            for text in positives:
                stem=text.removeprefix('我').removeprefix('梦见').removeprefix('梦到')
                variants.extend(['没梦见'+stem,'朋友梦见'+stem,'听说朋友梦见'+stem,'梦见可能'+stem,'如果梦见'+stem,'现实中'+stem,
                                 '梦见'+stem+'，其实没有发生','梦见'+stem+'，后来只是想象','朋友梦见其他事，梦见'+stem])
            for text in variants:
                with self.subTest(key=key,text=text):self.assertEqual(hits(text),{})
    def test_independent_explicit_first_person_exact_scenes(self):
        for text in ['我梦见披被作衣裳，然后我又梦见将褥作被','我梦见披被作衣裳然后我梦见将褥作被']:
            result=hits(text);self.assertEqual(list(result),['blanket_worn_as_clothing','mattress_used_as_quilt']);a,b=[r[0]['input_spans'][0] for r in result.values()];self.assertLess(a['end'],b['start'])
    def test_old_public_fixtures_unchanged(self):
        old=[t for t,_ in ACCEPTANCE_19]
        for group in (FIRST,SECOND,THIRD_CASES,FIFTH,SIXTH):old.extend(t for groups in group.values() for bucket in groups for t in bucket)
        for _,positives,negatives in FOURTH.values():old.extend(positives+negatives)
        for text in old:
            with self.subTest(text=text):self.assertEqual(hits(text),{})
if __name__=='__main__':unittest.main()
