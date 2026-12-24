"""Trusted-machine only. Real public response via ASGI, no network or AI.
accept_offline discovers this automatically; do not add to public CI.
This is descriptive structural coverage, NOT scientific accuracy or browser acceptance.
"""
import json
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
from scenario_matrix_helpers import fixtures, scenario_input, SCENARIOS, Metric
from tianji_kb.api import create_app

class ForbiddenProvider:
    def __init__(self):
        self.calls = 0

    async def explain(self, context):
        self.calls += 1
        raise AssertionError("provider invocation prohibited in matrix")

class TrustedScenarioMatrixTests(unittest.TestCase):
    def test_shared_tiaohou_quote_regression_real_api(self):
        # Fixture 13 previously returned 422 from the presentation builder;
        # compatibility hit the same chart as A (13) and B (6). Keep all
        # original inputs unchanged and assert the public boundary itself.
        provider = ForbiddenProvider()
        with patch.dict("os.environ", {"TIANJI_AI_AUTHORIZATION_PATH": ""}), \
             TestClient(create_app(provider=provider,
                                   admin_role_tokens={}, admin_read_token=""),
                        raise_server_exceptions=False) as client, \
             patch("socket.socket.connect", side_effect=AssertionError("network forbidden")) as connect:
            self.assertEqual(client.get("/health").status_code, 200)
            self.assertIs(client.get("/api/v1/ai/status").json().get("ai_enabled"), False)
            cases = [("bazi-profile", 12), ("career", 12), ("life", 12),
                     ("compatibility", 12), ("compatibility", 5)]
            for scene, i in cases:
                with self.subTest(scene=scene, fixture=i + 1):
                    response = client.post("/api/v1/scenarios/public", json={
                        "scenario_id": scene, "input": scenario_input(scene, i)})
                    self.assertEqual(response.status_code, 200)
                    data = response.json()
                    self.assertEqual(data["scenario_id"], scene)
                    self.assertIs(data["deterministic"], True)
                    metric = Metric()
                    metric.observe(scene, response.status_code, data)
                    self.assertEqual(metric.summary()["missing_structural_facts"], 0)
                    if scene != "compatibility":
                        presentation = data["result"]["xiyong_presentation"]
                        self.assertIsNone(presentation["unified_verdict"])
                        self.assertIs(presentation["ai_enabled"], False)
            self.assertEqual(provider.calls, 0)
            connect.assert_not_called()

    def test_30_births_across_all_natal_scenarios(self):
        # TestClient context starts its internal event-loop sockets before blocking
        # outbound connects. All requests below are ASGI transport, never HTTP.
        provider = ForbiddenProvider()
        with patch.dict("os.environ", {"TIANJI_AI_AUTHORIZATION_PATH": ""}), \
             TestClient(create_app(provider=provider,
                                   admin_role_tokens={}, admin_read_token=""),
                        raise_server_exceptions=False) as client, \
             patch("socket.socket.connect", side_effect=AssertionError("network forbidden")) as connect:
            self.assertEqual(client.get("/health").status_code, 200,
                             "reviewed runtime required; no public substitute")
            self.assertIs(client.get("/api/v1/ai/status").json().get("ai_enabled"), False)
            reports = {}
            for scene in SCENARIOS:
                metric = Metric()
                for i in range(len(fixtures())):
                    response = client.post("/api/v1/scenarios/public", json={
                        "scenario_id": scene, "input": scenario_input(scene, i)})
                    data = response.json() if response.status_code == 200 else {}
                    if response.status_code == 200:
                        self.assertEqual(data.get("scenario_id"), scene)
                        self.assertIs(data.get("deterministic"), True)
                    metric.observe(scene, response.status_code, data)
                bad = client.post("/api/v1/scenarios/public",
                                  json={"scenario_id": scene, "input": {}})
                metric.observe(scene, bad.status_code, {}, expected=422)
                reports[scene] = metric.summary()
            # Non-natal scenes: a fixed question and reviewed/unreviewed dreams.
            # Distinct independently of natal case counts.
            extra = {}
            q = client.post("/api/v1/scenarios/public", json={"scenario_id":"question",
                "input":{"value":"2000-01-07T12:00:00+08:00", "yao_values":[9,7,7,7,7,7]}})
            extra["question_http"] = q.status_code
            if q.status_code == 200:
                self.assertIs(q.json().get("deterministic"), True)
            dream_status = []
            for dream in ("我梦见一条蛇咬住我的手", "我梦见一个抽象无形的奇怪符号"):
                response = client.post("/api/v1/dream/interpret", json={"dream_text":dream})
                dream_status.append(response.status_code)
                if response.status_code == 200:
                    content = response.json()
                    self.assertIs(content.get("ai_enabled"), False)
                    self.assertIs(content.get("personal_prediction"), False)
                    self.assertEqual(content.get("ai_interpretation", {}).get("status"), "not_enabled")
            extra["dream_http"] = dream_status
            print("SCENARIO_MATRIX_AGGREGATE " + json.dumps({
                "birth_inputs": 30, "scenarios": reports, "separate_controls": extra,
                "claim": "structural coverage; not prediction accuracy"}, ensure_ascii=False))
            for scene, summary in reports.items():
                with self.subTest(scene=scene):
                    self.assertEqual(summary["http_status"].get("200"), 30)
                    self.assertEqual(summary["expected_rejections"], 1)
                    self.assertEqual(summary["unexpected"], 0)
                    self.assertEqual(summary["missing_structural_facts"], 0)
            self.assertEqual(extra["question_http"], 200)
            self.assertEqual(extra["dream_http"], [200, 200])
            self.assertEqual(provider.calls, 0)
            connect.assert_not_called()
