"""TJ-031.20 (E0428) Lane A: ai_call_manager contract tests.

All tests use explicitly labelled local test doubles (fake
providers, temporary authorization records, a fresh MeterStore).
They are NOT real-model acceptance: no model service is called
and no vendor credential is read.
"""
import asyncio
import json
import os
import tempfile
import threading
import time
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

from tianji_kb import ai_call_manager as manager
from tianji_kb.ai_call_manager import (
    AiCallResult,
    AuthorizationError,
    is_ai_enabled,
    record_call,
    validate_authorization_record,
)
from tianji_kb.ai_metering import MeterStore
from tianji_kb.ai_vendor_config import get_vendor
from tianji_kb.model_client import ModelClientError


def _record(**overrides):
    now = datetime.now(timezone.utc)
    base = {
        "authorization_id": "tj0428-test-001",
        "approver": "user",
        "platform": "amd-token-factory",
        "model": "DeepSeek-V4-Flash",
        "scope": "ai product call",
        "budget_pts": 0.01,
        # Hard constraints (ChatGPT final review, PR #600): the
        # record must carry an attempt cap; 5 matches the approved
        # product-call scope (at most 5 fixed synthetic calls).
        "max_attempts": 5,
        "max_concurrent": 1,
        "issued_at": (now - timedelta(hours=1)).isoformat(),
        "expires_at": (now + timedelta(hours=1)).isoformat(),
    }
    base.update(overrides)
    return base


class _CleanEnv(unittest.TestCase):
    def setUp(self):
        self._saved = {}
        for key in list(os.environ):
            if key.startswith("TIANJI_AI"):
                self._saved[key] = os.environ.pop(key)
        manager._CLAIMED_IDS.clear()
        # Tolerant on purpose: the hard-constraint tests must also
        # run (and fail) against the old code, which has no ledger.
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


class AuthorizationValidationTests(_CleanEnv):
    def test_valid_record_passes(self):
        self.assertEqual(
            validate_authorization_record(
                _record(), platform="amd-token-factory",
                model="DeepSeek-V4-Flash",
            )["authorization_id"],
            "tj0428-test-001",
        )

    def test_connector_approved_by_field_accepted(self):
        record = _record()
        record.pop("approver")
        record["approved_by"] = "user"
        validate_authorization_record(
            record, platform="amd-token-factory", model="DeepSeek-V4-Flash"
        )

    def test_wrong_approver_refused(self):
        with self.assertRaises(AuthorizationError):
            validate_authorization_record(
                _record(approver="agent"),
                platform="amd-token-factory", model="DeepSeek-V4-Flash",
            )

    def test_wrong_scope_refused_scopes_never_cross(self):
        with self.assertRaises(AuthorizationError):
            validate_authorization_record(
                _record(scope="dream real-model evaluation"),
                platform="amd-token-factory", model="DeepSeek-V4-Flash",
            )

    def test_wrong_platform_and_model_refused(self):
        with self.assertRaises(AuthorizationError):
            validate_authorization_record(
                _record(), platform="internai-duanyan",
                model="DeepSeek-V4-Flash",
            )
        with self.assertRaises(AuthorizationError):
            validate_authorization_record(
                _record(), platform="amd-token-factory",
                model="DeepSeek-V4.1-Flash",
            )

    def test_expired_and_overlong_validity_refused(self):
        now = datetime.now(timezone.utc)
        with self.assertRaises(AuthorizationError):
            validate_authorization_record(
                _record(expires_at=(now - timedelta(minutes=1)).isoformat()),
                platform="amd-token-factory", model="DeepSeek-V4-Flash",
            )
        with self.assertRaises(AuthorizationError):
            validate_authorization_record(
                _record(expires_at=(now + timedelta(hours=25)).isoformat()),
                platform="amd-token-factory", model="DeepSeek-V4-Flash",
            )

    def test_naive_authorization_times_are_refused(self):
        # A time without an explicit offset must never be silently
        # read as UTC: an operator writing local wall time would
        # otherwise gain the whole local offset of extra validity.
        now = datetime.now(timezone.utc)
        naive = (now - timedelta(hours=1)).strftime("%Y-%m-%dT%H:%M:%S")
        for overrides in (
            {"issued_at": naive},
            {"expires_at": naive},
        ):
            with self.assertRaises(AuthorizationError, msg=str(overrides)):
                validate_authorization_record(
                    _record(**overrides),
                    platform="amd-token-factory", model="DeepSeek-V4-Flash",
                )
        # The same instants with an explicit +08:00 offset pass.
        cst = timezone(timedelta(hours=8))
        validate_authorization_record(
            _record(
                issued_at=(now - timedelta(hours=1)).astimezone(cst).isoformat(),
                expires_at=(now + timedelta(hours=1)).astimezone(cst).isoformat(),
            ),
            platform="amd-token-factory", model="DeepSeek-V4-Flash",
        )

    def test_budget_cap_refused(self):
        with self.assertRaises(AuthorizationError):
            validate_authorization_record(
                _record(budget_pts=0.02),
                platform="amd-token-factory", model="DeepSeek-V4-Flash",
            )
        with self.assertRaises(AuthorizationError):
            validate_authorization_record(
                _record(budget_pts=0),
                platform="amd-token-factory", model="DeepSeek-V4-Flash",
            )

    def test_max_attempts_required_and_positive_integer(self):
        record = _record()
        record.pop("max_attempts")
        with self.assertRaises(AuthorizationError):
            validate_authorization_record(
                record, platform="amd-token-factory",
                model="DeepSeek-V4-Flash",
            )
        for bad in (0, -1, 1.0, "5", True, None):
            with self.assertRaises(AuthorizationError):
                validate_authorization_record(
                    _record(max_attempts=bad),
                    platform="amd-token-factory",
                    model="DeepSeek-V4-Flash",
                )

    def test_max_concurrent_defaults_to_one_and_must_be_positive(self):
        record = _record()
        record.pop("max_concurrent")
        validate_authorization_record(
            record, platform="amd-token-factory",
            model="DeepSeek-V4-Flash",
        )
        for bad in (0, -2, 1.5, "2", True, None):
            with self.assertRaises(AuthorizationError):
                validate_authorization_record(
                    _record(max_concurrent=bad),
                    platform="amd-token-factory",
                    model="DeepSeek-V4-Flash",
                )

    def test_duanyan_cap_must_be_exactly_integer_one(self):
        record = _record(
            platform="internai-duanyan",
            model="deepseek-v4.1-flash-1017",
            cap_mo_points=1,
        )
        record.pop("budget_pts")
        validate_authorization_record(
            record, platform="internai-duanyan",
            model="deepseek-v4.1-flash-1017",
        )
        for bad_cap in (1.0, "1", True, 2, None):
            bad = _record(
                platform="internai-duanyan",
                model="deepseek-v4.1-flash-1017",
                cap_mo_points=bad_cap,
            )
            bad.pop("budget_pts")
            with self.assertRaises(AuthorizationError):
                validate_authorization_record(
                    bad, platform="internai-duanyan",
                    model="deepseek-v4.1-flash-1017",
                )


class IsAiEnabledTests(_CleanEnv):
    def _write_record(self, record):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        path = Path(tmp.name) / "authorization.json"
        path.write_text(json.dumps(record), encoding="utf-8")
        return path

    def test_disabled_by_default_no_record(self):
        self.assertFalse(is_ai_enabled())

    def test_enabled_with_valid_record(self):
        path = self._write_record(_record())
        with patch.dict(
            os.environ,
            {
                "TIANJI_AI_AUTHORIZATION_PATH": str(path),
                # TJ-031.53: AMD (trial, production prohibited)
                # is no longer the default primary; an AMD record
                # enables AI only when AMD is explicitly selected.
                "TIANJI_AI_VENDOR": "amd-token-factory",
            },
        ):
            self.assertTrue(is_ai_enabled())

    def test_invalid_record_keeps_ai_disabled(self):
        path = self._write_record(_record(approver="agent"))
        with patch.dict(
            os.environ,
            {"TIANJI_AI_AUTHORIZATION_PATH": str(path)},
        ):
            self.assertFalse(is_ai_enabled())

    def test_claim_by_another_process_keeps_ai_disabled(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        record = _record()
        path = Path(tmp.name) / "authorization.json"
        path.write_text(json.dumps(record), encoding="utf-8")
        claims = Path(tmp.name) / "claims"
        claims.mkdir()
        (claims / "claim-tj0428-test-001.json").write_text(
            "{}", encoding="utf-8"
        )
        with patch.dict(
            os.environ,
            {"TIANJI_AI_AUTHORIZATION_PATH": str(path)},
        ):
            self.assertFalse(is_ai_enabled())

    def test_claim_by_this_process_keeps_ai_enabled(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        record = _record()
        path = Path(tmp.name) / "authorization.json"
        path.write_text(json.dumps(record), encoding="utf-8")
        with patch.dict(
            os.environ,
            {
                "TIANJI_AI_AUTHORIZATION_PATH": str(path),
                "TIANJI_AI_VENDOR": "amd-token-factory",
            },
        ):
            self.assertTrue(is_ai_enabled())
            manager._claim_authorization(record, str(path))
            self.assertTrue(is_ai_enabled())
            # A second claim of the same record is refused.
            manager._CLAIMED_IDS.clear()
            with self.assertRaises(AuthorizationError):
                manager._claim_authorization(record, str(path))
            self.assertFalse(is_ai_enabled())


class _FakeProvider:
    """Explicitly labelled test double for one vendor."""

    def __init__(self, *, text="fake reply", model="DeepSeek-V4-Flash",
                 usage=None, error=None, chunks=None, delay=0.0):
        self.settings = {"model": model, "key": "test-only-key"}
        self._text = text
        self._usage = usage or {"prompt_tokens": 10, "completion_tokens": 5}
        self._error = error
        self._chunks = chunks
        self._delay = delay
        self.calls = 0

    async def chat(self, messages, *, max_tokens, temperature=0):
        self.calls += 1
        if self._delay:
            await asyncio.sleep(self._delay)
        if self._error is not None:
            raise self._error
        return {
            "text": self._text,
            "model": self.settings["model"],
            "usage": dict(self._usage),
        }

    async def chat_stream(self, messages, *, max_tokens, temperature=0,
                          usage=None):
        self.calls += 1
        if self._delay:
            await asyncio.sleep(self._delay)
        if self._error is not None:
            raise self._error
        if usage is not None:
            usage.update(self._usage)
        for chunk in self._chunks or ["fake ", "reply"]:
            yield chunk


def _patched_manager(test, providers, record=None):
    """Patch the manager to use fake providers + enabled AI."""
    amd = get_vendor("amd-token-factory")
    duanyan = get_vendor("internai-duanyan")
    vendors = {"amd-token-factory": amd, "internai-duanyan": duanyan}
    built = [(vendors[name], provider) for name, provider in providers]
    auth_record = record if record is not None else _record()
    patches = [
        patch.object(manager, "is_ai_enabled", return_value=True),
        patch.object(
            manager, "_build_provider",
            side_effect=lambda name, **kw: next(
                (item for item in built if item[0].name == name), None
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
    return built


class CompleteTextTests(_CleanEnv):
    def test_disabled_by_default_returns_error_result_never_raises(self):
        result = manager.complete_text("hello")
        self.assertEqual(result.error, "ai_disabled")
        self.assertEqual(result.text, "")
        self.assertTrue(result.degraded)
        self.assertIsInstance(result, AiCallResult)

    def test_invalid_request_shapes(self):
        _patched_manager(self, [("amd-token-factory", _FakeProvider())])
        for bad in ("", "   ", None, 123):
            result = manager.complete_text(bad)
            self.assertEqual(result.error, "invalid_request")
            self.assertEqual(result.text, "")
        self.assertEqual(
            manager.complete_text("hi", max_tokens=0).error,
            "invalid_request",
        )
        self.assertEqual(
            manager.complete_text("hi", timeout_s=0).error, "invalid_request"
        )
        self.assertEqual(
            manager.complete_text("hi", timeout_s=121).error,
            "invalid_request",
        )

    def test_success_from_primary_vendor_not_degraded(self):
        fake = _FakeProvider()
        _patched_manager(self, [("amd-token-factory", fake)])
        result = manager.complete_text("hello", max_tokens=384)
        self.assertIsNone(result.error)
        self.assertEqual(result.text, "fake reply")
        self.assertEqual(result.provider, "amd-token-factory")
        self.assertEqual(result.model, "DeepSeek-V4-Flash")
        self.assertEqual(result.prompt_tokens, 10)
        self.assertEqual(result.completion_tokens, 5)
        self.assertFalse(result.degraded)
        self.assertEqual(fake.calls, 1)
        self.assertEqual(self._store.summary()["calls"], 1)

    def test_failover_to_unauthorized_vendor_is_blocked(self):
        # ChatGPT final review (PR #600): a fallback vendor the
        # record does not authorize must never be called, even when
        # the primary fails. The AMD record authorizes AMD only, so
        # the DuanYan fallback is skipped entirely -- the block
        # comes from the authorization check, not from a missing
        # key (the fake is fully configured). The primary is
        # retried 3 times (transient), then the call fails with the
        # primary's error.
        failing = _FakeProvider(error=ModelClientError("timeout"))
        fallback = _FakeProvider(text="fallback reply")
        _patched_manager(
            self,
            [("amd-token-factory", failing), ("internai-duanyan", fallback)],
        )
        result = manager.complete_text("hello")
        self.assertEqual(result.error, "timeout")
        self.assertEqual(result.text, "")
        self.assertTrue(result.degraded)
        self.assertEqual(failing.calls, 3)
        self.assertEqual(fallback.calls, 0)

    def test_all_vendors_failing_returns_last_error_never_raises(self):
        failing = _FakeProvider(error=ModelClientError("server"))
        _patched_manager(self, [("amd-token-factory", failing)])
        result = manager.complete_text("hello")
        self.assertEqual(result.error, "server")
        self.assertEqual(result.text, "")
        self.assertTrue(result.degraded)

    def test_unexpected_provider_exception_is_a_failure_result(self):
        failing = _FakeProvider(error=RuntimeError("boom"))
        _patched_manager(self, [("amd-token-factory", failing)])
        result = manager.complete_text("hello")
        self.assertEqual(result.error, "provider_failed")
        self.assertEqual(result.text, "")

    def test_no_provider_configured(self):
        _patched_manager(self, [])
        result = manager.complete_text("hello")
        self.assertEqual(result.error, "not_configured")

    def test_key_in_prompt_fails_closed(self):
        fake = _FakeProvider()
        _patched_manager(self, [("amd-token-factory", fake)])
        result = manager.complete_text("my key is test-only-key here")
        self.assertEqual(result.error, "context_rejected")
        self.assertEqual(fake.calls, 0)


class AuthorizationHardConstraintTests(_CleanEnv):
    """ChatGPT final review (PR #600): hard authorization blocks.

    All blocks are proven with local test doubles only -- no real
    provider call, no real key, no quota. Each test asserts the
    fake provider was never (or no longer) reached, so the block
    is proven by the absence of a request, not by an error string
    alone. Worst-case reserve for "hello" / 384 output tokens on
    AMD: (5 UTF-8 bytes + 8 framing tokens) * 0.14 + 384 * 0.28
    per 1M pts = 0.00010934 pts.
    """

    def test_budget_exhausted_blocks_before_any_request(self):
        fake = _FakeProvider()
        _patched_manager(
            self, [("amd-token-factory", fake)],
            record=_record(budget_pts=0.0001),
        )
        result = manager.complete_text("hello", max_tokens=384)
        self.assertEqual(result.error, "authorization_budget_exhausted")
        self.assertEqual(result.text, "")
        self.assertEqual(fake.calls, 0)

    def test_retries_count_as_attempts_and_exhaustion_blocks(self):
        failing = _FakeProvider(error=ModelClientError("timeout"))
        _patched_manager(
            self, [("amd-token-factory", failing)],
            record=_record(max_attempts=2),
        )
        result = manager.complete_text("hello")
        self.assertEqual(result.error, "authorization_attempts_exhausted")
        self.assertEqual(failing.calls, 2)
        second = manager.complete_text("hello")
        self.assertEqual(second.error, "authorization_attempts_exhausted")
        self.assertEqual(failing.calls, 2)

    def test_concurrent_calls_over_cap_are_blocked(self):
        slow = _FakeProvider(delay=2.0)
        _patched_manager(
            self, [("amd-token-factory", slow)],
            record=_record(max_attempts=10, max_concurrent=1),
        )
        results = []

        def run():
            results.append(manager.complete_text("hello"))

        first = threading.Thread(target=run)
        second = threading.Thread(target=run)
        first.start()
        time.sleep(0.3)
        second.start()
        first.join()
        second.join()
        self.assertEqual(len(results), 2)
        errors = sorted(result.error or "" for result in results)
        self.assertEqual(errors, ["", "authorization_concurrency_exceeded"])
        self.assertEqual(
            [result.text for result in results if result.error is None],
            ["fake reply"],
        )
        self.assertEqual(slow.calls, 1)
        self.assertEqual(self._store.summary()["calls"], 2)

    def test_unauthorized_fallback_blocked_even_without_retry(self):
        # Non-retryable primary failure: the fallback is still
        # skipped, proving the block is about authorization, not
        # about retry exhaustion.
        failing = _FakeProvider(error=ModelClientError("auth"))
        fallback = _FakeProvider(text="fallback reply")
        _patched_manager(
            self,
            [("amd-token-factory", failing), ("internai-duanyan", fallback)],
        )
        result = manager.complete_text("hello")
        self.assertEqual(result.error, "auth")
        self.assertEqual(result.text, "")
        self.assertEqual(failing.calls, 1)
        self.assertEqual(fallback.calls, 0)

    def test_failed_tries_consume_budget_cumulatively(self):
        # Budget 0.0002 pts, reserve 0.00010934 per try: the first
        # transient failure books its reserve as spent, so the
        # retry pre-check (0.00010934 + 0.00010934 > 0.0002) blocks.
        failing = _FakeProvider(error=ModelClientError("timeout"))
        _patched_manager(
            self, [("amd-token-factory", failing)],
            record=_record(budget_pts=0.0002, max_attempts=10),
        )
        result = manager.complete_text("hello")
        self.assertEqual(result.error, "authorization_budget_exhausted")
        self.assertEqual(failing.calls, 1)
        entry = manager._AUTH_LEDGER["tj0428-test-001"]
        self.assertAlmostEqual(entry.pts_spent, 0.00010934, places=8)
        self.assertEqual(entry.attempts_used, 1)

    def test_unpriced_vendor_call_blocked_on_unverifiable_budget(self):
        # DuanYan has no published rate: the cumulative budget
        # cannot be bounded, so even an authorized call is blocked
        # rather than allowed without enforcement.
        fake = _FakeProvider()
        record = _record(
            platform="internai-duanyan",
            model="deepseek-v4.1-flash-1017",
            cap_mo_points=1,
            max_attempts=5,
        )
        record.pop("budget_pts")
        _patched_manager(
            self, [("internai-duanyan", fake)], record=record
        )
        result = manager.complete_text("hello")
        self.assertEqual(result.error, "authorization_budget_unverifiable")
        self.assertEqual(result.text, "")
        self.assertEqual(fake.calls, 0)


class CompleteTextStreamTests(_CleanEnv):
    def test_stream_yields_chunks_and_meters(self):
        fake = _FakeProvider(chunks=["hel", "lo"])
        _patched_manager(self, [("amd-token-factory", fake)])
        chunks = list(manager.complete_text_stream("hello"))
        self.assertEqual(chunks, ["hel", "lo"])
        self.assertEqual(fake.calls, 1)
        summary = self._store.summary()
        self.assertEqual(summary["calls"], 1)
        self.assertEqual(summary["prompt_tokens"], 10)
        self.assertEqual(summary["completion_tokens"], 5)

    def test_stream_disabled_yields_nothing(self):
        chunks = list(manager.complete_text_stream("hello"))
        self.assertEqual(chunks, [])
        self.assertEqual(self._store.summary()["calls"], 1)
        self.assertEqual(self._store.summary()["errors"], 1)

    def test_stream_provider_error_yields_nothing(self):
        fake = _FakeProvider(error=ModelClientError("timeout"))
        _patched_manager(self, [("amd-token-factory", fake)])
        self.assertEqual(list(manager.complete_text_stream("hello")), [])
        self.assertEqual(self._store.summary()["errors"], 1)


class _SlowStreamProvider:
    """Fake stream: one chunk, then a slow background request.

    The request stays in flight for ``stall_s`` after the first
    chunk, so a consumer that closes the generator early does so
    while the vendor request is still running. ``finished`` fires
    when the background request actually ends. ``usage`` (default
    None: no usage reported) is written into the manager's usage
    dict only at the end, like the real provider's final usage
    payload.
    """

    def __init__(self, *, stall_s=3.0, usage=None):
        self.settings = {"model": "DeepSeek-V4-Flash", "key": "test-only-key"}
        self._stall_s = stall_s
        self._usage = usage
        self.calls = 0
        self.finished = threading.Event()

    async def chat_stream(self, messages, *, max_tokens, temperature=0,
                          usage=None):
        self.calls += 1
        yield "first"
        await asyncio.sleep(self._stall_s)
        if self._usage is not None and usage is not None:
            usage.update(self._usage)
        self.finished.set()


class _UsageReportingProvider:
    """Fake that reports exactly the usage payload it is given
    (including None / partial / wrong-typed payloads)."""

    def __init__(self, usage):
        self.settings = {"model": "DeepSeek-V4-Flash", "key": "test-only-key"}
        self._usage = usage
        self.calls = 0

    async def chat(self, messages, *, max_tokens, temperature=0):
        self.calls += 1
        return {
            "text": "fake reply",
            "model": self.settings["model"],
            "usage": self._usage,
        }


class EarlyStreamCloseTests(_CleanEnv):
    """ChatGPT review round 2, issue 1 (PR #600): the streaming
    concurrency permit and budget reservation must be held until
    the vendor request has actually ended.

    Proves no early release (permit still held right after an
    early close, while the request is in flight) and no leak
    (permit released exactly once, reservation settled, after the
    request ends). All local doubles; no real provider call.
    """

    def test_early_close_holds_permit_until_request_ends(self):
        fake = _SlowStreamProvider(stall_s=3.0, usage=None)
        _patched_manager(self, [("amd-token-factory", fake)])
        gen = manager.complete_text_stream("hello")
        self.assertEqual(next(gen), "first")
        gen.close()
        entry = manager._AUTH_LEDGER["tj0428-test-001"]
        # Permit still held while the request is in flight: no
        # second acquire, and the reserve is still outstanding.
        self.assertFalse(entry.semaphore.acquire(blocking=False))
        self.assertGreater(entry.pts_reserved, 0)
        # Wait for the background request to end, then the permit
        # is released exactly once and the reservation is settled
        # (no usage was reported, so at the reserve, not zero).
        self.assertTrue(fake.finished.wait(timeout=10))
        reserve = manager._worst_case_cost_pts(
            get_vendor("amd-token-factory"), prompt_text="hello",
            system_text="", max_tokens=384,
        )
        deadline = time.time() + 5
        released = False
        while time.time() < deadline:
            if (
                self._store.summary()["calls"] == 1
                and entry.semaphore.acquire(blocking=False)
            ):
                entry.semaphore.release()
                released = True
                break
            time.sleep(0.05)
        self.assertTrue(
            released, "permit never released after request ended"
        )
        self.assertEqual(entry.pts_reserved, 0)
        # Exactly once: the reserve booked a single time, not
        # twice and not zero.
        self.assertAlmostEqual(entry.pts_spent, reserve, places=9)


class MissingUsageSettlementTests(_CleanEnv):
    """ChatGPT review round 2, issue 2 (PR #600): budget
    settlement must distinguish real zero usage from unknown
    usage. Missing / incomplete / invalid vendor usage settles at
    the reserved budget, never at zero. All local doubles.
    """

    def test_missing_or_invalid_usage_settles_at_reserve(self):
        # Worst-case reserve for "hello" / 384 output tokens on AMD
        # under the byte-length bound, derived from first
        # principles here (not via the helper under test): (5
        # UTF-8 bytes + 8 framing tokens) * 0.14 + 384 * 0.28 per
        # 1M pts = 0.00010934 pts.
        reserve = 0.00010934
        fake = _UsageReportingProvider(None)
        _patched_manager(self, [("amd-token-factory", fake)])
        bad_usages = [
            None,
            {},
            {"prompt_tokens": 10},
            {"completion_tokens": 5},
            {"prompt_tokens": "10", "completion_tokens": 5},
            {"prompt_tokens": 10, "completion_tokens": "5"},
            {"prompt_tokens": -1, "completion_tokens": 5},
            {"prompt_tokens": 0, "completion_tokens": 5},
            {"prompt_tokens": 10, "completion_tokens": -2},
            {"prompt_tokens": True, "completion_tokens": 5},
        ]
        for usage in bad_usages:
            with self.subTest(usage=usage):
                manager._AUTH_LEDGER.clear()
                fake._usage = usage
                calls_before = fake.calls
                result = manager.complete_text("hello", max_tokens=384)
                self.assertIsNone(result.error)
                self.assertEqual(fake.calls, calls_before + 1)
                entry = manager._AUTH_LEDGER["tj0428-test-001"]
                self.assertEqual(entry.pts_reserved, 0)
                self.assertAlmostEqual(
                    entry.pts_spent, reserve, places=9
                )

    def test_complete_valid_usage_still_settles_at_actual(self):
        fake = _UsageReportingProvider(
            {"prompt_tokens": 10, "completion_tokens": 5}
        )
        _patched_manager(self, [("amd-token-factory", fake)])
        result = manager.complete_text("hello", max_tokens=384)
        self.assertIsNone(result.error)
        entry = manager._AUTH_LEDGER["tj0428-test-001"]
        self.assertAlmostEqual(
            entry.pts_spent,
            10 * 0.14 / 1_000_000 + 5 * 0.28 / 1_000_000,
            places=9,
        )


class PromptReservationBoundTests(_CleanEnv):
    """ChatGPT review round 2, issue 2 (PR #600): the prompt
    reservation must use a conservative upper bound that counts
    message-framing overhead and does not assume at most one token
    per character.
    """

    def test_cjk_heavy_prompt_reservation_is_conservative(self):
        vendor = get_vendor("amd-token-factory")
        text = "这是一个中文测试提示，用于验证预算保留是否充足。" * 2
        n_chars = len(text)
        old_bound = n_chars  # old: one token per character
        new_bound = manager._prompt_token_upper_bound(text, "")
        # Realistic estimate for CJK-heavy text: common words
        # tokenize below one token per character, but rare
        # characters split into two or three byte tokens, so 1.5
        # tokens per character is a realistic planning figure the
        # reservation must cover. The old bound misses it.
        realistic = (n_chars * 3) // 2
        self.assertLess(
            old_bound, realistic,
            "old 1-token-per-char bound under-reserves",
        )
        self.assertGreaterEqual(new_bound, realistic)
        # The new bound is the UTF-8 byte length plus framing for
        # the one user message: every CJK character is three
        # UTF-8 bytes, so it also covers the absolute worst case
        # of one token per byte.
        self.assertEqual(
            new_bound, len(text.encode("utf-8")) + 8
        )
        reserve = manager._worst_case_cost_pts(
            vendor, prompt_text=text, system_text="", max_tokens=384,
        )
        old_reserve = (old_bound * 0.14 + 384 * 0.28) / 1_000_000
        self.assertGreater(reserve, old_reserve)

    def test_system_message_counts_bytes_and_framing(self):
        text = "你好"
        system = "系统提示"
        bound = manager._prompt_token_upper_bound(text, system)
        self.assertEqual(
            bound,
            len(text.encode("utf-8"))
            + len(system.encode("utf-8"))
            + 2 * 8,
        )


class VendorStatusTests(_CleanEnv):
    def test_status_without_keys_makes_no_network_call(self):
        status = manager.get_vendor_status()
        self.assertEqual(
            [entry["name"] for entry in status],
            [
                "internai-duanyan",
                "amd-token-factory",
                "zhipu-glm",
                "simular",
                "qiniu",
            ],
        )
        for entry in status:
            self.assertFalse(entry["access_ok"])
            self.assertEqual(entry["models"], [])
            self.assertEqual(entry["quota"], "unknown")
            self.assertEqual(entry["balance"], "unknown")
            self.assertEqual(entry["expiry"], "unknown")
            self.assertIn("notes", entry)

    def test_status_probe_opt_in_uses_live_probe_when_key_present(self):
        def fake_probe(vendor, key):
            if vendor.name == "amd-token-factory":
                return True, ["DeepSeek-V4-Flash"], "1 pts remaining"
            return False, [], "unknown"

        env = {
            "TIANJI_AI_KEY_AMD": "test-only-amd",
            "TIANJI_AI_KEY_DUANYAN": "test-only-duanyan",
        }
        with patch.dict(os.environ, env):
            with patch.object(manager, "_probe_vendor", side_effect=fake_probe):
                status = manager.get_vendor_status(probe=True)
        amd = status[1]
        self.assertEqual(amd["name"], "amd-token-factory")
        self.assertTrue(amd["access_ok"])
        self.assertEqual(amd["models"], ["DeepSeek-V4-Flash"])
        self.assertEqual(amd["quota"], "1 pts remaining")
        self.assertEqual(amd["balance"], "1 pts remaining")
        self.assertFalse(status[0]["access_ok"])


class RecordCallTests(_CleanEnv):
    def test_record_call_meters_counts_tokens_latency_error_only(self):
        result = AiCallResult(
            text="must never be stored",
            model="DeepSeek-V4-Flash",
            provider="amd-token-factory",
            prompt_tokens=1000,
            completion_tokens=384,
            latency_ms=250,
            error=None,
            degraded=False,
        )
        record_call(result)
        rows = self._store.records()
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0].provider, "amd-token-factory")
        self.assertEqual(rows[0].prompt_tokens, 1000)
        self.assertEqual(rows[0].completion_tokens, 384)
        self.assertEqual(rows[0].latency_ms, 250)
        self.assertIsNone(rows[0].error)
        self.assertAlmostEqual(rows[0].cost, 0.00024752)
        blob = json.dumps(rows[0].__dict__, ensure_ascii=False)
        self.assertNotIn("must never be stored", blob)

    def test_record_call_unknown_provider_degrades_gracefully(self):
        record_call(
            AiCallResult(
                text="", model="", provider="", prompt_tokens=0,
                completion_tokens=0, latency_ms=0,
                error="ai_disabled", degraded=True,
            )
        )
        row = self._store.records()[0]
        self.assertEqual(row.provider, "unknown")
        self.assertEqual(row.error, "ai_disabled")


if __name__ == "__main__":
    unittest.main()
