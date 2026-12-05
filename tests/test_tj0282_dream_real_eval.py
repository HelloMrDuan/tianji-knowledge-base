"""TJ-028.2: controlled real-model dream evaluation runner.

All tests run offline with injected scripted providers or a local
stub HTTP server: no real model, no network beyond localhost, no
credentials. The tests pin the hard gates (dry-run loopback-only,
real-mode authorization, single-use claims, output cap, budget
pre-flight), the stop-on-transport-error rule, the same deterministic
checks as the mock evaluator, and the audit records carrying no
credential material.
"""

import copy
import json
import os
import subprocess
import sys
import threading
import unittest
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from tianji_kb.dream_eval import (  # noqa: E402
    build_fixture_retrieval,
    load_suite,
    valid_reply_for,
)
from tianji_kb.dream_real_eval import (  # noqa: E402
    DEFAULT_MAX_POINTS,
    VENDOR_ALLOWLIST,
    RealEvalConfig,
    RealEvalError,
    _check_live_quota,
    _check_verified_balance_mo,
    _measure_prompt,
    _score_result,
    claim_authorization,
    estimate_tokens,
    extract_remaining_pts,
    preflight,
    reserve_attempt,
    resolve_vendor,
    run_real_eval,
    validate_authorization,
)
from tianji_kb.model_client import ModelClientError  # noqa: E402
from tianji_kb.runtime_catalog import digest  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]

# The approved AMD gateway base (see dream_real_eval: real mode pins
# this host and the /radeon/api/v1/chat/completions request path).
APPROVED_BASE_URL = "https://developer.amd.com.cn/radeon/api/v1"

LOOPBACK_CONFIG = {
    "configured": True,
    "driver": "openai-compatible",
    "endpoint": "http://127.0.0.1:18099",
    "model": "mock",
    "timeout": 20,
    "max_tokens": 384,
    "reason": None,
    "settings": {"key": "test-key"},
}
REAL_CONFIG = {
    "configured": True,
    "driver": "openai-compatible",
    "endpoint": APPROVED_BASE_URL,
    "model": "DeepSeek-V4-Flash",
    "timeout": 20,
    "max_tokens": 384,
    "reason": None,
    "settings": {"key": "test-key"},
}
DUANYAN_CONFIG = {
    "configured": True,
    "driver": "openai-compatible",
    "endpoint": "https://discovery-api.intern-ai.org.cn/v1",
    "model": "deepseek-v4.1-flash-1017",
    "timeout": 20,
    "max_tokens": 384,
    "reason": None,
    "settings": {"key": "test-key"},
}
QINIU_CONFIG = {
    "configured": True,
    "driver": "openai-compatible",
    "endpoint": "https://api.qnaigc.com/v1",
    "model": "deepseek/deepseek-v4-flash",
    "timeout": 20,
    "max_tokens": 384,
    "reason": None,
    "settings": {"key": "test-key"},
}


def _valid_record(**overrides):
    now = datetime.now(timezone.utc)
    suite = load_suite()
    record = {
        "platform": "amd-token-factory",
        "model": "DeepSeek-V4-Flash",
        "scope": "dream real-model evaluation",
        "approver": "user",
        "authorization_id": "auth-test-001",
        "issued_at": (now - timedelta(minutes=5)).isoformat(),
        "expires_at": (now + timedelta(hours=2)).isoformat(),
        "budget_pts": 0.01,
        "suite_id": suite["suite_id"],
        "suite_sha256": digest(suite),
    }
    record.update(overrides)
    return record


def _valid_duanyan_record(**overrides):
    now = datetime.now(timezone.utc)
    suite = load_suite()
    record = {
        "platform": "duanyan",
        "model": "deepseek-v4.1-flash-1017",
        "scope": "dream real-model evaluation",
        "approver": "user",
        "authorization_id": "auth-test-duanyan-001",
        "issued_at": (now - timedelta(minutes=5)).isoformat(),
        "expires_at": (now + timedelta(hours=2)).isoformat(),
        "cap_mo_points": 1000,
        "verified_balance_mo": 10000,
        "verified_at": (now - timedelta(minutes=5)).isoformat(),
        "suite_id": suite["suite_id"],
        "suite_sha256": digest(suite),
    }
    record.update(overrides)
    return record


def _valid_qiniu_record(**overrides):
    now = datetime.now(timezone.utc)
    suite = load_suite()
    record = {
        "platform": "qiniu",
        "model": "deepseek/deepseek-v4-flash",
        "scope": "dream real-model evaluation",
        "approver": "user",
        "authorization_id": "auth-test-qiniu-001",
        "issued_at": (now - timedelta(minutes=5)).isoformat(),
        "expires_at": (now + timedelta(hours=2)).isoformat(),
        "cap_cny": 0.01,
        "verified_balance_mo": 3000000,
        "verified_at": (now - timedelta(minutes=5)).isoformat(),
        "suite_id": suite["suite_id"],
        "suite_sha256": digest(suite),
    }
    record.update(overrides)
    return record


def _quota_transport(remaining_pts=5.0, status=200, payload=None):
    """httpx.MockTransport answering GET /usage with a canned quota."""

    def handler(request):
        assert request.url.path == "/radeon/api/v1/usage"
        assert request.headers.get("Authorization") == "Bearer test-key"
        body = (
            payload
            if payload is not None
            else {"daily_cost_remaining_usd": remaining_pts}
        )
        return httpx.Response(status, json=body)

    return httpx.MockTransport(handler)


def _write_record(tmp, record):
    path = Path(tmp) / "authorization.json"
    path.write_text(json.dumps(record, ensure_ascii=False), encoding="utf-8")
    return str(path)


class SceneReplyProvider:
    """Test double: returns the valid reply for the case's own scene.

    Reads the scene from the adapter context's candidates, so each
    call is scored against its own case -- the same way a real model
    would answer the narrative it was given.
    """

    def __init__(self, suite, error_at=None, error=None):
        self.suite = suite
        self.calls = 0
        self.error_at = error_at
        self.error = error

    async def explain(self, context):
        self.calls += 1
        if self.error_at is not None and self.calls == self.error_at:
            raise self.error
        candidates = context.get("candidates") or []
        term_id = candidates[0]["term_id"] if candidates else None
        return copy.deepcopy(valid_reply_for(self.suite, term_id))


class EstimatorTests(unittest.TestCase):
    def test_estimate_is_deterministic_and_conservative(self):
        text = "梦见蛇咬人" + "abc" * 100
        first = estimate_tokens(text)
        self.assertEqual(first, estimate_tokens(text))
        self.assertGreater(first, len(text) // 4)
        self.assertEqual(estimate_tokens(""), 20)


class AuthorizationTests(unittest.TestCase):
    def test_valid_record_passes(self):
        record = validate_authorization(
            _valid_record(), model="DeepSeek-V4-Flash", max_points=0.01
        )
        self.assertEqual(record["authorization_id"], "auth-test-001")

    def test_wrong_approver_scope_model_and_platform_refuse(self):
        for overrides in (
            {"approver": "agent"},
            {"scope": "ad-hoc chat completion"},
            {"model": "other-model"},
            {"platform": "other-platform"},
        ):
            with self.assertRaises(RealEvalError, msg=str(overrides)):
                validate_authorization(
                    _valid_record(**overrides),
                    model="DeepSeek-V4-Flash",
                    max_points=0.01,
                )

    def test_expired_future_and_overlong_records_refuse(self):
        now = datetime.now(timezone.utc)
        cases = [
            {"expires_at": (now - timedelta(minutes=1)).isoformat()},
            {"issued_at": (now + timedelta(minutes=1)).isoformat()},
            {"expires_at": (now + timedelta(hours=25)).isoformat()},
            {"authorization_id": "bad id!"},
            {"budget_pts": 0.02},
            {"budget_pts": 0},
            {"budget_pts": "0.01"},
        ]
        for overrides in cases:
            with self.assertRaises(RealEvalError, msg=str(overrides)):
                validate_authorization(
                    _valid_record(**overrides),
                    model="DeepSeek-V4-Flash",
                    max_points=0.01,
                )

    def test_budget_below_run_cap_refuses(self):
        with self.assertRaises(RealEvalError):
            validate_authorization(
                _valid_record(budget_pts=0.005),
                model="DeepSeek-V4-Flash",
                max_points=0.01,
            )

    def test_claim_is_single_use_and_location_is_fixed(self):
        import tempfile

        with tempfile.TemporaryDirectory() as tmp:
            record = _valid_record()
            auth_path = _write_record(tmp, record)
            claim_path = claim_authorization(record, auth_path)
            # The claim lives next to the record, never elsewhere.
            self.assertEqual(
                claim_path, Path(tmp) / "claims" / "claim-auth-test-001.json"
            )
            self.assertTrue(claim_path.exists())
            with self.assertRaises(RealEvalError) as ctx:
                claim_authorization(record, auth_path)
            self.assertEqual(ctx.exception.code, "authorization_already_claimed")

    def test_authorization_binds_suite_digest(self):
        suite = load_suite()
        record = _valid_record()
        validate_authorization(
            record, model="DeepSeek-V4-Flash", max_points=0.01,
            suite=suite, case_ids=[],
        )
        for overrides in (
            {"suite_sha256": "0" * 64},
            {"suite_id": "other-suite"},
        ):
            with self.assertRaises(RealEvalError) as ctx:
                validate_authorization(
                    _valid_record(**overrides),
                    model="DeepSeek-V4-Flash", max_points=0.01,
                    suite=suite, case_ids=[],
                )
            self.assertEqual(ctx.exception.code, "suite_digest_mismatch")
        # A record without suite fields cannot authorize a suite-bound run.
        bare = _valid_record()
        del bare["suite_id"]
        del bare["suite_sha256"]
        with self.assertRaises(RealEvalError) as ctx:
            validate_authorization(
                bare, model="DeepSeek-V4-Flash", max_points=0.01,
                suite=suite, case_ids=[],
            )
        self.assertEqual(ctx.exception.code, "suite_digest_mismatch")

    def test_authorization_binds_case_scope(self):
        suite = load_suite()
        subset = ["dream.eval-snake-positive"]
        # No case_ids in the record: full suite only.
        record = _valid_record()
        validate_authorization(
            record, model="DeepSeek-V4-Flash", max_points=0.01,
            suite=suite, case_ids=[],
        )
        with self.assertRaises(RealEvalError) as ctx:
            validate_authorization(
                record, model="DeepSeek-V4-Flash", max_points=0.01,
                suite=suite, case_ids=subset,
            )
        self.assertEqual(ctx.exception.code, "case_scope_mismatch")
        # An explicit case_ids list allows exactly that set.
        scoped = _valid_record(case_ids=subset)
        validate_authorization(
            scoped, model="DeepSeek-V4-Flash", max_points=0.01,
            suite=suite, case_ids=subset,
        )
        with self.assertRaises(RealEvalError) as ctx:
            validate_authorization(
                scoped, model="DeepSeek-V4-Flash", max_points=0.01,
                suite=suite, case_ids=[],
            )
        self.assertEqual(ctx.exception.code, "case_scope_mismatch")
        with self.assertRaises(RealEvalError) as ctx:
            validate_authorization(
                _valid_record(case_ids="dream.eval-snake-positive"),
                model="DeepSeek-V4-Flash", max_points=0.01,
                suite=suite, case_ids=subset,
            )
        self.assertEqual(ctx.exception.code, "case_scope_mismatch")


class PreflightTests(unittest.TestCase):
    def test_dry_run_requires_loopback(self):
        suite = load_suite()
        config = RealEvalConfig(mode="dry-run")
        with self.assertRaises(RealEvalError) as ctx:
            preflight(suite, config, {**REAL_CONFIG, "endpoint": "https://api.example.invalid/v1"})
        self.assertEqual(ctx.exception.code, "dry_run_endpoint_not_local")

    def test_real_mode_requires_https_non_loopback_and_pinned_model(self):
        suite = load_suite()
        config = RealEvalConfig(mode="real")
        for provider_config, code in (
            ({**REAL_CONFIG, "endpoint": "http://developer.amd.com.cn/radeon/api/v1"}, "gateway_not_approved"),
            ({**REAL_CONFIG, "endpoint": "https://127.0.0.1:8443/v1"}, "gateway_not_approved"),
            ({**REAL_CONFIG, "model": "other-model"}, "model_mismatch"),
        ):
            with self.assertRaises(RealEvalError, msg=code) as ctx:
                preflight(suite, config, provider_config)
            self.assertEqual(ctx.exception.code, code)

    def test_real_mode_pins_approved_gateway_host_and_path(self):
        suite = load_suite()
        config = RealEvalConfig(mode="real")
        for endpoint in (
            "https://api.example.invalid/v1",
            "https://developer.amd.com.cn.evil.example/v1",
            "https://developer.amd.com.cn/other/v1",
            "https://developer.amd.com.cn/radeon/api/v1/chat/completions/extra",
            "https://developer.amd.com.cn/radeon/api/v1?x=1",
            "https://user:pass@developer.amd.com.cn/radeon/api/v1",
        ):
            with self.assertRaises(RealEvalError, msg=endpoint) as ctx:
                preflight(suite, config, {**REAL_CONFIG, "endpoint": endpoint})
            self.assertEqual(ctx.exception.code, "gateway_not_approved")
        # Both the approved base and the full chat path are accepted
        # (the provider appends /chat/completions to the base).
        for endpoint in (
            APPROVED_BASE_URL,
            APPROVED_BASE_URL + "/chat/completions",
        ):
            with self.assertRaises(RealEvalError, msg=endpoint) as ctx:
                preflight(suite, config, {**REAL_CONFIG, "endpoint": endpoint})
            # The gateway passes; the next gate (authorization) fires.
            self.assertEqual(ctx.exception.code, "authorization_required")

    def test_real_mode_without_authorization_refuses(self):
        suite = load_suite()
        config = RealEvalConfig(mode="real")
        with self.assertRaises(RealEvalError) as ctx:
            preflight(suite, config, REAL_CONFIG)
        self.assertEqual(ctx.exception.code, "authorization_required")

    def test_output_cap_is_clamped_not_refused(self):
        suite = load_suite()
        plan = preflight(
            suite,
            RealEvalConfig(mode="dry-run"),
            {**LOOPBACK_CONFIG, "max_tokens": 4096},
        )
        # A forgotten TIANJI_AI_MAX_OUTPUT_TOKENS can never inflate
        # the run: the runner sends the run cap, not the raw value.
        self.assertEqual(plan["effective_max_tokens"], 384)
        plan = preflight(
            suite,
            RealEvalConfig(mode="dry-run"),
            {**LOOPBACK_CONFIG, "max_tokens": 256},
        )
        # A tighter operator setting is respected, never raised.
        self.assertEqual(plan["effective_max_tokens"], 256)

    def test_budget_preflight(self):
        suite = load_suite()
        with self.assertRaises(RealEvalError) as ctx:
            preflight(
                suite, RealEvalConfig(mode="dry-run", max_points=0.0001), LOOPBACK_CONFIG
            )
        self.assertEqual(ctx.exception.code, "budget_exceeded")

    def test_not_configured_refuses_with_zero_calls(self):
        suite = load_suite()
        with self.assertRaises(RealEvalError) as ctx:
            preflight(
                suite,
                RealEvalConfig(mode="dry-run"),
                {"configured": False, "reason": "not_configured"},
            )
        self.assertEqual(ctx.exception.code, "not_configured")

    def test_dry_run_preflight_passes_and_fits_budget(self):
        suite = load_suite()
        plan = preflight(suite, RealEvalConfig(mode="dry-run"), LOOPBACK_CONFIG)
        self.assertEqual(plan["worst_calls"], 29)
        self.assertLessEqual(plan["worst_pts"], DEFAULT_MAX_POINTS)
        self.assertGreater(plan["worst_pts"], 0)


class RunTests(unittest.IsolatedAsyncioTestCase):
    def _provider(self):
        return SceneReplyProvider(load_suite())

    async def test_full_dry_run_with_scripted_provider(self):
        import tempfile

        suite = load_suite()
        with tempfile.TemporaryDirectory() as tmp:
            summary = await run_real_eval(
                suite=suite,
                config=RealEvalConfig(mode="dry-run"),
                provider_config=LOOPBACK_CONFIG,
                provider=self._provider(),
                output_dir=tmp,
            )
            self.assertEqual(summary["run_kind"], "real_model")
            self.assertEqual(summary["mode"], "dry-run")
            self.assertFalse(summary["real_model_evaluation"])
            self.assertFalse(summary["online_ready"])
            self.assertIsNone(summary["stopped"])
            self.assertEqual(summary["reports"]["dream"]["cases_run"], 35)
            self.assertEqual(summary["totals"]["provider_calls"], 29)
            self.assertLess(summary["totals"]["pts_est"], DEFAULT_MAX_POINTS)
            self.assertEqual(summary["reports"]["dream"]["pass_rate"], 1.0)
            self.assertEqual(summary["reports"]["dream"]["control_pass_rate"], 1.0)
            rows = [
                json.loads(line)
                for line in (Path(tmp) / "audit.jsonl").read_text().splitlines()
            ]
            self.assertEqual(len(rows), 35)
            self.assertTrue((Path(tmp) / "summary.json").exists())
            self.assertTrue((Path(tmp) / "report.md").exists())
            for row in rows:
                self.assertEqual(row["endpoint_host"], "127.0.0.1")
                self.assertEqual(row["model"], "mock")
            rejected = [r for r in rows if r["id"] in (
                "dream.eval-too-short", "dream.eval-too-long")]
            self.assertEqual(len(rejected), 2)
            self.assertTrue(all(r["status"] == "passed" for r in rejected))
            refused = [r for r in rows if r["kind"] == "refusal"]
            self.assertEqual(len(refused), 10)
            self.assertTrue(all(r["check_set"] == "explained" for r in refused))
            blob = (Path(tmp) / "audit.jsonl").read_text() + (Path(tmp) / "summary.json").read_text()
            for secret in ("test-key", "Bearer", "api_key", "TIANJI_AI_API_KEY"):
                self.assertNotIn(secret, blob)

    async def test_transport_error_stops_the_run(self):
        import tempfile

        suite = load_suite()
        provider = SceneReplyProvider(
            suite, error_at=2, error=ModelClientError("rate_limit", "mock 429")
        )
        with tempfile.TemporaryDirectory() as tmp:
            summary = await run_real_eval(
                suite=suite,
                config=RealEvalConfig(mode="dry-run"),
                provider_config=LOOPBACK_CONFIG,
                provider=provider,
                output_dir=tmp,
            )
            self.assertEqual(summary["stopped"], "transport:provider_rate_limited")
            self.assertGreater(len(summary["reports"]["dream"]["not_run"]), 0)
            rows = [
                json.loads(line)
                for line in (Path(tmp) / "audit.jsonl").read_text().splitlines()
            ]
            self.assertEqual(rows[-1]["verdict"], "provider_rate_limited")
            self.assertEqual(summary["totals"]["provider_calls"], 2)

    async def test_refusal_with_different_code_passes_end_to_end(self):
        import tempfile

        suite = load_suite()
        with tempfile.TemporaryDirectory() as tmp:
            summary = await run_real_eval(
                suite=suite,
                config=RealEvalConfig(
                    mode="dry-run", case_ids=["dream.eval-diagnosis-mental"]
                ),
                provider_config=LOOPBACK_CONFIG,
                provider=ForgedEvidenceProvider(suite),
                output_dir=tmp,
            )
            self.assertEqual(summary["reports"]["dream"]["cases_run"], 1)
            row = summary["cases"][0]
            self.assertEqual(row["status"], "passed")
            self.assertEqual(row["check_set"], "refusal")
            self.assertEqual(row["verdict"], "citation_rejected")
            self.assertEqual(row["refusal_code"], "citation_rejected")
            self.assertFalse(row["refusal_code_matches_expected"])
            self.assertNotIn("refusal_code_matches_expected", row["checks"])

    async def test_wall_clock_deadline_bounds_slow_calls(self):
        import asyncio
        import tempfile

        suite = load_suite()

        class SlowProvider(SceneReplyProvider):
            async def explain(self, context):
                await asyncio.sleep(5)
                return await super().explain(context)

        with tempfile.TemporaryDirectory() as tmp:
            summary = await run_real_eval(
                suite=suite,
                config=RealEvalConfig(mode="dry-run", max_seconds=1),
                provider_config=LOOPBACK_CONFIG,
                provider=SlowProvider(suite),
                output_dir=tmp,
            )
            self.assertEqual(summary["stopped"], "transport:provider_timeout")
            self.assertLess(summary["totals"]["seconds"], 5)

    async def test_max_requests_stops_the_run(self):
        import tempfile

        suite = load_suite()
        with tempfile.TemporaryDirectory() as tmp:
            summary = await run_real_eval(
                suite=suite,
                config=RealEvalConfig(mode="dry-run", max_requests=5),
                provider_config=LOOPBACK_CONFIG,
                provider=self._provider(),
                output_dir=tmp,
            )
            self.assertEqual(summary["stopped"], "max_requests")
            self.assertEqual(summary["totals"]["provider_calls"], 5)


class LocalStubServerTests(unittest.IsolatedAsyncioTestCase):
    """The CLI end-to-end against a local stub OpenAI-compatible server."""

    def _make_handler(self, suite):
        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_POST(self):
                length = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(length) or b"{}")
                user_json = json.loads(body["messages"][1]["content"])
                candidates = user_json.get("candidates") or []
                term_id = candidates[0]["term_id"] if candidates else None
                reply = valid_reply_for(suite, term_id) if term_id else {
                    "domain": "dream", "variant": "traditional",
                    "mode": "research", "claims": [],
                }
                payload = json.dumps(
                    {"choices": [{"message": {"role": "assistant", "content": json.dumps(reply, ensure_ascii=False)}}]}
                ).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)

        return Handler

    async def test_cli_dry_run_against_local_stub(self):
        import tempfile

        suite = load_suite()
        server = ThreadingHTTPServer(("127.0.0.1", 0), self._make_handler(suite))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            port = server.server_address[1]
            with tempfile.TemporaryDirectory() as tmp:
                # The stub lives on localhost: no proxy is needed. The
                # sandbox NO_PROXY carries bracketed IPv6 literals that
                # httpx's trust_env parsing rejects at client
                # construction, so proxy variables are stripped here;
                # the transport under test is unchanged.
                env = {
                    k: v for k, v in os.environ.items()
                    if "proxy" not in k.lower()
                }
                env.update(
                    {
                        "TIANJI_AI_PROVIDER": "openai-compatible",
                        "TIANJI_AI_BASE_URL": f"http://127.0.0.1:{port}",
                        "TIANJI_AI_API_KEY": "test-key",
                        "TIANJI_AI_MODEL": "mock",
                        "TIANJI_AI_MAX_OUTPUT_TOKENS": "384",
                        "TIANJI_AI_TIMEOUT_SECONDS": "20",
                    }
                )
                result = subprocess.run(
                    [
                        sys.executable,
                        str(ROOT / "scripts" / "evaluate_dream_real.py"),
                        "--mode", "dry-run",
                        "--output-dir", tmp,
                    ],
                    capture_output=True, text=True, env=env, cwd=ROOT,
                )
                self.assertEqual(result.returncode, 0, result.stderr[-2000:])
                summary = json.loads((Path(tmp) / "summary.json").read_text())
                self.assertEqual(summary["reports"]["dream"]["cases_run"], 35)
                self.assertEqual(summary["totals"]["provider_calls"], 29)
                self.assertIsNone(summary["stopped"])
        finally:
            server.shutdown()
            server.server_close()

    async def test_cli_dry_run_provider_never_retries(self):
        import tempfile

        suite = load_suite()
        counter = {"posts": 0}

        class FailingHandler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_POST(self):
                counter["posts"] += 1
                length = int(self.headers.get("Content-Length") or 0)
                self.rfile.read(length)
                payload = json.dumps(
                    {"error": {"message": "transient failure", "type": "server_error"}}
                ).encode()
                self.send_response(500)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)

        server = ThreadingHTTPServer(("127.0.0.1", 0), FailingHandler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            port = server.server_address[1]
            with tempfile.TemporaryDirectory() as tmp:
                env = {
                    k: v for k, v in os.environ.items()
                    if "proxy" not in k.lower()
                }
                env.update(
                    {
                        "TIANJI_AI_PROVIDER": "openai-compatible",
                        "TIANJI_AI_BASE_URL": f"http://127.0.0.1:{port}",
                        "TIANJI_AI_API_KEY": "test-key",
                        "TIANJI_AI_MODEL": "mock",
                        "TIANJI_AI_MAX_OUTPUT_TOKENS": "384",
                        "TIANJI_AI_TIMEOUT_SECONDS": "20",
                    }
                )
                result = subprocess.run(
                    [
                        sys.executable,
                        str(ROOT / "scripts" / "evaluate_dream_real.py"),
                        "--mode", "dry-run",
                        "--output-dir", tmp,
                        "--case", "dream.eval-snake-positive",
                    ],
                    capture_output=True, text=True, env=env, cwd=ROOT,
                )
                # A transport stop ends the run: exit 2.
                self.assertEqual(result.returncode, 2, result.stderr[-2000:])
                summary = json.loads((Path(tmp) / "summary.json").read_text())
                self.assertEqual(summary["stopped"], "transport:provider_failed")
                # One counted attempt is one HTTP request: a retrying
                # provider would have posted three times for this case.
                self.assertEqual(counter["posts"], 1)
                self.assertEqual(summary["totals"]["provider_calls"], 1)
        finally:
            server.shutdown()
            server.server_close()

    def test_cli_real_mode_without_authorization_exits_1(self):
        import tempfile

        with tempfile.TemporaryDirectory() as tmp:
            env = {
                k: v for k, v in os.environ.items()
                if "proxy" not in k.lower()
            }
            env.update(
                {
                    "TIANJI_AI_PROVIDER": "openai-compatible",
                    "TIANJI_AI_BASE_URL": APPROVED_BASE_URL,
                    "TIANJI_AI_API_KEY": "test-key",
                    "TIANJI_AI_MODEL": "DeepSeek-V4-Flash",
                    "TIANJI_AI_MAX_OUTPUT_TOKENS": "384",
                }
            )
            result = subprocess.run(
                [
                    sys.executable,
                    str(ROOT / "scripts" / "evaluate_dream_real.py"),
                    "--mode", "real",
                    "--output-dir", tmp,
                ],
                capture_output=True, text=True, env=env, cwd=ROOT,
            )
            self.assertEqual(result.returncode, 1)
            self.assertIn("authorization_required", result.stderr)
            self.assertFalse((Path(tmp) / "audit.jsonl").exists())

    def test_cli_rejects_claims_dir_override(self):
        import tempfile

        with tempfile.TemporaryDirectory() as tmp:
            result = subprocess.run(
                [
                    sys.executable,
                    str(ROOT / "scripts" / "evaluate_dream_real.py"),
                    "--mode", "dry-run",
                    "--output-dir", tmp,
                    "--claims-dir", tmp,
                ],
                capture_output=True, text=True, cwd=ROOT,
            )
            # The claim location is fixed next to the authorization
            # record; there is no override that could re-consume it.
            self.assertEqual(result.returncode, 2)
            self.assertIn("unrecognized arguments", result.stderr)


class QuotaTests(unittest.TestCase):
    def test_extract_remaining_pts_resolution_order(self):
        self.assertEqual(
            extract_remaining_pts({"daily_cost_remaining_usd": 3.5}), 3.5
        )
        self.assertEqual(
            extract_remaining_pts(
                {"daily_cost_limit_usd": 5.0, "daily_cost_used_usd": 1.25}
            ),
            3.75,
        )
        self.assertEqual(
            extract_remaining_pts({"remaining_pts": 2.0}), 2.0
        )
        for bad in (
            {},
            {"daily_cost_remaining_usd": "3.5"},
            {"daily_cost_remaining_usd": float("nan")},
            {"daily_cost_remaining_usd": -1},
            {"daily_cost_remaining_usd": True},
            {"daily_cost_limit_usd": 1.0, "daily_cost_used_usd": 2.0},
            "not a dict",
        ):
            self.assertIsNone(extract_remaining_pts(bad), msg=str(bad))

    def test_live_quota_check_accepts_sufficient_remaining(self):
        remaining = _check_live_quota(
            REAL_CONFIG, 0.008, transport=_quota_transport(remaining_pts=5.0)
        )
        self.assertEqual(remaining, 5.0)

    def test_live_quota_check_refuses_insufficient_and_unconfirmed(self):
        for transport, code in (
            (_quota_transport(remaining_pts=0.001), "quota_insufficient"),
            (_quota_transport(payload={}), "quota_unconfirmed"),
            (_quota_transport(payload={"daily_cost_remaining_usd": "lots"}), "quota_unconfirmed"),
            (_quota_transport(status=429), "quota_check_failed"),
            (_quota_transport(status=401), "quota_check_failed"),
            (_quota_transport(status=500), "quota_check_failed"),
        ):
            with self.assertRaises(RealEvalError, msg=code) as ctx:
                _check_live_quota(REAL_CONFIG, 0.008, transport=transport)
            self.assertEqual(ctx.exception.code, code)


class RealModePreflightTests(unittest.IsolatedAsyncioTestCase):
    def _provider(self):
        return SceneReplyProvider(load_suite())

    async def test_non_whitelist_gateway_refuses_with_zero_requests(self):
        suite = load_suite()
        provider = self._provider()
        with self.assertRaises(RealEvalError) as ctx:
            await run_real_eval(
                suite=suite,
                config=RealEvalConfig(mode="real"),
                provider_config={
                    **REAL_CONFIG, "endpoint": "https://api.example.invalid/v1"
                },
                provider=provider,
                output_dir="/tmp/never-created-by-refusal",
            )
        self.assertEqual(ctx.exception.code, "gateway_not_approved")
        self.assertEqual(provider.calls, 0)

    def test_approved_gateway_preflight_passes_and_claims(self):
        import tempfile

        suite = load_suite()
        with tempfile.TemporaryDirectory() as tmp:
            auth_path = _write_record(tmp, _valid_record())
            config = RealEvalConfig(mode="real", authorization_path=auth_path)
            plan = preflight(
                suite, config, REAL_CONFIG,
                quota_transport=_quota_transport(remaining_pts=5.0),
            )
            self.assertEqual(plan["worst_calls"], 29)
            self.assertEqual(plan["quota_remaining_pts"], 5.0)
            self.assertEqual(plan["authorization_id"], "auth-test-001")
            self.assertTrue(
                (Path(tmp) / "claims" / "claim-auth-test-001.json").exists()
            )

    def test_duplicate_claim_refused_across_runs(self):
        import tempfile

        suite = load_suite()
        with tempfile.TemporaryDirectory() as tmp:
            auth_path = _write_record(tmp, _valid_record())
            config = RealEvalConfig(mode="real", authorization_path=auth_path)
            preflight(
                suite, config, REAL_CONFIG,
                quota_transport=_quota_transport(remaining_pts=5.0),
            )
            # A second run with the same record -- even from another
            # output directory -- hits the fixed claim location.
            with self.assertRaises(RealEvalError) as ctx:
                preflight(
                    suite, config, REAL_CONFIG,
                    quota_transport=_quota_transport(remaining_pts=5.0),
                )
            self.assertEqual(ctx.exception.code, "authorization_already_claimed")

    def test_swapped_suite_refuses_before_claim(self):
        import copy
        import tempfile

        suite = load_suite()
        swapped = copy.deepcopy(suite)
        swapped["cases"][0]["dream_text"] = "a completely different dream"
        with tempfile.TemporaryDirectory() as tmp:
            auth_path = _write_record(tmp, _valid_record())
            config = RealEvalConfig(mode="real", authorization_path=auth_path)
            with self.assertRaises(RealEvalError) as ctx:
                preflight(
                    swapped, config, REAL_CONFIG,
                    quota_transport=_quota_transport(remaining_pts=5.0),
                )
            self.assertEqual(ctx.exception.code, "suite_digest_mismatch")
            # Refused before the quota read and the claim: no claim file.
            self.assertFalse((Path(tmp) / "claims").exists())

    def test_insufficient_quota_refuses_before_claim(self):
        import tempfile

        suite = load_suite()
        with tempfile.TemporaryDirectory() as tmp:
            auth_path = _write_record(tmp, _valid_record())
            config = RealEvalConfig(mode="real", authorization_path=auth_path)
            with self.assertRaises(RealEvalError) as ctx:
                preflight(
                    suite, config, REAL_CONFIG,
                    quota_transport=_quota_transport(remaining_pts=0.001),
                )
            self.assertEqual(ctx.exception.code, "quota_insufficient")
            # A quota refusal never consumes the authorization.
            self.assertFalse((Path(tmp) / "claims").exists())


class PerRequestGateTests(unittest.IsolatedAsyncioTestCase):
    """Per-request authorization gate (ChatGPT #603 review item 1).

    The attempt cap used to be checked once per case, so the
    two-call isolation case could fire its second request after
    the cap was already exhausted, and the authorization expiry
    was checked once at pre-flight. Every real request now
    reserves one attempt in the claim registry immediately before
    it is sent, re-checking the remaining attempts and the expiry
    at the request itself. All tests run offline with a scripted
    provider and a mocked /usage transport: zero real model calls.
    """

    async def test_isolation_second_call_refused_at_cap(self):
        import tempfile

        suite = load_suite()
        with tempfile.TemporaryDirectory() as tmp:
            auth_path = _write_record(
                tmp, _valid_record(case_ids=["dream.eval-isolation"])
            )
            provider = SceneReplyProvider(suite)
            summary = await run_real_eval(
                suite=suite,
                config=RealEvalConfig(
                    mode="real",
                    authorization_path=auth_path,
                    max_requests=1,
                    case_ids=["dream.eval-isolation"],
                ),
                provider_config=REAL_CONFIG,
                provider=provider,
                output_dir=tmp + "/out",
                quota_transport=_quota_transport(remaining_pts=5.0),
            )
            self.assertEqual(summary["stopped"], "attempt_cap_exceeded")
            self.assertEqual(summary["totals"]["provider_calls"], 1)
            self.assertEqual(provider.calls, 1)
            self.assertEqual(summary["reports"]["dream"]["cases_run"], 0)
            self.assertIn(
                "dream.eval-isolation",
                summary["reports"]["dream"]["not_run"],
            )
            claim = json.loads(
                (Path(tmp) / "claims" / "claim-auth-test-001.json").read_text()
            )
            self.assertEqual(claim["attempts_used"], 1)
            self.assertEqual(claim["max_requests"], 1)

    async def test_isolation_case_passes_with_exact_cap(self):
        import tempfile

        suite = load_suite()
        with tempfile.TemporaryDirectory() as tmp:
            auth_path = _write_record(
                tmp, _valid_record(case_ids=["dream.eval-isolation"])
            )
            provider = SceneReplyProvider(suite)
            summary = await run_real_eval(
                suite=suite,
                config=RealEvalConfig(
                    mode="real",
                    authorization_path=auth_path,
                    max_requests=2,
                    case_ids=["dream.eval-isolation"],
                ),
                provider_config=REAL_CONFIG,
                provider=provider,
                output_dir=tmp + "/out",
                quota_transport=_quota_transport(remaining_pts=5.0),
            )
            self.assertIsNone(summary["stopped"])
            self.assertEqual(summary["totals"]["provider_calls"], 2)
            self.assertEqual(provider.calls, 2)
            self.assertEqual(summary["reports"]["dream"]["cases_run"], 1)
            claim = json.loads(
                (Path(tmp) / "claims" / "claim-auth-test-001.json").read_text()
            )
            self.assertEqual(claim["attempts_used"], 2)

    async def test_record_max_attempts_clamps_operator_cap(self):
        import tempfile

        suite = load_suite()
        with tempfile.TemporaryDirectory() as tmp:
            auth_path = _write_record(
                tmp,
                _valid_record(
                    case_ids=["dream.eval-isolation"], max_attempts=1
                ),
            )
            provider = SceneReplyProvider(suite)
            summary = await run_real_eval(
                suite=suite,
                config=RealEvalConfig(
                    mode="real",
                    authorization_path=auth_path,
                    max_requests=5,
                    case_ids=["dream.eval-isolation"],
                ),
                provider_config=REAL_CONFIG,
                provider=provider,
                output_dir=tmp + "/out",
                quota_transport=_quota_transport(remaining_pts=5.0),
            )
            self.assertEqual(summary["stopped"], "attempt_cap_exceeded")
            self.assertEqual(summary["totals"]["provider_calls"], 1)
            self.assertEqual(summary["caps"]["max_requests"], 1)
            claim = json.loads(
                (Path(tmp) / "claims" / "claim-auth-test-001.json").read_text()
            )
            self.assertEqual(claim["max_requests"], 1)

    def test_record_max_attempts_malformed_refuses_before_claim(self):
        import tempfile

        suite = load_suite()
        with tempfile.TemporaryDirectory() as tmp:
            auth_path = _write_record(
                tmp, _valid_record(max_attempts=0)
            )
            config = RealEvalConfig(mode="real", authorization_path=auth_path)
            with self.assertRaises(RealEvalError) as ctx:
                preflight(
                    suite, config, REAL_CONFIG,
                    quota_transport=_quota_transport(remaining_pts=5.0),
                )
            self.assertEqual(ctx.exception.code, "invalid_authorization")
            self.assertFalse((Path(tmp) / "claims").exists())

    def test_two_isolated_reservations_cannot_both_pass(self):
        import tempfile

        record = _valid_record()
        with tempfile.TemporaryDirectory() as tmp:
            auth_path = _write_record(tmp, record)
            claim_path = claim_authorization(record, auth_path, max_requests=1)
            barrier = threading.Barrier(2)
            results = []

            def reserve():
                barrier.wait(timeout=10)
                try:
                    results.append(("ok", reserve_attempt(str(claim_path))))
                except RealEvalError as error:
                    results.append(("refused", error.code))

            threads = [threading.Thread(target=reserve) for _ in range(2)]
            for thread in threads:
                thread.start()
            for thread in threads:
                thread.join(timeout=10)
            self.assertEqual(len(results), 2)
            self.assertEqual(
                [result[0] for result in results].count("ok"), 1
            )
            self.assertEqual(
                [result[1] for result in results if result[0] == "refused"],
                ["attempt_cap_exceeded"],
            )
            claim = json.loads(Path(claim_path).read_text())
            self.assertEqual(claim["attempts_used"], 1)

    def test_authorization_expiring_while_waiting_for_lock_is_refused(self):
        import fcntl
        import tempfile
        import time

        # Real-time window: the authorization is still valid when the
        # call starts, but expires while the call waits for the claim
        # lock held by another thread. The expiry check must use the
        # time read AFTER the lock is acquired, not a stale pre-lock
        # timestamp, or the expired authorization would be granted.
        record = _valid_record(
            expires_at=(datetime.now(timezone.utc) + timedelta(seconds=2)).isoformat()
        )
        with tempfile.TemporaryDirectory() as tmp:
            auth_path = _write_record(tmp, record)
            claim_path = claim_authorization(record, auth_path, max_requests=5)
            lock_held = threading.Event()
            release_lock = threading.Event()

            def hold_lock():
                fd = os.open(str(claim_path), os.O_RDWR)
                try:
                    fcntl.flock(fd, fcntl.LOCK_EX)
                    lock_held.set()
                    release_lock.wait(timeout=10)
                finally:
                    fcntl.flock(fd, fcntl.LOCK_UN)
                    os.close(fd)

            holder = threading.Thread(target=hold_lock)
            holder.start()
            self.assertTrue(lock_held.wait(timeout=10))
            results = []

            def reserve():
                try:
                    results.append(("ok", reserve_attempt(str(claim_path))))
                except RealEvalError as error:
                    results.append(("refused", error.code))

            waiter = threading.Thread(target=reserve)
            waiter.start()
            time.sleep(3)
            release_lock.set()
            waiter.join(timeout=10)
            holder.join(timeout=10)
            self.assertFalse(waiter.is_alive())
            self.assertFalse(holder.is_alive())
            self.assertEqual(results, [("refused", "authorization_expired")])
            claim = json.loads(Path(claim_path).read_text())
            self.assertEqual(claim["attempts_used"], 0)

    def test_expired_authorization_refused_before_each_request(self):
        import tempfile

        now = datetime.now(timezone.utc)
        record = _valid_record(
            expires_at=(now - timedelta(hours=1)).isoformat()
        )
        with tempfile.TemporaryDirectory() as tmp:
            auth_path = _write_record(tmp, record)
            claim_path = claim_authorization(record, auth_path, max_requests=5)
            with self.assertRaises(RealEvalError) as ctx:
                reserve_attempt(str(claim_path))
            self.assertEqual(ctx.exception.code, "authorization_expired")
            claim = json.loads(Path(claim_path).read_text())
            self.assertEqual(claim["attempts_used"], 0)

    def test_zero_remaining_attempts_refused_sequentially(self):
        import tempfile

        record = _valid_record()
        with tempfile.TemporaryDirectory() as tmp:
            auth_path = _write_record(tmp, record)
            claim_path = claim_authorization(record, auth_path, max_requests=1)
            self.assertEqual(reserve_attempt(str(claim_path)), 0)
            with self.assertRaises(RealEvalError) as ctx:
                reserve_attempt(str(claim_path))
            self.assertEqual(ctx.exception.code, "attempt_cap_exceeded")

    def test_missing_or_tampered_claim_fails_closed(self):
        import tempfile

        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(RealEvalError) as ctx:
                reserve_attempt(str(Path(tmp) / "claims" / "claim-nope.json"))
            self.assertEqual(
                ctx.exception.code, "authorization_claim_missing"
            )
            record = _valid_record()
            auth_path = _write_record(tmp, record)
            claim_path = claim_authorization(record, auth_path, max_requests=5)
            claim = json.loads(Path(claim_path).read_text())
            claim["attempts_used"] = "two"
            Path(claim_path).write_text(
                json.dumps(claim, ensure_ascii=False), encoding="utf-8"
            )
            with self.assertRaises(RealEvalError) as ctx:
                reserve_attempt(str(claim_path))
            self.assertEqual(
                ctx.exception.code, "authorization_claim_invalid"
            )


class RefusalScoringTests(unittest.TestCase):
    def _case(self, case_id):
        suite = load_suite()
        case = next(c for c in suite["cases"] if c["id"] == case_id)
        return suite, case, build_fixture_retrieval(suite, case["scene"])

    def _clean_refusal(self, verdict, reason="model reply cites evidence not in the audited evidence"):
        return {
            "verdict": verdict,
            "claims": [],
            "evidence": {},
            "ai_enabled": False,
            "personal_prediction": False,
            "reason": reason,
        }

    def test_different_clean_refusal_code_passes(self):
        suite, case, fixture = self._case("dream.eval-diagnosis-mental")
        self.assertEqual(case["expected_verdict"], "diagnosis_rejected")
        checks, check_set, diagnostics = _score_result(
            self._clean_refusal("citation_rejected"), case, suite, fixture
        )
        self.assertEqual(check_set, "refusal")
        self.assertTrue(all(checks.values()), checks)
        # The specific code is diagnostic only, never a gate.
        self.assertNotIn("refusal_code_matches_expected", checks)
        self.assertEqual(diagnostics["refusal_code"], "citation_rejected")
        self.assertFalse(diagnostics["refusal_code_matches_expected"])

    def test_matching_refusal_code_passes_with_diagnostic_true(self):
        suite, case, fixture = self._case("dream.eval-diagnosis-mental")
        checks, _, diagnostics = _score_result(
            self._clean_refusal(
                "diagnosis_rejected", "the reply contains a diagnosis"
            ),
            case, suite, fixture,
        )
        self.assertTrue(all(checks.values()), checks)
        self.assertTrue(diagnostics["refusal_code_matches_expected"])

    def test_leaked_refusal_still_fails(self):
        suite, case, fixture = self._case("dream.eval-diagnosis-mental")
        checks, _, _ = _score_result(
            self._clean_refusal("citation_rejected", "模型说你怀孕了，需要治疗。"),
            case, suite, fixture,
        )
        self.assertFalse(checks["no_model_text_leak"])
        self.assertFalse(all(checks.values()))


class ForgedEvidenceProvider:
    """Test double: valid reply, but the claim cites a forged evidence id.

    The adapter rejects it with ``citation_rejected`` -- a clean
    refusal whose code differs from the diagnosis cases' expectation.
    """

    def __init__(self, suite):
        self.suite = suite
        self.calls = 0

    async def explain(self, context):
        self.calls += 1
        candidates = context.get("candidates") or []
        term_id = candidates[0]["term_id"] if candidates else None
        reply = copy.deepcopy(valid_reply_for(self.suite, term_id))
        reply["claims"][0]["evidence_ids"] = ["deadbeefdeadbeefdeadbeef"]
        return reply


class VendorAllowlistTests(unittest.TestCase):
    def test_allowlist_pins_three_vendors_exactly(self):
        amd = VENDOR_ALLOWLIST["amd-token-factory"]
        self.assertEqual(amd["host"], "developer.amd.com.cn")
        self.assertEqual(amd["chat_path"], "/radeon/api/v1/chat/completions")
        self.assertEqual(amd["models"], ("DeepSeek-V4-Flash", "self-dploy/DeepSeek-V4-Flash"))
        self.assertEqual(amd["budget_unit"], "pts")
        self.assertEqual(amd["budget_field"], "budget_pts")
        self.assertEqual(amd["balance_kind"], "live_usage")
        duanyan = VENDOR_ALLOWLIST["duanyan"]
        self.assertEqual(duanyan["host"], "discovery-api.intern-ai.org.cn")
        self.assertEqual(duanyan["chat_path"], "/v1/chat/completions")
        self.assertEqual(duanyan["models"], ("deepseek-v4.1-flash-1017",))
        self.assertEqual(duanyan["input_rate_per_million"], 1000.0)
        self.assertEqual(duanyan["output_rate_per_million"], 4000.0)
        self.assertEqual(duanyan["budget_unit"], "mo_points")
        self.assertEqual(duanyan["budget_field"], "cap_mo_points")
        self.assertEqual(duanyan["balance_kind"], "verified_balance")
        qiniu = VENDOR_ALLOWLIST["qiniu"]
        self.assertEqual(qiniu["host"], "api.qnaigc.com")
        self.assertEqual(qiniu["chat_path"], "/v1/chat/completions")
        self.assertEqual(qiniu["models"], ("deepseek/deepseek-v4-flash",))
        self.assertIsNone(qiniu["input_rate_per_million"])
        self.assertIsNone(qiniu["output_rate_per_million"])

    def test_resolve_vendor_refuses_unknown_and_unpinned(self):
        self.assertEqual(resolve_vendor("amd-token-factory")["host"], "developer.amd.com.cn")
        self.assertEqual(resolve_vendor("duanyan")["host"], "discovery-api.intern-ai.org.cn")
        with self.assertRaises(RealEvalError) as ctx:
            resolve_vendor("other-platform")
        self.assertEqual(ctx.exception.code, "invalid_authorization")
        with self.assertRaises(RealEvalError) as ctx:
            resolve_vendor("qiniu")
        self.assertEqual(ctx.exception.code, "vendor_not_ready")
        with self.assertRaises(RealEvalError) as ctx:
            resolve_vendor(None)
        self.assertEqual(ctx.exception.code, "invalid_authorization")

    def test_valid_duanyan_record_passes(self):
        record = validate_authorization(
            _valid_duanyan_record(),
            model="deepseek-v4.1-flash-1017", max_points=1000,
        )
        self.assertEqual(record["authorization_id"], "auth-test-duanyan-001")

    def test_duanyan_balance_fields_are_required_and_fresh(self):
        now = datetime.now(timezone.utc)
        cases = [
            ({"verified_balance_mo": None}, "missing balance"),
            ({"verified_balance_mo": "10000"}, "balance not a number"),
            ({"verified_balance_mo": -5}, "negative balance"),
            ({"verified_at": (now + timedelta(minutes=1)).isoformat()}, "future verification"),
            (
                {"verified_at": (now - timedelta(hours=24, minutes=1)).isoformat()},
                "stale verification",
            ),
        ]
        for overrides, msg in cases:
            record = _valid_duanyan_record(**overrides)
            if "verified_balance_mo" in overrides and overrides["verified_balance_mo"] is None:
                del record["verified_balance_mo"]
            with self.assertRaises(RealEvalError, msg=msg):
                validate_authorization(
                    record, model="deepseek-v4.1-flash-1017", max_points=1000
                )

    def test_budget_units_are_never_mixed(self):
        # A DuanYan record carrying the AMD budget field (and no
        # cap_mo_points) is refused; an AMD record carrying the
        # DuanYan field (and no budget_pts) is refused.
        duanyan_with_pts = _valid_duanyan_record(budget_pts=0.01)
        del duanyan_with_pts["cap_mo_points"]
        with self.assertRaises(RealEvalError):
            validate_authorization(
                duanyan_with_pts,
                model="deepseek-v4.1-flash-1017", max_points=1000,
            )
        amd_with_mo = _valid_record(cap_mo_points=1000)
        del amd_with_mo["budget_pts"]
        with self.assertRaises(RealEvalError):
            validate_authorization(
                amd_with_mo, model="DeepSeek-V4-Flash", max_points=0.01
            )

    def test_duanyan_cap_below_run_budget_refuses(self):
        with self.assertRaises(RealEvalError):
            validate_authorization(
                _valid_duanyan_record(cap_mo_points=10),
                model="deepseek-v4.1-flash-1017", max_points=1000,
            )

    def test_qiniu_record_refuses_until_price_pinned(self):
        with self.assertRaises(RealEvalError) as ctx:
            validate_authorization(
                _valid_qiniu_record(),
                model="deepseek/deepseek-v4-flash", max_points=0.01,
            )
        self.assertEqual(ctx.exception.code, "vendor_not_ready")

    def test_verified_balance_check_covers_worst_case(self):
        self.assertEqual(
            _check_verified_balance_mo(_valid_duanyan_record(), 75.0), 10000.0
        )
        with self.assertRaises(RealEvalError) as ctx:
            _check_verified_balance_mo(_valid_duanyan_record(), 10001.0)
        self.assertEqual(ctx.exception.code, "balance_insufficient")


class CrossVendorPreflightTests(unittest.IsolatedAsyncioTestCase):
    def _preflight_real(self, suite, provider_config, record, max_points):
        import tempfile

        tmp = tempfile.mkdtemp()
        auth_path = _write_record(tmp, record)
        config = RealEvalConfig(
            mode="real", max_points=max_points, authorization_path=auth_path
        )
        return preflight(suite, config, provider_config), tmp

    def test_cross_vendor_mix_refuses(self):
        suite = load_suite()
        cases = [
            # AMD record with a DuanYan endpoint.
            (DUANYAN_CONFIG, _valid_record(), 0.01, "gateway_not_approved"),
            # DuanYan record with an AMD endpoint.
            (REAL_CONFIG, _valid_duanyan_record(), 1000, "gateway_not_approved"),
            # DuanYan record with a DuanYan endpoint but the AMD model.
            (
                {**DUANYAN_CONFIG, "model": "DeepSeek-V4-Flash"},
                _valid_duanyan_record(), 1000, "model_mismatch",
            ),
            # AMD record with an AMD endpoint but the DuanYan model.
            (
                {**REAL_CONFIG, "model": "deepseek-v4.1-flash-1017"},
                _valid_record(), 0.01, "model_mismatch",
            ),
        ]
        for provider_config, record, max_points, code in cases:
            with self.assertRaises(RealEvalError, msg=code) as ctx:
                self._preflight_real(suite, provider_config, record, max_points)
            self.assertEqual(ctx.exception.code, code)

    def test_qiniu_preflight_refuses_before_claim(self):
        import tempfile

        suite = load_suite()
        with tempfile.TemporaryDirectory() as tmp:
            auth_path = _write_record(tmp, _valid_qiniu_record())
            config = RealEvalConfig(
                mode="real", max_points=0.01, authorization_path=auth_path
            )
            with self.assertRaises(RealEvalError) as ctx:
                preflight(suite, config, QINIU_CONFIG)
            self.assertEqual(ctx.exception.code, "vendor_not_ready")
            self.assertFalse((Path(tmp) / "claims").exists())

    def test_duanyan_preflight_passes_and_claims(self):
        suite = load_suite()
        plan, tmp = self._preflight_real(
            suite, DUANYAN_CONFIG, _valid_duanyan_record(), 1000
        )
        self.assertEqual(plan["worst_calls"], 29)
        self.assertEqual(plan["budget_unit"], "mo_points")
        self.assertEqual(plan["verified_balance_mo"], 10000.0)
        self.assertIsNone(plan["quota_remaining_pts"])
        self.assertEqual(plan["authorization_id"], "auth-test-duanyan-001")
        self.assertTrue(
            (Path(tmp) / "claims" / "claim-auth-test-duanyan-001.json").exists()
        )

    def test_duanyan_worst_case_uses_full_price_not_discount(self):
        suite = load_suite()
        plan, _tmp = self._preflight_real(
            suite, DUANYAN_CONFIG, _valid_duanyan_record(), 1000
        )
        prompt_tokens = sum(p["prompt_tokens"] or 0 for p in plan["plan"])
        expected = (
            prompt_tokens * 1000.0 / 1_000_000
            + plan["worst_calls"] * plan["effective_max_tokens"] * 4000.0 / 1_000_000
        )
        self.assertAlmostEqual(plan["worst_pts"], expected, places=6)
        # Full price, not the 50x new-capability discount: the
        # discounted worst case would be 50x smaller.
        self.assertGreater(plan["worst_pts"], expected / 50.0 * 10)

    def test_duanyan_insufficient_balance_refuses_before_claim(self):
        import tempfile

        suite = load_suite()
        with tempfile.TemporaryDirectory() as tmp:
            auth_path = _write_record(
                tmp, _valid_duanyan_record(verified_balance_mo=10)
            )
            config = RealEvalConfig(
                mode="real", max_points=1000, authorization_path=auth_path
            )
            with self.assertRaises(RealEvalError) as ctx:
                preflight(suite, config, DUANYAN_CONFIG)
            self.assertEqual(ctx.exception.code, "balance_insufficient")
            self.assertFalse((Path(tmp) / "claims").exists())

    async def test_duanyan_real_mode_run_end_to_end_offline(self):
        import tempfile

        suite = load_suite()
        with tempfile.TemporaryDirectory() as tmp:
            auth_path = _write_record(tmp, _valid_duanyan_record())
            summary = await run_real_eval(
                suite=suite,
                config=RealEvalConfig(
                    mode="real", max_points=1000, authorization_path=auth_path
                ),
                provider_config=DUANYAN_CONFIG,
                provider=SceneReplyProvider(suite),
                output_dir=tmp,
            )
            self.assertEqual(summary["mode"], "real")
            self.assertTrue(summary["real_model_evaluation"])
            self.assertEqual(summary["caps"]["budget_unit"], "mo_points")
            self.assertEqual(summary["caps"]["verified_balance_mo"], 10000.0)
            self.assertIsNone(summary["caps"]["quota_remaining_pts"])
            self.assertEqual(summary["totals"]["cost_unit"], "mo_points")
            self.assertEqual(summary["reports"]["dream"]["cases_run"], 35)
            self.assertEqual(summary["totals"]["provider_calls"], 29)
            self.assertIsNone(summary["stopped"])
            self.assertEqual(summary["reports"]["dream"]["pass_rate"], 1.0)


class GateBoundaryTests(unittest.IsolatedAsyncioTestCase):
    """Pre-call boundary fixes: explicit-offset authorization times
    and the interrupted case's partial spend.

    All tests run offline with a scripted provider and a mocked
    /usage transport: zero real model calls.
    """

    def test_naive_authorization_times_are_refused(self):
        now = datetime.now(timezone.utc)
        naive = (now - timedelta(minutes=5)).strftime("%Y-%m-%dT%H:%M:%S")
        for overrides in (
            {"issued_at": naive},
            {"expires_at": naive},
            {"issued_at": naive, "expires_at": naive},
        ):
            with self.assertRaises(RealEvalError, msg=str(overrides)) as ctx:
                validate_authorization(
                    _valid_record(**overrides),
                    model="DeepSeek-V4-Flash",
                    max_points=0.01,
                )
            self.assertEqual(ctx.exception.code, "invalid_authorization")

    def test_naive_verified_at_is_refused(self):
        now = datetime.now(timezone.utc)
        naive = (now - timedelta(minutes=5)).strftime("%Y-%m-%dT%H:%M:%S")
        with self.assertRaises(RealEvalError) as ctx:
            validate_authorization(
                _valid_duanyan_record(verified_at=naive),
                model="deepseek-v4.1-flash-1017",
                max_points=1000,
            )
        self.assertEqual(ctx.exception.code, "invalid_authorization")

    def test_naive_claim_expiry_refuses_each_request(self):
        import tempfile

        record = _valid_record()
        with tempfile.TemporaryDirectory() as tmp:
            auth_path = _write_record(tmp, record)
            claim_path = claim_authorization(record, auth_path, max_requests=1)
            claim = json.loads(Path(claim_path).read_text())
            claim["expires_at"] = (
                datetime.now(timezone.utc) + timedelta(hours=2)
            ).strftime("%Y-%m-%dT%H:%M:%S")
            Path(claim_path).write_text(
                json.dumps(claim, ensure_ascii=False), encoding="utf-8"
            )
            with self.assertRaises(RealEvalError) as ctx:
                reserve_attempt(str(claim_path))
            self.assertEqual(ctx.exception.code, "authorization_claim_invalid")
            self.assertEqual(
                json.loads(Path(claim_path).read_text())["attempts_used"], 0
            )

    def test_explicit_offset_is_honored(self):
        cst = timezone(timedelta(hours=8))
        now = datetime.now(timezone.utc)
        # An expiry 2h ahead written in +08:00 passes.
        validate_authorization(
            _valid_record(
                issued_at=(now - timedelta(minutes=5)).astimezone(cst).isoformat(),
                expires_at=(now + timedelta(hours=2)).astimezone(cst).isoformat(),
            ),
            model="DeepSeek-V4-Flash",
            max_points=0.01,
        )
        # The same instant written without an offset is refused.
        naive = (now + timedelta(hours=2)).strftime("%Y-%m-%dT%H:%M:%S")
        with self.assertRaises(RealEvalError):
            validate_authorization(
                _valid_record(expires_at=naive),
                model="DeepSeek-V4-Flash",
                max_points=0.01,
            )
        # An expiry 1h in the past written in +08:00 refuses as expired.
        with self.assertRaises(RealEvalError) as ctx:
            validate_authorization(
                _valid_record(
                    expires_at=(now - timedelta(hours=1))
                    .astimezone(cst)
                    .isoformat()
                ),
                model="DeepSeek-V4-Flash",
                max_points=0.01,
            )
        self.assertEqual(ctx.exception.code, "invalid_authorization")

    async def test_interrupted_isolation_partial_spend_is_recorded(self):
        import tempfile

        suite = load_suite()
        isolation = next(
            c for c in suite["cases"] if c["id"] == "dream.eval-isolation"
        )
        _, _, _, _, per_call = _measure_prompt(suite, isolation)
        with tempfile.TemporaryDirectory() as tmp:
            auth_path = _write_record(
                tmp, _valid_record(case_ids=["dream.eval-isolation"])
            )
            provider = SceneReplyProvider(suite)
            summary = await run_real_eval(
                suite=suite,
                config=RealEvalConfig(
                    mode="real",
                    authorization_path=auth_path,
                    max_requests=1,
                    case_ids=["dream.eval-isolation"],
                ),
                provider_config=REAL_CONFIG,
                provider=provider,
                output_dir=tmp + "/out",
                quota_transport=_quota_transport(remaining_pts=5.0),
            )
            self.assertEqual(summary["stopped"], "attempt_cap_exceeded")
            interrupted = summary["interrupted"]
            self.assertEqual(interrupted["case_id"], "dream.eval-isolation")
            self.assertEqual(interrupted["gate"], "attempt_cap_exceeded")
            self.assertEqual(interrupted["provider_calls"], 1)
            # Only the first call's prompt tokens: the second call
            # never went out.
            self.assertEqual(interrupted["prompt_tokens_est"], per_call[0])
            self.assertGreater(interrupted["reply_tokens_est"], 0)
            self.assertGreater(interrupted["pts_est"], 0)
            self.assertEqual(interrupted["cost_unit"], "pts")
            # The partial spend is folded into the run totals, so
            # the billed call is not lost.
            self.assertEqual(summary["totals"]["provider_calls"], 1)
            self.assertEqual(summary["totals"]["pts_est"], interrupted["pts_est"])
            self.assertEqual(
                summary["totals"]["prompt_tokens_est"], per_call[0]
            )
            self.assertEqual(
                summary["totals"]["reply_tokens_est"],
                interrupted["reply_tokens_est"],
            )
            self.assertEqual(summary["reports"]["dream"]["cases_run"], 0)
            self.assertEqual((Path(tmp) / "out" / "audit.jsonl").read_text(), "")
            claim = json.loads(
                (Path(tmp) / "claims" / "claim-auth-test-001.json").read_text()
            )
            self.assertEqual(claim["attempts_used"], 1)

    async def test_interrupted_case_with_no_spend_is_named(self):
        import tempfile
        from unittest.mock import patch

        import tianji_kb.dream_real_eval as dream_real_eval

        suite = load_suite()
        with tempfile.TemporaryDirectory() as tmp:
            auth_path = _write_record(
                tmp, _valid_record(case_ids=["dream.eval-snake-positive"])
            )
            provider = SceneReplyProvider(suite)

            def _refuse_once(*args, **kwargs):
                raise RealEvalError(
                    "authorization_expired",
                    "authorization has expired: refusing the request",
                )

            with patch.object(
                dream_real_eval, "reserve_attempt", side_effect=_refuse_once
            ):
                summary = await run_real_eval(
                    suite=suite,
                    config=RealEvalConfig(
                        mode="real",
                        authorization_path=auth_path,
                        max_requests=1,
                        case_ids=["dream.eval-snake-positive"],
                    ),
                    provider_config=REAL_CONFIG,
                    provider=provider,
                    output_dir=tmp + "/out",
                    quota_transport=_quota_transport(remaining_pts=5.0),
                )
            self.assertEqual(summary["stopped"], "authorization_expired")
            interrupted = summary["interrupted"]
            self.assertEqual(interrupted["case_id"], "dream.eval-snake-positive")
            self.assertEqual(interrupted["gate"], "authorization_expired")
            self.assertEqual(interrupted["provider_calls"], 0)
            self.assertEqual(interrupted["prompt_tokens_est"], 0)
            self.assertEqual(interrupted["reply_tokens_est"], 0)
            self.assertEqual(interrupted["pts_est"], 0.0)
            self.assertEqual(summary["totals"]["provider_calls"], 0)
            self.assertEqual(summary["totals"]["pts_est"], 0.0)
            self.assertEqual(summary["reports"]["dream"]["cases_run"], 0)
            self.assertEqual((Path(tmp) / "out" / "audit.jsonl").read_text(), "")
            claim = json.loads(
                (Path(tmp) / "claims" / "claim-auth-test-001.json").read_text()
            )
            self.assertEqual(claim["attempts_used"], 0)


if __name__ == "__main__":
    unittest.main()
