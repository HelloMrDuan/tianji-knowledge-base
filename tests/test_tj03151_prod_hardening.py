"""TJ-031.51 (E0460) production hardening batch, offline only.

Four audit P2 items, zero real calls, ai_enabled stays off:
1. Narrative duplicated prefix dedup (presentation only).
2. Baseline security response headers on the API layer.
3. Docker log rotation in repo deploy config (preview compose +
   generated stable override).
4. Response-body caps on the uncapped external reads (Simular
   client, vendor status probe); model_client / streamed chat
   already capped at MAX_RESPONSE_BYTES and stay untouched.
"""
import asyncio
import copy
import pathlib
import unittest

import httpx
from fastapi.testclient import TestClient

from tianji_kb import ai_call_manager as manager
from tianji_kb.ai_simular import SimularClient, SimularError
from tianji_kb.api import create_app
from tianji_kb.bazi_combination_engine import combine
from tianji_kb.cross_layer_narrative import build_cross_layer_narrative
from tianji_kb.model_client import MAX_RESPONSE_BYTES

ROOT = pathlib.Path(__file__).resolve().parents[1]

# Engine reason verbatim (bazi_combination_engine model-treatment
# conclusion): it opens with its own prefix.
_MODEL_REASON = (
    "现代模型口径：此类关系（冲）在原局现代模型内只记录作用条件与局限，"
    "不作调整；跨层冲/害/合的实际效力仍未裁定，本条只陈述模型处理"
    "口径，不作跨层效力断言。"
)
_NORMAL_REASON = "流年干丙在原局调候序列中，只记存在性事实。"


def _narrative_with(conclusions):
    rows = [{"candidate_ganzhi": g, "period_index": i + 1}
            for i, g in enumerate(
                ["癸未", "甲申", "乙酉", "丙戌",
                 "丁亥", "戊子", "己丑", "庚寅"])]
    combination = combine(
        ["庚午", "壬午", "辛亥", "壬辰"], "辛", rows, 2026)
    combination = copy.deepcopy(combination)
    combination["effects"]["conditional_effects"] = [
        {"relation_id": "r1", "conclusions": conclusions}]
    combination["effects"]["conditional_count"] = 1
    return build_cross_layer_narrative(combination, None,
                                       target_year=2026)


def _conditional_texts(narrative):
    return [s["text"] for p in narrative["paragraphs"]
            for s in p["sentences"]
            if s["template"] == "conditional_existence"]


class NarrativeDedupTests(unittest.TestCase):
    def test_model_treatment_prefix_not_duplicated(self):
        narrative = _narrative_with([{
            "verdict": "model_treatment_recorded_only",
            "reason": _MODEL_REASON}])
        self.assertEqual(_conditional_texts(narrative),
                         [_MODEL_REASON])
        self.assertNotIn("现代模型处理口径：现代模型口径：",
                         _conditional_texts(narrative)[0])

    def test_normal_sentence_byte_identical(self):
        narrative = _narrative_with([{
            "verdict": "stem_matches_natal_tiaohou_sequence",
            "reason": _NORMAL_REASON}])
        self.assertEqual(_conditional_texts(narrative),
                         ["调候序列对照：" + _NORMAL_REASON])


class SecurityHeaderTests(unittest.TestCase):
    def test_baseline_headers_on_api_response(self):
        client = TestClient(create_app())
        response = client.get("/api/v1/scenarios")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.headers["x-content-type-options"], "nosniff")
        self.assertEqual(
            response.headers["x-frame-options"], "SAMEORIGIN")
        self.assertEqual(response.headers["referrer-policy"],
                         "strict-origin-when-cross-origin")
        self.assertIn("camera=()",
                      response.headers["permissions-policy"])


class LogRotationConfigTests(unittest.TestCase):
    def test_preview_compose_caps_logs(self):
        text = (ROOT / "scripts" / "deploy-preview-compose.yml"
                ).read_text(encoding="utf-8")
        self.assertIn("logging:", text)
        self.assertIn('max-size: "10m"', text)
        self.assertIn('max-file: "3"', text)

    def test_stable_override_caps_api_and_web_logs(self):
        text = (ROOT / "scripts" / "deploy-agent-tj.sh"
                ).read_text(encoding="utf-8")
        override = text.split("ensure_api_db_override() {", 1)[1]
        override = override.split("\nEOF", 1)[0]
        self.assertIn("tianji-api:", override)
        self.assertIn("tianji-web:", override)
        self.assertEqual(override.count('max-size: "10m"'), 2)
        self.assertEqual(override.count('max-file: "3"'), 2)


def _simular_client(handler):
    return SimularClient(
        {"endpoint": "https://simular.invalid", "key": "test-only",
         "model": "auto", "timeout": 5},
        transport=httpx.MockTransport(handler))


class ResponseCapTests(unittest.TestCase):
    def test_simular_oversized_body_fails_closed(self):
        big = b'{"pad":"' + b"x" * MAX_RESPONSE_BYTES + b'"}'
        client = _simular_client(
            lambda request: httpx.Response(200, content=big))
        with self.assertRaises(SimularError) as ctx:
            asyncio.run(client.list_models())
        self.assertEqual(ctx.exception.code, "invalid_response")

    def test_simular_normal_body_unchanged(self):
        client = _simular_client(lambda request: httpx.Response(
            200, json={"data": [{"id": "auto"}]}))
        payload = asyncio.run(client.list_models())
        self.assertEqual(payload, {"data": [{"id": "auto"}]})

    def test_probe_oversized_body_rejected(self):
        big = b'{"pad":"' + b"x" * MAX_RESPONSE_BYTES + b'"}'
        transport = httpx.MockTransport(
            lambda request: httpx.Response(200, content=big))
        with httpx.Client(transport=transport) as client:
            with self.assertRaises(ValueError):
                manager._get_json_capped(
                    client, "https://vendor.invalid/models", {})

    def test_probe_normal_body_unchanged(self):
        transport = httpx.MockTransport(lambda request: httpx.Response(
            200, json={"data": [{"id": "m1"}]}))
        with httpx.Client(transport=transport) as client:
            status, payload = manager._get_json_capped(
                client, "https://vendor.invalid/models", {})
        self.assertEqual(status, 200)
        self.assertEqual(payload, {"data": [{"id": "m1"}]})


if __name__ == "__main__":
    unittest.main()
