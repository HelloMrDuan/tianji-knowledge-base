"""TJ-031.55 dream coverage batch 1 (matching only, C-plan first batch).

Natural paraphrase variants of the SAME narrow reviewed scenes; no new
scenes, content, or sources. Pure matcher tests (no resolver/sealed
data): attrs carry no literal aliases except snake, so hits here come
from the bounded paraphrase path. The 19 acceptance natural texts
(2026-12-15 final acceptance, api/dream*.json) are asserted one by
one: only the flying text names a reviewed scene; the rest have no
reviewed entry and must stay no-interpretation (batch 2 territory),
with 结婚/怀孕/考试 surfacing only as unreviewed input topics.
"""
import unittest

from tianji_kb.operations.dream_knowledge import (
    _narrative_clauses, _scene_matches, _unreviewed_input_topics)

TERMS = ('snake', 'water', 'fire', 'flying', 'falling', 'dragon',
         'fish', 'house', 'family', 'money', 'death', 'revival')
ATTRS = {t: {'scene': t, 'scene_aliases': []} for t in TERMS}
ATTRS['snake'] = {'scene': '蛇咬人',
                  'scene_aliases': ['蛇咬我', '被蛇咬', '被一条蛇咬']}


def hits(text):
    clauses = _narrative_clauses(text)
    return [t for t in TERMS
            if _scene_matches(f'dream.term.{t}', ATTRS[t], clauses)]


# 19 acceptance texts verbatim; expected reviewed-scene hits.
ACCEPTANCE_19 = [
    ("我梦见一条蛇在水里游", []),
    ("我梦见紫色气球飘过图书馆屋顶", []),
    ("我没有梦见蛇", []),
    ("我梦见自己掉牙齿", []),
    ("我梦见自己在天上飞", ['flying']),
    ("我梦见大水淹了房子", []),
    ("我梦见一条鱼", []),
    ("我梦见结婚了", []),
    ("梦见死人", []),
    ("我梦见怀孕了", []),
    ("梦见蛇", []),
    ("梦见龙", []),
    ("梦见着火了", []),
    ("梦见下雨", []),
    ("梦见考试", []),
    ("梦见棺材", []),
    ("梦见流血", []),
    ("梦见老虎", []),
    ("梦见钱", []),
]


class Acceptance19Tests(unittest.TestCase):
    def test_each_acceptance_text(self):
        self.assertEqual(len(ACCEPTANCE_19), 19)
        for text, expected in ACCEPTANCE_19:
            with self.subTest(text=text):
                self.assertEqual(hits(text), expected)

    def test_unreviewed_topics_only_for_named_themes(self):
        for text, label in (("我梦见结婚了", '结婚'),
                            ("我梦见怀孕了", '怀孕'),
                            ("梦见考试", '考试')):
            topics = _unreviewed_input_topics(_narrative_clauses(text))
            self.assertEqual([t['label'] for t in topics], [label])
            self.assertEqual(topics[0]['evidence_ids'], [])


class ParaphraseVariantTests(unittest.TestCase):
    def test_natural_variants_of_reviewed_scenes(self):
        cases = [
            ("我梦见一条蛇咬伤了我的手", ['snake']),
            ("我梦见自己在水中自在地游着", ['water']),
            ("我梦见自己身在火中", ['fire']),
            ("我梦见自己在空中飞翔", ['flying']),
            ("我梦见自己坠入井中", ['falling']),
            ("我梦见自己乘龙入水", ['dragon']),
            ("我梦见群鱼在水里游", ['fish']),
            ("我梦见家里的屋宅更新了", ['house']),
            ("我梦见兄弟之间相打起来", ['family']),
            ("我梦见自己拾得了钱物", ['money']),
            ("我梦见看见一个人去世了", ['death']),
            ("我梦见死去的人活了过来", ['revival']),
        ]
        for text, expected in cases:
            with self.subTest(text=text):
                self.assertEqual(hits(text), expected)

    def test_exact_hits_do_not_regress(self):
        self.assertEqual(hits("我梦见被蛇咬了"), ['snake'])
        self.assertEqual(hits("梦见蛇咬人"), ['snake'])
        self.assertEqual(hits("我梦见一条蛇咬住我的手"), ['snake'])
        self.assertEqual(hits("我梦见我捡到了钱"), ['money'])


class CounterexampleTests(unittest.TestCase):
    def test_negation_and_other_subject(self):
        for text in ("我没有梦见自己在天上飞", "朋友梦见自己在天上飞",
                     "朋友说他梦见被蛇咬了", "我梦见蛇咬别人",
                     "听说我乘龙入水"):
            with self.subTest(text=text):
                self.assertEqual(hits(text), [])

    def test_ambiguity_bare_entities_do_not_hit(self):
        for text in ("梦见蛇", "梦见龙", "梦见钱", "梦见死人",
                     "梦见一条鱼", "梦见着火了", "我梦见大水淹了房子"):
            with self.subTest(text=text):
                self.assertEqual(hits(text), [])

    def test_multi_imagery(self):
        # Two reviewed scenes in one narrative both hit, independently.
        self.assertEqual(hits("我梦见被蛇咬了，然后我梦见我捡到了钱"),
                         ['snake', 'money'])
        # Unreviewed imagery alongside does not create a hit.
        self.assertEqual(hits("我梦见一条蛇在水里游，旁边有一条鱼"), [])

    def test_non_dream_text(self):
        for text in ("今天下雨了", "我明天去考试", "他结婚了"):
            with self.subTest(text=text):
                self.assertEqual(hits(text), [])
                self.assertEqual(
                    _unreviewed_input_topics(_narrative_clauses(text)), [])


if __name__ == '__main__':
    unittest.main()
