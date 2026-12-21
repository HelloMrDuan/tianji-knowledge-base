"""TJ-031.53/E0462 AI-readiness P2 batch (offline only).

Four audit P2 items: vendor-registry drift, metering audit
completeness, D4 judge-before-charge refund, Simular abort
wiring. Mock/fake transports only; zero real calls, AI off.
"""
import asyncio
import os
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

from tianji_kb.ai_metering import MeterStore, record_metered_call
from tianji_kb.ai_rate_limit import RateLimitConfig, RateLimitStore
from tianji_kb.ai_simular import SimularProvider, SimularSessionStore
from tianji_kb.ai_vendor_config import (
    DEFAULT_FAILOVER_ORDER,
    failover_order,
    get_vendor,
    list_vendors,
    load_vendor_settings,
    primary_vendor_name,
)
from tianji_kb.explanation import ExplanationFailure

_TOKEN = "anon-token-00000000-0000-4000-8000-000000000053"
_DAY = datetime(2026, 12, 21, 10, 0, tzinfo=timezone.utc)


class _CleanEnv(unittest.TestCase):
    def setUp(self):
        self._saved = {}
        for key in list(os.environ):
            if key.startswith("TIANJI_AI"):
                self._saved[key] = os.environ.pop(key)
        self.addCleanup(self._restore)

    def _restore(self):
        for key in list(os.environ):
            if key.startswith("TIANJI_AI"):
                os.environ.pop(key)
        os.environ.update(self._saved)


class RegistryDriftTests(_CleanEnv):
    def test_qiniu_registered_but_disabled_price_not_pinned(self):
        vendor = get_vendor("qiniu")
        self.assertIsNotNone(vendor)
        self.assertFalse(vendor.enabled)
        self.assertEqual(
            vendor.pinned_model, "deepseek/deepseek-v4-flash"
        )
        self.assertIn("NOT pinned", vendor.notes)
        self.assertIn("DISABLED", vendor.notes)
        self.assertNotIn("qiniu", failover_order())
        with patch.dict(
            os.environ, {"TIANJI_AI_KEY_QINIU": "test-only-qiniu"}
        ):
            with self.assertRaises(ExplanationFailure):
                load_vendor_settings("qiniu")

    def test_zhipu_notes_current_and_still_disabled(self):
        vendor = get_vendor("zhipu-glm")
        self.assertFalse(vendor.enabled)
        self.assertIn("Paused by the user 2026-12-03", vendor.notes)
        self.assertNotIn("Blocked on key", vendor.notes)
        self.assertNotIn("zhipu-glm", failover_order())

    def test_amd_not_default_primary(self):
        self.assertEqual(
            DEFAULT_FAILOVER_ORDER,
            ("internai-duanyan", "amd-token-factory"),
        )
        self.assertEqual(primary_vendor_name(), "internai-duanyan")
        amd = get_vendor("amd-token-factory")
        duanyan = get_vendor("internai-duanyan")
        self.assertGreater(
            amd.failover_priority, duanyan.failover_priority
        )
        self.assertIn("production load prohibited", amd.notes)

    def test_duanyan_no_dead_pin_reference(self):
        vendor = get_vendor("internai-duanyan")
        self.assertEqual(
            vendor.pinned_model, "deepseek-v4.1-flash-1017"
        )
        self.assertNotIn(
            "candidate deepseek-v4.1-flash-1017", vendor.notes
        )
        names = [v.name for v in list_vendors()]
        self.assertEqual(names[0], "internai-duanyan")
        self.assertEqual(names[-1], "qiniu")


class MeteringAuditTests(unittest.TestCase):
    def test_failure_and_success_rows_complete(self):
        store = MeterStore()
        record_metered_call(
            provider="internai-duanyan",
            model="deepseek-v4.1-flash-1017",
            prompt_tokens=0, completion_tokens=0, latency_ms=12,
            error="provider_failed", quota_kind="free_monthly_mo",
            store=store,
        )
        record_metered_call(
            provider="amd-token-factory",
            model="DeepSeek-V4-Flash",
            prompt_tokens=1000, completion_tokens=500,
            latency_ms=30, error=None,
            quota_kind="free_daily_pts", store=store,
        )
        rows = store.records()
        self.assertEqual(len(rows), 2)
        failure, success = rows
        self.assertEqual(failure.outcome, "error")
        self.assertEqual(failure.error, "provider_failed")
        self.assertEqual(failure.provider, "internai-duanyan")
        self.assertFalse(failure.cost_known)
        self.assertIsNone(failure.cost)
        self.assertEqual(success.outcome, "success")
        self.assertTrue(success.cost_known)
        self.assertGreater(success.cost, 0)
        summary = store.summary()
        self.assertEqual(summary["calls"], 2)
        self.assertEqual(summary["errors"], 1)
        # Unknown cost is counted, never summarised as free.
        self.assertEqual(summary["unknown_cost_calls"], 1)
        self.assertEqual(
            summary["by_provider"]["internai-duanyan"]
            ["unknown_cost_calls"],
            1,
        )

    def test_reported_zero_cost_usd_is_unknown_not_free(self):
        store = MeterStore()
        record_metered_call(
            provider="simular", model="auto",
            prompt_tokens=533, completion_tokens=120,
            latency_ms=10, error=None,
            quota_kind="free_daily_credits", store=store,
            cost_usd=0.0, model_calls=2,
        )
        row = store.records()[0]
        self.assertFalse(row.cost_known)
        self.assertEqual(store.summary()["unknown_cost_calls"], 1)


class RateRefundTests(unittest.TestCase):
    def _store(self, tmp):
        return RateLimitStore(
            Path(tmp) / "rate",
            config=RateLimitConfig(
                daily_limit=5, per_scene_daily_limit=1,
                global_daily_limit=500, total_max=10000,
            ),
        )

    def test_refused_judgement_refund_restores_quota(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = self._store(tmp)
            store.check_and_reserve(
                user_token=_TOKEN, scene="career", now=_DAY
            )
            mid = store.remaining(
                user_token=_TOKEN, scene="career", now=_DAY
            )
            self.assertEqual(mid["daily_remaining"], 4)
            self.assertEqual(mid["scene_remaining"], 0)
            store.refund(
                user_token=_TOKEN, scene="career", now=_DAY
            )
            after = store.remaining(
                user_token=_TOKEN, scene="career", now=_DAY
            )
            self.assertEqual(after["daily_remaining"], 5)
            self.assertEqual(after["scene_remaining"], 1)
            self.assertEqual(after["global_remaining"], 500)
            self.assertEqual(after["total_remaining"], 10000)

    def test_charged_call_counts_once_and_refund_floors_zero(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = self._store(tmp)
            store.check_and_reserve(
                user_token=_TOKEN, scene="career", now=_DAY
            )
            after = store.remaining(
                user_token=_TOKEN, scene="career", now=_DAY
            )
            self.assertEqual(after["daily_remaining"], 4)
            # A stray second refund cannot mint quota.
            store.refund(
                user_token=_TOKEN, scene="career", now=_DAY
            )
            store.refund(
                user_token=_TOKEN, scene="career", now=_DAY
            )
            floored = store.remaining(
                user_token=_TOKEN, scene="career", now=_DAY
            )
            self.assertEqual(floored["daily_remaining"], 5)
            self.assertEqual(floored["global_remaining"], 500)


class _FakeClient:
    """Fake Simular client: submit succeeds, poll hangs."""

    def __init__(self):
        self.aborted = []
        self.submits = 0

    async def new_session(self, *, machine_id=None):
        return "sess-fake-1"

    async def submit_message(self, message, *, model="auto",
                             session_id=None, machine_id=None):
        self.submits += 1
        return {
            "session_id": session_id or "sess-fake-1",
            "turn_id": "turn-1",
            "machine_id": machine_id,
        }

    async def wait_turn(self, session_id, **kwargs):
        await asyncio.sleep(3600)

    async def abort_turn(self, session_id):
        self.aborted.append(session_id)
        return True


class AbortWiringTests(unittest.TestCase):
    def test_cancellation_aborts_vendor_turn_never_resubmits(self):
        provider = SimularProvider(
            {
                "endpoint": "https://api.simular.ai/v1/agents",
                "key": "test-only",
                "model": "auto",
                "machine_id": "machine-fake-1",
            },
            session_store=SimularSessionStore(),
        )
        client = _FakeClient()

        async def _scenario():
            task = asyncio.create_task(
                provider._run_turn(client, "synthetic prompt")
            )
            await asyncio.sleep(0.05)
            task.cancel()
            with self.assertRaises(asyncio.CancelledError):
                await task

        asyncio.run(_scenario())
        self.assertEqual(client.aborted, ["sess-fake-1"])
        self.assertEqual(client.submits, 1)


if __name__ == "__main__":
    unittest.main()
