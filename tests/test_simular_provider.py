"""Simular provider protocol tests (TJ-031.45, offline only).

Every test runs against an httpx MockTransport with a fake API
key and synthetic data. No network, no real key, no real vendor
call. The fake API speaks the documented Sai shapes: POST
/new-session, POST /message (wait=false), GET /events.
"""

import asyncio
import hashlib
import json
import unittest

import httpx

from tianji_kb.ai_key_pool import key_fingerprint
from tianji_kb.ai_simular import (
    SimularClient,
    SimularError,
    SimularProvider,
    SimularSessionStore,
    parse_events_payload,
    parse_usage,
    probe_simular_status,
)

FAKE_KEY = "sapi-fake-test-key-000000000000000000000000"
ENDPOINT = "https://api.simular.ai/v1/agents"


def _settings(**overrides):
    settings = {
        "endpoint": ENDPOINT,
        "key": FAKE_KEY,
        "model": "auto",
        "timeout": 5.0,
        "polling_interval": 0.01,
        "max_polling_duration": 5.0,
    }
    settings.update(overrides)
    return settings


def _usage_payload(*, cost_usd=0.01, input_tokens=533,
                   output_tokens=120, session=False):
    return {
        "inputTokens": input_tokens,
        "outputTokens": output_tokens,
        "cacheReadTokens": 400,
        "cacheWriteTokens": 0,
        "costUsd": cost_usd,
        "modelCalls": 2,
        "byModel": {
            "openrouter-deepseek/deepseek-v4.1-flash": {
                "inputTokens": input_tokens,
                "outputTokens": output_tokens,
                "costUsd": cost_usd,
                "modelCalls": 2,
            },
        },
    }


def _events_payload(*, text="synthetic reply", cost_usd=0.01,
                    finish_reason="stop", session_usage=None):
    return {
        "sessionId": "sess-1",
        "status": "idle",
        "text": text,
        "events": [
            {"type": "text-start", "id": "ev-1"},
            {"type": "text-delta", "id": "ev-2", "delta": text},
            {"type": "text-end", "id": "ev-3"},
            {"type": "finish", "id": "ev-4",
             "finishReason": finish_reason},
        ],
        "usage": _usage_payload(cost_usd=cost_usd),
        "sessionUsage": session_usage,
        "cursor": "cursor-1",
    }


class _FakeApi:
    """Records every request; answers the documented shapes."""

    def __init__(self, *, events_payload=None, poll_failures=0,
                 message_error=None, sessions_payload=None, machines=None):
        self.events_payload = (
            events_payload if events_payload is not None
            else _events_payload()
        )
        self.poll_failures = poll_failures
        self.message_error = message_error
        self.sessions_payload = sessions_payload
        self.machines = machines
        self.new_session_bodies = []
        self.machines_calls = 0
        self.new_sessions = []
        self.message_bodies = []
        self.polls = 0
        self.events_by_session = {}

    def handler(self, request):
        path = request.url.path
        if path.endswith("/machines"):
            self.machines_calls += 1
            rows = self.machines
            if rows is None:
                rows = [{"machineId": "m-1"}]
            return httpx.Response(200, json={"machines": rows})
        if path.endswith("/new-session"):
            self.new_session_bodies.append(
                json.loads(request.content.decode("utf-8"))
            )
            session_id = f"sess-{len(self.new_sessions) + 1}"
            self.new_sessions.append(session_id)
            if self.sessions_payload is not None:
                return httpx.Response(200, json=self.sessions_payload)
            return httpx.Response(200, json={"sessionId": session_id})
        if path.endswith("/message"):
            if self.message_error is not None:
                raise self.message_error
            body = json.loads(request.content.decode("utf-8"))
            self.message_bodies.append(body)
            return httpx.Response(200, json={
                "sessionId": body.get("sessionId") or "sess-1",
                "turnId": "turn-1",
                "machineId": "m-1",
                "queued": False,
            })
        if path.endswith("/events"):
            self.polls += 1
            if self.polls <= self.poll_failures:
                return httpx.Response(500, json={"error": "boom"})
            session_id = request.url.params.get("sessionId", "sess-1")
            payload = dict(self.events_payload)
            payload["sessionId"] = session_id
            self.events_by_session[session_id] = payload
            return httpx.Response(200, json=payload)
        if path.endswith("/models"):
            return httpx.Response(200, json={
                "data": [{"id": "auto", "allowed": True}],
            })
        if path.endswith("/account"):
            return httpx.Response(200, json={
                "plan": "free",
                "credits": {"usd": 0.92},
            })
        return httpx.Response(404, json={})


def _run(coro):
    return asyncio.run(coro)


class ParseUsageTests(unittest.TestCase):
    def test_task_usage_and_actual_model(self):
        usage = parse_usage(_usage_payload())
        self.assertEqual(usage.input_tokens, 533)
        self.assertEqual(usage.output_tokens, 120)
        self.assertEqual(usage.cache_read_tokens, 400)
        self.assertEqual(usage.cost_usd, 0.01)
        self.assertEqual(usage.model_calls, 2)
        self.assertEqual(
            usage.actual_model,
            "openrouter-deepseek/deepseek-v4.1-flash",
        )
        self.assertFalse(usage.rounded_zero)

    def test_rounded_zero_cost_is_unknown_not_free(self):
        usage = parse_usage(_usage_payload(cost_usd=0))
        self.assertTrue(usage.rounded_zero)
        self.assertEqual(usage.cost_usd, 0)

    def test_session_usage_is_never_mixed_into_task_usage(self):
        task = parse_usage(_usage_payload(input_tokens=533))
        session = parse_usage(
            _usage_payload(input_tokens=5000, output_tokens=900)
        )
        # The per-call record books the task usage only; the
        # session total stays a separate figure.
        self.assertEqual(task.input_tokens, 533)
        self.assertEqual(session.input_tokens, 5000)
        self.assertNotEqual(task.input_tokens, session.input_tokens)

    def test_invalid_payloads_degrade_to_zero(self):
        self.assertIsNone(parse_usage(None))
        self.assertIsNone(parse_usage("nope"))
        usage = parse_usage({"inputTokens": -5, "costUsd": "free"})
        self.assertEqual(usage.input_tokens, 0)
        self.assertIsNone(usage.cost_usd)


class ParseEventsTests(unittest.TestCase):
    def test_dedupe_by_event_id(self):
        payload = {
            "status": "idle",
            "events": [
                {"type": "text-delta", "id": "ev-1", "delta": "one "},
                {"type": "text-delta", "id": "ev-1", "delta": "one "},
                {"type": "text-delta", "id": "ev-2", "delta": "two"},
                {"type": "finish", "id": "ev-3",
                 "finishReason": "stop"},
            ],
        }
        parsed = parse_events_payload(payload)
        self.assertEqual(parsed["deltas"], ["one ", "two"])
        self.assertEqual(parsed["finish_reason"], "stop")

    def test_tool_event_is_non_text_fail_closed(self):
        payload = {
            "status": "running",
            "events": [
                {"type": "tool-input-start", "id": "ev-1",
                 "tool": "computer"},
            ],
        }
        parsed = parse_events_payload(payload)
        self.assertIn("tool-input-start", parsed["non_text"])
        self.assertEqual(parsed["deltas"], [])

    def test_unknown_event_type_is_non_text(self):
        payload = {
            "status": "running",
            "events": [{"type": "some-future-signal", "id": "ev-1"}],
        }
        parsed = parse_events_payload(payload)
        self.assertIn("some-future-signal", parsed["non_text"])

    def test_insufficient_credits_error_event(self):
        from tianji_kb.ai_simular import _map_error_event

        payload = {
            "status": "error",
            "events": [
                {"type": "error", "id": "ev-1",
                 "code": "insufficient_credits",
                 "errorText": "out of credits"},
            ],
        }
        parsed = parse_events_payload(payload)
        error = _map_error_event(parsed["error_event"])
        self.assertEqual(error.code, "insufficient_balance")


class SimularClientTests(unittest.TestCase):
    def test_submit_once_despite_transient_poll_failure(self):
        api = _FakeApi(poll_failures=1)
        client = SimularClient(
            _settings(), transport=httpx.MockTransport(api.handler),
        )

        async def _go():
            submitted = await client.submit_message("hello")
            result = await client.wait_turn(
                submitted["session_id"], wait=0.01,
                max_duration_s=5.0,
            )
            return result

        result = _run(_go())
        self.assertEqual(len(api.message_bodies), 1)
        self.assertEqual(result.text, "synthetic reply")
        self.assertEqual(result.finish_reason, "stop")
        self.assertEqual(result.usage.input_tokens, 533)

    def test_submit_timeout_is_unknown_and_never_resubmitted(self):
        api = _FakeApi(
            message_error=httpx.TimeoutException("timed out"),
        )
        client = SimularClient(
            _settings(), transport=httpx.MockTransport(api.handler),
        )
        with self.assertRaises(SimularError) as caught:
            _run(client.submit_message("hello"))
        self.assertEqual(caught.exception.code, "timeout")
        self.assertTrue(caught.exception.submit_unknown)
        self.assertEqual(len(api.message_bodies), 0)

    def test_new_session_parses_nested_shape(self):
        api = _FakeApi(
            sessions_payload={"session": {"id": "nested-9"}},
        )
        client = SimularClient(
            _settings(), transport=httpx.MockTransport(api.handler),
        )
        self.assertEqual(
            _run(client.new_session(machine_id="m-1")), "nested-9",
        )

    def test_wait_turn_times_out_without_finish(self):
        api = _FakeApi(events_payload={
            "sessionId": "sess-1", "status": "running",
            "events": [], "text": None,
        })
        client = SimularClient(
            _settings(), transport=httpx.MockTransport(api.handler),
        )
        with self.assertRaises(SimularError) as caught:
            _run(client.wait_turn(
                "sess-1", wait=0.01, max_duration_s=0.05,
            ))
        self.assertEqual(caught.exception.code, "timeout")


class SimularProviderTests(unittest.TestCase):
    def _provider(self, api, **kwargs):
        store = SimularSessionStore()
        provider = SimularProvider(
            _settings(),
            transport=httpx.MockTransport(api.handler),
            session_store=store,
            poll_wait_s=0.01,
            max_polling_duration_s=5.0,
            **kwargs,
        )
        return provider, store

    def test_single_shot_rotates_a_fresh_session_each_call(self):
        api = _FakeApi()
        provider, _ = self._provider(api)
        first = _run(provider.chat(
            [{"role": "user", "content": "first"}],
            max_tokens=384,
        ))
        second = _run(provider.chat(
            [{"role": "user", "content": "second"}],
            max_tokens=384,
        ))
        self.assertEqual(first["text"], "synthetic reply")
        self.assertEqual(second["text"], "synthetic reply")
        self.assertEqual(len(api.new_sessions), 2)
        self.assertNotEqual(api.new_sessions[0], api.new_sessions[1])

    def test_submitted_message_is_text_only_prefixed(self):
        api = _FakeApi()
        provider, _ = self._provider(api)
        _run(provider.chat(
            [{"role": "user", "content": "hello"}], max_tokens=384,
        ))
        self.assertEqual(len(api.message_bodies), 1)
        body = api.message_bodies[0]
        self.assertTrue(body["message"].startswith(
            "Only respond with text. Do not use computer tools. "
        ))
        self.assertIn("hello", body["message"])
        self.assertFalse(body["wait"])
        self.assertEqual(body["model"], "auto")

    def test_session_key_reuses_vendor_session_and_slot(self):
        api = _FakeApi()
        provider, store = self._provider(api)
        _run(provider.chat(
            [{"role": "user", "content": "one"}],
            max_tokens=384, session_key="conv-1",
        ))
        _run(provider.chat(
            [{"role": "user", "content": "two"}],
            max_tokens=384, session_key="conv-1",
        ))
        self.assertEqual(len(api.new_sessions), 1)
        self.assertEqual(len(api.message_bodies), 2)
        self.assertEqual(
            api.message_bodies[0]["sessionId"],
            api.message_bodies[1]["sessionId"],
        )
        record = store.lookup("conv-1")
        self.assertEqual(record.turns, 2)
        self.assertFalse(record.active_turn)

    def test_different_session_keys_get_different_sessions(self):
        api = _FakeApi()
        provider, _ = self._provider(api)
        _run(provider.chat(
            [{"role": "user", "content": "a"}],
            max_tokens=384, session_key="conv-a",
        ))
        _run(provider.chat(
            [{"role": "user", "content": "b"}],
            max_tokens=384, session_key="conv-b",
        ))
        self.assertEqual(len(api.new_sessions), 2)
        self.assertNotEqual(
            api.message_bodies[0]["sessionId"],
            api.message_bodies[1]["sessionId"],
        )

    def test_busy_session_refuses_second_turn(self):
        api = _FakeApi()
        provider, store = self._provider(api)
        store.bind("conv-1", "sess-1", key_fingerprint(FAKE_KEY))
        self.assertTrue(store.begin_turn("conv-1"))
        with self.assertRaises(SimularError) as caught:
            _run(provider.chat(
                [{"role": "user", "content": "late"}],
                max_tokens=384, session_key="conv-1",
            ))
        self.assertEqual(caught.exception.code, "session_busy")
        self.assertEqual(len(api.message_bodies), 0)

    def test_tool_event_fails_closed_with_no_text(self):
        api = _FakeApi(events_payload={
            "sessionId": "sess-1", "status": "running",
            "events": [
                {"type": "tool-input-start", "id": "ev-1",
                 "tool": "computer"},
            ],
            "text": None,
        })
        provider, _ = self._provider(api)
        with self.assertRaises(SimularError) as caught:
            _run(provider.chat(
                [{"role": "user", "content": "hi"}],
                max_tokens=384,
            ))
        self.assertEqual(caught.exception.code, "tool_use_detected")

    def test_approval_event_fails_closed(self):
        api = _FakeApi(events_payload={
            "sessionId": "sess-1", "status": "needs_approval",
            "events": [
                {"type": "data-approval-request", "id": "ev-1"},
            ],
            "text": None,
        })
        provider, _ = self._provider(api)
        with self.assertRaises(SimularError) as caught:
            _run(provider.chat(
                [{"role": "user", "content": "hi"}],
                max_tokens=384,
            ))
        self.assertEqual(caught.exception.code, "approval_required")

    def test_last_detail_carries_metering_fields_not_the_key(self):
        api = _FakeApi()
        provider, _ = self._provider(api)
        result = _run(provider.chat(
            [{"role": "user", "content": "hi"}], max_tokens=384,
        ))
        self.assertEqual(result["usage"]["prompt_tokens"], 533)
        self.assertEqual(result["usage"]["completion_tokens"], 120)
        detail = provider.last_detail
        self.assertEqual(
            detail["actual_model"],
            "openrouter-deepseek/deepseek-v4.1-flash",
        )
        self.assertEqual(detail["cost_usd"], 0.01)
        self.assertEqual(detail["session_id"], "sess-1")
        self.assertEqual(
            detail["slot_fingerprint"],
            hashlib.sha256(FAKE_KEY.encode()).hexdigest()[:12],
        )
        self.assertEqual(detail["cache_read_tokens"], 400)
        self.assertEqual(detail["model_calls"], 2)
        self.assertNotIn(FAKE_KEY, json.dumps(detail))

    def test_rounded_zero_detail_marks_cost_unknown(self):
        api = _FakeApi(events_payload=_events_payload(cost_usd=0))
        provider, _ = self._provider(api)
        _run(provider.chat(
            [{"role": "user", "content": "hi"}], max_tokens=384,
        ))
        self.assertTrue(provider.last_detail["cost_usd_rounded_zero"])

    def test_stream_yields_deltas_and_fills_usage(self):
        api = _FakeApi()
        provider, _ = self._provider(api)
        usage = {}

        async def _collect():
            chunks = []
            async for chunk in provider.chat_stream(
                [{"role": "user", "content": "hi"}],
                max_tokens=384, usage=usage,
            ):
                chunks.append(chunk)
            return chunks

        chunks = _run(_collect())
        self.assertEqual("".join(chunks), "synthetic reply")
        self.assertEqual(usage["prompt_tokens"], 533)
        self.assertEqual(usage["completion_tokens"], 120)


class SimularSessionStoreTests(unittest.TestCase):
    def test_bind_conflict_both_directions(self):
        store = SimularSessionStore()
        store.bind("key-a", "sess-1", "fp-1")
        with self.assertRaises(SimularError) as caught:
            store.bind("key-a", "sess-2", "fp-1")
        self.assertEqual(caught.exception.code, "session_conflict")
        with self.assertRaises(SimularError):
            store.bind("key-b", "sess-1", "fp-1")

    def test_turn_slot_is_single_flight(self):
        store = SimularSessionStore()
        store.bind("key-a", "sess-1", "fp-1")
        self.assertTrue(store.begin_turn("key-a"))
        self.assertFalse(store.begin_turn("key-a"))
        store.end_turn("key-a")
        self.assertTrue(store.begin_turn("key-a"))

    def test_describe_never_exposes_keys(self):
        store = SimularSessionStore()
        store.bind("secret-local-key", "sess-1", "fp-1")
        text = json.dumps(store.describe())
        self.assertNotIn("secret-local-key", text)
        self.assertNotIn("sess-1", text)


class ProbeSimularStatusTests(unittest.TestCase):
    def test_probe_reports_models_and_quota(self):
        api = _FakeApi()
        access_ok, models, quota = probe_simular_status(
            _settings(), transport=httpx.MockTransport(api.handler),
        )
        self.assertTrue(access_ok)
        self.assertEqual(models, ["auto"])
        self.assertEqual(quota, "plan free · credits 0.92 · $0.92")

    def test_probe_never_raises_on_auth_failure(self):
        def _denied(request):
            return httpx.Response(401, json={"error": "bad key"})

        access_ok, models, quota = probe_simular_status(
            _settings(), transport=httpx.MockTransport(_denied),
        )
        self.assertFalse(access_ok)
        self.assertEqual(models, [])
        self.assertEqual(quota, "unknown")

    def test_probe_never_raises_on_transport_error(self):
        def _down(request):
            raise httpx.ConnectError("down")

        access_ok, models, quota = probe_simular_status(
            _settings(), transport=httpx.MockTransport(_down),
        )
        self.assertFalse(access_ok)
        self.assertEqual(models, [])
        self.assertEqual(quota, "unknown")


class MachineIdResolutionTest(unittest.TestCase):
    """TJ-031.46: /new-session requires machineId (real API
    verified 2026-12-19); resolution fails closed."""

    def _client(self, api, **overrides):
        return SimularClient(
            _settings(**overrides),
            transport=httpx.MockTransport(api.handler),
        )

    def test_new_session_without_machine_id_refuses_to_send(self):
        api = _FakeApi()
        with self.assertRaises(SimularError) as caught:
            _run(self._client(api).new_session())
        self.assertEqual(
            caught.exception.code, "machine_id_unresolved",
        )
        self.assertEqual(api.new_sessions, [])
        self.assertEqual(api.new_session_bodies, [])

    def test_new_session_carries_machine_id(self):
        api = _FakeApi()
        _run(self._client(api).new_session(machine_id="m-9"))
        self.assertEqual(
            api.new_session_bodies,
            [{"channel": "api", "machineId": "m-9"}],
        )

    def test_configured_machine_id_skips_machines_lookup(self):
        api = _FakeApi()
        resolved = _run(
            self._client(api).resolve_machine_id(" m-cfg ")
        )
        self.assertEqual(resolved, "m-cfg")
        self.assertEqual(api.machines_calls, 0)

    def test_single_machine_resolves_via_machines(self):
        api = _FakeApi(machines=[{"machineId": "only-1"}])
        self.assertEqual(
            _run(self._client(api).resolve_machine_id()), "only-1",
        )
        self.assertEqual(api.machines_calls, 1)

    def test_zero_machines_fail_closed(self):
        api = _FakeApi(machines=[])
        with self.assertRaises(SimularError) as caught:
            _run(self._client(api).resolve_machine_id())
        self.assertEqual(
            caught.exception.code, "machine_id_unresolved",
        )

    def test_multiple_machines_fail_closed(self):
        api = _FakeApi(machines=[
            {"machineId": "m-1"}, {"machineId": "m-2"},
        ])
        with self.assertRaises(SimularError) as caught:
            _run(self._client(api).resolve_machine_id())
        self.assertEqual(
            caught.exception.code, "machine_id_unresolved",
        )

    def test_provider_resolves_and_caches_per_slot(self):
        api = _FakeApi(machines=[{"machineId": "only-1"}])
        provider = SimularProvider(
            _settings(),
            transport=httpx.MockTransport(api.handler),
            session_store=SimularSessionStore(),
            poll_wait_s=0.01,
            max_polling_duration_s=5.0,
        )
        for _ in range(2):
            result = _run(provider.chat(
                [{"role": "user", "content": "synthetic"}],
                max_tokens=64,
            ))
            self.assertTrue(result["text"])
        self.assertEqual(api.machines_calls, 1)
        self.assertEqual(
            [b["machineId"] for b in api.new_session_bodies],
            ["only-1", "only-1"],
        )
        self.assertEqual(
            [b["machineId"] for b in api.message_bodies],
            ["only-1", "only-1"],
        )

    def test_provider_configured_machine_id_no_lookup(self):
        api = _FakeApi()
        provider = SimularProvider(
            _settings(machine_id="m-cfg"),
            transport=httpx.MockTransport(api.handler),
            session_store=SimularSessionStore(),
            poll_wait_s=0.01,
            max_polling_duration_s=5.0,
        )
        _run(provider.chat(
            [{"role": "user", "content": "synthetic"}],
            max_tokens=64,
        ))
        self.assertEqual(api.machines_calls, 0)
        self.assertEqual(
            api.new_session_bodies[0]["machineId"], "m-cfg",
        )

    def test_provider_multiple_machines_fail_closed_no_submit(self):
        api = _FakeApi(machines=[
            {"machineId": "m-1"}, {"machineId": "m-2"},
        ])
        provider = SimularProvider(
            _settings(),
            transport=httpx.MockTransport(api.handler),
            session_store=SimularSessionStore(),
            poll_wait_s=0.01,
            max_polling_duration_s=5.0,
        )
        with self.assertRaises(SimularError) as caught:
            _run(provider.chat(
                [{"role": "user", "content": "synthetic"}],
                max_tokens=64,
            ))
        self.assertEqual(
            caught.exception.code, "machine_id_unresolved",
        )
        self.assertEqual(api.message_bodies, [])
        self.assertEqual(api.new_sessions, [])


if __name__ == "__main__":
    unittest.main()
