"""TJ-031.54 Simular machineId persistence + session eviction.

Offline mock only: persisted machineId hit makes zero /machines
calls across provider instances (restart), corrupt/expired
cache re-resolves fail-closed, configured id wins, session
store TTL/LRU eviction is bounded and never evicts active
turns or crosses users.
"""
import asyncio
import json
import os
import tempfile
import unittest

from tianji_kb.ai_simular import (
    MachineIdCache,
    SimularError,
    SimularProvider,
    SimularSessionStore,
)


def _run(coro):
    return asyncio.new_event_loop().run_until_complete(coro)


class _FakeClient:
    def __init__(self, resolved="m-1", fail_new=False):
        self.resolved = resolved
        self.fail_new = fail_new
        self.resolve_calls = 0
        self.new_calls = []

    async def resolve_machine_id(self, configured=None):
        self.resolve_calls += 1
        if isinstance(self.resolved, Exception):
            raise self.resolved
        return self.resolved

    async def new_session(self, machine_id=None):
        self.new_calls.append(machine_id)
        if self.fail_new:
            raise SimularError("invalid_response", "boom")
        return "sess-1"


def _provider(cache_file, machine_id=""):
    return SimularProvider(
        {"key": "k", "machine_id": machine_id,
         "machine_id_cache_file": cache_file},
        session_store=SimularSessionStore(),
    )


class MachineIdPersistenceTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.cache = os.path.join(self.tmp.name, "sub", "mid.json")

    def tearDown(self):
        self.tmp.cleanup()

    def test_restart_reuses_persisted_zero_lookup(self):
        client = _FakeClient()
        first = _provider(self.cache)
        self.assertEqual(
            _run(first._resolve_machine_id(client, "fp1")), "m-1")
        self.assertEqual(client.resolve_calls, 1)
        # Simulated restart: fresh provider, same cache file.
        second = _provider(self.cache)
        self.assertEqual(
            _run(second._resolve_machine_id(client, "fp1")), "m-1")
        self.assertEqual(client.resolve_calls, 1)
        # Other slot does not reuse.
        _run(second._resolve_machine_id(client, "fp2"))
        self.assertEqual(client.resolve_calls, 2)
        self.assertEqual(oct(os.stat(self.cache).st_mode)[-3:], "600")

    def test_configured_wins_over_cache(self):
        MachineIdCache(self.cache).put("fp1", "m-cached")
        client = _FakeClient()
        provider = _provider(self.cache, machine_id="m-cfg")
        self.assertEqual(
            _run(provider._resolve_machine_id(client, "fp1")), "m-cfg")
        self.assertEqual(client.resolve_calls, 0)

    def test_corrupt_and_expired_cache_re_resolve(self):
        os.makedirs(os.path.dirname(self.cache))
        with open(self.cache, "w") as handle:
            handle.write("{not json")
        client = _FakeClient(resolved="m-fresh")
        provider = _provider(self.cache)
        self.assertEqual(
            _run(provider._resolve_machine_id(client, "fp1")), "m-fresh")
        self.assertEqual(client.resolve_calls, 1)
        # Expired entry is ignored.
        stale = MachineIdCache(self.cache, clock=lambda: 0.0)
        stale.put("fp1", "m-old")
        provider2 = _provider(self.cache)
        self.assertEqual(
            _run(provider2._resolve_machine_id(client, "fp1")), "m-fresh")
        self.assertEqual(client.resolve_calls, 2)

    def test_unresolved_still_fail_closed_no_cache_write(self):
        client = _FakeClient(resolved=SimularError(
            "machine_id_unresolved", "two computers"))
        provider = _provider(self.cache)
        with self.assertRaises(SimularError) as caught:
            _run(provider._resolve_machine_id(client, "fp1"))
        self.assertEqual(caught.exception.code, "machine_id_unresolved")
        self.assertFalse(os.path.exists(self.cache))

    def test_new_session_failure_invalidates_cache_no_retry(self):
        MachineIdCache(self.cache).put("fp1", "m-stale")
        client = _FakeClient(fail_new=True)
        provider = _provider(self.cache)
        machine_id = _run(provider._resolve_machine_id(client, "fp1"))
        with self.assertRaises(SimularError):
            _run(provider._new_session(client, machine_id, "fp1"))
        self.assertEqual(client.new_calls, ["m-stale"])  # once only
        self.assertIsNone(MachineIdCache(self.cache).get("fp1"))


class SessionEvictionTest(unittest.TestCase):
    def test_ttl_expires_idle_not_active(self):
        now = [1000.0]
        store = SimularSessionStore(
            clock=lambda: now[0], max_records=10, ttl_s=100)
        store.bind("alice", "s-a", "fp")
        store.bind("bob", "s-b", "fp")
        self.assertTrue(store.begin_turn("bob"))
        now[0] += 101
        self.assertIsNone(store.lookup("alice"))
        self.assertIsNotNone(store.lookup("bob"))  # active kept
        store.end_turn("bob")
        now[0] += 101
        self.assertIsNone(store.lookup("bob"))

    def test_lru_bounded_and_isolation(self):
        store = SimularSessionStore(max_records=2, ttl_s=10**9)
        store.bind("alice", "s-a", "fp")
        store.bind("bob", "s-b", "fp")
        self.assertTrue(store.begin_turn("alice"))  # alice now MRU
        store.end_turn("alice")
        store.bind("carol", "s-c", "fp")  # evicts bob (LRU idle)
        self.assertIsNone(store.lookup("bob"))
        self.assertEqual(store.lookup("alice").vendor_session_id, "s-a")
        self.assertEqual(store.lookup("carol").vendor_session_id, "s-c")
        self.assertEqual(len(store.describe()), 2)
        # Evicted user rebinds fresh; others untouched.
        store.bind("bob", "s-b2", "fp")
        self.assertEqual(store.lookup("bob").vendor_session_id, "s-b2")
        self.assertEqual(store.lookup("carol").vendor_session_id, "s-c")

    def test_full_of_active_refuses_new_bind(self):
        store = SimularSessionStore(max_records=1, ttl_s=10**9)
        store.bind("alice", "s-a", "fp")
        self.assertTrue(store.begin_turn("alice"))
        with self.assertRaises(SimularError) as caught:
            store.bind("bob", "s-b", "fp")
        self.assertEqual(caught.exception.code, "session_busy")
        self.assertEqual(store.lookup("alice").vendor_session_id, "s-a")


if __name__ == "__main__":
    unittest.main()
