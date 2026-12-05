"""TJ-031.20 / E0428 Lane B: AI interpretation gate behaviour.

The enablement gate is the whole point of this file: with no
``call_fn`` or with AI disabled, the service returns the honest
``not_enabled`` shape and makes ZERO model calls. With AI enabled
exactly one call is made through the injected callable.

No real model is called anywhere here: every provider interaction
is a clearly labelled local TEST DOUBLE (a mock ``call_fn``). The
mock returns fixed text; it never contacts a vendor.
"""
import asyncio
import unittest

from tianji_kb.ai_interpretation import (
    AiCallResult,
    interpret_scene,
    is_ai_enabled,
)


# --- Labelled test doubles (mock model, never a real call) ----------

def _sync_mock_ok(prompt, *, system=None, max_tokens=384, timeout_s=20.0):
    return AiCallResult(text="这是对已算结果的文化解读。", status="ok")


class _CountingMock:
    """Test double: counts calls and returns fixed text."""

    def __init__(self, text="这是对已算结果的文化解读。"):
        self.calls = []
        self.text = text

    async def __call__(self, prompt, *, system=None, max_tokens=384,
                       timeout_s=20.0):
        self.calls.append(prompt)
        return AiCallResult(text=self.text, status="ok")


_BAZI_FACTS = {
    "profile_presentation": {"summary": "甲木生于寅月，身旺。"},
    "strength_presentation": {"display_state": "public_result"},
}


class GateTest(unittest.IsolatedAsyncioTestCase):
    async def test_no_call_fn_means_not_enabled_zero_calls(self):
        result = await interpret_scene(
            "bazi", _BAZI_FACTS, call_fn=None, ai_enabled=True)
        self.assertEqual(result["status"], "not_enabled")
        self.assertFalse(result["enabled"])
        self.assertEqual(result["model_calls"], 0)
        self.assertIsNone(result["text"])
        self.assertEqual(result["basis"]["profile_presentation"],
                         _BAZI_FACTS["profile_presentation"])

    async def test_ai_disabled_means_not_enabled_mock_never_called(self):
        mock = _CountingMock()
        result = await interpret_scene(
            "bazi", _BAZI_FACTS, call_fn=mock, ai_enabled=False)
        self.assertEqual(result["status"], "not_enabled")
        self.assertEqual(result["model_calls"], 0)
        self.assertEqual(mock.calls, [])

    async def test_gate_closed_by_default_in_this_environment(self):
        # No valid user authorization record exists in this checkout,
        # so Lane A's gate reports disabled.
        self.assertFalse(is_ai_enabled())

    async def test_enabled_path_makes_exactly_one_call(self):
        mock = _CountingMock()
        result = await interpret_scene(
            "bazi", _BAZI_FACTS, call_fn=mock, ai_enabled=True)
        self.assertEqual(result["status"], "interpreted")
        self.assertTrue(result["enabled"])
        self.assertEqual(result["model_calls"], 1)
        self.assertEqual(len(mock.calls), 1)
        self.assertEqual(result["text"], "这是对已算结果的文化解读。")

    async def test_sync_call_fn_is_accepted(self):
        result = await interpret_scene(
            "bazi", _BAZI_FACTS, call_fn=_sync_mock_ok, ai_enabled=True)
        self.assertEqual(result["status"], "interpreted")
        self.assertEqual(result["model_calls"], 1)

    async def test_model_failure_degrades_and_keeps_deterministic(self):
        async def failing(prompt, *, system=None, max_tokens=384,
                          timeout_s=20.0):
            return AiCallResult(text=None, status="error",
                                error="provider_timeout")

        result = await interpret_scene(
            "bazi", _BAZI_FACTS, call_fn=failing, ai_enabled=True)
        self.assertEqual(result["status"], "degraded")
        self.assertIsNone(result["text"])
        self.assertEqual(result["model_calls"], 1)
        # The deterministic result stays intact beside the notice.
        self.assertEqual(result["basis"]["profile_presentation"],
                         _BAZI_FACTS["profile_presentation"])
        self.assertIn("确定性结果不受影响", result["notice"])

    async def test_model_exception_degrades(self):
        async def raising(prompt, *, system=None, max_tokens=384,
                          timeout_s=20.0):
            raise RuntimeError("transport down")

        result = await interpret_scene(
            "bazi", _BAZI_FACTS, call_fn=raising, ai_enabled=True)
        self.assertEqual(result["status"], "degraded")
        self.assertIsNone(result["text"])

    async def test_unknown_scene_raises(self):
        # TJ-031.36 (E0446): monthly is wired now; the unknown-scene
        # example moves to liuyue, which remains unregistered.
        with self.assertRaises(ValueError):
            await interpret_scene("liuyue", {}, call_fn=None,
                                  ai_enabled=False)

    async def test_dream_without_reviewed_elements_makes_no_call(self):
        mock = _CountingMock()
        retrieval = {"domain": "dream", "matched_interpretations": [],
                     "evidence": {}, "limitations": []}
        result = await interpret_scene(
            "dream", retrieval, call_fn=mock, ai_enabled=True,
            dream_text="我做了一个梦")
        self.assertEqual(result["status"], "degraded")
        self.assertEqual(result["model_calls"], 0)
        self.assertEqual(mock.calls, [])


if __name__ == "__main__":
    unittest.main()
