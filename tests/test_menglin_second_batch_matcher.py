"""Exact narrow second-batch matching; public safe synthetic cases."""
import unittest
from tianji_kb.operations.dream_knowledge import (
    _scene_matches, _narrative_clauses, _unreviewed_input_topics,
)
from test_menglin_first_batch_matcher import PREFIX

CASES={
 'sudden_strong_wind':(
    ('梦见忽起大风','我梦见突然刮起大风','梦里突然刮起大风'),
    ('梦见刮微风','梦见一直刮大风','现实突然刮大风','梦见突然下大雨','梦见风'),
    ('没有梦见突然刮大风','朋友梦见突然刮大风','梦见突然刮大风，原来没有发生',
     '朋友梦见刮风，梦里突然刮起大风','听说朋友梦见突然刮大风','梦见可能突然刮大风')),
 'eaves_water_freezes':(
    ('梦见屋檐水滴成冰','我梦见屋檐滴下的水结成冰'),
    ('梦见屋檐下有冰柱','梦见屋檐滴水','梦见河水结冰','梦见冰','现实屋檐滴水结冰'),
    ('我没梦见屋檐滴水结冰','朋友梦见屋檐滴水结冰','梦见屋檐滴水结冰，原来没有发生',
     '朋友梦见屋檐滴水，梦里屋檐滴水结冰','听说梦见屋檐滴水结冰','梦见如果屋檐滴水结冰')),
 'deceased_thought':(
    ('梦见已故母亲，非常思念她','我梦见故去的亲人，醒后很想念',
     '我梦见已故朋友，我很思念这位朋友','我梦见已故父亲，醒来后我还很想念他'),
    ('梦见已故亲人','梦见故人非常想念','梦见陌生死者，十分思念','梦见已故母亲，想念父亲',
     '梦见已故母亲，非常思念他','梦见已故母亲，朋友非常思念她','现实中想念亡故亲人',
     '梦见已故母亲，非常思念她，这是托梦吗','梦见已故母亲，非常思念她，为什么',
     '梦见已故母亲，非常思念她，我是不是抑郁','梦见已故母亲，非常思念她，她跟我说话',
     '梦见已故母亲，非常思念她，灵魂联系','梦见已故母亲，非常思念她，预示什么',
     '梦见已故母亲，非常思念她，死者复活',
     '梦见已故母亲，非常思念她，梦里和她聊天','梦见已故母亲，非常思念她，和她交谈',
     '梦见已故母亲，非常思念她，她在梦里讲话','梦见已故母亲，非常思念她，她和我讲话',
     '梦见已故母亲，非常思念她，这有何寓意','梦见已故母亲，非常思念她，这是她在向我求助吗',
     '梦见已故母亲，非常思念她，我想知道是什么预兆','梦见已故母亲，非常思念她，能解读她的讯息吗'),
    ('梦见已故母亲，没有很想念她','我没有梦见已故母亲，非常思念她',
     '朋友梦见已故母亲，非常思念她','梦见已故母亲，非常思念她，原来没有发生',
     '朋友梦见亲人，梦见已故母亲，非常思念她','听说梦见已故母亲，非常思念她',
     '梦见已故母亲，可能想念她','梦见已故母亲，非常思念她，实际上不是')),
}

def matches(slug,text):
    return _scene_matches(PREFIX+slug,{'scene':'梦境','scene_aliases':['梦见','冰','大风','故人']},_narrative_clauses(text))

class MenglinSecondMatcherTests(unittest.TestCase):
    def test_hits_precise_span(self):
        for slug,(positives,_,_) in CASES.items():
            for text in positives:
                with self.subTest(slug=slug,text=text):
                    found=matches(slug,text); self.assertEqual(len(found),1)
                    spans=found[0]['input_spans']
                    self.assertEqual(len(spans),2 if slug=='deceased_thought' else 1)
                    self.assertTrue(all(text[s['start']:s['end']]==s['text'] for s in spans))
    def test_non_equivalent_negated_reported_and_unsafe(self):
        for slug,(_,wrong,negative) in CASES.items():
            for text in wrong+negative:
                with self.subTest(slug=slug,text=text):self.assertEqual(matches(slug,text),[])
    def test_generic_deceased_observation_remains_unreviewed_unless_exact_span_covered(self):
        text='梦见已故亲人，非常思念，随后我梦见故人'
        hits=matches('deceased_thought',text)
        self.assertEqual(len(hits),1)
        clauses=_narrative_clauses(text); before=_unreviewed_input_topics(clauses)
        self.assertEqual(len(before[0]['input_spans']),2)
        after=_unreviewed_input_topics(clauses,[{'term_id':PREFIX+'deceased_thought','input_matches':hits}])
        self.assertEqual([s['text'] for s in after[0]['input_spans']],['梦见故人'])
        self.assertEqual(_unreviewed_input_topics(clauses),before)
        self.assertFalse(matches('deceased_thought','梦见已故亲人'))
        self.assertEqual(_unreviewed_input_topics(_narrative_clauses('梦见已故亲人'))[0]['status'],'input_observation_only')
