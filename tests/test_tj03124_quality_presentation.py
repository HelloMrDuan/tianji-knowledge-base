"""TJ-031.24: quality-rectification presentation layer (R1-R6) contracts,
plus the E0434 step-2/step-3 consumption of the #605 backend fields
(R7/R8/R11: current_period, flow_boundary, annual_xiyong,
combination_summary) and the yearly page's direct dayun sub-function
call (scenario_id "dayun").

Source-level contracts for the frontend-only presentation batch: the
pages must consume the backend presentation objects and the computed
-but-unshown fields the capability audit listed, must not re-issue
bazi-profile requests from the compatibility page, must read the
backend boundary lists instead of hand-written copy, and must not
carry the measured low-contrast small-text colours on light panels.

Public-CI safe: pure file reads, stdlib only, no backend, no secrets.
Behavioural coverage lives in
web/visual-prototype/tests/tj-quality-presentation.spec.ts (stub
contract Playwright spec).
"""
import os
import re
import unittest
from pathlib import Path

# The public checkout root: TIANJI_PUBLIC_CHECKOUT when the harness
# sets it, else the checkout this file lives in. Sealed acceptance
# runs backend tests from an assembled tree without the web/ tree
# (see test_frontend_hygiene / test_tj0123_pattern_public): the
# file-reading tests skip there with 'web tree not present in this
# checkout'. Public CI (validate.yml) runs this module on the real
# checkout, where the tree is present.
_CHECKOUT = Path(os.environ.get("TIANJI_PUBLIC_CHECKOUT")
                 or Path(__file__).resolve().parents[1])
PUBLIC = _CHECKOUT / "web" / "visual-prototype" / "src" / "public"

# Measured 2026-12-05 (vs the light panel #fffdf7): small muted gold /
# grey text on the scenario pages, all below 4.5:1. The replacements
# below were computed by darkening each token until >= 4.6:1.
OLD_TEXT_COLORS = {
    "a4977e": "7c7360",
    "aaa38f": "787465",
    "969b90": "72756d",
    "8c8981": "76736d",
    "9a938d": "78736e",
    "8c9485": "6f766a",
    "938981": "7b726c",
    "969c90": "71756c",
    "8e9588": "70756b",
    "9c8559": "85714c",
    "7e897b": "6d766a",
    "798477": "6d766b",
    "817a73": "79736c",
    "8b7146": "8a7046",
}
SCENARIO_CSS = [
    "bazi-profile.css",
    "career-wealth-structure.css",
    "romance-structure.css",
    "compatibility-structure.css",
    "life-overview.css",
    "daily-structure.css",
    "yearly-structure.css",
    "period-structure.css",
    "dayun-timeline.css",
]


def _read(name):
    if not PUBLIC.is_dir():
        raise unittest.SkipTest("web tree not present in this checkout")
    return (PUBLIC / name).read_text(encoding="utf-8")


def _luminance(hex6):
    channels = [int(hex6[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    linear = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
              for c in channels]
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]


def _contrast(a, b):
    hi, lo = max(_luminance(a), _luminance(b)), min(_luminance(a), _luminance(b))
    return (hi + 0.05) / (lo + 0.05)


class SharedModuleTests(unittest.TestCase):
    """R1/R2/R5/R6 helpers exist and are the single consumption point."""

    def test_presentation_helpers_exported(self):
        text = _read("presentation.ts")
        for name in (
            "presentationSection", "sectionLines", "sectionUndecided",
            "sectionFacts", "conclusionItems", "boundaryItems",
            "notClaimedItems", "conditionalConclusions", "natalLocations",
            "traceFactRows", "stringifyFacts", "dayunEvidence",
            "backendCurrentPeriodIndex", "PILLAR_PLAIN_LABELS", "GLOSSARY",
            "yearBoundaryText",
            # E0434: the #605 year-layer helpers (R7/R8/R11).
            "currentPeriod", "currentPeriodFromBlock", "currentPeriodText",
            "flowBoundaryRows", "flowBoundaryRowsFromBlock",
            "flowBoundaryRowForYear", "annualXiyong", "annualXiyongFromBlock",
            "annualXiyongPresence", "combinationSummary", "linkageYearLayer",
        ):
            self.assertIn(name, text, f"presentation.ts must export {name}")

    def test_presentation_blocks_exported(self):
        text = _read("PresentationBlocks.tsx")
        for name in (
            "ConclusionCard", "BoundaryNote", "GlossaryTerm", "HowToRead",
            "ClassicsModule", "TimelineOverview", "TraceFacts",
            "DayunEvidence", "PresentationSectionList",
        ):
            self.assertIn(name, text, f"PresentationBlocks.tsx must export {name}")

    def test_helpers_read_backend_keys(self):
        text = _read("presentation.ts")
        for key in (
            "computed_relations", "natal_locations",
            "conditional_conclusions", "current_period_index",
            # E0434: the #605 backend year-layer keys (R7/R8/R11).
            "current_period", "flow_boundary", "annual_xiyong",
            "combination_summary", "period_ganzhi", "flow_stem_in_",
        ):
            self.assertIn(key, text, f"presentation.ts must read backend key {key}")


class CompatibilityTests(unittest.TestCase):
    """R1: compatibility consumes its own presentation; no second round trip."""

    def test_no_bazi_profile_request_from_compatibility(self):
        text = _read("CompatibilityStructurePage.tsx")
        self.assertNotIn(
            "executeBaziProfileScenario", text,
            "compatibility must not re-request bazi-profile (R1)")

    def test_reads_compatibility_presentation_sections(self):
        text = _read("CompatibilityStructurePage.tsx")
        self.assertIn("compatibility_presentation", text)
        for section in ("patterns_and_xiyong", "dayun"):
            self.assertIn(section, text,
                          f"compatibility must read presentation section {section}")

    def test_between_persons_note_rendered(self):
        text = _read("CompatibilityStructurePage.tsx")
        self.assertIn("relations_between_persons", text,
                      "the backend between-persons note must be rendered (R2)")


class CareerTests(unittest.TestCase):
    """R2/R3: career reads backend linkage, locations and boundary lists."""

    def test_reads_linkage_conclusions_and_locations(self):
        text = _read("CareerWealthStructurePage.tsx")
        for helper in ("conditionalConclusions", "natalLocations", "sectionLines"):
            self.assertIn(helper, text,
                          f"career page must call helper {helper}")
        self.assertIn("not_claimed", text,
                      "career boundary section must read backend not_claimed (R3)")

    def test_no_handwritten_boundary_copy(self):
        text = _read("CareerWealthStructurePage.tsx")
        # The old hand-written section title stays as the section label;
        # its four fixed items must not be the content source.
        self.assertNotIn("不判定大运、流年对原局的实际作用效力（无已审跨层效力规则）。", text)


class RomanceTests(unittest.TestCase):
    """R4: romance reads backend year_boundary / pairs_checked."""

    def test_reads_backend_boundary_and_pair_count(self):
        text = _read("RomanceStructurePage.tsx")
        self.assertIn("year_boundary", text)
        self.assertIn("pairs_checked", text)

    def test_hardcoded_boundary_is_fallback_only(self):
        text = _read("RomanceStructurePage.tsx")
        self.assertNotIn("已核对 1 组", text,
                         "the hard-coded pair count must be gone (R4)")
        self.assertIn("year_boundary", text)
        # The old Chinese boundary wording may survive only as the
        # fallback when the backend sends no year_boundary.
        for line in text.splitlines():
            if "参考日固定为 7 月 1 日" in line:
                self.assertIn("year_boundary", line,
                              "old boundary wording must sit behind a year_boundary check")


class BaziLifeDailyYearlyTests(unittest.TestCase):
    """R1/R2: bazi / life / daily / yearly consume backend output."""

    def test_bazi_reads_profile_presentation(self):
        self.assertIn("profile_presentation", _read("BaziProfilePage.tsx"))

    def test_life_reads_cross_rule_audit_and_strength_context(self):
        text = _read("LifeOverviewPage.tsx")
        for key in ("cross_rule_audit", "strength_context", "condition_markers"):
            self.assertIn(key, text, f"life page must read {key}")

    def test_daily_reads_natal_pillars(self):
        self.assertIn("natal.pillars", _read("DailyStructurePage.tsx"))

    def test_yearly_calls_dayun_subfunction_directly(self):
        # E0434 (replaces the old defensive-preference contract): the
        # yearly page fetches the dayun presentation itself through
        # the independent "dayun" sub-function, with a role selected
        # on this page. It must not read the yearly response's
        # dayun_presentation (the yearly scenario still rejects
        # traditional_role) and must not read the session-shared
        # cache (the bazi page writes it only for its own use).
        text = _read("YearlyStructurePage.tsx")
        self.assertIn("executeDayunScenario", text,
                      "yearly must call the dayun sub-function directly (E0434)")
        self.assertIn("selectDayunRole", text,
                      "the role selector must drive the direct dayun call")
        self.assertNotIn("presentedDayun", text,
                         "the defensive response-preference read is gone (E0434)")
        self.assertNotIn("getDayunPresentation", text,
                         "the session-cache read is gone (E0434)")
        api = _read("api.ts")
        self.assertIn("executeDayunScenario", api)
        self.assertIn('scenario_id: "dayun"', api,
                      "the dayun call must use scenario_id \"dayun\"")
        self.assertIn('dayun: "dayun_presentation_only"', api,
                      "the dayun sub-function must be admitted in LIMITED_SCOPES")

    def test_yearly_renders_backend_year_layer(self):
        # E0434: the yearly result's own current_period location and
        # Li Chun boundary row are rendered, not just the timeline.
        text = _read("YearlyStructurePage.tsx")
        self.assertIn("currentPeriod(", text)
        self.assertIn("flowBoundaryRowForYear", text)
        self.assertIn("currentPeriodText", text)


class YearLayerTests(unittest.TestCase):
    """E0434: the pages consume the #605 backend year-layer fields
    (R7/R8/R11) instead of keeping only the old front-end fallbacks."""

    def test_career_and_life_consume_year_layer(self):
        for name in ("CareerWealthStructurePage.tsx", "LifeOverviewPage.tsx"):
            text = _read(name)
            self.assertIn("linkageYearLayer", text,
                          f"{name} must read the year layer (E0434)")
            self.assertIn("currentPeriodText", text,
                          f"{name} must render the backend current-period location")
            self.assertIn("年度层事实", text,
                          f"{name} must render the year-layer section")

    def test_bazi_sends_target_year_and_renders_year_layer(self):
        text = _read("BaziProfilePage.tsx")
        self.assertIn("target_year: getSelectedYear()", text,
                      "bazi must send the shared selected year so the "
                      "backend carries the year layer (E0434)")
        self.assertIn("combinationSummary", text,
                      "bazi must render the combination summary")
        self.assertIn("currentPeriodText", text)
        self.assertIn("流年层", text,
                      "bazi must render the year-layer section")

    def test_compatibility_reads_combination_summaries(self):
        text = _read("CompatibilityStructurePage.tsx")
        self.assertIn("combination_summaries", text,
                      "compatibility must read the per-person combination "
                      "summaries (E0434)")
        self.assertIn("combinationSummary", text)


class VisualDefectTests(unittest.TestCase):
    """R6: measured low-contrast small text, grey inputs, blank space."""

    def test_old_low_contrast_text_colors_gone(self):
        for name in SCENARIO_CSS:
            text = _read(name)
            for old in OLD_TEXT_COLORS:
                self.assertIsNone(
                    re.search(r"(?<![\w-])color:#" + old + r"\b", text, re.I),
                    f"{name} must not use #{old} as text colour")

    def test_replacement_text_colors_pass_4_5_to_1(self):
        for old, new in OLD_TEXT_COLORS.items():
            ratio = _contrast(new, "fffdf7")
            self.assertGreaterEqual(
                ratio, 4.5,
                f"replacement #{new} for #{old} is {ratio:.2f}:1, below 4.5:1")

    def test_fixed_year_inputs_not_grey(self):
        for name in ("career-wealth-structure.css", "life-overview.css",
                     "romance-structure.css", "yearly-structure.css"):
            text = _read(name)
            self.assertNotIn("background:#f2f1e9", text,
                             f"{name} must not grey the fixed-year input")
            self.assertNotIn("background:#f3efe9", text,
                             f"{name} must not grey the fixed-year input")

    def test_collapsed_card_blank_space_removed(self):
        self.assertNotIn("min-height:100px", _read("period-structure.css"))
        self.assertNotIn("min-height:112px", _read("life-overview.css"))


if __name__ == "__main__":
    unittest.main()
