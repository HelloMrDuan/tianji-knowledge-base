"""Fourth-batch pure matcher fixtures: no sealed source or live API claim."""
import re
import unittest
from tianji_kb.operations import dream_knowledge as d
from test_menglin_first_batch_matcher import CASES as FIRST
from test_menglin_second_batch_matcher import CASES as SECOND
from test_menglin_third_batch_matcher import THIRD_CASES
from test_tj03155_dream_matching import ACCEPTANCE_19
PREFIX='dream.term.menglin_'
SPECS={
  'imperial_exam_list': (r'(?:我|自己)?(?:在古代)?(?:查看|看)(?:古代)?科举(?:放榜|榜单|榜)',
    ['梦见自己查看古代科举榜单','我梦见在古代看科举榜'],
    ['梦见高考查分','梦见看成绩单','梦见看招聘榜单','梦见自己参加古代会试','梦见看榜','梦见看古代的考试榜']),
  'house_interior_fire': (r'(?:我家|自家|自己的家)(?:屋内|宅中|房屋内部|家中|里面)(?:突然)?(?:起火|着火|失火)(?:了)?',
    ['梦见我家屋内起火','我梦见自家宅中突然着火了'],
    ['梦见着火了','梦见我家门被天火烧','梦见我家屋外起火','梦见邻居家起火','梦见自己身在火中','梦见我家厨房做饭生火']),
  'neighbor_fire_spreads_to_own_room': (r'(?:邻居家|邻家)(?:突然)?(?:起火|着火|失火)(?:后)?(?:并|又|随后)?(?:蔓延|烧)(?:到|至|及)(?:我家|自家)(?:房屋|房子|房间)(?:了)?',
    ['梦见邻居家起火蔓延到我家房子','我梦见邻家着火后又烧到自家房屋'],
    ['梦见邻居家起火','梦见邻居家起火但没烧到我家','梦见我家起火烧到邻居家','梦见隔壁冒烟','梦见我家屋内起火','梦见邻居家起火蔓延到别人家房屋']),
  'carry_torch_while_walking': (r'(?:我|自己)?(?:举着|拿着|手持|执着)(?:一支|一柄|一把)?火把(?:在|沿着)?(?:路上行走|赶路|走路|行路)',
    ['梦见自己举着火把在路上行走','我梦见我拿着一支火把赶路'],
    ['梦见打着手电筒走路','梦见火把放在墙上','梦见拿火把照人','梦见火把烧房子','梦见自己在火中','梦见着火了']),
  'thief_enters_room_and_leaves': (r'(?:小偷|盗贼|贼)(?:进了|进入|进到|走进)(?:我家)?(?:房间|屋内|室内)(?:后)?(?:又|随后|然后)(?:离开|走了|出去了|离去)',
    ['梦见小偷进入我家房间后又离开','我梦见盗贼进了屋内然后走了'],
    ['梦见小偷进入我家房间','梦见小偷进入我家房间后没有离开','梦见家里被偷','梦见朋友进入房间后走了','梦见小偷在院子里走了','梦见小偷进了市场后走了'])
}
def hits(text):
    clauses=d._narrative_clauses(text)
    return {key: result for key in SPECS if (result:=d._scene_matches(PREFIX+key, {'scene':'梦境','scene_aliases':['梦见','火','榜','贼']},clauses))}
class MenglinFourthMatcherTests(unittest.TestCase):
    def test_narrow_hits(self):
        for k,(_,positives,_) in SPECS.items():
            for t in positives:
                with self.subTest(k=k,t=t):
                    h=hits(t);self.assertEqual(list(h),[k])
                    self.assertEqual(len(h[k]),1)
                    self.assertEqual(h[k][0]['input_spans'][0]['text'],t)
    def test_wrong_negated_reported_uncertain_retracted(self):
        for k,(_,positives,negatives) in SPECS.items():
            stems=[t.removeprefix('我').removeprefix('梦见') for t in positives]
            variants=list(negatives)
            for s in stems:
                variants.extend(['没梦见'+s,'朋友梦见'+s,'听说朋友梦见'+s,'梦见可能'+s,'现实中'+s,'梦见'+s+'，其实没有发生'])
            for t in variants:
                with self.subTest(k=k,t=t):
                    # Cross-candidate negative can intentionally be another
                    # distinct verified fixture (own house vs neighbor).
                    expected=['house_interior_fire'] if k=='neighbor_fire_spreads_to_own_room' and t=='梦见我家屋内起火' else []
                    self.assertEqual(list(hits(t)),expected)
    def test_old_public_fixtures_no_new_matches(self):
        old=[t for t,_ in ACCEPTANCE_19]
        for group in (FIRST,SECOND,THIRD_CASES):
            old.extend(t for groups in group.values() for bucket in groups for t in bucket)
        for t in old:
            with self.subTest(t=t):self.assertEqual(hits(t),{})
if __name__=='__main__':unittest.main()
