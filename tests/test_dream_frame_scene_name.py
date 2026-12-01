"""Launch fix D3: conventional "梦见 + reviewed scene name" input.

"梦见蛇咬人" names the reviewed scene itself after the dream frame.
The literal aliases ("蛇咬我", "被蛇咬", "被一条蛇咬") and the bounded
paraphrases do not cover it, so the lookup returned no interpretation
while the page example ("我梦见一条蛇咬住我的手") hit. Pure matcher
tests only: no resolver, no sealed data, no HTTP. The end-to-end
coverage with real records lives in test_public_dream_culture_api.py
(offline acceptance only, same partition as the other dream API tests).
"""
import unittest

from tianji_kb.operations.dream_knowledge import _narrative_clauses, _scene_matches

# Same attribute shape as the sealed dream.term.snake record; the scene
# name itself is deliberately NOT among the literal aliases, so a hit
# here can only come from the new dream-frame scene-name path.
SNAKE_ATTRS = {'scene': '蛇咬人',
               'scene_aliases': ['蛇咬我', '被蛇咬', '被一条蛇咬']}


def _matches(text, term_id='dream.term.snake', attrs=SNAKE_ATTRS):
    return _scene_matches(term_id, attrs, _narrative_clauses(text))


class DreamFrameSceneNameTests(unittest.TestCase):
    def test_dream_frame_scene_name_hits(self):
        for text in ('梦见蛇咬人', '我梦见蛇咬人', '梦见蛇咬人了'):
            with self.subTest(text=text):
                matches = _matches(text)
                self.assertEqual(len(matches), 1)
                match = matches[0]
                self.assertEqual(match['method'],
                                 'literal_reviewed_scene_name_after_dream_frame')
                self.assertEqual(len(match['input_spans']), 1)
                span = match['input_spans'][0]
                self.assertEqual(span['text'], '蛇咬人')
                self.assertEqual(text[span['start']:span['end']], '蛇咬人')

    def test_dream_frame_scene_name_does_not_overmatch(self):
        # Unknown dream: the scene name is not a prefix of the remainder.
        self.assertEqual(_matches('梦见考试迟到'), [])
        # Classifier-interposed form stays unmatched: the matcher is
        # bounded and does not do general paraphrase inference.
        self.assertEqual(_matches('梦见一条蛇咬人'), [])
        # Other-subject narration stays unaffirmed.
        self.assertEqual(_matches('朋友梦见蛇咬人'), [])
        # Negation stays unaffirmed.
        self.assertEqual(_matches('梦见没有蛇咬人'), [])

    def test_existing_alias_and_paraphrase_paths_unchanged(self):
        alias = _matches('我梦见被蛇咬了')
        self.assertEqual(len(alias), 1)
        self.assertEqual(alias[0]['method'], 'literal_reviewed_scene_alias')
        paraphrase = _matches('我梦见一条蛇咬住我的手')
        self.assertEqual(len(paraphrase), 1)
        self.assertEqual(paraphrase[0]['method'], 'bounded_reviewed_scene_paraphrase')


if __name__ == '__main__':
    unittest.main()
