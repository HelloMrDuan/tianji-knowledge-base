"""TJ-031.20 / E0428 Lane B: AI interpretation HTTP endpoints.

- GET /api/v1/ai/status: read-only vendor status, honest when the
  manager is absent, never invents values, never calls a model.
- POST /api/v1/ai/interpret: AI interprets only; the deterministic
  payload is re-executed server-side from scene + input. The gate is
  closed in this checkout (no valid authorization record), so every
  live path returns the honest ``not_enabled`` shape with zero model
  calls.

The audited retrieval / scenario execution are patched at the test
boundary (``tianji_kb.api.retrieve_dream_culture`` /
``execute_scenario`` / ``execute``) because the production runtime
cannot be built from the public checkout alone (the sealed Canonical
data is absent locally); the real retrieve() / execute paths are
covered by the existing API tests in private CI. The endpoint code
under test is real. No real model is called anywhere here.
"""
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from tianji_kb.api import create_app
from tianji_kb.public_projection import project_execution

EVIDENCE_ID = "e1-test-id"


def _retrieval_fixture():
    return {
        "domain": "dream",
        "variant": "traditional",
        "mode": "research",
        "public_enabled": False,
        "ai_enabled": False,
        "chart_generated": False,
        "matched_interpretations": [{
            "term_id": "dream.term.death",
            "symbol": "死",
            "scene": "见人死自死",
            "source": "周公解梦",
            "locator": "卷一·死生章",
            "original_text_short_quote": "见人死自死皆吉",
            "interpretation": "见人死自死皆吉",
            "interpretation_type": "traditional",
            "limitations": [],
            "confidence": "C",
            "cultural_context": "",
            "evidence_level": "C",
            "evidence_ids": [EVIDENCE_ID],
            "personal_prediction": False,
        }],
        "evidence": {
            EVIDENCE_ID: {
                "classic_title": "周公解梦",
                "original_text": "见人死自死皆吉",
                "evidence_level": "C",
            },
        },
        "limitations": ["仅展示已审核传统占梦条目。"],
        "unreviewed_input_topics": [],
    }


def _scenario_fixture():
    return {
        "scenario_id": "bazi-profile",
        "status": "production",
        "public_release": True,
        "deterministic": True,
        "result": {
            "profile_presentation": {"summary": "甲木生于寅月"},
            "strength_presentation": {"display_state": "public_result"},
        },
        "rule_matches": [],
        "trace": [],
        "evidence": {},
        "warnings": [],
        "limitations": [],
    }


def _liuyao_fixture():
    return {
        "domain": "liuyao",
        "variant": "jingfang-eight-palaces-v1",
        "mode": "production",
        "result": {
            "zhouyi_classic": {
                "original": {"hexagram_name": "乾", "judgment": "元亨利贞"},
                "changed": {"hexagram_name": "姤", "judgment": "女壮，勿用取女"},
            },
        },
        "rule_matches": [],
        "trace": [],
        "evidence": {},
        "scope": "liuyao",
        "unresolved": [],
    }


class AiStatusTest(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(create_app(), raise_server_exceptions=False)

    def test_status_is_read_only_and_honest(self):
        response = self.client.get("/api/v1/ai/status")
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["api_version"], "v1")
        # Gate closed in this checkout: no valid authorization record.
        self.assertFalse(body["ai_enabled"])
        self.assertIsInstance(body["vendor_available"], bool)
        self.assertIsInstance(body["vendors"], list)
        self.assertIsInstance(body["message"], str)
        self.assertTrue(body["message"])
        # No secrets ever leak through the status endpoint: each vendor
        # entry carries only the allowlisted, secret-free summary keys.
        allowed = {"name", "access_ok", "models", "quota", "balance",
                   "expiry", "notes"}
        for vendor in body["vendors"]:
            self.assertTrue(set(vendor) <= allowed, vendor)
            self.assertNotIn("api_key", vendor)
            self.assertNotIn("key", vendor)


class AiInterpretHttpTest(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(create_app(), raise_server_exceptions=False)

    def test_dream_not_enabled_with_real_endpoint_and_patched_retrieval(self):
        with patch("tianji_kb.api.retrieve_dream_culture",
                   return_value=_retrieval_fixture()):
            response = self.client.post(
                "/api/v1/ai/interpret",
                json={"scene": "dream", "dream_text": "我梦见有人死了"})
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["scene"], "dream")
        self.assertEqual(body["status"], "not_enabled")
        self.assertFalse(body["enabled"])
        self.assertEqual(body["model_calls"], 0)
        self.assertIsNone(body["text"])
        self.assertEqual(body["citations"], [])
        self.assertIn("尚未启用", body["notice"])
        # Basis carries the audited elements, nothing else.
        self.assertEqual(len(body["basis"]["elements"]), 1)
        self.assertEqual(body["basis"]["elements"][0]["scene"], "见人死自死")

    def test_bazi_not_enabled_with_patched_execution(self):
        with patch("tianji_kb.api.execute_scenario",
                   return_value=_scenario_fixture()):
            response = self.client.post(
                "/api/v1/ai/interpret",
                json={"scene": "bazi",
                      "input": {"value": "2000-01-07T12:00:00+08:00"}})
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["scene"], "bazi")
        self.assertEqual(body["status"], "not_enabled")
        self.assertEqual(body["model_calls"], 0)
        self.assertEqual(body["basis"]["profile_presentation"],
                         {"summary": "甲木生于寅月"})

    def test_liuyao_not_enabled_with_patched_execution(self):
        with patch("tianji_kb.api.execute",
                   return_value=_liuyao_fixture()):
            response = self.client.post(
                "/api/v1/ai/interpret",
                json={"scene": "liuyao",
                      "input": {"value": "2000-01-07T12:00:00+08:00",
                                "yao_values": [7, 7, 7, 7, 7, 9]}})
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["scene"], "liuyao")
        self.assertEqual(body["status"], "not_enabled")
        self.assertEqual(body["model_calls"], 0)
        self.assertIn("元亨利贞",
                      str(body["basis"]["zhouyi_classic"]))

    def test_unknown_scene_rejected(self):
        # TJ-031.36 (E0446): monthly is wired now, so the unknown-scene
        # example moves to liuyue, which remains an unregistered scheme.
        response = self.client.post(
            "/api/v1/ai/interpret", json={"scene": "liuyue"})
        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json()["detail"]["code"],
                         "unsupported_ai_scene")

    def test_dream_text_too_short_rejected(self):
        response = self.client.post(
            "/api/v1/ai/interpret", json={"scene": "dream", "dream_text": "x"})
        self.assertEqual(response.status_code, 422)

    def test_scenario_without_input_rejected(self):
        response = self.client.post(
            "/api/v1/ai/interpret", json={"scene": "bazi"})
        self.assertEqual(response.status_code, 422)

    def test_no_store_cache_header(self):
        with patch("tianji_kb.api.retrieve_dream_culture",
                   return_value=_retrieval_fixture()):
            response = self.client.post(
                "/api/v1/ai/interpret",
                json={"scene": "dream", "dream_text": "我梦见有人死了"})
        self.assertEqual(response.headers.get("Cache-Control"), "no-store")


class AiProjectionTest(unittest.TestCase):
    def _envelope(self, scenario_id, ai_value):
        data = _scenario_fixture()
        data["scenario_id"] = scenario_id
        data["result"] = dict(data["result"])
        if ai_value is not None:
            data["result"]["ai_interpretation"] = ai_value
        return data

    def _valid_ai(self):
        return {
            "scene": "bazi", "status": "not_enabled", "enabled": False,
            "text": None, "citations": [],
            "notice": "AI 解读尚未启用。确定性结果不受影响。",
            "model_calls": 0, "reason": None,
            "basis": {"profile_presentation": {"summary": "甲木生于寅月"}},
        }

    def test_valid_ai_interpretation_survives_on_its_scenario(self):
        projected = project_execution(
            self._envelope("bazi-profile", self._valid_ai()))
        self.assertEqual(projected["result"]["ai_interpretation"]["status"],
                         "not_enabled")

    def test_forged_ai_interpretation_is_stripped(self):
        forged = self._valid_ai()
        forged["internal_trace"] = "leak"
        projected = project_execution(
            self._envelope("bazi-profile", forged))
        self.assertNotIn("ai_interpretation", projected["result"])

    def test_ai_interpretation_stripped_from_other_scenarios(self):
        # TJ-031.36 (E0446): daily carries an interpretation now, so
        # the negative example moves to question, which still may not.
        projected = project_execution(
            self._envelope("question", self._valid_ai()))
        self.assertNotIn("ai_interpretation", projected["result"])

    def test_absent_ai_interpretation_stays_absent(self):
        projected = project_execution(self._envelope("bazi-profile", None))
        self.assertNotIn("ai_interpretation", projected["result"])


if __name__ == "__main__":
    unittest.main()
