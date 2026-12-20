"""TJ-031.48 / E0457: 六爻示例页死夹具清理与标注锁定前端源专项测试。

/liuyao/result 是已标注的静态示例页（多处明示示例/DEMO/未真实排盘），
不是未标注假数据，本批不下线该页。残留为 fixtures.ts 无引用死夹具
recentSamples（含伪时间「今日 09:30」），删除后零行为变化。本模块
断言死夹具与伪时间全仓前端源缺席、示例标注文案逐字在位，防标注
将来被误删。读 web/ 源文件，登记 accept_offline public-only 分区，
在真实公开 checkout 运行（不跳过）。断言不放宽。
"""

import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
PUBLIC_SRC = ROOT / "web/visual-prototype/src/public"
RESULT_PAGE = "web/visual-prototype/src/public/LiuyaoResultPage.tsx"
LIBRARY_PAGE = "web/visual-prototype/src/public/LibraryPage.tsx"
FIXTURES = "web/visual-prototype/src/public/fixtures.ts"

RESULT_LABELS = (
    "六爻示例",
    "六爻 · 示例推演",
    "静态视觉示例：时间与干支为展示资料，未进行真实排盘。",
)
LIBRARY_LABELS = (
    "演示收藏（非真实推演历史）",
    "DEMO · 固定样例",
    "查看六爻示例",
)
DEAD_MARKERS = ("recentSamples", "今日 09:30")


class LiuyaoFixtureFrontendTests(unittest.TestCase):
    def test_dead_fixture_and_fake_time_absent(self):
        fixtures = (ROOT / FIXTURES).read_text(encoding="utf-8")
        for marker in DEAD_MARKERS:
            self.assertNotIn(marker, fixtures, FIXTURES)
        for path in sorted(PUBLIC_SRC.rglob("*")):
            if path.suffix not in (".ts", ".tsx"):
                continue
            text = path.read_text(encoding="utf-8")
            for marker in DEAD_MARKERS:
                self.assertNotIn(marker, text, str(path))

    def test_sample_labels_pinned(self):
        result_page = (ROOT / RESULT_PAGE).read_text(encoding="utf-8")
        for label in RESULT_LABELS:
            self.assertIn(label, result_page, RESULT_PAGE)
        library_page = (ROOT / LIBRARY_PAGE).read_text(encoding="utf-8")
        for label in LIBRARY_LABELS:
            self.assertIn(label, library_page, LIBRARY_PAGE)


if __name__ == "__main__":
    unittest.main()
