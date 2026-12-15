"""D4 user rate limiting (E0449): anti-abuse hardening tests.

Global daily cap + cumulative total hard budget (user
adjudication 2026-12-06 item 6). The anonymous UUID is only a
client-side convenience identifier, never a reliable user
identity: per-user quotas alone cannot stop rotation abuse, so
the deployment-level caps -- which do not depend on identity --
are the mitigation, and their limits are stated honestly here
(rotation is bounded, not eliminated).

All tests use explicitly labelled local test doubles (temporary
counter directories, synthetic anonymous tokens, injected UTC
instants). No model service is called, no vendor credential is
read, and ai_enabled stays False. HTTP-level verification of the
new codes lives in test_tj0449_d4_rate_limit_http.py (offline
acceptance only, NOT public CI).
"""
import ast
import json
import multiprocessing
import os
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

from tianji_kb.ai_rate_limit import (
    DEFAULT_DAILY_LIMIT,
    DEFAULT_GLOBAL_DAILY_LIMIT,
    DEFAULT_PER_SCENE_DAILY_LIMIT,
    DEFAULT_TOTAL_MAX,
    RateLimitConfig,
    RateLimitError,
    RateLimitStore,
    anonymous_user_key,
)

_TOKEN_A = "anon-token-a-00000000-0000-4000-8000-000000000001"
_TOKEN_B = "anon-token-b-00000000-0000-4000-8000-000000000002"
_DAY1 = datetime(2026, 12, 6, 10, 0, tzinfo=timezone.utc)
_DAY2 = datetime(2026, 12, 7, 10, 0, tzinfo=timezone.utc)


def _token(index):
    return (
        f"anon-token-{index:02d}-00000000-0000-4000-8000-"
        f"{index:012d}"
    )


def _reserve_global_once(args):
    """Multiprocessing worker: one reservation, 1 on success."""
    directory, global_daily, token, scene = args
    store = RateLimitStore(
        directory,
        config=RateLimitConfig(
            daily_limit=5,
            per_scene_daily_limit=5,
            global_daily_limit=global_daily,
            total_max=10000,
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
               per_scene=DEFAULT_PER_SCENE_DAILY_LIMIT,
               global_daily=DEFAULT_GLOBAL_DAILY_LIMIT,
               total_max=DEFAULT_TOTAL_MAX):
        return RateLimitStore(
            self.dir,
            config=RateLimitConfig(
                daily_limit=daily,
                per_scene_daily_limit=per_scene,
                global_daily_limit=global_daily,
                total_max=total_max,
            ),
        )


class GlobalDailyCapTest(_CleanEnv):
    def test_global_cap_binds_even_when_per_user_quota_remains(self):
        # Three distinct users, each with a full per-user quota
        # left: the global cap of 3 is what stops the 4th call.
        store = self._store(global_daily=3)
        for index in range(3):
            result = store.check_and_reserve(
                user_token=_token(index), scene="dream", now=_DAY1)
            self.assertEqual(result["global_remaining"], 2 - index)
        with self.assertRaises(RateLimitError) as caught:
            store.check_and_reserve(
                user_token=_token(3), scene="dream", now=_DAY1)
        self.assertEqual(
            caught.exception.code, "rate_limit_global_daily_exceeded")
        # The refused user still has a full per-user quota: it is
        # the global cap, not the per-user cap, that refused.
        remaining = store.remaining(
            user_token=_token(3), scene="dream", now=_DAY1)
        self.assertEqual(remaining["daily_remaining"], DEFAULT_DAILY_LIMIT)
        self.assertEqual(remaining["global_remaining"], 0)

    def test_global_cap_resets_on_the_next_utc_day(self):
        store = self._store(global_daily=2)
        store.check_and_reserve(user_token=_token(0), scene="dream", now=_DAY1)
        store.check_and_reserve(user_token=_token(1), scene="dream", now=_DAY1)
        with self.assertRaises(RateLimitError):
            store.check_and_reserve(
                user_token=_token(2), scene="dream", now=_DAY1)
        result = store.check_and_reserve(
            user_token=_token(2), scene="dream", now=_DAY2)
        self.assertEqual(result["global_remaining"], 1)

    def test_zero_global_cap_allows_nothing(self):
        store = self._store(global_daily=0)
        with self.assertRaises(RateLimitError) as caught:
            store.check_and_reserve(user_token=_TOKEN_A, scene="dream", now=_DAY1)
        self.assertEqual(
            caught.exception.code, "rate_limit_global_daily_exceeded")

    def test_global_denial_consumes_nothing_anywhere(self):
        store = self._store(global_daily=1)
        store.check_and_reserve(user_token=_token(0), scene="dream", now=_DAY1)
        with self.assertRaises(RateLimitError):
            store.check_and_reserve(
                user_token=_token(1), scene="dream", now=_DAY1)
        remaining = store.remaining(
            user_token=_token(1), scene="dream", now=_DAY1)
        self.assertEqual(remaining["daily_remaining"], DEFAULT_DAILY_LIMIT)
        self.assertEqual(remaining["global_remaining"], 0)
        self.assertEqual(remaining["total_remaining"], DEFAULT_TOTAL_MAX - 1)


class HardBudgetTest(_CleanEnv):
    def test_total_cap_refuses_everything_once_reached(self):
        store = self._store(total_max=2)
        store.check_and_reserve(user_token=_token(0), scene="dream", now=_DAY1)
        store.check_and_reserve(user_token=_token(1), scene="bazi", now=_DAY1)
        # A fresh user with a full per-user quota is still refused:
        # the hard budget overrides every per-user remainder.
        for token in (_token(2), _token(3)):
            with self.assertRaises(RateLimitError) as caught:
                store.check_and_reserve(
                    user_token=token, scene="dream", now=_DAY1)
            self.assertEqual(
                caught.exception.code, "rate_limit_hard_budget_exceeded")
        remaining = store.remaining(
            user_token=_token(2), scene="dream", now=_DAY1)
        self.assertEqual(remaining["total_remaining"], 0)
        self.assertEqual(remaining["daily_remaining"], DEFAULT_DAILY_LIMIT)

    def test_total_cap_is_cumulative_across_days(self):
        store = self._store(total_max=3)
        store.check_and_reserve(user_token=_token(0), scene="dream", now=_DAY1)
        store.check_and_reserve(user_token=_token(1), scene="dream", now=_DAY1)
        # Day 2: the per-user and global quotas reset, the total
        # cap does not.
        result = store.check_and_reserve(
            user_token=_token(0), scene="dream", now=_DAY2)
        self.assertEqual(result["total_remaining"], 0)
        with self.assertRaises(RateLimitError) as caught:
            store.check_and_reserve(
                user_token=_token(2), scene="dream", now=_DAY2)
        self.assertEqual(
            caught.exception.code, "rate_limit_hard_budget_exceeded")

    def test_zero_total_cap_allows_nothing(self):
        store = self._store(total_max=0)
        with self.assertRaises(RateLimitError) as caught:
            store.check_and_reserve(user_token=_TOKEN_A, scene="dream", now=_DAY1)
        self.assertEqual(
            caught.exception.code, "rate_limit_hard_budget_exceeded")

    def test_total_counter_survives_restart(self):
        store = self._store(total_max=5)
        store.check_and_reserve(user_token=_token(0), scene="dream", now=_DAY1)
        store.check_and_reserve(user_token=_token(1), scene="dream", now=_DAY1)
        del store
        restarted = self._store(total_max=5)
        remaining = restarted.remaining(
            user_token=_token(2), scene="dream", now=_DAY1)
        self.assertEqual(remaining["total_remaining"], 3)


class RotationAbuseTest(_CleanEnv):
    def test_rotation_is_bounded_by_the_global_cap_not_eliminated(self):
        # Five fresh UUIDs, one call each, global cap 3: exactly
        # 3 succeed. Rotation cannot mint quota past the global
        # cap -- but the 3 consumed calls could have belonged to
        # legitimate users, so fairness under rotation is NOT
        # guaranteed; only the budget is bounded. That residual
        # is stated in the module docstring, not hidden.
        store = self._store(global_daily=3)
        outcomes = []
        for index in range(5):
            try:
                store.check_and_reserve(
                    user_token=_token(index), scene="dream", now=_DAY1)
                outcomes.append(1)
            except RateLimitError:
                outcomes.append(0)
        self.assertEqual(sum(outcomes), 3)
        self.assertEqual(len(outcomes), 5)

    def test_rotation_across_days_is_bounded_by_the_total_cap(self):
        store = self._store(global_daily=100, total_max=4)
        for index in range(3):
            store.check_and_reserve(
                user_token=_token(index), scene="dream", now=_DAY1)
        # A new day with a fresh UUID still counts against the
        # cumulative total.
        store.check_and_reserve(
            user_token=_token(3), scene="dream", now=_DAY2)
        with self.assertRaises(RateLimitError) as caught:
            store.check_and_reserve(
                user_token=_token(4), scene="dream", now=_DAY2)
        self.assertEqual(
            caught.exception.code, "rate_limit_hard_budget_exceeded")


class HardeningConcurrencyTest(_CleanEnv):
    def test_processes_cannot_over_issue_the_global_cap(self):
        args = [
            (str(self.dir), 3, _token(index), "dream")
            for index in range(12)
        ]
        ctx = multiprocessing.get_context("fork")
        with ctx.Pool(6) as pool:
            outcomes = pool.map(_reserve_global_once, args)
        self.assertEqual(sum(outcomes), 3)
        self.assertEqual(len(outcomes), 12)

    def test_two_instances_agree_on_the_global_counter(self):
        instance_a = self._store(global_daily=3)
        instance_b = self._store(global_daily=3)
        outcomes = []
        for index in range(6):
            store = instance_a if index % 2 == 0 else instance_b
            try:
                store.check_and_reserve(
                    user_token=_token(index), scene="dream", now=_DAY1)
                outcomes.append(1)
            except RateLimitError:
                outcomes.append(0)
        self.assertEqual(sum(outcomes), 3)
        self.assertEqual(
            instance_a.remaining(user_token=_token(0), scene="dream", now=_DAY1),
            instance_b.remaining(user_token=_token(0), scene="dream", now=_DAY1),
        )
        self.assertEqual(
            instance_a.remaining(user_token=_token(0), scene="dream", now=_DAY1)
            ["global_remaining"],
            0,
        )


class HardeningDegradationTest(_CleanEnv):
    def test_malformed_global_counter_fails_closed_and_is_not_reset(self):
        store = self._store(global_daily=5)
        store.check_and_reserve(user_token=_TOKEN_A, scene="dream", now=_DAY1)
        path = self.dir / "_global" / "2026-12-06.json"
        path.write_bytes(b"{not json")
        with self.assertRaises(RateLimitError) as caught:
            store.check_and_reserve(user_token=_TOKEN_B, scene="dream", now=_DAY1)
        self.assertEqual(caught.exception.code, "rate_limit_unavailable")
        self.assertEqual(path.read_bytes(), b"{not json")

    def test_malformed_total_counter_fails_closed_and_is_not_reset(self):
        store = self._store(total_max=5)
        store.check_and_reserve(user_token=_TOKEN_A, scene="dream", now=_DAY1)
        path = self.dir / "_total.json"
        path.write_text(
            json.dumps({"version": 1, "kind": "total", "used": -1}),
            encoding="utf-8",
        )
        with self.assertRaises(RateLimitError) as caught:
            store.check_and_reserve(user_token=_TOKEN_B, scene="dream", now=_DAY1)
        self.assertEqual(caught.exception.code, "rate_limit_unavailable")
        self.assertEqual(
            json.loads(path.read_text(encoding="utf-8"))["used"], -1)

    def test_wrong_shape_global_counter_fails_closed(self):
        store = self._store(global_daily=5)
        global_dir = self.dir / "_global"
        global_dir.mkdir(parents=True)
        (global_dir / "2026-12-06.json").write_text(
            json.dumps({"version": 1, "date": "2026-12-06", "used": 0}),
            encoding="utf-8",
        )
        with self.assertRaises(RateLimitError) as caught:
            store.check_and_reserve(user_token=_TOKEN_A, scene="dream", now=_DAY1)
        self.assertEqual(caught.exception.code, "rate_limit_unavailable")

    def test_invalid_new_environment_values_fail_closed(self):
        for key, value in (
            ("TIANJI_AI_RATE_LIMIT_GLOBAL_DAILY", "five"),
            ("TIANJI_AI_RATE_LIMIT_GLOBAL_DAILY", "-1"),
            ("TIANJI_AI_RATE_LIMIT_TOTAL_MAX", "none"),
            ("TIANJI_AI_RATE_LIMIT_TOTAL_MAX", "-5"),
        ):
            os.environ[key] = value
            with self.assertRaises(RateLimitError) as caught:
                RateLimitConfig.from_environment()
            self.assertEqual(caught.exception.code, "rate_limit_unavailable")
            os.environ.pop(key, None)

    def test_remaining_reports_global_and_total_without_creating_files(self):
        store = self._store()
        first = store.remaining(user_token=_TOKEN_A, scene="dream", now=_DAY1)
        self.assertEqual(first["global_remaining"], DEFAULT_GLOBAL_DAILY_LIMIT)
        self.assertEqual(first["total_remaining"], DEFAULT_TOTAL_MAX)
        self.assertEqual(first["daily_remaining"], DEFAULT_DAILY_LIMIT)
        self.assertEqual(list(self.dir.rglob("*.json")), [])


class HardeningConfigTest(_CleanEnv):
    def test_defaults_are_five_one_five_hundred_ten_thousand(self):
        config = RateLimitConfig.from_environment()
        self.assertEqual(config.daily_limit, 5)
        self.assertEqual(config.per_scene_daily_limit, 1)
        self.assertEqual(config.global_daily_limit, 500)
        self.assertEqual(config.total_max, 10000)

    def test_environment_overrides_take_effect(self):
        os.environ["TIANJI_AI_RATE_LIMIT_GLOBAL_DAILY"] = "7"
        os.environ["TIANJI_AI_RATE_LIMIT_TOTAL_MAX"] = "9"
        os.environ["TIANJI_AI_RATE_LIMIT_DIR"] = str(self.dir)
        store = RateLimitStore.from_environment()
        self.assertEqual(store.config.global_daily_limit, 7)
        self.assertEqual(store.config.total_max, 9)


class SingleHostBoundaryTest(_CleanEnv):
    def test_limiter_has_no_network_or_manager_imports(self):
        # The store is local-file only: no manager, evaluator, or
        # metering imports (supplier budgets stay in the manager's
        # own ledger), and no network imports at all -- there is
        # no remote backend to reach, by design.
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
            self.assertNotIn("socket", name)
            self.assertNotIn("urllib", name)
            self.assertNotIn("requests", name)
            self.assertNotIn("httpx", name)

    def test_docstring_states_the_single_host_boundary(self):
        # Pins the honest boundary in prose: single-host multi-
        # process agreement does NOT prove cross-host consistency,
        # and cross-host consistency cannot be verified on the
        # current single-host topology.
        source = Path(__file__).resolve().parent.parent.joinpath(
            "src", "tianji_kb", "ai_rate_limit.py"
        ).read_text(encoding="utf-8")
        module_doc = ast.get_docstring(ast.parse(source)) or ""
        self.assertIn("Single-host only", module_doc)
        self.assertIn("cannot be verified on the current topology",
                      module_doc)
        self.assertIn("does NOT prove cross-host consistency", module_doc)


if __name__ == "__main__":
    unittest.main()
