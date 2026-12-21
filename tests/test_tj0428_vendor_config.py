"""TJ-031.20 (E0428) Lane A: unified vendor config, metering, provider chat.

All tests use explicitly labelled local test doubles (httpx
MockTransport / fake keys). They are NOT real-model acceptance: no
real model call is made, and no vendor credential is read.
"""
import asyncio
import json
import os
import re
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx

from tianji_kb.ai_metering import (
    MeterRecord,
    MeterStore,
    cost_unit_for,
    estimate_cost,
    record_metered_call,
)
from tianji_kb.ai_providers import OpenAICompatibleProvider, provider_from_vendor
from tianji_kb.ai_vendor_config import (
    describe_vendor,
    failover_order,
    get_vendor,
    list_vendors,
    load_vendor_settings,
    primary_vendor_name,
)
from tianji_kb.dream_provider_config import load_vendor_provider_config
from tianji_kb.explanation import ExplanationFailure
from tianji_kb.model_client import MAX_ATTEMPTS, ModelClientError

REPO_ROOT = Path(__file__).resolve().parents[1]
SRC_FILES = [
    "ai_vendor_config.py",
    "ai_metering.py",
    "ai_call_manager.py",
    "ai_providers.py",
    "ai_simular.py",
    "ai_key_pool.py",
    "dream_provider_config.py",
    "dream_model_adapter.py",
]

FAKE_KEY_ENV = {
    "TIANJI_AI_KEY_AMD": "test-only-amd-key",
    "TIANJI_AI_KEY_DUANYAN": "test-only-duanyan-key",
}


def run(coro):
    return asyncio.run(coro)


class _CleanEnv(unittest.TestCase):
    """Remove every TIANJI_AI_* variable around each test."""

    def setUp(self):
        self._saved = {}
        for key in list(os.environ):
            if key.startswith("TIANJI_AI") or key == "TIANJI_AI_VENDOR":
                self._saved[key] = os.environ.pop(key)

    def tearDown(self):
        for key in list(os.environ):
            if key.startswith("TIANJI_AI") or key == "TIANJI_AI_VENDOR":
                os.environ.pop(key)
        os.environ.update(self._saved)


class VendorRegistryTests(_CleanEnv):
    def test_registry_lists_verified_vendors_in_failover_order(self):
        names = [vendor.name for vendor in list_vendors()]
        self.assertEqual(
            names,
            [
                "internai-duanyan",
                "amd-token-factory",
                "zhipu-glm",
                "simular",
                "qiniu",
            ],
        )

    def test_amd_pinned_model_and_rates(self):
        vendor = get_vendor("amd-token-factory")
        self.assertEqual(vendor.pinned_model, "DeepSeek-V4-Flash")
        self.assertEqual(vendor.quota_kind, "free_daily_pts")
        self.assertEqual(vendor.input_pts_per_million, 0.14)
        self.assertEqual(vendor.output_pts_per_million, 0.28)
        self.assertTrue(vendor.enabled)

    def test_duanyan_candidate_model_replaces_delisted_pin(self):
        vendor = get_vendor("internai-duanyan")
        self.assertEqual(vendor.pinned_model, "deepseek-v4.1-flash-1017")
        self.assertNotIn("deepseek-v4-flash-0731", vendor.models)
        self.assertIn("deepseek-v4.1-flash-1017", vendor.models)
        self.assertEqual(vendor.quota_kind, "free_monthly_mo")
        self.assertIsNone(vendor.usage_path)

    def test_zhipu_blocked_on_key_and_disabled(self):
        vendor = get_vendor("zhipu-glm")
        self.assertFalse(vendor.enabled)
        self.assertEqual(vendor.quota_kind, "paid")

    def test_default_failover_order_excludes_disabled_vendor(self):
        self.assertEqual(
            failover_order(), ["internai-duanyan", "amd-token-factory"]
        )

    def test_failover_order_env_override_drops_unknown_and_disabled(self):
        with patch.dict(
            os.environ,
            {"TIANJI_AI_FAILOVER_ORDER": "zhipu-glm,no-such-vendor,internai-duanyan"},
        ):
            self.assertEqual(failover_order(), ["internai-duanyan"])

    def test_failover_order_env_empty_falls_back_to_default(self):
        with patch.dict(
            os.environ, {"TIANJI_AI_FAILOVER_ORDER": "no-such-vendor"}
        ):
            self.assertEqual(
                failover_order(),
                ["internai-duanyan", "amd-token-factory"],
            )

    def test_primary_vendor_defaults_to_failover_head(self):
        self.assertEqual(primary_vendor_name(), "internai-duanyan")
        with patch.dict(os.environ, {"TIANJI_AI_VENDOR": "internai-duanyan"}):
            self.assertEqual(primary_vendor_name(), "internai-duanyan")
        with patch.dict(os.environ, {"TIANJI_AI_VENDOR": "zhipu-glm"}):
            # Disabled vendor never becomes primary.
            self.assertEqual(primary_vendor_name(), "internai-duanyan")


class VendorSettingsTests(_CleanEnv):
    def test_amd_settings_from_per_vendor_key(self):
        with patch.dict(os.environ, FAKE_KEY_ENV):
            settings = load_vendor_settings("amd-token-factory")
        self.assertEqual(settings["driver"], "openai-compatible")
        self.assertEqual(
            settings["endpoint"], "https://developer.amd.com.cn/radeon/api/v1"
        )
        self.assertEqual(settings["model"], "DeepSeek-V4-Flash")
        self.assertEqual(settings["timeout"], 20)
        self.assertEqual(settings["key"], "test-only-amd-key")

    def test_shared_key_no_longer_falls_back_across_vendors(self):
        # TJ-031.49: the shared key must never be sent to a
        # vendor; without its own slot the vendor is unconfigured.
        with patch.dict(os.environ, {"TIANJI_AI_API_KEY": "test-only-shared"}):
            with self.assertRaises(ExplanationFailure) as caught:
                load_vendor_settings("internai-duanyan")
        self.assertEqual(caught.exception.code, "provider_not_configured")

    def test_model_override_only_when_on_verified_list(self):
        env = dict(FAKE_KEY_ENV, TIANJI_AI_MODEL="GLM-5.3-Flash")
        with patch.dict(os.environ, env):
            self.assertEqual(
                load_vendor_settings("amd-token-factory")["model"],
                "GLM-5.3-Flash",
            )
        env = dict(FAKE_KEY_ENV, TIANJI_AI_MODEL="not-a-listed-model")
        with patch.dict(os.environ, env):
            self.assertEqual(
                load_vendor_settings("amd-token-factory")["model"],
                "DeepSeek-V4-Flash",
            )

    def test_missing_key_is_not_configured(self):
        with self.assertRaises(ExplanationFailure) as caught:
            load_vendor_settings("amd-token-factory")
        self.assertEqual(caught.exception.code, "provider_not_configured")

    def test_disabled_vendor_is_not_configured(self):
        with patch.dict(os.environ, {"TIANJI_AI_KEY_ZHIPU": "test-only-key"}):
            with self.assertRaises(ExplanationFailure) as caught:
                load_vendor_settings("zhipu-glm")
        self.assertEqual(caught.exception.code, "provider_not_configured")

    def test_unknown_vendor_is_invalid_configuration(self):
        with patch.dict(os.environ, FAKE_KEY_ENV):
            with self.assertRaises(ExplanationFailure) as caught:
                load_vendor_settings("no-such-vendor")
        self.assertEqual(
            caught.exception.code, "provider_configuration_invalid"
        )

    def test_timeout_and_token_bounds(self):
        with patch.dict(os.environ, FAKE_KEY_ENV):
            with self.assertRaises(ExplanationFailure):
                load_vendor_settings("amd-token-factory", timeout_s=0)
            with self.assertRaises(ExplanationFailure):
                load_vendor_settings("amd-token-factory", timeout_s=121)
            with self.assertRaises(ExplanationFailure):
                load_vendor_settings("amd-token-factory", max_tokens=0)
            settings = load_vendor_settings(
                "amd-token-factory", timeout_s=20.0, max_tokens=384
            )
        self.assertEqual(settings["max_tokens"], 384)

    def test_simular_machine_id_env_wiring(self):
        # TJ-031.46: /new-session requires machineId; the env
        # value lands in settings, absent means resolve later.
        env = {"TIANJI_AI_KEY_SIMULAR": "test-only-simular-key"}
        with patch.dict(os.environ, env):
            settings = load_vendor_settings("simular")
        self.assertEqual(settings["machine_id"], "")
        env["TIANJI_AI_SIMULAR_MACHINE_ID"] = " machine-7 "
        with patch.dict(os.environ, env):
            settings = load_vendor_settings("simular")
        self.assertEqual(settings["machine_id"], "machine-7")
        with patch.dict(os.environ, FAKE_KEY_ENV):
            settings = load_vendor_settings("amd-token-factory")
        self.assertNotIn("machine_id", settings)

    def test_describe_never_exposes_key_or_full_url(self):
        with patch.dict(os.environ, FAKE_KEY_ENV):
            vendor = get_vendor("amd-token-factory")
            described = describe_vendor(vendor)
            blob = json.dumps(described, ensure_ascii=False)
        self.assertNotIn("test-only-amd-key", blob)
        self.assertNotIn("/radeon/api/v1", blob)
        self.assertIn("developer.amd.com.cn", blob)
        self.assertTrue(described["key_present"])

    def test_vendor_provider_config_shape_matches_dream_config(self):
        with patch.dict(os.environ, FAKE_KEY_ENV):
            config = load_vendor_provider_config("amd-token-factory")
        self.assertTrue(config["configured"])
        self.assertEqual(config["model"], "DeepSeek-V4-Flash")
        self.assertEqual(config["vendor"], "amd-token-factory")
        self.assertEqual(config["quota_kind"], "free_daily_pts")
        self.assertEqual(config["settings"]["key"], "test-only-amd-key")

    def test_vendor_provider_config_unconfigured_without_key(self):
        config = load_vendor_provider_config("amd-token-factory")
        self.assertFalse(config["configured"])
        self.assertEqual(config["reason"], "invalid_configuration")
        self.assertIsNone(config["settings"])

    def test_provider_from_vendor_builds_openai_compatible(self):
        with patch.dict(os.environ, FAKE_KEY_ENV):
            provider = provider_from_vendor("amd-token-factory")
        self.assertIsInstance(provider, OpenAICompatibleProvider)
        self.assertEqual(provider.settings["model"], "DeepSeek-V4-Flash")


class MeteringTests(unittest.TestCase):
    def test_amd_cost_estimate_from_published_rates(self):
        self.assertAlmostEqual(
            estimate_cost("amd-token-factory", 1_000_000, 1_000_000), 0.42
        )
        self.assertAlmostEqual(
            estimate_cost("amd-token-factory", 1000, 384), 0.00024752
        )

    def test_unpriced_vendor_cost_is_unknown_not_invented(self):
        self.assertIsNone(estimate_cost("internai-duanyan", 1000, 384))
        self.assertIsNone(estimate_cost("zhipu-glm", 1000, 384))
        self.assertEqual(cost_unit_for("amd-token-factory"), "pts")
        self.assertEqual(cost_unit_for("internai-duanyan"), "mo")

    def test_meter_record_has_no_prompt_or_response_field(self):
        record = MeterRecord(
            provider="amd-token-factory",
            model="DeepSeek-V4-Flash",
            prompt_tokens=10,
            completion_tokens=5,
            latency_ms=123,
            error=None,
            cost=0.0000028,
            cost_unit="pts",
            quota_kind="free_daily_pts",
        )
        blob = json.dumps(record.__dict__, ensure_ascii=False)
        self.assertNotIn("prompt", blob.replace("prompt_tokens", ""))
        self.assertNotIn("response", blob)
        self.assertNotIn("text", blob)

    def test_store_summary_shape(self):
        store = MeterStore()
        record_metered_call(
            provider="amd-token-factory",
            model="DeepSeek-V4-Flash",
            prompt_tokens=1000,
            completion_tokens=384,
            latency_ms=200,
            error=None,
            quota_kind="free_daily_pts",
            store=store,
        )
        record_metered_call(
            provider="internai-duanyan",
            model="deepseek-v4.1-flash-1017",
            prompt_tokens=10,
            completion_tokens=0,
            latency_ms=50,
            error="timeout",
            quota_kind="free_monthly_mo",
            store=store,
        )
        summary = store.summary()
        self.assertEqual(summary["calls"], 2)
        self.assertEqual(summary["errors"], 1)
        self.assertEqual(summary["prompt_tokens"], 1010)
        self.assertEqual(summary["completion_tokens"], 384)
        amd = summary["by_provider"]["amd-token-factory"]
        self.assertEqual(amd["calls"], 1)
        self.assertAlmostEqual(amd["cost"], 0.00024752)


def _chat_settings():
    return {
        "driver": "openai-compatible",
        "endpoint": "https://model.example.test/v1",
        "key": "test-only-key",
        "model": "test-model",
        "timeout": 5,
        "max_tokens": 384,
    }


def _chat_response(text="hello", usage=None):
    return {
        "id": "chatcmpl-test",
        "object": "chat.completion",
        "model": "test-model",
        "choices": [
            {"index": 0, "message": {"role": "assistant", "content": text}}
        ],
        "usage": usage or {"prompt_tokens": 10, "completion_tokens": 5},
    }


class ProviderChatTests(unittest.TestCase):
    def test_chat_returns_text_model_usage(self):
        def handler(request):
            self.assertEqual(request.url.path, "/v1/chat/completions")
            self.assertEqual(
                request.headers["Authorization"], "Bearer test-only-key"
            )
            return httpx.Response(200, json=_chat_response())

        provider = OpenAICompatibleProvider(
            _chat_settings(), transport=httpx.MockTransport(handler)
        )
        reply = run(provider.chat([{"role": "user", "content": "hi"}], max_tokens=384))
        self.assertEqual(reply["text"], "hello")
        self.assertEqual(reply["model"], "test-model")
        self.assertEqual(reply["usage"]["prompt_tokens"], 10)

    def test_chat_rejects_tool_calls(self):
        payload = _chat_response()
        payload["choices"][0]["message"] = {
            "role": "assistant",
            "content": None,
            "tool_calls": [{"id": "call-1"}],
        }

        def handler(request):
            return httpx.Response(200, json=payload)

        provider = OpenAICompatibleProvider(
            _chat_settings(), transport=httpx.MockTransport(handler)
        )
        with self.assertRaises(ValueError):
            run(provider.chat([{"role": "user", "content": "hi"}], max_tokens=384))

    def test_chat_retries_transient_up_to_three_attempts(self):
        calls = {"n": 0}

        def handler(request):
            calls["n"] += 1
            if calls["n"] < 3:
                return httpx.Response(500, json={"error": "boom"})
            return httpx.Response(200, json=_chat_response())

        provider = OpenAICompatibleProvider(
            _chat_settings(),
            transport=httpx.MockTransport(handler),
            max_attempts=MAX_ATTEMPTS,
        )
        reply = run(provider.chat([{"role": "user", "content": "hi"}], max_tokens=384))
        self.assertEqual(reply["text"], "hello")
        self.assertEqual(calls["n"], 3)

    def test_chat_does_not_retry_auth_failures(self):
        calls = {"n": 0}

        def handler(request):
            calls["n"] += 1
            return httpx.Response(401, json={"error": "unauthorized"})

        provider = OpenAICompatibleProvider(
            _chat_settings(),
            transport=httpx.MockTransport(handler),
            max_attempts=MAX_ATTEMPTS,
        )
        with self.assertRaises(ModelClientError) as caught:
            run(provider.chat([{"role": "user", "content": "hi"}], max_tokens=384))
        self.assertEqual(caught.exception.code, "auth")
        self.assertEqual(calls["n"], 1)

    def test_chat_stream_yields_chunks_and_final_usage(self):
        sse = (
            b'data: {"choices": [{"delta": {"content": "hel"}}]}\n\n'
            b'data: {"choices": [{"delta": {"content": "lo"}}]}\n\n'
            b'data: {"choices": [], "usage": {"prompt_tokens": 3, "completion_tokens": 2}}\n\n'
            b"data: [DONE]\n\n"
        )

        def handler(request):
            body = json.loads(request.content)
            self.assertTrue(body["stream"])
            return httpx.Response(
                200,
                content=sse,
                headers={"Content-Type": "text/event-stream"},
            )

        provider = OpenAICompatibleProvider(
            _chat_settings(), transport=httpx.MockTransport(handler)
        )
        usage = {}

        async def collect():
            return [
                chunk
                async for chunk in provider.chat_stream(
                    [{"role": "user", "content": "hi"}],
                    max_tokens=384,
                    usage=usage,
                )
            ]

        chunks = run(collect())
        self.assertEqual(chunks, ["hel", "lo"])
        self.assertEqual(usage["prompt_tokens"], 3)
        self.assertEqual(usage["completion_tokens"], 2)


class KeyNotInRepoTests(unittest.TestCase):
    def test_no_key_material_in_changed_source_files(self):
        # A literal credential would look like api_key = "<value>".
        # The only legitimate quoted values after such a name are
        # environment-variable names themselves ("TIANJI_AI_..."),
        # as in the pre-existing ENV_API_KEY = "TIANJI_AI_API_KEY".
        literal_key = re.compile(
            r"""(?i)(api[_-]?key|secret|password|bearer)\s*=\s*["']([^"'\n]{8,})["']"""
        )
        surrogate = re.compile(r"hsurr:")
        sk_token = re.compile(r"sk-[A-Za-z0-9]{8,}")
        for name in SRC_FILES:
            text = (REPO_ROOT / "src" / "tianji_kb" / name).read_text(
                encoding="utf-8"
            )
            for match in literal_key.finditer(text):
                self.assertTrue(
                    match.group(2).startswith("TIANJI_AI_"),
                    f"literal key value in {name}: {match.group(0)!r}",
                )
            self.assertIsNone(
                surrogate.search(text), f"credential surrogate in {name}"
            )
            self.assertIsNone(
                sk_token.search(text), f"sk- token literal in {name}"
            )
            # Keys appear only as environment-variable names inside
            # string literals (os.environ.get("TIANJI_AI_..."),
            # key_env="TIANJI_AI_...") or docstring literals
            # (``TIANJI_AI_...``), never as identifiers being
            # assigned a value.
            for hit in re.finditer(r"TIANJI_AI_[A-Z_]+", text):
                self.assertIn(text[hit.start() - 1], ("\"", "'", "`"))


if __name__ == "__main__":
    unittest.main()
