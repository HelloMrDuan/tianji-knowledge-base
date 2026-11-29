"""TJ-031.20 / E0428 coordinator integration: Lane A <-> Lane B seam.

Proves the real wiring, not mocks: Lane B's interpretation layer
resolves Lane A's real ``complete_text`` and delegates its
enablement gate to Lane A's real ``is_ai_enabled`` (the contract
name — resolving any other name would leave the gate permanently
closed even after authorization).

No real model is called anywhere here: the gate is closed in this
environment (no authorization record exists), and the enabled-path
probe runs against a manager with no key configured, so it fails
closed locally in <1s with no network call.
"""
import asyncio
import unittest
from unittest import mock

from tianji_kb import ai_call_manager as manager
from tianji_kb.ai_interpretation import (
    interpret_scene,
    is_ai_enabled,
    resolve_call_fn,
)

_BAZI_FACTS = {
    "profile_presentation": {"summary": "甲木生于寅月，身旺。"},
    "strength_presentation": {"display_state": "public_result"},
}


class IntegrationTest(unittest.IsolatedAsyncioTestCase):
    def test_resolve_call_fn_returns_real_manager_complete_text(self):
        self.assertIs(resolve_call_fn(), manager.complete_text)

    def test_gate_closed_by_default_in_this_environment(self):
        self.assertFalse(is_ai_enabled())

    def test_gate_delegates_to_manager_checker(self):
        # The seam this file exists to pin: B must ask A's
        # ``is_ai_enabled``. A checker returning True must open the
        # gate; False must close it. (Before the coordinator fix, B
        # looked up a nonexistent ``is_enabled`` and the gate could
        # never open.)
        with mock.patch.object(manager, "is_ai_enabled",
                               return_value=True):
            self.assertTrue(is_ai_enabled())
        with mock.patch.object(manager, "is_ai_enabled",
                               return_value=False):
            self.assertFalse(is_ai_enabled())

    async def test_disabled_path_with_real_manager_makes_zero_calls(self):
        calls = []
        real = resolve_call_fn()

        def counting(prompt, *, system=None, max_tokens=384,
                     timeout_s=20.0):
            calls.append(prompt)
            return real(prompt, system=system, max_tokens=max_tokens,
                        timeout_s=timeout_s)

        result = await interpret_scene(
            "bazi", _BAZI_FACTS, call_fn=counting,
            ai_enabled=is_ai_enabled())
        self.assertEqual(result["status"], "not_enabled")
        self.assertEqual(result["model_calls"], 0)
        self.assertEqual(calls, [])

    async def test_enabled_path_without_key_degrades_without_network(self):
        # Gate forced open in-process only (no authorization record
        # is created). The manager has no key here, so the one
        # attempt fails closed locally: degraded, no model text,
        # exactly one counted attempt, no exception.
        result = await interpret_scene(
            "bazi", _BAZI_FACTS, call_fn=resolve_call_fn(),
            ai_enabled=True)
        self.assertEqual(result["status"], "degraded")
        self.assertEqual(result["model_calls"], 1)
        self.assertIsNone(result["text"])
        self.assertEqual(result["basis"]["profile_presentation"],
                         _BAZI_FACTS["profile_presentation"])
