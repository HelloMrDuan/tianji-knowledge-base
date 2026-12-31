"""Report count follows the reviewed runtime policy, not a historical literal."""
from unittest import TestCase
from tianji_kb.coverage import _dream_pending_evidence

class DreamCoverageWhitelistTests(TestCase):
    def fixture(self, n):
        terms = [{"id": f"term{i}", "domain": "dream", "variant": "traditional_chinese_dream"}
                 for i in range(n+1)]
        return {"concepts":[{"id":"dream.concept.traditional_variant_v1",
                             "attributes":{"reviewed_term_ids":[t["id"] for t in terms[:n]]}}],
                "terms":terms}

    def test_counts_reviewed_not_all_terms(self):
        for n in (48,50,58,59,63):
            with self.subTest(n=n):
                text = _dream_pending_evidence(self.fixture(n))[0]
                self.assertIn(f"仅 {n} 个", text)
                self.assertIn("AI 未开放", text)

    def test_invalid_whitelist_refuses_to_claim_coverage(self):
        for invalid in ([], "term0", ["term0","term0"], ["missing"], [None]):
            with self.subTest(invalid=invalid):
                bundle = self.fixture(2)
                bundle["concepts"][0]["attributes"]["reviewed_term_ids"] = invalid
                with self.assertRaises(ValueError): _dream_pending_evidence(bundle)

    def test_wrong_variant_refuses_to_claim_coverage(self):
        bundle=self.fixture(2)
        bundle["terms"][0]["variant"]="other"
        with self.assertRaises(ValueError): _dream_pending_evidence(bundle)

    def test_missing_or_duplicate_policy_refuses_to_claim_coverage(self):
        for count in (0,2):
            bundle=self.fixture(2)
            bundle["concepts"]*=count
            with self.assertRaises(ValueError): _dream_pending_evidence(bundle)
