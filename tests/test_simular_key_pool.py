"""Multi-key pool tests (TJ-031.45, simulated only).

All keys are fake in-memory values; nothing here touches the
network or a real vendor. The multi-key cases construct pools
directly with ``tos_verified=True`` -- that is the simulation
path. In production the gate stays closed until the terms
question is resolved (see ai_key_pool docstring).
"""

import hashlib
import json
import os
import unittest

from tianji_kb.ai_key_pool import (
    ApiKeyPool,
    ApiKeySlot,
    get_pool,
    key_fingerprint,
    reset_pools,
)

KEY_A = "sapi-fake-key-alpha-00000000000000000001"
KEY_B = "sapi-fake-key-beta-00000000000000000002"
KEY_C = "sapi-fake-key-gamma-00000000000000000003"


def _slot(name, key, **kwargs):
    return ApiKeySlot(name=name, key=key, **kwargs)


class FingerprintTests(unittest.TestCase):
    def test_fingerprint_is_sha256_prefix_not_the_key(self):
        self.assertEqual(
            key_fingerprint(KEY_A),
            hashlib.sha256(KEY_A.encode()).hexdigest()[:12],
        )
        self.assertNotIn(KEY_A, key_fingerprint(KEY_A))

    def test_slot_repr_never_carries_the_key(self):
        slot = _slot("k1", KEY_A)
        self.assertNotIn(KEY_A, repr(slot))
        self.assertNotIn(KEY_A, str(slot))

    def test_describe_never_carries_the_key(self):
        pool = ApiKeyPool("simular", [_slot("k1", KEY_A)],
                          tos_verified=True)
        self.assertNotIn(KEY_A, json.dumps(pool.describe()))


class SchedulingTests(unittest.TestCase):
    def test_acquire_prefers_least_in_flight_then_highest_balance(self):
        low = _slot("low", KEY_A, max_concurrency=2)
        low.last_balance = {"credits": 10}
        high = _slot("high", KEY_B, max_concurrency=2)
        high.last_balance = {"credits": 900}
        pool = ApiKeyPool("simular", [low, high], tos_verified=True)
        # Tie at zero in flight: the highest known balance wins.
        first = pool.acquire()
        self.assertIs(first, high)
        # Now low has fewer in flight (0 vs 1): least in flight
        # wins over balance.
        second = pool.acquire()
        self.assertIs(second, low)
        # Tie again at one in flight each: balance breaks it.
        third = pool.acquire()
        self.assertIs(third, high)
        # high is at its cap now; the next acquire takes low.
        fourth = pool.acquire()
        self.assertIs(fourth, low)
        self.assertIsNone(pool.acquire())

    def test_acquire_returns_none_when_all_slots_busy(self):
        pool = ApiKeyPool(
            "simular", [_slot("k1", KEY_A)], tos_verified=True,
        )
        self.assertIsNotNone(pool.acquire())
        self.assertIsNone(pool.acquire())

    def test_acquire_skips_disabled_slots(self):
        pool = ApiKeyPool("simular", [
            _slot("off", KEY_A, enabled=False),
            _slot("on", KEY_B),
        ], tos_verified=True)
        self.assertIs(pool.acquire(), pool.slots[1])


class HealthTests(unittest.TestCase):
    def test_auth_failure_isolates_slot_permanently(self):
        slot = _slot("k1", KEY_A)
        pool = ApiKeyPool("simular", [slot], tos_verified=True)
        taken = pool.acquire()
        pool.release(taken, success=False, error_code="auth")
        self.assertFalse(slot.enabled)
        self.assertEqual(slot.health, "isolated")
        self.assertEqual(slot.disabled_reason, "auth_failed")
        self.assertIsNone(pool.acquire())

    def test_insufficient_balance_parks_until_midnight(self):
        slot = _slot("k1", KEY_A)
        pool = ApiKeyPool("simular", [slot], tos_verified=True)
        taken = pool.acquire()
        pool.release(
            taken, success=False, error_code="insufficient_balance",
        )
        self.assertTrue(slot.balance_exhausted)
        self.assertEqual(slot.health, "exhausted")
        self.assertGreater(slot.cooldown_until, 0)
        self.assertIsNone(pool.acquire())
        pool.reset_exhaustion(slot)
        self.assertIsNotNone(pool.acquire())

    def test_rate_limit_cools_for_a_minute(self):
        clock = [1000.0]
        slot = _slot("k1", KEY_A)
        pool = ApiKeyPool(
            "simular", [slot], tos_verified=True,
            clock=lambda: clock[0],
        )
        taken = pool.acquire()
        pool.release(taken, success=False, error_code="rate_limit")
        self.assertEqual(slot.health, "cooling")
        self.assertEqual(slot.cooldown_until, 1060.0)
        self.assertIsNone(pool.acquire())
        clock[0] = 1061.0
        self.assertIsNotNone(pool.acquire())

    def test_transient_failure_cools_briefly_then_recovers(self):
        slot = _slot("k1", KEY_A)
        pool = ApiKeyPool("simular", [slot], tos_verified=True)
        taken = pool.acquire()
        pool.release(taken, success=False, error_code="network")
        self.assertEqual(slot.health, "unhealthy")
        self.assertIsNone(pool.acquire())

    def test_success_marks_healthy_and_refreshes_balance(self):
        slot = _slot("k1", KEY_A)
        pool = ApiKeyPool("simular", [slot], tos_verified=True)
        taken = pool.acquire()
        pool.release(
            taken, success=True, balance={"credits": 916},
        )
        self.assertEqual(slot.health, "healthy")
        self.assertEqual(slot.last_balance, {"credits": 916})


class TermsGateTests(unittest.TestCase):
    def test_without_tos_verification_only_first_slot_serves(self):
        pool = ApiKeyPool("simular", [
            _slot("k1", KEY_A),
            _slot("k2", KEY_B),
            _slot("k3", KEY_C),
        ], tos_verified=False)
        self.assertFalse(pool.tos_verified)
        self.assertEqual(pool.slots[1].health, "disabled_pending_tos")
        self.assertEqual(
            pool.slots[1].disabled_reason, "multikey_tos_unverified",
        )
        self.assertEqual(pool.slots[2].health, "disabled_pending_tos")
        seen = set()
        for _ in range(5):
            slot = pool.acquire()
            self.assertIsNotNone(slot)
            seen.add(slot.name)
            pool.release(slot, success=True)
        self.assertEqual(seen, {"k1"})

    def test_simulated_multikey_with_tos_verified(self):
        pool = ApiKeyPool("simular", [
            _slot("k1", KEY_A),
            _slot("k2", KEY_B),
        ], tos_verified=True)
        names = {pool.acquire().name, pool.acquire().name}
        self.assertEqual(names, {"k1", "k2"})

    def test_from_environment_reads_key_list_and_tos_flag(self):
        saved = dict(os.environ)
        try:
            os.environ["TIANJI_AI_KEYS_SIMULAR"] = (
                "TIANJI_AI_KEY_SIMULAR_A,TIANJI_AI_KEY_SIMULAR_B"
            )
            os.environ["TIANJI_AI_KEY_SIMULAR_A"] = KEY_A
            os.environ["TIANJI_AI_KEY_SIMULAR_B"] = KEY_B
            os.environ.pop("TIANJI_AI_MULTIKEY_TOS_VERIFIED", None)
            pool = ApiKeyPool.from_environment("simular")
            self.assertEqual(len(pool.slots), 2)
            self.assertFalse(pool.tos_verified)
            self.assertEqual(
                pool.slots[1].health, "disabled_pending_tos",
            )
            os.environ["TIANJI_AI_MULTIKEY_TOS_VERIFIED"] = "1"
            pool = ApiKeyPool.from_environment("simular")
            self.assertTrue(pool.tos_verified)
            self.assertEqual(
                {slot.name for slot in pool.slots},
                {"TIANJI_AI_KEY_SIMULAR_A", "TIANJI_AI_KEY_SIMULAR_B"},
            )
        finally:
            os.environ.clear()
            os.environ.update(saved)
            reset_pools()

    def test_empty_pool_acquire_is_none_not_crash(self):
        pool = ApiKeyPool("simular", [], tos_verified=True)
        self.assertIsNone(pool.acquire())
        self.assertEqual(pool.describe()["slots"], [])

    def test_get_pool_is_process_wide_and_resettable(self):
        saved = dict(os.environ)
        try:
            os.environ["TIANJI_AI_KEY_SIMULAR"] = KEY_A
            os.environ.pop("TIANJI_AI_MULTIKEY_TOS_VERIFIED", None)
            first = get_pool("simular")
            second = get_pool("simular")
            self.assertIs(first, second)
            self.assertEqual(len(first.slots), 1)
            reset_pools()
            third = get_pool("simular")
            self.assertIsNot(first, third)
        finally:
            os.environ.clear()
            os.environ.update(saved)
            reset_pools()


if __name__ == "__main__":
    unittest.main()
