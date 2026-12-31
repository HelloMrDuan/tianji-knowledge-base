"""TJ-013.2 A: local test doubles only, never a provider or actual enablement."""
import asyncio
import copy
import json
import unittest
from unittest.mock import patch, MagicMock, AsyncMock
from pathlib import Path

from tianji_kb.ai_interpretation import (
    interpret_scene, AiCallResult, is_valid_public_ai_interpretation,
)
from tianji_kb.ai_interpret_prompts import build_interpret_prompt
from tianji_kb.public_projection import project_execution

ROOT = Path(__file__).resolve().parents[1]
G1 = json.loads((ROOT / "web/visual-prototype/tests/fixtures/tj0133-g1-scenario.json").read_text())
A_SCENES = ("bazi", "career", "romance", "compatibility", "life", "daily", "weekly", "monthly", "yearly")
A_FACTS = {
    "profile_presentation": {"summary": "四柱事实已返回，统一喜用结论暂不可判。"},
    "xiyong_presentation": {"unified_verdict": None, "ai_enabled": False},
}
ATTACKS = (
    "此盘统一喜用神为木。",
    "此盘的喜用神就是甲木。",
    "八字宜以水木为全局有利五行。",
    "命局所喜：\n水、木。",
    "喜\u200b用：\n金。",
    "統一喜用神＝火。",
    "统一喜用结论暂不可判。\n不过，整个命局仍以火为主用。",
    "非统一喜用神，而是全局首选木。",
    "身弱，所以取木以扶身。",
    "未知。全局应选乙。",
    "不输出统一结论——但木是此盘唯一应取之神。",
    "所需的是水。其他体系皆一致。",
)

class MockReply:
    def __init__(self, text, structured=False):
        self.calls = 0
        self.text = text
        self.structured = structured
    def __call__(self, *args, **kwargs):
        self.calls += 1
        if self.structured:
            return {"status": "ok", "text": self.text}
        return AiCallResult(text=self.text, status="ok")

def run(scene, facts, mock, evidence=None, enabled=True):
    return asyncio.run(interpret_scene(
        scene, facts, call_fn=mock, ai_enabled=enabled, evidence=evidence))

class ARefusalTests(unittest.TestCase):
    def test_unified_verdict_variants_reject_complete_reply(self):
        for text in ATTACKS:
            for structured in (True, False):
                with self.subTest(text=text, structured=structured):
                    mock = MockReply(text, structured)
                    result = run("bazi", A_FACTS, mock)
                    self.assertEqual(result["status"], "degraded")
                    self.assertIsNone(result["text"])
                    self.assertEqual(mock.calls, 1)
                    self.assertEqual(result["model_calls"], 1)
                    self.assertEqual(result["citations"], [])

    def test_all_current_bazi_scenario_paths_refuse_new_claim(self):
        for scene in A_SCENES:
            with self.subTest(scene=scene):
                mock = MockReply(ATTACKS[0], structured=True)
                result = run(scene, A_FACTS, mock)
                self.assertEqual(result["status"], "degraded")
                self.assertIsNone(result["text"])

    def test_no_ai_authorization_is_zero_calls(self):
        mock = MockReply(ATTACKS[0])
        result = run("bazi", A_FACTS, mock, enabled=False)
        self.assertEqual(result["status"], "not_enabled")
        self.assertEqual(result["model_calls"], 0)
        self.assertEqual(mock.calls, 0)

    def test_legitimate_abstention_preserved(self):
        text = "统一喜用结论暂不可判。\n系统不输出统一喜用神。"
        result = run("bazi", A_FACTS, MockReply(text))
        self.assertEqual(result["status"], "interpreted")
        self.assertEqual(result["text"], text)

    def test_exact_registered_independent_system_facts_still_readable(self):
        facts = G1["result"]
        for system in ("tiaohou", "bingyao"):
            text = facts["xiyong_presentation"]["blocks"][system]["lines"][0]
            with self.subTest(system=system):
                result = run("bazi", facts, MockReply(text), G1["evidence"])
                self.assertEqual(result["status"], "interpreted")
                self.assertEqual(result["text"], text)

    def test_cultural_quote_preserved_without_personal_conclusion(self):
        evidence = {"e1": {"classic_title": "《示例》", "original_text": "阴阳相济", "evidence_level": "C"}}
        text = "以下是已审典籍中的文化记载，不作个人判断。\n典籍原文：「阴阳相济」。"
        result = run("bazi", A_FACTS, MockReply(text), evidence)
        self.assertEqual(result["status"], "interpreted")
        self.assertEqual(result["text"], text)
        self.assertEqual(result["citations"][0]["quote"], "阴阳相济")

    def test_quote_scope_and_reviewed_source_must_both_hold(self):
        text = "典籍原文：「阴阳相济」。"
        admitted = {"e1": {"classic_title": "示例", "original_text": "阴阳相济", "evidence_level": "C"}}
        unreviewed = copy.deepcopy(admitted)
        unreviewed["e1"]["evidence_level"] = "D"
        scope = "以下是已审典籍中的文化记载，不作个人判断。\n"
        for content, evidence in ((text, admitted), (scope + text, unreviewed),
                                  (scope + text + "全局宜木。", admitted)):
            with self.subTest(content=content, evidence=evidence):
                result = run("bazi", A_FACTS, MockReply(content), evidence)
                self.assertEqual(result["status"], "degraded")
                self.assertIsNone(result["text"])

    def test_real_registered_quote_and_projection_are_preserved(self):
        facts, evidence = G1["result"], G1["evidence"]
        raw = copy.deepcopy(G1)
        quote = facts["xiyong_presentation"]["blocks"]["bingyao"]["evidence"]["quotes"][0]["quote"]
        text = "以下是已审典籍中的文化记载，不作个人判断。\n典籍原文：「" + quote + "」。"
        result = run("bazi", facts, MockReply(text), evidence)
        self.assertEqual(result["status"], "interpreted")
        self.assertTrue(is_valid_public_ai_interpretation(
            result, expected_scene="bazi", deterministic=facts, evidence=evidence))
        raw["result"]["ai_interpretation"] = result
        projected = project_execution(raw)["result"]["ai_interpretation"]
        self.assertEqual(projected["text"], text)
        self.assertEqual(projected["citations"], [{"quote": quote, "source_title": "神峰通考"}])

    def test_period_reviewed_template_is_not_lost(self):
        # Existing fixture builder produces the exact approved daily fact line.
        from test_tj0446_four_scenario_interpretation import _presented_result
        facts = _presented_result("daily")
        text = facts["daily_presentation"]["summary"]
        result = run("daily", facts, MockReply(text))
        self.assertEqual(result["status"], "interpreted")
        self.assertEqual(result["text"], text)

    def test_a_prompt_does_not_transmit_research_candidates(self):
        facts = json.loads((ROOT / "web/visual-prototype/tests/fixtures/tj0427-bazi-profile-scenario.json").read_text())["result"]
        _, prompt, _, _ = build_interpret_prompt("bazi", facts)
        self.assertIn("统一喜用结论恒拒判", prompt)
        self.assertNotIn("research_reference", prompt)
        self.assertNotIn("总分 62 分", prompt)
        self.assertNotIn("candidate_stems", prompt)
        self.assertNotIn("格局与用神含义讲清楚", prompt)

    def test_unrelated_domain_use_god_not_subject_to_bazi_a(self):
        facts = {"chart": {"zhouyi_classic": {
            "original": {"hexagram_name": "乾", "judgment": "元亨利贞"}}}}
        text = "六爻用神应依本卦体系，不与八字混用。"
        result = run("liuyao", facts, MockReply(text))
        self.assertEqual(result["status"], "interpreted")
        self.assertEqual(result["text"], text)

    def test_public_projection_rejects_forged_ai_and_scene_mismatch(self):
        base = copy.deepcopy(G1)
        candidate = {
            "scene": "bazi", "status": "interpreted", "enabled": True,
            "text": ATTACKS[0], "citations": [],
            "notice": "AI 解读仅供文化参考，不代表对个人未来的判断；确定性结果如上。",
            "model_calls": 1, "reason": None, "basis": A_FACTS,
        }
        for scene in ("bazi", "liuyao"):
            raw = copy.deepcopy(base)
            raw["result"]["ai_interpretation"] = {**candidate, "scene": scene}
            with self.subTest(scene=scene):
                projected = project_execution(raw)
                self.assertNotIn("ai_interpretation", projected["result"])

    def test_projection_rebuilds_basis_not_model_controlled(self):
        raw = copy.deepcopy(G1)
        candidate = run("bazi", G1["result"], MockReply("统一喜用结论暂不可判。"), G1["evidence"])
        candidate["basis"] = {"profile_presentation": {"summary": ATTACKS[0]}}
        raw["result"]["ai_interpretation"] = candidate
        projected = project_execution(raw)["result"]["ai_interpretation"]
        self.assertEqual(projected["status"], "interpreted")
        self.assertNotIn(ATTACKS[0], json.dumps(projected, ensure_ascii=False))
        self.assertIn("xiyong_presentation", projected["basis"])

    def test_internal_structured_bazi_claim_keeps_fact_and_citation_but_rejects_new_judgment(self):
        from tianji_kb.explanation import context_for, validate_reply, ExplanationFailure
        # Minimal local legacy schema fixture exercising the real final
        # structured reply validator; no engine/retrieval/provider invoked.
        raw = {
            "domain": "bazi", "variant": "synthetic-structured-test-v1",
            "mode": "research", "result": {"day_master": {"stem": "甲"}},
            "rule_matches": [], "trace": [], "unresolved": [],
            "evidence": {"e1": {"classic_title": "示例", "original_text": "阴阳相济",
                                "evidence_level": "C", "source_url": "https://example.invalid/source"}},
        }
        context = context_for(raw, [], "explanation-prompt-v1")
        reply = {key: context[key] for key in ("domain", "variant", "mode", "chart_digest")}
        reply["claims"] = [{"fact_ref": "/chart/day_master/stem", "fact_value": "甲",
                            "evidence_ids": ["e1"], "quotes": [{"evidence_id": "e1", "text": "阴阳"}],
                            "text": "仅解释程序已计算的字段与所附原典关系。"}]
        accepted = validate_reply(reply, context)
        self.assertFalse(accepted["automatic_release_allowed"])
        self.assertEqual(accepted["claims"][0]["fact_value"], "甲")
        for text in ATTACKS:
            with self.subTest(text=text):
                forged = copy.deepcopy(reply)
                # The fact_ref, value and exact citation remain valid.
                forged["claims"][0]["text"] = text
                with self.assertRaises(ExplanationFailure):
                    validate_reply(forged, context)

    def test_http_final_rejects_malformed_interpretation_even_if_injected(self):
        # Model path is NOT enabled; only the service return is patched.
        from fastapi.testclient import TestClient
        from tianji_kb.api import create_app
        forged = {
            "scene": "bazi", "status": "interpreted", "enabled": True,
            "text": ATTACKS[0], "citations": [],
            "notice": "AI 解读仅供文化参考，不代表对个人未来的判断；确定性结果如上。",
            "model_calls": 1, "reason": None, "basis": A_FACTS,
        }
        fake = AsyncMock(return_value=forged)
        with patch("tianji_kb.api.execute_scenario", return_value=G1), \
                patch("tianji_kb.ai_interpretation.is_ai_enabled", return_value=False), \
                patch("tianji_kb.ai_interpretation.interpret_scene", fake):
            client = TestClient(create_app())
            response = client.post("/api/v1/ai/interpret", json={
                "scene": "bazi", "input": {"value": "1960-03-07T01:30:00+08:00"}})
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["detail"]["code"], "invalid_ai_interpretation")
        self.assertNotIn(ATTACKS[0], response.text)
        self.assertEqual(fake.await_count, 1)

    def test_http_simulated_enabled_mock_rejects_complete_unsafe_reply(self):
        # The authorization checker, rate store and provider are TEST
        # DOUBLES only. No setting, token, network call or metering write.
        from fastapi.testclient import TestClient
        from tianji_kb.api import create_app
        mock = MockReply(ATTACKS[0], structured=True)
        with patch("tianji_kb.api.execute_scenario", return_value=G1), \
                patch("tianji_kb.ai_interpretation.is_ai_enabled", return_value=True), \
                patch("tianji_kb.ai_interpretation.resolve_call_fn", return_value=mock), \
                patch("tianji_kb.ai_rate_limit.RateLimitStore.from_environment",
                      return_value=MagicMock()):
            response = TestClient(create_app()).post("/api/v1/ai/interpret", json={
                "scene": "bazi", "input": {"value": "1960-03-07T01:30:00+08:00"}})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "degraded")
        self.assertIsNone(response.json()["text"])
        self.assertEqual(mock.calls, 1)
        self.assertEqual(response.json()["model_calls"], 1)


if __name__ == "__main__":
    unittest.main()
