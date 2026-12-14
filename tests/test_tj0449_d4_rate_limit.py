"""D4 user rate limiting (E0449): ai_rate_limit contract tests.

All tests use explicitly labelled local test doubles (temporary
counter directories, synthetic anonymous tokens, injected UTC
instants). They are NOT real-model acceptance: no model service
is called, no vendor credential is read, and ai_enabled stays
False. HTTP-level verification of the /api/v1/ai/interpret
wiring lives in test_tj0449_d4_rate_limit_http.py (offline
acceptance only, NOT public CI).
"""
import json
import multiprocessing
import os
import stat
import tempfile
import threading
import unittest
from datetime import datetime, timezone
from pathlib import Path

from tianji_kb.ai_rate_limit import (
    DEFAULT_DAILY_LIMIT,
    DEFAULT_PER_SCENE_DAILY_LIMIT,
    RateLimitConfig,
    RateLimitError,
    RateLimitStore,
    anonymous_user_key,
)

_TOKEN_A = "anon-token-a-00000000-0000-4000-8000-000000000001"
_TOKEN_B = "anon-token-b-00000000-0000-4000-8000-000000000002"
_DAY1 = datetime(2026, 12, 6, 10, 0, tzinfo=timezone.utc)
_DAY2 = datetime(2026, 12, 7, 10, 0, tzinfo=timezone.utc)


def _reserve_once(args):
    """Multiprocessing worker: one reservation, 1 on success."""
    directory, daily, per_scene, token, scene = args
    store = RateLimitStore(
        directory,
        config=RateLimitConfig(
            daily_limit=daily, per_scene_daily_limit=per_scene
        ),
    )
    try:
        store.check_and_reserve(user_token=token, scene=scene, now=_DAY1)
        return 1
    except RateLimitError:
        return 0


class _CleanEnv(unittest.TestCase):
    def setUp(self):
        self._saved = {}
        for key in list(os.environ):
            if key.startswith("TIANJI_AI"):
                self._saved[key] = os.environ.pop(key)
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.dir = Path(self._tmp.name) / "rate-limit"

    def tearDown(self):
        for key in list(os.environ):
            if key.startswith("TIANJI_AI"):
                os.environ.pop(key, None)
        os.environ.update(self._saved)

    def _store(self, *, daily=DEFAULT_DAILY_LIMIT,
               per_scene=DEFAULT_PER_SCENE_DAILY_LIMIT):
        return RateLimitStore(
            self.dir,
            config=RateLimitConfig(
                daily_limit=daily, per_scene_daily_limit=per_scene
            ),
        )


class AnonymousKeyTest(_CleanEnv):
    def test_same_token_same_key_across_store_instances(self):
        store1 = self._store()
        store2 = self._store()
        key1 = anonymous_user_key(_TOKEN_A)
        self.assertEqual(key1, anonymous_user_key(_TOKEN_A))
        # The key is stable across "restarts" (new store objects).
        store1.check_and_reserve(user_token=_TOKEN_A, scene="dream", now=_DAY1)
        remaining = store2.remaining(user_token=_TOKEN_A, scene="dream", now=_DAY1)
        self.assertEqual(remaining["daily_remaining"], DEFAULT_DAILY_LIMIT - 1)

    def test_different_tokens_different_keys(self):
        self.assertNotEqual(anonymous_user_key(_TOKEN_A),
                            anonymous_user_key(_TOKEN_B))

    def test_key_is_sha256_hex(self):
        key = anonymous_user_key(_TOKEN_A)
        self.assertEqual(len(key), 64)
        int(key, 16)  # must parse as hex

    def test_missing_or_malformed_token_is_refused(self):
        store = self._store()
        for bad in (None, "", "   ", "has space", "tab\there", "x" * 129, 123):
            with self.assertRaises(RateLimitError) as caught:
                store.check_and_reserve(user_token=bad, scene="dream", now=_DAY1)
            self.assertEqual(caught.exception.code,
                             "rate_limit_identity_missing")

    def test_raw_token_never_stored_on_disk(self):
        store = self._store()
        store.check_and_reserve(user_token=_TOKEN_A, scene="dream", now=_DAY1)
        store.check_and_reserve(user_token=_TOKEN_B, scene="bazi", now=_DAY1)
        for path in self.dir.rglob("*"):
            if path.is_file():
                self.assertNotIn(_TOKEN_A, path.read_text(encoding="utf-8"))
                self.assertNotIn(_TOKEN_B, path.read_text(encoding="utf-8"))
                self.assertNotIn(_TOKEN_A, path.name)
                self.assertNotIn(_TOKEN_B, path.name)


class QuotaTest(_CleanEnv):
    def test_daily_cap_defaults_to_five(self):
        store = self._store()
        for index in range(5):
            result = store.check_and_reserve(
                user_token=_TOKEN_A, scene=f"scene-{index}", now=_DAY1)
            self.assertEqual(result["daily_remaining"], 4 - index)
        with self.assertRaises(RateLimitError) as caught:
            store.check_and_reserve(
                user_token=_TOKEN_A, scene="scene-5", now=_DAY1)
        self.assertEqual(caught.exception.code, "rate_limit_daily_exceeded")

    def test_per_scene_cap_defaults_to_one(self):
        store = self._store()
        result = store.check_and_reserve(
            user_token=_TOKEN_A, scene="dream", now=_DAY1)
        self.assertEqual(result["scene_remaining"], 0)
        with self.assertRaises(RateLimitError) as caught:
            store.check_and_reserve(
                user_token=_TOKEN_A, scene="dream", now=_DAY1)
        self.assertEqual(caught.exception.code, "rate_limit_scene_exceeded")
        # Another scene is still available while the daily cap lasts.
        result = store.check_and_reserve(
            user_token=_TOKEN_A, scene="bazi", now=_DAY1)
        self.assertEqual(result["scene_remaining"], 0)
        self.assertEqual(result["daily_remaining"], 3)

    def test_denied_request_consumes_nothing(self):
        store = self._store()
        store.check_and_reserve(user_token=_TOKEN_A, scene="dream", now=_DAY1)
        with self.assertRaises(RateLimitError):
            store.check_and_reserve(user_token=_TOKEN_A, scene="dream", now=_DAY1)
        remaining = store.remaining(user_token=_TOKEN_A, scene="dream", now=_DAY1)
        self.assertEqual(remaining["daily_remaining"], DEFAULT_DAILY_LIMIT - 1)
        self.assertEqual(remaining["scene_remaining"], 0)

    def test_remaining_is_read_only(self):
        store = self._store()
        first = store.remaining(user_token=_TOKEN_A, scene="dream", now=_DAY1)
        second = store.remaining(user_token=_TOKEN_A, scene="dream", now=_DAY1)
        self.assertEqual(first, second)
        self.assertEqual(first["daily_remaining"], DEFAULT_DAILY_LIMIT)
        # No counter file is created by a read.
        self.assertEqual(list(self.dir.rglob("*.json")), [])

    def test_users_are_independent(self):
        store = self._store()
        for index in range(5):
            store.check_and_reserve(
                user_token=_TOKEN_A, scene=f"scene-{index}", now=_DAY1)
        with self.assertRaises(RateLimitError):
            store.check_and_reserve(
                user_token=_TOKEN_A, scene="scene-5", now=_DAY1)
        result = store.check_and_reserve(
            user_token=_TOKEN_B, scene="dream", now=_DAY1)
        self.assertEqual(result["daily_remaining"], DEFAULT_DAILY_LIMIT - 1)

    def test_quota_resets_on_the_next_utc_day(self):
        store = self._store()
        for index in range(5):
            store.check_and_reserve(
                user_token=_TOKEN_A, scene=f"scene-{index}", now=_DAY1)
        with self.assertRaises(RateLimitError):
            store.check_and_reserve(
                user_token=_TOKEN_A, scene="scene-5", now=_DAY1)
        result = store.check_and_reserve(
            user_token=_TOKEN_A, scene="dream", now=_DAY2)
        self.assertEqual(result["daily_remaining"], DEFAULT_DAILY_LIMIT - 1)

    def test_zero_limit_allows_nothing(self):
        store = self._store(daily=0, per_scene=0)
        with self.assertRaises(RateLimitError) as caught:
            store.check_and_reserve(user_token=_TOKEN_A, scene="dream", now=_DAY1)
        self.assertEqual(caught.exception.code, "rate_limit_daily_exceeded")


class PersistenceTest(_CleanEnv):
    def test_counts_survive_a_new_store_instance(self):
        store = self._store()
        store.check_and_reserve(user_token=_TOKEN_A, scene="dream", now=_DAY1)
        store.check_and_reserve(user_token=_TOKEN_A, scene="bazi", now=_DAY1)
        store.check_and_reserve(user_token=_TOKEN_A, scene="career", now=_DAY1)
        # "Restart": drop the store object, build a new one on the
        # same directory, and the counts must still be there.
        del store
        restarted = self._store()
        remaining = restarted.remaining(
            user_token=_TOKEN_A, scene="dream", now=_DAY1)
        self.assertEqual(remaining["daily_remaining"], DEFAULT_DAILY_LIMIT - 3)
        self.assertEqual(remaining["scene_remaining"], 0)
        self.assertEqual(
            restarted.remaining(user_token=_TOKEN_A, scene="life", now=_DAY1)
            ["daily_remaining"],
            DEFAULT_DAILY_LIMIT - 3,
        )

    def test_counter_file_schema_and_mode(self):
        store = self._store()
        store.check_and_reserve(user_token=_TOKEN_A, scene="dream", now=_DAY1)
        # Exactly one per-user counter file (64-hex stem); the same
        # reservation also wrote the global-daily and total
        # counters (anti-abuse hardening, E0449 fix round).
        user_files = [
            path for path in self.dir.rglob("*.json")
            if len(path.stem) == 64
        ]
        self.assertEqual(len(user_files), 1)
        path = user_files[0]
        self.assertEqual(path.name, anonymous_user_key(_TOKEN_A) + ".json")
        self.assertEqual(stat.S_IMODE(path.stat().st_mode), 0o600)
        record = json.loads(path.read_text(encoding="utf-8"))
        # Exactly these keys: no provider, model, or budget fields --
        # supplier budgets live in the manager's own ledger.
        self.assertEqual(
            set(record),
            {"version", "date", "user", "daily_used", "scenes"},
        )
        self.assertEqual(record["version"], 1)
        self.assertEqual(record["date"], "2026-12-06")
        self.assertEqual(record["user"], anonymous_user_key(_TOKEN_A))
        self.assertEqual(record["daily_used"], 1)
        self.assertEqual(record["scenes"], {"dream": 1})
        global_path = self.dir / "_global" / "2026-12-06.json"
        self.assertTrue(global_path.is_file())
        self.assertEqual(stat.S_IMODE(global_path.stat().st_mode), 0o600)
        self.assertEqual(
            json.loads(global_path.read_text(encoding="utf-8")),
            {
                "version": 1,
                "date": "2026-12-06",
                "kind": "global_daily",
                "used": 1,
            },
        )
        total_path = self.dir / "_total.json"
        self.assertTrue(total_path.is_file())
        self.assertEqual(stat.S_IMODE(total_path.stat().st_mode), 0o600)
        self.assertEqual(
            json.loads(total_path.read_text(encoding="utf-8")),
            {"version": 1, "kind": "total", "used": 1},
        )


class ConcurrencyTest(_CleanEnv):
    def test_threads_cannot_over_issue(self):
        store = self._store(daily=5, per_scene=20)
        outcomes = []
        lock = threading.Lock()

        def _attempt():
            try:
                store.check_and_reserve(
                    user_token=_TOKEN_A, scene="dream", now=_DAY1)
                outcome = 1
            except RateLimitError:
                outcome = 0
            with lock:
                outcomes.append(outcome)

        threads = [threading.Thread(target=_attempt) for _ in range(20)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(sum(outcomes), 5)
        self.assertEqual(len(outcomes), 20)

    def test_processes_cannot_over_issue(self):
        args = [
            (str(self.dir), 5, 30, _TOKEN_A, "dream") for _ in range(24)
        ]
        ctx = multiprocessing.get_context("fork")
        with ctx.Pool(8) as pool:
            outcomes = pool.map(_reserve_once, args)
        self.assertEqual(sum(outcomes), 5)
        self.assertEqual(len(outcomes), 24)


class MultiInstanceTest(_CleanEnv):
    def test_two_instances_sharing_one_directory_agree(self):
        # Two store objects stand in for two api processes (or two
        # api containers on the same host sharing the bind mount).
        instance_a = self._store(daily=5, per_scene=5)
        instance_b = self._store(daily=5, per_scene=5)
        outcomes = []
        for index in range(8):
            store = instance_a if index % 2 == 0 else instance_b
            try:
                store.check_and_reserve(
                    user_token=_TOKEN_A, scene="dream", now=_DAY1)
                outcomes.append(1)
            except RateLimitError:
                outcomes.append(0)
        self.assertEqual(sum(outcomes), 5)
        self.assertEqual(
            instance_a.remaining(user_token=_TOKEN_A, scene="dream", now=_DAY1),
            instance_b.remaining(user_token=_TOKEN_A, scene="dream", now=_DAY1),
        )
        self.assertEqual(
            instance_a.remaining(user_token=_TOKEN_A, scene="dream", now=_DAY1)
            ["daily_remaining"],
            0,
        )


class DegradationTest(_CleanEnv):
    def test_store_path_is_a_file_fails_closed(self):
        blocker = Path(self._tmp.name) / "blocker"
        blocker.write_text("not a directory", encoding="utf-8")
        store = RateLimitStore(blocker)
        with self.assertRaises(RateLimitError) as caught:
            store.check_and_reserve(user_token=_TOKEN_A, scene="dream", now=_DAY1)
        self.assertEqual(caught.exception.code, "rate_limit_unavailable")

    def test_malformed_counter_fails_closed_and_is_not_reset(self):
        store = self._store()
        store.check_and_reserve(user_token=_TOKEN_A, scene="dream", now=_DAY1)
        path = self.dir / "2026-12-06" / (
            anonymous_user_key(_TOKEN_A) + ".json"
        )
        original = path.read_bytes()
        path.write_bytes(b"{not json")
        with self.assertRaises(RateLimitError) as caught:
            store.check_and_reserve(user_token=_TOKEN_A, scene="bazi", now=_DAY1)
        self.assertEqual(caught.exception.code, "rate_limit_unavailable")
        # The corrupt file is left exactly as found: a malformed
        # counter is refused, never auto-reset (resetting it would
        # let a quota be evaded by corrupting the file).
        self.assertEqual(path.read_bytes(), b"{not json")
        self.assertNotEqual(path.read_bytes(), original)

    def test_wrong_shape_counter_fails_closed(self):
        store = self._store()
        day_dir = self.dir / "2026-12-06"
        day_dir.mkdir(parents=True)
        path = day_dir / (anonymous_user_key(_TOKEN_A) + ".json")
        path.write_text(
            json.dumps({
                "version": 1,
                "date": "2026-12-06",
                "user": anonymous_user_key(_TOKEN_A),
                "daily_used": -1,
                "scenes": {},
            }),
            encoding="utf-8",
        )
        with self.assertRaises(RateLimitError) as caught:
            store.check_and_reserve(user_token=_TOKEN_A, scene="dream", now=_DAY1)
        self.assertEqual(caught.exception.code, "rate_limit_unavailable")


class ConfigTest(_CleanEnv):
    def test_defaults_are_the_adjudicated_quotas(self):
        config = RateLimitConfig.from_environment()
        self.assertEqual(config.daily_limit, 5)
        self.assertEqual(config.per_scene_daily_limit, 1)

    def test_environment_overrides_take_effect(self):
        os.environ["TIANJI_AI_RATE_LIMIT_DAILY"] = "2"
        os.environ["TIANJI_AI_RATE_LIMIT_PER_SCENE_DAILY"] = "2"
        os.environ["TIANJI_AI_RATE_LIMIT_DIR"] = str(self.dir)
        store = RateLimitStore.from_environment()
        self.assertEqual(store.config.daily_limit, 2)
        self.assertEqual(store.config.per_scene_daily_limit, 2)
        self.assertEqual(store.config.store_dir, self.dir)
        store.check_and_reserve(user_token=_TOKEN_A, scene="dream", now=_DAY1)
        store.check_and_reserve(user_token=_TOKEN_A, scene="dream", now=_DAY1)
        with self.assertRaises(RateLimitError) as caught:
            store.check_and_reserve(user_token=_TOKEN_A, scene="dream", now=_DAY1)
        self.assertEqual(caught.exception.code, "rate_limit_daily_exceeded")

    def test_invalid_environment_fails_closed(self):
        for key, value in (
            ("TIANJI_AI_RATE_LIMIT_DAILY", "five"),
            ("TIANJI_AI_RATE_LIMIT_DAILY", "-1"),
            ("TIANJI_AI_RATE_LIMIT_DAILY", "2.5"),
            ("TIANJI_AI_RATE_LIMIT_PER_SCENE_DAILY", "none"),
        ):
            os.environ[key] = value
            with self.assertRaises(RateLimitError) as caught:
                RateLimitConfig.from_environment()
            self.assertEqual(caught.exception.code, "rate_limit_unavailable")
            os.environ.pop(key, None)


class SupplierIndependenceTest(_CleanEnv):
    def test_limiter_shares_no_state_with_the_call_manager(self):
        # AST guard on code (docstring prose may name the manager):
        # the limiter module must not import the call manager, the
        # dream evaluator, or metering. Supplier budgets stay in
        # the manager's own per-record ledger; this module counts
        # requests per user only.
        import ast
        source = Path(__file__).resolve().parent.parent.joinpath(
            "src", "tianji_kb", "ai_rate_limit.py"
        ).read_text(encoding="utf-8")
        tree = ast.parse(source)
        imported = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                imported.update(alias.name for alias in node.names)
            elif isinstance(node, ast.ImportFrom):
                imported.add(node.module or "")
        for name in imported:
            self.assertNotIn("ai_call_manager", name)
            self.assertNotIn("dream_real_eval", name)
            self.assertNotIn("ai_metering", name)


if __name__ == "__main__":
    unittest.main()
