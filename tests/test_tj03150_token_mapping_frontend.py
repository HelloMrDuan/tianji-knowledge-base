"""TJ-031.50 / E0459: 前后端 token 映射表一致性锁定专项测试。

审计实证漂移：后端 public_text._PHRASES 72 条、前端
PUBLIC_TEXT_PHRASES 59 条，后端独有 14、前端独有 1
（career_presentation）、共同条目顺序不一致；后端 _EXACT 两条英文
abstain 串前端无同等处理；叙述 heading/sentences/lines/title 渲染
绕过 cleanPublicText。本批对齐为同一序列（73 条 + _EXACT 2 条，
以后端已验证口径为准，career_presentation 并入后端同位），叙述在
presentation.ts 提取函数内统一清洗。本模块机械解析两源文件断言
条目序列完全一致，任一侧单独增删/重排即红。读 web/ 源文件，登记
accept_offline public-only 分区。断言不放宽。
"""

import ast
import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
BACKEND = ROOT / "src/tianji_kb/public_text.py"
FRONTEND = ROOT / "web/visual-prototype/src/public/presentation.ts"


def backend_tables():
    tree = ast.parse(BACKEND.read_text(encoding="utf-8"))
    phrases = exact = None
    for node in tree.body:
        if not isinstance(node, ast.Assign):
            continue
        name = node.targets[0].id
        if name == "_PHRASES":
            phrases = [tuple(pair) for pair in ast.literal_eval(node.value)]
        elif name == "_EXACT":
            exact = ast.literal_eval(node.value)
    assert phrases is not None and exact is not None
    return phrases, exact


def frontend_tables():
    text = FRONTEND.read_text(encoding="utf-8")
    block = text.split("const PUBLIC_TEXT_PHRASES", 1)[1].split("];", 1)[0]
    phrases = [
        (json.loads('"' + old + '"'), json.loads('"' + new + '"'))
        for old, new in re.findall(
            r'\["((?:[^"\\]|\\.)*)",\s*"((?:[^"\\]|\\.)*)"\]', block)
    ]
    exact_block = text.split("const PUBLIC_TEXT_EXACT", 1)[1].split("};", 1)[0]
    exact = {
        json.loads('"' + key + '"'): json.loads('"' + value + '"')
        for key, value in re.findall(
            r'"((?:[^"\\]|\\.)*)":\s*"((?:[^"\\]|\\.)*)"', exact_block)
    }
    return phrases, exact


class TokenMappingConsistencyTests(unittest.TestCase):
    def test_phrase_tables_identical_sequence(self):
        backend, _ = backend_tables()
        frontend, _ = frontend_tables()
        self.assertEqual(len(backend), 73)
        self.assertEqual(frontend, backend)

    def test_exact_tables_identical(self):
        _, backend = backend_tables()
        _, frontend = frontend_tables()
        self.assertEqual(len(backend), 2)
        self.assertEqual(frontend, backend)

    def test_frontend_exact_applied_before_chinese_gate(self):
        text = FRONTEND.read_text(encoding="utf-8")
        fn = text.split("export function cleanPublicText", 1)[1]
        self.assertLess(fn.index("PUBLIC_TEXT_EXACT"),
                        fn.index("\\u4e00-\\u9fff"))

    def test_narrative_extractors_clean(self):
        text = FRONTEND.read_text(encoding="utf-8")
        narrative = text.split("crossLayerNarrativeParagraphs", 1)[1]
        for marker in (
            "cleanPublicText(sentence.text)",
            "cleanPublicText(paragraph.heading)",
            "cleanPublicText(section.title)",
            "cleanPublicText(value)",
        ):
            self.assertIn(marker, narrative)


if __name__ == "__main__":
    unittest.main()
