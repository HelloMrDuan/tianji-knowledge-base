"""D4 user rate limiting (E0449): /api/v1/ai/interpret HTTP wiring.

Offline acceptance ONLY: requires the FastAPI stack (fastapi,
httpx, pydantic). NOT wired into public CI (validate.yml). Pure
limiter-contract coverage lives in test_tj0449_d4_rate_limit.py
and DOES run in public CI.

No real model is called anywhere here: the AI gate is enabled
only through mocks, the model call function is a fake, and the
deterministic execution is stubbed. ai_enabled stays False in
the real environment.
"""
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

from tianji_kb.api import create_app

_TOKEN = "http-test-token-00000000-0000-4000-8000-000000000001"

_CANNED_INTERPRETATION = {
    "api_version": "v1",
    "scene": "dream",
    "status": "interpreted",
    "enabled": True,
    "text": "synthetic interpretation",
    "citations": [],
    "notice": "",
    "model_calls": 1,
    "reason": None,
    "basis": {},
}

_CANNED_DREAM = {
    "mode": "research",
    "public_enabled": False,
    "ai_enabled": False,
    "chart_generated": False,
    "evidence": {},
}


def _fake_call_fn(prompt, system=None):
    return "synthetic"


class _EndpointBase(unittest.TestCase):
    def setUp(self):
        self._saved = {}
        for key in list(os.environ):
            if key.startswith("TIANJI_AI"):
                self._saved[key] = os.environ.pop(key)
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.dir = Path(self._tmp.name) / "rate-limit"
        os.environ["TIANJI_AI_RATE_LIMIT_DIR"] = str(self.dir)
        self.client = TestClient(create_app())
        self._patches = []
        # The deterministic dream lookup is stubbed in every test:
        # it needs the reviewed index, which this environment does
        # not have. The AI gate itself is only mocked in _enable_ai.
        self._patches.append(mock.patch(
            "tianji_kb.api.retrieve_dream_culture",
            return_value=dict(_CANNED_DREAM)))
        for patcher in self._patches:
            patcher.start()

    def tearDown(self):
        for patcher in reversed(self._patches):
            patcher.stop()
        for key in list(os.environ):
            if key.startswith("TIANJI_AI"):
                os.environ.pop(key, None)
        os.environ.update(self._saved)

    def _enable_ai(self):
        new_patches = [
            mock.patch(
                "tianji_kb.ai_interpretation.is_ai_enabled",
                return_value=True),
            mock.patch(
                "tianji_kb.ai_interpretation.resolve_call_fn",
                return_value=_fake_call_fn),
            mock.patch(
                "tianji_kb.ai_interpretation.interpret_scene",
                return_value=dict(_CANNED_INTERPRETATION)),
        ]
        self._patches.extend(new_patches)
        for patcher in new_patches:
            patcher.start()

    def _post_dream(self, token=None):
        headers = {} if token is None else {"X-Tianji-Anon": token}
        return self.client.post(
            "/api/v1/ai/interpret",
            json={"scene": "dream", "dream_text": "梦见一条蛇在河边"},
            headers=headers,
        )


class EndpointWiringTest(_EndpointBase):
    def test_ai_disabled_needs_no_token_and_touches_no_store(self):
        response = self._post_dream(token=None)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "not_enabled")
        self.assertEqual(list(self.dir.rglob("*")), [])

    def test_enabled_first_call_ok_second_same_scene_is_429(self):
        self._enable_ai()
        first = self._post_dream(token=_TOKEN)
        self.assertEqual(first.status_code, 200)
        self.assertEqual(first.json()["status"], "interpreted")
        second = self._post_dream(token=_TOKEN)
        self.assertEqual(second.status_code, 429)
        self.assertEqual(
            second.json()["detail"]["code"], "rate_limit_scene_exceeded")

    def test_enabled_daily_cap_is_429(self):
        os.environ["TIANJI_AI_RATE_LIMIT_DAILY"] = "1"
        os.environ["TIANJI_AI_RATE_LIMIT_PER_SCENE_DAILY"] = "5"
        self._enable_ai()
        first = self._post_dream(token=_TOKEN)
        self.assertEqual(first.status_code, 200)
        second = self._post_dream(token=_TOKEN)
        self.assertEqual(second.status_code, 429)
        self.assertEqual(
            second.json()["detail"]["code"], "rate_limit_daily_exceeded")

    def test_enabled_missing_token_is_422(self):
        self._enable_ai()
        response = self._post_dream(token=None)
        self.assertEqual(response.status_code, 422)
        self.assertEqual(
            response.json()["detail"]["code"],
            "rate_limit_identity_missing")

    def test_enabled_global_daily_cap_is_429(self):
        os.environ["TIANJI_AI_RATE_LIMIT_GLOBAL_DAILY"] = "1"
        self._enable_ai()
        first = self._post_dream(token=_TOKEN)
        self.assertEqual(first.status_code, 200)
        second = self._post_dream(
            token="http-test-token-00000000-0000-4000-8000-000000000002")
        self.assertEqual(second.status_code, 429)
        self.assertEqual(
            second.json()["detail"]["code"],
            "rate_limit_global_daily_exceeded")

    def test_enabled_hard_budget_is_503(self):
        os.environ["TIANJI_AI_RATE_LIMIT_TOTAL_MAX"] = "1"
        self._enable_ai()
        first = self._post_dream(token=_TOKEN)
        self.assertEqual(first.status_code, 200)
        second = self._post_dream(
            token="http-test-token-00000000-0000-4000-8000-000000000002")
        self.assertEqual(second.status_code, 503)
        self.assertEqual(
            second.json()["detail"]["code"],
            "rate_limit_hard_budget_exceeded")

    def test_enabled_broken_store_is_503(self):
        blocker = Path(self._tmp.name) / "blocker"
        blocker.write_text("not a directory", encoding="utf-8")
        os.environ["TIANJI_AI_RATE_LIMIT_DIR"] = str(blocker)
        self._enable_ai()
        response = self._post_dream(token=_TOKEN)
        self.assertEqual(response.status_code, 503)
        self.assertEqual(
            response.json()["detail"]["code"], "rate_limit_unavailable")


if __name__ == "__main__":
    unittest.main()
