"""TJ-031.42 / E0451: 「刑表不存在」旧文案对齐前端源专项测试。

修复车道 2 前端部分：事业页 fallback 与合盘页硬编码文案逐字钉住
已登记口径，前端源与 Playwright 夹具全文不含旧文案、不含刑事实
泄漏标记（R12 未批准三刑事实公开）。

本模块读 web/ 源文件，组装后端不含 web 源码，故登记为
accept_offline 的 public-only 分区，在真实公开 checkout 上运行
（不跳过）；后端呈现源扫描留在 test_tj0451_xing_copy_align，
在 private-backend 分区运行。断言不放宽。
"""

import pathlib
import unittest

UNDECIDED_LINE = (
    "地支刑：刑表已登记为研究级事实（来源：《三命通会》卷二"
    "《论三刑》），效力未裁定，不评估、不作刑相关结论。")
COMPAT_PAGE_LINE = (
    "地支刑：未评估。刑表已登记为研究级事实（来源：《三命通会》"
    "卷二《论三刑》），效力未裁定，不作任何刑相关结论。")
OLD_COPY = "刑表不存在"

ROOT = pathlib.Path(__file__).resolve().parents[1]
FRONTEND_SOURCES = (
    "web/visual-prototype/src/public/CareerWealthStructurePage.tsx",
    "web/visual-prototype/src/public/CompatibilityStructurePage.tsx",
    "web/visual-prototype/tests/tj-quality-presentation.spec.ts",
)
LEAK_MARKERS = ("directed_pairs", "self_punishment", "无恩之刑",
                "恃势之刑", "无礼之刑")


class XingCopyFrontendTests(unittest.TestCase):
    def test_frontend_copy_pinned_and_old_copy_absent(self):
        career_page = (ROOT / FRONTEND_SOURCES[0]).read_text(
            encoding="utf-8")
        compat_page = (ROOT / FRONTEND_SOURCES[1]).read_text(
            encoding="utf-8")
        self.assertIn(UNDECIDED_LINE, career_page)
        self.assertIn(COMPAT_PAGE_LINE, compat_page)

    def test_no_old_copy_or_punishment_fact_leak_in_frontend(self):
        for relative in FRONTEND_SOURCES:
            text = (ROOT / relative).read_text(encoding="utf-8")
            self.assertNotIn(OLD_COPY, text, relative)
            for marker in LEAK_MARKERS:
                self.assertNotIn(marker, text, relative)


if __name__ == "__main__":
    unittest.main()
