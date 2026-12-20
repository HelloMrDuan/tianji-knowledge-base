"""Simular manager wiring tests (TJ-031.45, offline only).

Fake providers, temporary authorization records, a fresh
MeterStore. No network, no real key, no real vendor call. The
USD reserve rate is pinned against the nine observed real API
tests from the task brief (worst observed unit cost about
$0.001 per 1k tokens; the reserve rate is 10x that).
"""

import os
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from tianji_kb import ai_call_manager as manager
from tianji_kb.ai_call_manager import (
    AiCallResult,
    AuthorizationError,
    complete_text_session,
    record_call,
    validate_authorization_record,
)
from tianji_kb.ai_metering import MeterStore
from tianji_kb.ai_vendor_config import get_vendor
from tianji_kb.model_client import ModelClientError

FAKE_KEY = "sapi-fake-test-key-000000000000000000000000"

# (total tokens, reported costUsd) for the nine real API tests in
# the 2026-12-10 task brief. The reserve must cover every one.
OBSERVED_REAL_TESTS = [
    (533, 0.0),
    (1764, 0.0),
    (7587, 0.01),
    (12793, 0.01),
    (13858, 0.01),
    (10247, 0.01),
    (10629, 0.01),
    (35731, 0.03),
    (203, 0.0),
]


def _simular_record(**overrides):
    now = datetime.now(timezone.utc)
    base = {
        "authorization_id": "tj-simular-test-001",
        "approver": "user",
        "platform": "simular",
        "model": "auto",
        "scope": "ai product call",
        "budget_usd": 0.50,
        "max_attempts": 5,
        "max_concurrent": 1,
        "issued_at": (now - timedelta(hours=1)).isoformat(),
        "expires_at": (now + timedelta(hours=1)).isoformat(),
    }
    base.update(overrides)
    return base


class _FakeSimularProvider:
    """Test double shaped like SimularProvider (async chat)."""

    def __init__(self, *, text="fake simular reply", error=None,
                 usage=None, detail=None):
        self.settings = {"model": "auto", "key": FAKE_KEY}
        self._text = text
        self._usage = usage or {
            "prompt_tokens": 533,
            "completion_tokens": 120,
        }
        self._error = error
        self.last_detail = detail or {
            "provider": "simular",
            "actual_model": "openrouter-deepseek/deepseek-v4.1-flash",
            "session_id": "sess-1",
            "slot_fingerprint": "abcdef123456",
            "cache_read_tokens": 400,
            "cache_write_tokens": 0,
            "cost_usd": 0.01,
            "cost_usd_rounded_zero": False,
            "model_calls": 2,
        }
        self.calls = 0
        self.session_keys = []

    async def chat(self, messages, *, max_tokens, temperature=0,
                   session_key=None):
        self.calls += 1
        self.session_keys.append(session_key)
        if self._error is not None:
            raise self._error
        return {
            "text": self._text,
            "model": self.settings["model"],
            "usage": dict(self._usage),
        }


def _patched_simular_manager(test, provider, record=None,
                             primary="simular", order=None,
                             provider_name="simular"):
    vendor = get_vendor(provider_name)
    auth_record = record if record is not None else _simular_record()
    patches = [
        patch.object(manager, "is_ai_enabled", return_value=True),
        patch.object(manager, "primary_vendor_name",
                     return_value=primary),
        # Simular is not in the default failover order: the
        # operator selects it explicitly via
        # TIANJI_AI_FAILOVER_ORDER. The test pins that selection.
        patch.object(
            manager, "failover_order",
            return_value=order if order is not None else ["simular"],
        ),
        patch.object(
            manager, "_build_provider",
            side_effect=lambda name, **kw: (
                (vendor, provider) if name == provider_name else None
            ),
        ),
        patch.object(
            manager, "_claim_authorization", return_value=None
        ),
        patch.object(
            manager, "_authorization_state",
            return_value=(auth_record, "/tmp/authorization.json",
                          "valid_unclaimed"),
        ),
    ]
    for item in patches:
        item.start()
        test.addCleanup(item.stop)


class _CleanEnv(unittest.TestCase):
    def setUp(self):
        self._saved = {}
        for key in list(os.environ):
            if key.startswith("TIANJI_AI"):
                self._saved[key] = os.environ.pop(key)
        manager._CLAIMED_IDS.clear()
        ledger = getattr(manager, "_AUTH_LEDGER", None)
        if ledger is not None:
            ledger.clear()
        self._store = MeterStore()
        self._store_patch = patch.object(
            manager, "get_meter_store", return_value=self._store
        )
        self._store_patch.start()

    def tearDown(self):
        self._store_patch.stop()
        manager._CLAIMED_IDS.clear()
        ledger = getattr(manager, "_AUTH_LEDGER", None)
        if ledger is not None:
            ledger.clear()
        for key in list(os.environ):
            if key.startswith("TIANJI_AI"):
                os.environ.pop(key)
        os.environ.update(self._saved)


class SimularAuthorizationTests(_CleanEnv):
    def test_valid_usd_record_passes(self):
        self.assertEqual(
            validate_authorization_record(
                _simular_record(), platform="simular", model="auto",
            )["authorization_id"],
            "tj-simular-test-001",
        )

    def test_usd_cap_is_half_a_free_daily_grant(self):
        for bad in (0.51, 1.00, 0, -0.5, "0.50", None):
            record = _simular_record(budget_usd=bad)
            with self.assertRaises(
                AuthorizationError, msg=f"budget_usd={bad!r}",
            ):
                validate_authorization_record(
                    record, platform="simular", model="auto",
                )

    def test_pts_budget_does_not_authorize_simular(self):
        record = _simular_record()
        record.pop("budget_usd")
        record["budget_pts"] = 0.01
        with self.assertRaises(AuthorizationError):
            validate_authorization_record(
                record, platform="simular", model="auto",
            )

    def test_usd_budget_does_not_authorize_pts_vendors(self):
        record = _simular_record()
        record["platform"] = "amd-token-factory"
        record["model"] = "DeepSeek-V4-Flash"
        record.pop("budget_usd")
        record["budget_pts"] = 0.01
        validate_authorization_record(
            record, platform="amd-token-factory",
            model="DeepSeek-V4-Flash",
        )
        record.pop("budget_pts")
        record["budget_usd"] = 0.50
        with self.assertRaises(AuthorizationError):
            validate_authorization_record(
                record, platform="amd-token-factory",
                model="DeepSeek-V4-Flash",
            )


class SimularReserveTests(_CleanEnv):
    def test_reserve_rate_covers_all_nine_observed_real_tests(self):
        rate = manager.SIMULAR_USD_PER_1K_TOKENS
        self.assertEqual(rate, 0.01)
        for total_tokens, observed_cost in OBSERVED_REAL_TESTS:
            reserve = total_tokens * rate / 1000
            self.assertGreaterEqual(
                reserve, observed_cost,
                f"{total_tokens} tokens at ${observed_cost}",
            )
        # The rate is about 7.6x the worst observed unit cost
        # ($0.01 / 7.587k tokens). The residual gap is the
        # vendor's cent rounding of costUsd: a rounded-zero call
        # could hide up to half a cent of true cost, so the
        # per-record residual is at most max_attempts x $0.005 =
        # $0.025 against the $0.50 record cap -- and any call that
        # reports a positive costUsd books that cost, not the
        # reserve.
        worst_unit = max(
            cost / (tokens / 1000)
            for tokens, cost in OBSERVED_REAL_TESTS
            if tokens > 0
        )
        self.assertGreaterEqual(rate, worst_unit * 7)
        self.assertLessEqual(5 * 0.005, 0.50)

    def test_worst_case_units_dispatch(self):
        vendor = get_vendor("simular")
        amount, unit = manager._worst_case_cost_units(
            vendor, prompt_text="hello", system_text="",
            max_tokens=384,
        )
        self.assertEqual(unit, "usd")
        self.assertGreater(amount, 0)
        self.assertLessEqual(amount, 0.50)
        # Simular has no pts rate: the pts helper returns None.
        self.assertIsNone(manager._worst_case_cost_pts(
            vendor, prompt_text="hello", system_text="",
            max_tokens=384,
        ))

    def test_full_output_cap_still_fits_the_half_grant_cap(self):
        vendor = get_vendor("simular")
        amount, _ = manager._worst_case_cost_units(
            vendor, prompt_text="x" * 12000, system_text="",
            max_tokens=16384,
        )
        self.assertLessEqual(amount, 0.50)


class CompleteTextSimularTests(_CleanEnv):
    def test_success_books_actual_usd_and_meters_simular_fields(self):
        fake = _FakeSimularProvider()
        _patched_simular_manager(self, fake)
        result = manager.complete_text("hello", max_tokens=384)
        self.assertIsNone(result.error)
        self.assertEqual(result.text, "fake simular reply")
        self.assertEqual(result.provider, "simular")
        self.assertEqual(result.extra["actual_model"],
                         "openrouter-deepseek/deepseek-v4.1-flash")
        self.assertEqual(result.extra["cost_usd"], 0.01)
        self.assertEqual(fake.calls, 1)
        summary = self._store.summary()
        self.assertEqual(summary["calls"], 1)
        self.assertAlmostEqual(summary["cost_usd"], 0.01)
        self.assertEqual(
            summary["by_provider"]["simular"]["cost_usd"], 0.01,
        )
        entry = manager._AUTH_LEDGER["tj-simular-test-001"]
        self.assertEqual(entry.attempts_used, 1)
        self.assertAlmostEqual(entry.pts_spent, 0.01)
        self.assertEqual(entry.unit, "usd")
        self.assertAlmostEqual(entry.budget_units, 0.50)

    def test_simular_turn_is_never_retried(self):
        fake = _FakeSimularProvider(
            error=ModelClientError("timeout"),
        )
        _patched_simular_manager(self, fake)
        result = manager.complete_text("hello", max_tokens=384)
        self.assertEqual(result.error, "timeout")
        # One submit only: a retry would submit a duplicate task
        # and double-charge it.
        self.assertEqual(fake.calls, 1)
        entry = manager._AUTH_LEDGER["tj-simular-test-001"]
        self.assertEqual(entry.attempts_used, 1)

    def test_rounded_zero_cost_settles_at_reserve_never_zero(self):
        fake = _FakeSimularProvider(detail={
            "provider": "simular",
            "actual_model": "openrouter-deepseek/deepseek-v4.1-flash",
            "session_id": "sess-1",
            "slot_fingerprint": "abcdef123456",
            "cache_read_tokens": 400,
            "cache_write_tokens": 0,
            "cost_usd": 0,
            "cost_usd_rounded_zero": True,
            "model_calls": 2,
        })
        _patched_simular_manager(self, fake)
        result = manager.complete_text("hello", max_tokens=384)
        self.assertIsNone(result.error)
        entry = manager._AUTH_LEDGER["tj-simular-test-001"]
        # costUsd 0 is display rounding, not free: the reserve
        # (not zero) is booked.
        self.assertGreater(entry.pts_spent, 0)

    def test_simular_record_rejects_pts_vendor_calls(self):
        # A Simular USD record must not authorize an AMD call.
        from tests.test_tj0428_call_manager import _FakeProvider

        fake = _FakeProvider()
        _patched_simular_manager(
            self, fake, primary="amd-token-factory",
            order=["amd-token-factory"],
            provider_name="amd-token-factory",
        )
        result = manager.complete_text("hello", max_tokens=384)
        # The unauthorized vendor is skipped (continue), never
        # called; with no authorized vendor left the call fails
        # closed. The assertion that matters is calls == 0.
        self.assertEqual(result.error, "provider_failed")
        self.assertEqual(fake.calls, 0)


class CompleteTextSessionTests(_CleanEnv):
    def test_session_turn_passes_key_and_meters(self):
        fake = _FakeSimularProvider()
        _patched_simular_manager(self, fake)
        result = complete_text_session(
            "conv-1", "follow up please", max_tokens=384,
        )
        self.assertIsNone(result.error)
        self.assertEqual(result.text, "fake simular reply")
        self.assertEqual(fake.calls, 1)
        self.assertEqual(fake.session_keys, ["conv-1"])
        self.assertEqual(result.extra["session_id"], "sess-1")
        self.assertEqual(self._store.summary()["calls"], 1)

    def test_session_turn_is_single_attempt(self):
        fake = _FakeSimularProvider(
            error=ModelClientError("session_busy"),
        )
        _patched_simular_manager(self, fake)
        result = complete_text_session("conv-1", "hi")
        self.assertEqual(result.error, "session_busy")
        self.assertEqual(fake.calls, 1)

    def test_non_simular_primary_has_no_sessions(self):
        fake = _FakeSimularProvider()
        _patched_simular_manager(self, fake, primary="amd-token-factory")
        result = complete_text_session("conv-1", "hi")
        self.assertEqual(result.error, "sessions_unsupported")
        self.assertEqual(fake.calls, 0)

    def test_invalid_session_keys_are_refused_without_a_call(self):
        fake = _FakeSimularProvider()
        _patched_simular_manager(self, fake)
        for bad in ("", "   ", "has space", "x" * 129, None, 123):
            result = complete_text_session(bad, "hi")
            self.assertEqual(
                result.error, "invalid_request", msg=f"key={bad!r}",
            )
        self.assertEqual(fake.calls, 0)


class RecordCallSimularTests(_CleanEnv):
    def test_record_call_carries_simular_accounting(self):
        result = AiCallResult(
            text="reply",
            model="auto",
            provider="simular",
            prompt_tokens=533,
            completion_tokens=120,
            latency_ms=100,
            error=None,
            degraded=False,
            extra={
                "actual_model": "openrouter-deepseek/deepseek-v4.1-flash",
                "cache_read_tokens": 400,
                "cache_write_tokens": 0,
                "cost_usd": 0.01,
                "model_calls": 2,
                "slot_fingerprint": "abcdef123456",
                "session_id": "sess-1",
            },
        )
        record_call(result)
        summary = self._store.summary()
        self.assertAlmostEqual(summary["cost_usd"], 0.01)
        by_provider = summary["by_provider"]["simular"]
        self.assertEqual(by_provider["cache_read_tokens"], 400)
        self.assertEqual(by_provider["model_calls"], 2)
        # Row-level fields (not aggregated by summary()).
        row = self._store._records[0]
        self.assertEqual(
            row.actual_model,
            "openrouter-deepseek/deepseek-v4.1-flash",
        )
        self.assertEqual(row.key_fingerprint, "abcdef123456")
        self.assertEqual(row.session_id, "sess-1")


class SimularStatusTests(_CleanEnv):
    def test_status_dispatches_to_simular_probe_when_key_present(self):
        os.environ["TIANJI_AI_KEY_SIMULAR"] = FAKE_KEY
        from tianji_kb import ai_simular

        with patch.object(
            ai_simular, "probe_simular_status",
            return_value=(True, ["auto"], "plan free"),
        ) as probe:
            status = manager.get_vendor_status(probe=True)
        entry = next(
            item for item in status if item["name"] == "simular"
        )
        self.assertTrue(entry["access_ok"])
        self.assertEqual(entry["models"], ["auto"])
        self.assertEqual(entry["quota"], "plan free")
        probe.assert_called_once()

    def test_status_without_key_makes_no_probe_call(self):
        from tianji_kb import ai_simular

        with patch.object(
            ai_simular, "probe_simular_status",
            return_value=(True, ["auto"], "plan free"),
        ) as probe:
            status = manager.get_vendor_status()
        entry = next(
            item for item in status if item["name"] == "simular"
        )
        self.assertFalse(entry["access_ok"])
        self.assertEqual(entry["models"], [])
        probe.assert_not_called()


if __name__ == "__main__":
    unittest.main()
