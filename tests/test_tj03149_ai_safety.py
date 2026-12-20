"""TJ-031.49 (E0458) AI safety batch, offline only.

Five audit P1 items, all verified with mocks/fakes -- zero real
model or Simular calls, ai_enabled stays off:
1. /ai/status default path makes zero outbound probes.
2. Shared TIANJI_AI_API_KEY never crosses vendors.
3. Exhausted key-pool slots recover after cooldown expiry.
4. Simular stream queue timeout covers the polling budget.
5. Simular enterprise-agreement gate is closed by default.
"""
import os
import unittest
from unittest.mock import patch

from tianji_kb import ai_call_manager as manager
from tianji_kb.ai_key_pool import ApiKeyPool, ApiKeySlot
from tianji_kb.ai_vendor_config import (
    failover_order,
    get_vendor,
    key_present,
    load_vendor_settings,
    simular_enterprise_verified,
)
from tianji_kb.explanation import ExplanationFailure


class _CleanEnv(unittest.TestCase):
    def setUp(self):
        self._saved = {}
        for key in list(os.environ):
            if key.startswith("TIANJI_AI"):
                self._saved[key] = os.environ.pop(key)

    def tearDown(self):
        for key in list(os.environ):
            if key.startswith("TIANJI_AI"):
                os.environ.pop(key)
        os.environ.update(self._saved)


class StatusLocalOnlyTests(_CleanEnv):
    def test_default_status_zero_outbound_probe_with_keys(self):
        env = {
            "TIANJI_AI_KEY_AMD": "test-only-amd",
            "TIANJI_AI_KEY_DUANYAN": "test-only-duanyan",
            "TIANJI_AI_KEY_SIMULAR": "test-only-simular",
        }
        with patch.dict(os.environ, env):
            with patch.object(manager, "_probe_vendor") as probe:
                status = manager.get_vendor_status()
        probe.assert_not_called()
        for entry in status:
            self.assertFalse(entry["access_ok"])
            self.assertEqual(entry["models"], [])
            self.assertEqual(entry["quota"], "unknown")
        amd = next(e for e in status if e["name"] == "amd-token-factory")
        self.assertIn("live probe not run", amd["notes"])

    def test_probe_opt_in_still_probes_own_key_only(self):
        seen = {}

        def fake_probe(vendor, key):
            seen[vendor.name] = key
            return True, ["m"], "unknown"

        env = {
            "TIANJI_AI_KEY_AMD": "test-only-amd",
            "TIANJI_AI_API_KEY": "test-only-shared",
        }
        with patch.dict(os.environ, env):
            with patch.object(
                manager, "_probe_vendor", side_effect=fake_probe
            ):
                manager.get_vendor_status(probe=True)
        self.assertEqual(seen, {"amd-token-factory": "test-only-amd"})


class SharedKeyTests(_CleanEnv):
    def test_shared_key_alone_configures_no_vendor(self):
        with patch.dict(
            os.environ, {"TIANJI_AI_API_KEY": "test-only-shared"}
        ):
            for name in (
                "amd-token-factory", "internai-duanyan", "simular",
            ):
                self.assertFalse(key_present(get_vendor(name)))
                with self.assertRaises(ExplanationFailure):
                    load_vendor_settings(name)

    def test_own_slot_key_still_works(self):
        with patch.dict(os.environ, {
            "TIANJI_AI_API_KEY": "test-only-shared",
            "TIANJI_AI_KEY_DUANYAN": "test-only-duanyan",
        }):
            settings = load_vendor_settings("internai-duanyan")
        self.assertEqual(settings["key"], "test-only-duanyan")


class PoolRecoveryTests(unittest.TestCase):
    def test_exhausted_slot_recovers_after_cooldown_expiry(self):
        clock = [1000.0]
        slot = ApiKeySlot(name="k1", key="test-only-key-a")
        pool = ApiKeyPool(
            "simular", [slot], tos_verified=True,
            clock=lambda: clock[0],
        )
        taken = pool.acquire()
        pool.release(
            taken, success=False, error_code="insufficient_balance",
        )
        self.assertTrue(slot.balance_exhausted)
        self.assertIsNone(pool.acquire())
        # Before expiry: still parked (fail-closed).
        clock[0] = slot.cooldown_until - 1
        self.assertIsNone(pool.acquire())
        self.assertTrue(slot.balance_exhausted)
        # At/after expiry: automatic recovery, no operator reset.
        clock[0] = slot.cooldown_until
        recovered = pool.acquire()
        self.assertIs(recovered, slot)
        self.assertFalse(slot.balance_exhausted)
        self.assertEqual(slot.cooldown_until, 0.0)


class StreamTimeoutTests(_CleanEnv):
    def test_simular_stream_budget_covers_polling(self):
        from tianji_kb.ai_simular import (
            DEFAULT_MAX_POLLING_DURATION_S,
        )

        self.assertGreaterEqual(
            manager.SIMULAR_STREAM_QUEUE_TIMEOUT_S,
            DEFAULT_MAX_POLLING_DURATION_S + 20,
        )


class EnterpriseGateTests(_CleanEnv):
    def test_gate_closed_by_default(self):
        self.assertFalse(simular_enterprise_verified())
        with patch.dict(os.environ, {
            "TIANJI_AI_FAILOVER_ORDER": "simular,amd-token-factory",
            "TIANJI_AI_KEY_SIMULAR": "test-only-simular",
        }):
            self.assertNotIn("simular", failover_order())
            self.assertIsNone(manager._build_provider(
                "simular", timeout_s=20.0, max_tokens=384,
            ))

    def test_gate_requires_exactly_one(self):
        for value in ("", "0", "true", "yes", " 1"):
            with patch.dict(os.environ, {
                "TIANJI_AI_SIMULAR_ENTERPRISE_AGREEMENT_VERIFIED": value,
            }):
                self.assertFalse(simular_enterprise_verified(), value)

    def test_gate_open_allows_failover_selection(self):
        with patch.dict(os.environ, {
            "TIANJI_AI_FAILOVER_ORDER": "simular",
            "TIANJI_AI_SIMULAR_ENTERPRISE_AGREEMENT_VERIFIED": "1",
        }):
            self.assertTrue(simular_enterprise_verified())
            self.assertEqual(failover_order(), ["simular"])


if __name__ == "__main__":
    unittest.main()
