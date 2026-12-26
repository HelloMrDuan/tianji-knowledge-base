"""Public safe pure-matcher fixtures only; no Canonical or production claims."""
import unittest
from tianji_kb.operations.dream_knowledge import (
    _scene_matches, _narrative_clauses, _unreviewed_input_topics,
)

PREFIX = 'dream.term.menglin_'
CASES = {
    'bridge_big_river': (
        ('梦见一座桥横跨大河', '我梦见一座桥梁跨越一条大河'),
        ('梦见掉进河', '梦见一座断桥', '梦见一座桥横跨小河',
         '梦见这座桥横跨大河只是想象', '现实中一座桥横跨大河'),
        ('我没有梦见一座桥横跨大河', '朋友梦见一座桥横跨大河',
         '听说有人梦见一座桥横跨大河', '我梦见一座桥横跨大河，原来没有发生'),
    ),
    'huishi': (
        ('梦见自己参加古代会试', '我梦见我在古代参加科举会试'),
        ('梦见高考', '梦见参加科举考试', '梦见参加现代考试',
         '梦见考试迟到', '我梦见古代会试题目', '现实中参加会试'),
        ('没有梦见自己参加古代会试', '朋友梦见自己参加古代会试',
         '听说梦见自己参加古代会试'),
    ),
    'wedding_congratulations': (
        ('梦见办婚礼，有人向我祝贺成婚',
         '我梦见自己举办婚礼并受到宾客祝贺',
         '我梦见自己举行婚礼并受到宾客祝贺',
         '我梦见我举行婚礼，宾客向我道贺'),
        ('梦见婚纱', '梦见自己结婚', '梦见别人办婚礼，有人向我祝贺成婚',
         '梦见办婚礼，宾客道贺', '梦见办婚礼，有人向新郎道贺',
         '梦见办婚礼，隔天有人向我祝贺成婚', '梦见婚礼上演员演出'),
        ('我没有梦见办婚礼，有人向我祝贺成婚',
         '朋友梦见办婚礼，有人向我祝贺成婚',
         '梦见办婚礼，没有人向我祝贺成婚',
         '梦见办婚礼，有人向我祝贺成婚，后来并未发生'),
    ),
}


def matches(term, text):
    # Intentionally tempting aliases should never bypass the new strict path.
    return _scene_matches(PREFIX + term,
                          {'scene': '梦境', 'scene_aliases': ['梦见', '婚礼', '考试', '大河']},
                          _narrative_clauses(text))


class MenglinCandidateMatcherTests(unittest.TestCase):
    def test_exact_positives_and_span_provenance(self):
        for term, (positives, _, _) in CASES.items():
            for text in positives:
                with self.subTest(term=term, text=text):
                    out = matches(term, text)
                    self.assertEqual(len(out), 1)
                    for span in out[0]['input_spans']:
                        self.assertEqual(text[span['start']:span['end']], span['text'])

    def test_wrong_negated_third_person_and_reported_never_match(self):
        for term, (_, wrong, abstain) in CASES.items():
            for text in wrong + abstain:
                with self.subTest(term=term, text=text):
                    self.assertEqual(matches(term, text), [])

    def test_generic_marriage_observation_not_broadly_removed(self):
        text = '梦见办婚礼，有人向我祝贺成婚，随后我梦见我结婚'
        hits = matches('wedding_congratulations', text)
        clauses = _narrative_clauses(text)
        self.assertEqual(len(hits), 1)
        before = _unreviewed_input_topics(clauses)
        self.assertEqual(len(before[0]['input_spans']), 2)
        verified = [{'term_id': PREFIX + 'wedding_congratulations', 'input_matches': hits}]
        after = _unreviewed_input_topics(clauses, verified)
        self.assertEqual([s['text'] for s in after[0]['input_spans']], ['梦见我结婚'])
        self.assertEqual(_unreviewed_input_topics(clauses), before)


if __name__ == '__main__':
    unittest.main()
