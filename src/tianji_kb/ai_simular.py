"""Simular Sai API provider (TJ-031.45, offline phase).

Async agent API, NOT OpenAI-compatible. Protocol verified against
the official Sai API docs (platform.simular.ai/documentation, read
2026-12-10; API version 0.4.0, may change before 1.0.0):

- Base URL ``https://api.simular.ai/v1/agents``; Bearer key auth.
- ``POST /message`` ``{message, model: "auto", wait: false}`` ->
  202 ``{sessionId, machineId, queued, turnId}``. ``autonomous``
  is never sent (default false) and ``/approve`` is never called:
  this provider never approves a computer action.
- ``GET /events?sessionId&since=cursor&wait=30`` ->
  ``{sessionId, status, events, text, cursor, usage,
  sessionUsage}``; status ``running`` / ``needs_approval`` /
  ``idle`` / ``error``.
- ``POST /new-session`` ``{channel: "api", machineId}`` rotates
  the conversation on a computer; the next message starts with
  no context. ``machineId`` is REQUIRED (real API verified
  2026-12-19: omitting it returns 400 ``invalid_body``); it is a
  stable computer identifier, resolved from configuration
  (``TIANJI_AI_SIMULAR_MACHINE_ID``) or, failing that, from
  ``GET /machines`` when the account has exactly one computer.
  Zero or multiple computers fail closed: rotating the wrong
  computer (or none, inheriting stale context) is never
  acceptable. A long session carries its earlier tasks in Sai's
  context and re-reads them on every step, so this provider
  rotates to a fresh session for every single-shot call and binds
  a multi-turn conversation to one explicit session id.
- ``GET /account`` returns the plan and spendable credits;
  ``GET /models`` lists the catalog with an ``allowed`` flag per
  plan (free plan: ``auto`` only).
- Event vocabulary: ``text-start`` / ``text-delta`` / ``text-end``,
  ``reasoning-start`` / ``reasoning-delta`` / ``reasoning-end``,
  ``tool-input-start``, ``tool-input-available``, ``data-progress``,
  ``tool-output-error``, ``data-approval-request``, ``finish``,
  ``error``. ``usage`` counts the current task; ``sessionUsage``
  the whole session: ``inputTokens``, ``outputTokens``,
  ``cacheReadTokens``, ``cacheWriteTokens``, ``costUsd``,
  ``modelCalls``, ``byModel``. ``costUsd`` is a live guide, not
  the billing figure (it leaves out model selection, element
  location and post-task schema/check calls); ``costUsd`` 0 must
  never be read as free.
- One conversation per API key per computer; each key has its own
  conversation, but keys on the same account can list and read the
  account's sessions by id, so key separation is NOT access
  control between keys.
- Free plan: 1 live key, 1 pooled Windows cloud computer, one
  task at a time per computer; ``POST /message`` 60/hour,
  ``POST /new-session`` 20/hour, ``GET /events`` 1200/hour.
  Daily credits refresh at UTC midnight; ``insufficient_credits``
  and ``free_computer_time_exhausted`` mean stop retrying today.
- Terms of Use (simular.ai, last updated 2026-11-16): the licence
  is limited, non-exclusive, non-transferable, non-sublicensable,
  for the customer's internal business or personal productivity
  purposes; any customer-facing resale, managed-service offering
  or provisioning for third-party end users requires an enterprise
  agreement or written supplemental terms; circumventing rate
  limits or access restrictions, including by rotating
  credentials, is prohibited. See
  ``docs/product/SIMULAR_TOS_VERIFICATION.md``. Consequence: this
  provider ships registered but NOT in the default failover order,
  and production use for end-user traffic stays barred until that
  enterprise authorization exists; multi-key pooling stays
  simulated until the terms question is resolved.

Text-only enforcement: the Sai API has NO vendor-provided
tool-disable switch (checked 2026-12-10). The prompt carries
"Only respond with text. Do not use computer tools." AND the
provider fails a turn closed when ANY non-text event arrives
(``tool-input-*``, ``data-progress``, ``data-approval-request``,
``tool-output-error``) or the status becomes ``needs_approval``.
The nine real API tests observed only ``text-start`` /
``text-delta`` / ``text-end`` / ``finish`` events for pure-text
turns, so the allowlist matches observed behaviour; real-API
verification (AI-20) must confirm it before any real user data
flows.
"""
import asyncio
import hashlib
import json
import logging
import os
import threading
from collections import OrderedDict
import time
from dataclasses import dataclass, field

import httpx

from .ai_key_pool import get_pool, key_fingerprint
from .model_client import (
    MAX_RESPONSE_BYTES,
    ModelClientError,
    _safe_url,
    classify_exception,
    classify_status,
    is_retryable,
)

logger = logging.getLogger(__name__)

DEFAULT_MODEL = "auto"
TEXT_ONLY_PREFIX = "Only respond with text. Do not use computer tools. "

# Polling defaults. A free account's first task of the day can
# take about two minutes while its cloud computer starts, and the
# nine observed real turns took 4.5-125.1s, so the polling budget
# is far above the 20s HTTP timeout used for single requests.
DEFAULT_POLL_WAIT_S = 30
DEFAULT_MAX_POLLING_DURATION_S = 300
DEFAULT_REQUEST_TIMEOUT_S = 20.0
# TJ-031.54 persistence / eviction bounds. A resolved machineId
# is cached on disk (when a cache file is configured) so a
# restart does not re-list /machines; entries older than the
# TTL, or a corrupt cache file, fall back to re-resolution
# (fail closed: zero/multiple computers still refuse).
MACHINE_ID_CACHE_TTL_S = 7 * 24 * 3600
# Session bindings are bounded: idle bindings expire after the
# TTL and the least-recently-used idle binding is evicted past
# the cap. Active turns are never evicted.
SESSION_STORE_MAX_RECORDS = 512
SESSION_STORE_TTL_S = 24 * 3600

# Text vocabulary: the only event types a pure-text turn may emit.
# Reasoning deltas are narration ("what Sai is about to do"), not
# answer text, and never enter the reply. Everything else --
# including any future, unknown event type -- is a tool/computer
# signal and fails the turn closed (AI-20).
TEXT_EVENT_TYPES = frozenset({
    "text-start", "text-delta", "text-end", "finish",
    "reasoning-start", "reasoning-delta", "reasoning-end",
})
TOOL_EVENT_TYPES = frozenset({
    "tool-input-start", "tool-input-available", "data-progress",
    "tool-output-error", "data-approval-request",
})

# Simular-specific error codes (in addition to the model-client
# vocabulary network / timeout / auth / rate_limit / server /
# invalid_response). None of these is retryable: is_retryable only
# admits the transient set, so every new code fails closed.
CODE_INSUFFICIENT_BALANCE = "insufficient_balance"
CODE_COMPUTER_TIME_EXHAUSTED = "computer_time_exhausted"
CODE_SPEND_CAP_REACHED = "spend_cap_reached"
CODE_TOOL_USE_DETECTED = "tool_use_detected"
CODE_APPROVAL_REQUIRED = "approval_required"
CODE_SESSION_CONFLICT = "session_conflict"
CODE_SESSION_BUSY = "session_busy"
CODE_NO_HEALTHY_KEY = "no_healthy_key"
CODE_MACHINE_ID_UNRESOLVED = "machine_id_unresolved"
CODE_CANCELLED = "cancelled"


class SimularError(ModelClientError):
    """Typed Simular failure. ``submit_unknown`` marks a submit
    whose outcome is unknown (timeout after the request was sent):
    the caller must never resubmit it blindly."""

    def __init__(self, code, message="", *, submit_unknown=False):
        super().__init__(code, message)
        self.submit_unknown = submit_unknown


@dataclass
class SimularUsage:
    """One task's vendor-reported usage (``usage``, not
    ``sessionUsage``: the session total must never be added into a
    per-call record). ``rounded_zero`` is True when the vendor
    reported cost 0 while tokens were consumed: the cost is
    unknown, never free."""

    input_tokens: int = 0
    output_tokens: int = 0
    cache_read_tokens: int = 0
    cache_write_tokens: int = 0
    cost_usd: float | None = None
    model_calls: int = 0
    by_model: dict = field(default_factory=dict)
    actual_model: str | None = None
    rounded_zero: bool = False

    def as_openai_usage(self):
        """OpenAI-shaped token counts for the manager's ledger."""
        return {
            "prompt_tokens": self.input_tokens,
            "completion_tokens": self.output_tokens,
            "cache_read_tokens": self.cache_read_tokens,
            "cache_write_tokens": self.cache_write_tokens,
            "cost_usd": self.cost_usd,
            "model_calls": self.model_calls,
        }


@dataclass
class SimularTurnResult:
    """One finished turn: final text plus vendor accounting."""

    text: str
    model: str
    usage: SimularUsage
    session_usage: SimularUsage | None
    session_id: str
    turn_id: str | None
    status: str
    finish_reason: str | None
    polls: int
    duration_ms: int
    submit_unknown: bool = False


def parse_usage(raw):
    """Parse a ``usage`` / ``sessionUsage`` payload defensively.

    Returns None when the payload is absent or not an object;
    otherwise a SimularUsage with non-negative ints (invalid
    counts become 0) and the actual model taken from ``byModel``
    (the entry with the largest reported cost, or the only key).
    """
    if not isinstance(raw, dict):
        return None

    def _count(key):
        value = raw.get(key)
        return value if type(value) is int and value >= 0 else 0

    def _entry_count(entry, key):
        value = entry.get(key)
        return value if type(value) is int and value >= 0 else 0

    def _entry_cost(entry):
        value = entry.get("costUsd")
        if not isinstance(value, (int, float)) \
                or isinstance(value, bool) or value < 0:
            return None
        return value

    cost = raw.get("costUsd")
    if not isinstance(cost, (int, float)) or isinstance(cost, bool) \
            or cost < 0:
        cost = None
    by_model = {}
    raw_by_model = raw.get("byModel")
    if isinstance(raw_by_model, dict):
        for name, entry in raw_by_model.items():
            if not isinstance(name, str) or not name:
                continue
            if not isinstance(entry, dict):
                continue
            by_model[name] = {
                "input_tokens": _entry_count(entry, "inputTokens"),
                "output_tokens": _entry_count(entry, "outputTokens"),
                "cost_usd": _entry_cost(entry),
                "model_calls": _entry_count(entry, "modelCalls"),
            }
    actual_model = None
    if by_model:
        actual_model = max(
            by_model.items(),
            key=lambda item: item[1]["cost_usd"] or 0,
        )[0]
    total_tokens = _count("inputTokens") + _count("outputTokens")
    return SimularUsage(
        input_tokens=_count("inputTokens"),
        output_tokens=_count("outputTokens"),
        cache_read_tokens=_count("cacheReadTokens"),
        cache_write_tokens=_count("cacheWriteTokens"),
        cost_usd=cost,
        model_calls=_count("modelCalls"),
        by_model=by_model,
        actual_model=actual_model,
        rounded_zero=(cost == 0 and total_tokens > 0),
    )


def parse_events_payload(payload, *, seen_ids=None):
    """Parse one ``GET /events`` payload.

    Returns a dict with the new text deltas (deduped by event id:
    a slow poller must never double-count a message), the finish
    reason, the task and session usage, the non-text event types
    seen, and any error event. Unknown event types are reported
    as non-text (fail closed): a future tool signal must not slip
    through as text.
    """
    seen = seen_ids if seen_ids is not None else set()
    deltas = []
    finish_reason = None
    non_text = []
    error_event = None
    if not isinstance(payload, dict):
        return {
            "deltas": deltas, "finish_reason": finish_reason,
            "non_text": non_text, "error_event": error_event,
            "usage": None, "session_usage": None,
            "status": None, "text": None, "cursor": None,
        }
    events = payload.get("events")
    if isinstance(events, list):
        for event in events:
            if not isinstance(event, dict):
                continue
            kind = event.get("type")
            if kind == "text-delta":
                event_id = event.get("id")
                if isinstance(event_id, str) and event_id:
                    if event_id in seen:
                        continue
                    seen.add(event_id)
                delta = event.get("delta")
                if isinstance(delta, str) and delta:
                    deltas.append(delta)
            elif kind == "finish":
                reason = event.get("finishReason")
                if isinstance(reason, str) and reason:
                    finish_reason = reason
            elif kind == "error":
                error_event = {
                    "error_text": event.get("errorText"),
                    "code": event.get("code"),
                    "resets_at": event.get("resetsAt"),
                }
            elif kind in TEXT_EVENT_TYPES:
                continue
            elif isinstance(kind, str) and kind:
                non_text.append(kind)
    text = payload.get("text")
    return {
        "deltas": deltas,
        "finish_reason": finish_reason,
        "non_text": non_text,
        "error_event": error_event,
        "usage": parse_usage(payload.get("usage")),
        "session_usage": parse_usage(payload.get("sessionUsage")),
        "status": payload.get("status"),
        "text": text if isinstance(text, str) else None,
        "cursor": payload.get("cursor"),
    }


def _map_error_event(error_event):
    """Map an ``error`` event (or a ``tool-output-error`` code) to
    a SimularError. Exhaustion codes stop retrying for today."""
    if not isinstance(error_event, dict):
        return SimularError("invalid_response", "turn failed")
    code = error_event.get("code")
    text = error_event.get("error_text") or ""
    if code == "insufficient_credits":
        return SimularError(
            CODE_INSUFFICIENT_BALANCE,
            "insufficient_credits: free credits for today are used up",
        )
    if code == "free_computer_time_exhausted":
        return SimularError(
            CODE_COMPUTER_TIME_EXHAUSTED,
            "free cloud computer time is used up for today",
        )
    return SimularError(
        "invalid_response", f"turn failed: {text[:200]}"
    )


class SimularClient:
    """Minimal async client for the Sai agent API.

    Single attempt per request: no method retries internally.
    Retries (transient failures only, bounded by the polling
    budget) live in :meth:`wait_turn`, where the cursor makes a
    re-poll safe. ``POST /message`` is never retried: a submit
    that times out has unknown outcome, and resubmitting would
    create a duplicate task and double-charge it.
    """

    def __init__(self, settings, *, transport=None, sleep=None):
        self.settings = settings
        self.transport = transport
        self._sleep = sleep or asyncio.sleep

    def _headers(self):
        return {
            "Authorization": "Bearer " + self.settings["key"],
            "Accept": "application/json",
        }

    def _url(self, path):
        return self.settings["endpoint"].rstrip("/") + path

    async def _request(self, method, path, *, json_body=None,
                       params=None, timeout=None):
        url = self._url(path)
        try:
            async with httpx.AsyncClient(
                timeout=timeout or self.settings["timeout"],
                trust_env=True, transport=self.transport,
                follow_redirects=False,
            ) as client:
                # TJ-031.51: cap the response body while streaming
                # (MAX_RESPONSE_BYTES, same cap as model_client);
                # an oversized body fails closed instead of being
                # buffered whole by client.request.
                async with client.stream(
                        method, url, json=json_body, params=params,
                        headers=self._headers()) as streamed:
                    parts = []
                    size = 0
                    async for block in streamed.aiter_bytes():
                        size += len(block)
                        if size > MAX_RESPONSE_BYTES:
                            raise SimularError(
                                "invalid_response",
                                "response exceeds allowed size",
                            )
                        parts.append(block)
                    response = httpx.Response(
                        streamed.status_code,
                        content=b"".join(parts),
                        headers=streamed.headers,
                        request=streamed.request,
                    )
        except (httpx.TimeoutException, asyncio.TimeoutError) as error:
            raise SimularError("timeout", "Simular call timed out") \
                from error
        except httpx.HTTPError as error:
            raise SimularError("network", "Simular transport failure") \
                from error
        code = classify_status(response.status_code)
        if code is not None:
            body = response.text[:500]
            if response.status_code == 403 and \
                    "spend_cap_reached" in body:
                raise SimularError(
                    CODE_SPEND_CAP_REACHED,
                    "spend cap reached for this key",
                )
            logger.warning(
                "simular %s %s -> %s", method, _safe_url(url), code,
            )
            raise SimularError(code, f"HTTP {response.status_code}")
        try:
            payload = response.json()
        except (json.JSONDecodeError, UnicodeDecodeError) as error:
            raise SimularError(
                "invalid_response", "response is not valid JSON",
            ) from error
        if not isinstance(payload, dict):
            raise SimularError(
                "invalid_response", "response is not a JSON object",
            )
        return payload

    async def get_account(self):
        """GET /account: plan and spendable credits (raw)."""
        return await self._request("GET", "/account")

    async def list_models(self):
        """GET /models: the model catalog (raw)."""
        return await self._request("GET", "/models")

    async def list_machines(self):
        """GET /machines: the account's computer ids (strings)."""
        payload = await self._request("GET", "/machines")
        rows = payload.get("machines")
        if not isinstance(rows, list):
            raise SimularError(
                "invalid_response",
                "machines response carries no machine list",
            )
        ids = []
        for row in rows:
            if not isinstance(row, dict):
                continue
            machine_id = row.get("machineId")
            if isinstance(machine_id, str) and machine_id.strip() \
                    and machine_id.strip() not in ids:
                ids.append(machine_id.strip())
        return ids

    async def resolve_machine_id(self, configured=None):
        """The machineId to rotate: configuration first, else the
        account's single computer via ``GET /machines``.

        Zero or multiple computers fail closed with
        ``machine_id_unresolved`` -- guessing would rotate the
        wrong conversation or inherit stale context.
        """
        if isinstance(configured, str) and configured.strip():
            return configured.strip()
        ids = await self.list_machines()
        if len(ids) == 1:
            return ids[0]
        raise SimularError(
            CODE_MACHINE_ID_UNRESOLVED,
            f"Simular account has {len(ids)} computers; set "
            "TIANJI_AI_SIMULAR_MACHINE_ID explicitly",
        )

    async def new_session(self, machine_id=None):
        """POST /new-session: rotate to a fresh conversation.

        ``machineId`` is required by the real API (verified
        2026-12-19); without one this refuses to send the
        request at all. Returns the new session id
        (``{"sessionId": ...}``, verified live).
        """
        if not isinstance(machine_id, str) or not machine_id.strip():
            raise SimularError(
                CODE_MACHINE_ID_UNRESOLVED,
                "new-session requires a machineId; resolve one "
                "from configuration or GET /machines first",
            )
        body = {"channel": "api", "machineId": machine_id.strip()}
        payload = await self._request("POST", "/new-session", json_body=body)
        session_id = payload.get("sessionId")
        if not isinstance(session_id, str) or not session_id:
            nested = payload.get("session")
            if isinstance(nested, dict):
                session_id = nested.get("sessionId") or nested.get("id")
        if not isinstance(session_id, str) or not session_id:
            raise SimularError(
                "invalid_response",
                "new-session response carries no session id",
            )
        return session_id

    async def submit_message(self, message, *, model=DEFAULT_MODEL,
                             session_id=None, machine_id=None):
        """POST /message with ``wait: false`` (exactly one attempt).

        Returns ``{"session_id", "turn_id", "machine_id"}``. A
        timeout raises with ``submit_unknown=True``: the turn may
        or may not exist server-side, and the caller must never
        resubmit it.
        """
        body = {"message": message, "model": model, "wait": False}
        if session_id:
            body["sessionId"] = session_id
        if machine_id:
            body["machineId"] = machine_id
        try:
            payload = await self._request(
                "POST", "/message", json_body=body,
            )
        except SimularError as error:
            if error.code == "timeout":
                raise SimularError(
                    "timeout", "message submit timed out",
                    submit_unknown=True,
                ) from error
            raise
        session = payload.get("sessionId")
        if not isinstance(session, str) or not session:
            raise SimularError(
                "invalid_response",
                "message response carries no session id",
            )
        turn = payload.get("turnId")
        return {
            "session_id": session,
            "turn_id": turn if isinstance(turn, str) else None,
            "machine_id": payload.get("machineId"),
        }

    async def poll_events(self, session_id, *, since=None, wait=30,
                          timeout=None):
        """GET /events long-poll for one session."""
        params = {"sessionId": session_id}
        if since:
            params["since"] = since
        if wait is not None:
            params["wait"] = wait
        return await self._request(
            "GET", "/events", params=params,
            timeout=timeout,
        )

    async def abort_turn(self, session_id):
        """POST /abort: stop the running turn (best effort)."""
        try:
            await self._request(
                "POST", "/abort", json_body={"sessionId": session_id},
            )
        except SimularError:
            # Aborting is best effort: the turn may already have
            # ended. The caller still treats the local turn as
            # cancelled.
            return False
        return True

    async def wait_turn(self, session_id, *, wait=DEFAULT_POLL_WAIT_S,
                        max_duration_s=DEFAULT_MAX_POLLING_DURATION_S,
                        since=None, on_text=None):
        """Poll one turn to its end. Yields text deltas through
        ``on_text`` (when given) and returns a SimularTurnResult.

        Poll failures that are transient (network / timeout / 429 /
        5xx) retry with backoff inside the polling budget, keeping
        the cursor so no event is lost or double-counted. The turn
        fails closed on: any non-text event (tool use), an approval
        request, an error event, an unexpected finish reason, or
        the polling budget running out. ``on_text`` is called once
        per new text-delta, in order.
        """
        started = time.monotonic()
        deadline = started + max_duration_s
        cursor = since
        seen_ids = set()
        parts = []
        usage = None
        session_usage = None
        finish_reason = None
        polls = 0
        failures = 0
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise SimularError(
                    "timeout", "polling budget exhausted",
                )
            effective_wait = min(wait, max(1, int(remaining)))
            try:
                payload = await self.poll_events(
                    session_id, since=cursor, wait=effective_wait,
                    timeout=effective_wait + 30,
                )
            except SimularError as error:
                if is_retryable(error.code) and \
                        time.monotonic() < deadline:
                    failures += 1
                    backoff = 60.0 if error.code == "rate_limit" \
                        else min(2 ** failures, 8.0)
                    await self._sleep(
                        min(backoff, deadline - time.monotonic())
                    )
                    continue
                raise
            failures = 0
            polls += 1
            parsed = parse_events_payload(payload, seen_ids=seen_ids)
            cursor = parsed["cursor"] or cursor
            for delta in parsed["deltas"]:
                parts.append(delta)
                if on_text is not None:
                    on_text(delta)
            if parsed["finish_reason"]:
                finish_reason = parsed["finish_reason"]
            if parsed["usage"] is not None:
                usage = parsed["usage"]
            if parsed["session_usage"] is not None:
                session_usage = parsed["session_usage"]
            if parsed["error_event"] is not None:
                raise _map_error_event(parsed["error_event"])
            non_text = parsed["non_text"]
            if non_text:
                first = non_text[0]
                if first == "data-approval-request":
                    raise SimularError(
                        CODE_APPROVAL_REQUIRED,
                        "turn waits on an approval request; "
                        "approvals are never auto-answered",
                    )
                if first == "tool-output-error":
                    raise SimularError(
                        CODE_TOOL_USE_DETECTED,
                        "tool call failed during a text-only turn",
                    )
                raise SimularError(
                    CODE_TOOL_USE_DETECTED,
                    f"non-text event during a text-only turn: {first}",
                )
            status = parsed["status"]
            if status == "idle":
                text = parsed["text"]
                if text is None or text == "":
                    text = "".join(parts)
                if finish_reason is not None \
                        and finish_reason != "stop":
                    raise SimularError(
                        "invalid_response",
                        f"unexpected finish reason: {finish_reason}",
                    )
                if usage is None:
                    usage = SimularUsage()
                return SimularTurnResult(
                    text=text,
                    model=usage.actual_model or DEFAULT_MODEL,
                    usage=usage,
                    session_usage=session_usage,
                    session_id=session_id,
                    turn_id=None,
                    status="idle",
                    finish_reason=finish_reason,
                    polls=polls,
                    duration_ms=int(
                        (time.monotonic() - started) * 1000
                    ),
                )
            if status == "error":
                raise SimularError(
                    "invalid_response", "turn ended with error status",
                )
            if status == "needs_approval":
                raise SimularError(
                    CODE_APPROVAL_REQUIRED,
                    "turn waits on an approval request; approvals "
                    "are never auto-answered",
                )
            # status running (or absent): keep polling.


def _session_key_hash(local_key):
    if not isinstance(local_key, str) or not local_key:
        return ""
    return hashlib.sha256(local_key.encode("utf-8")).hexdigest()[:12]


class MachineIdCache:
    """On-disk cache of resolved machineIds, keyed by credential
    slot fingerprint (never by key). JSON file, atomic replace,
    owner-only permissions. Any read/parse/shape problem yields
    an empty cache so resolution falls back to GET /machines;
    a failed write never fails the call."""

    def __init__(self, path, *, ttl_s=MACHINE_ID_CACHE_TTL_S,
                 clock=None):
        self._path = path or ""
        self._ttl_s = ttl_s
        self._clock = clock or time.time
        self._lock = threading.Lock()

    def _load(self):
        try:
            with open(self._path, encoding="utf-8") as handle:
                data = json.load(handle)
        except (OSError, ValueError):
            return {}
        return data if isinstance(data, dict) else {}

    def get(self, slot_fingerprint):
        if not self._path:
            return None
        with self._lock:
            entry = self._load().get(slot_fingerprint)
        if not isinstance(entry, dict):
            return None
        machine_id = entry.get("machine_id")
        resolved_at = entry.get("resolved_at")
        if not isinstance(machine_id, str) or not machine_id.strip():
            return None
        if not isinstance(resolved_at, (int, float)):
            return None
        if self._clock() - resolved_at > self._ttl_s:
            return None
        return machine_id.strip()

    def put(self, slot_fingerprint, machine_id):
        if not self._path:
            return
        with self._lock:
            data = self._load()
            data[slot_fingerprint] = {
                "machine_id": machine_id,
                "resolved_at": self._clock(),
            }
            tmp = f"{self._path}.tmp-{os.getpid()}"
            try:
                parent = os.path.dirname(os.path.abspath(self._path))
                os.makedirs(parent, exist_ok=True)
                with open(tmp, "w", encoding="utf-8") as handle:
                    json.dump(data, handle)
                os.chmod(tmp, 0o600)
                os.replace(tmp, self._path)
            except OSError:
                try:
                    os.unlink(tmp)
                except OSError:
                    pass

    def invalidate(self, slot_fingerprint):
        if not self._path:
            return
        with self._lock:
            data = self._load()
            if slot_fingerprint not in data:
                return
            del data[slot_fingerprint]
            tmp = f"{self._path}.tmp-{os.getpid()}"
            try:
                with open(tmp, "w", encoding="utf-8") as handle:
                    json.dump(data, handle)
                os.chmod(tmp, 0o600)
                os.replace(tmp, self._path)
            except OSError:
                try:
                    os.unlink(tmp)
                except OSError:
                    pass


@dataclass
class SimularSessionRecord:
    """One bound multi-turn conversation.

    ``local_key`` is the caller's opaque session key (never
    logged); only its hash is reported. ``vendor_session_id`` is
    the vendor's session handle; ``slot_fingerprint`` is the
    credential slot the session is bound to -- a session never
    migrates across slots, because a new key means a new
    conversation server-side.
    """

    local_key_hash: str
    vendor_session_id: str
    slot_fingerprint: str
    created_at: float
    last_used_at: float
    turns: int = 0
    active_turn: bool = False


class SimularSessionStore:
    """Process-wide binding of local session keys to vendor
    sessions. Thread-safe; the vendor is single-task-per-computer,
    so a session accepts at most one in-flight turn."""

    def __init__(self, *, clock=None,
                 max_records=SESSION_STORE_MAX_RECORDS,
                 ttl_s=SESSION_STORE_TTL_S):
        self._records = OrderedDict()
        self._by_vendor_session = {}
        self._lock = threading.Lock()
        self._clock = clock or time.monotonic
        self._max_records = max(1, int(max_records))
        self._ttl_s = ttl_s

    def _drop_locked(self, local_key):
        record = self._records.pop(local_key, None)
        if record is not None:
            self._by_vendor_session.pop(record.vendor_session_id, None)
        return record

    def _purge_locked(self, now):
        """Expire idle bindings past the TTL, then evict LRU
        idle bindings past the cap. Active turns never evict;
        eviction only forgets the binding (the next use rotates
        a fresh vendor session), so users never cross-talk."""
        for key in list(self._records):
            record = self._records[key]
            if not record.active_turn \
                    and now - record.last_used_at > self._ttl_s:
                self._drop_locked(key)
        while len(self._records) > self._max_records:
            victim = next(
                (k for k, r in self._records.items()
                 if not r.active_turn), None)
            if victim is None:
                break
            self._drop_locked(victim)

    def bind(self, local_key, vendor_session_id, slot_fingerprint):
        """Bind a local key to a vendor session.

        Refuses when the local key is already bound to another
        vendor session, or the vendor session to another local
        key: either case would mix two users' contexts.
        """
        key_hash = _session_key_hash(local_key)
        with self._lock:
            self._purge_locked(self._clock())
            existing = self._records.get(local_key)
            if existing is not None:
                if existing.vendor_session_id != vendor_session_id:
                    raise SimularError(
                        CODE_SESSION_CONFLICT,
                        "session key already bound to another "
                        "vendor session",
                    )
                return existing
            owner = self._by_vendor_session.get(vendor_session_id)
            if owner is not None and owner != local_key:
                raise SimularError(
                    CODE_SESSION_CONFLICT,
                    "vendor session already bound to another "
                    "session key",
                )
            now = self._clock()
            record = SimularSessionRecord(
                local_key_hash=key_hash,
                vendor_session_id=vendor_session_id,
                slot_fingerprint=slot_fingerprint,
                created_at=now,
                last_used_at=now,
            )
            if len(self._records) >= self._max_records and all(
                    r.active_turn for r in self._records.values()):
                raise SimularError(
                    CODE_SESSION_BUSY,
                    "session store is full of active turns",
                )
            self._records[local_key] = record
            self._by_vendor_session[vendor_session_id] = local_key
            self._purge_locked(now)
            return record

    def lookup(self, local_key):
        with self._lock:
            self._purge_locked(self._clock())
            return self._records.get(local_key)

    def begin_turn(self, local_key):
        """Claim the session's single turn slot (False when busy)."""
        with self._lock:
            record = self._records.get(local_key)
            if record is None:
                return False
            if record.active_turn:
                return False
            record.active_turn = True
            record.turns += 1
            record.last_used_at = self._clock()
            self._records.move_to_end(local_key)
            return True

    def end_turn(self, local_key):
        with self._lock:
            record = self._records.get(local_key)
            if record is not None:
                record.active_turn = False

    def drop(self, local_key):
        """Forget a binding (the vendor session itself is left
        alone; the next use rotates to a fresh one)."""
        with self._lock:
            self._drop_locked(local_key)

    def describe(self):
        """Log-safe store summary: hashes only, never keys."""
        with self._lock:
            return [
                {
                    "local_key_hash": record.local_key_hash,
                    "slot_fingerprint": record.slot_fingerprint,
                    "turns": record.turns,
                    "active_turn": record.active_turn,
                }
                for record in self._records.values()
            ]


_SESSION_STORE = None
_SESSION_STORE_LOCK = threading.Lock()


def get_session_store():
    """The process-wide Simular session store (created once)."""
    global _SESSION_STORE
    with _SESSION_STORE_LOCK:
        if _SESSION_STORE is None:
            _SESSION_STORE = SimularSessionStore()
        return _SESSION_STORE


def reset_session_store():
    """Forget the process-wide store (tests only)."""
    global _SESSION_STORE
    with _SESSION_STORE_LOCK:
        _SESSION_STORE = None


def _messages_to_text(messages):
    """Render chat messages as one plain-text task.

    The system instruction comes first, then the user content.
    The text-only prefix heads the whole task, matching the
    observed real-API call shape.
    """
    system_parts = []
    user_parts = []
    for message in messages or []:
        if not isinstance(message, dict):
            continue
        content = message.get("content")
        if not isinstance(content, str) or not content:
            continue
        if message.get("role") == "system":
            system_parts.append(content)
        else:
            user_parts.append(content)
    combined = "\n\n".join(system_parts + user_parts)
    return TEXT_ONLY_PREFIX + combined


class SimularProvider:
    """Text-only provider over the Sai agent API.

    Implements the ``chat`` / ``chat_stream`` contract the unified
    call manager uses (same return shape as
    ``OpenAICompatibleProvider``), plus a ``session_key`` for
    multi-turn conversations. Differences from the OpenAI path,
    all documented, none hidden:

    - The vendor has no ``max_tokens`` / ``temperature``
      parameter: the requested cap is honoured by the manager's
      budget reserve only, and the reply length is bounded by the
      polling budget and the 256 KiB response cap.
    - Every single-shot call rotates to a fresh vendor session
      (``POST /new-session``) so no earlier task's context can
      leak into the run. A multi-turn call reuses the session
      bound to its ``session_key`` -- and to one credential slot.
    - ``POST /message`` is attempted exactly once: a submit
      timeout has unknown outcome and is never resubmitted.
    - The last call's vendor accounting is kept on
    ``last_detail`` for the manager's metering (never logged).
    """

    def __init__(self, settings, *, transport=None, pool=None,
                 session_store=None, sleep=None,
                 poll_wait_s=DEFAULT_POLL_WAIT_S,
                 max_polling_duration_s=DEFAULT_MAX_POLLING_DURATION_S):
        self.settings = settings
        self.transport = transport
        self._pool = pool
        self._store = session_store or get_session_store()
        self._sleep = sleep or asyncio.sleep
        self.poll_wait_s = poll_wait_s
        self.max_polling_duration_s = max_polling_duration_s
        self.last_detail = {}
        self._machine_id_cache = {}
        cache_file = settings.get("machine_id_cache_file") or ""
        self._machine_id_disk = MachineIdCache(
            cache_file.strip() if isinstance(cache_file, str) else "",
        )

    def _client(self):
        return SimularClient(
            self.settings, transport=self.transport, sleep=self._sleep,
        )

    def _machine_id(self):
        machine = self.settings.get("machine_id") or ""
        return machine.strip() if isinstance(machine, str) else ""

    async def _resolve_machine_id(self, client, slot_fingerprint):
        """Configured machineId, else the account's single
        computer (cached per credential slot). Fail closed."""
        configured = self._machine_id()
        if configured:
            return configured
        cached = self._machine_id_cache.get(slot_fingerprint)
        if cached:
            return cached
        persisted = self._machine_id_disk.get(slot_fingerprint)
        if persisted:
            self._machine_id_cache[slot_fingerprint] = persisted
            return persisted
        resolved = await client.resolve_machine_id()
        self._machine_id_cache[slot_fingerprint] = resolved
        self._machine_id_disk.put(slot_fingerprint, resolved)
        return resolved

    async def _new_session(self, client, machine_id, slot_fingerprint):
        """Rotate; on failure drop any cached machineId so the
        next call re-resolves (never retried here)."""
        try:
            return await client.new_session(machine_id=machine_id)
        except Exception:
            if not self._machine_id():
                self._machine_id_cache.pop(slot_fingerprint, None)
                self._machine_id_disk.invalidate(slot_fingerprint)
            raise

    async def _resolve_slot(self):
        """(slot, key, fingerprint) for this call."""
        if self._pool is not None:
            slot = self._pool.acquire()
            if slot is None:
                raise SimularError(
                    CODE_NO_HEALTHY_KEY,
                    "no healthy Simular credential slot available",
                )
            return slot, slot.key, slot.fingerprint
        key = self.settings.get("key") or ""
        if not key:
            raise SimularError("auth", "no Simular API key configured")
        return None, key, key_fingerprint(key)

    def _client_for_slot(self, key):
        settings = dict(self.settings)
        settings["key"] = key
        return SimularClient(
            settings, transport=self.transport, sleep=self._sleep,
        )

    async def _run_turn(self, client, prompt, *, session_key=None,
                        slot=None, slot_fingerprint="",
                        on_text=None):
        """Submit + poll one turn. Returns (result, vendor_session).

        Session handling: with a ``session_key`` the vendor
        session is looked up (and slot-bound) or freshly rotated
        and bound; without one, every call rotates to a fresh
        ephemeral session that is never stored.
        """
        started = time.monotonic()
        bound_key = None
        vendor_session_id = None
        submit_unknown = False
        machine_id = await self._resolve_machine_id(
            client, slot_fingerprint,
        )
        if session_key is not None:
            record = self._store.lookup(session_key)
            if record is not None:
                if record.slot_fingerprint != slot_fingerprint:
                    raise SimularError(
                        CODE_SESSION_CONFLICT,
                        "session is bound to another credential slot",
                    )
                if not self._store.begin_turn(session_key):
                    raise SimularError(
                        CODE_SESSION_BUSY,
                        "session already has a turn in flight",
                    )
                bound_key = session_key
                vendor_session_id = record.vendor_session_id
            else:
                vendor_session_id = await self._new_session(
                    client, machine_id, slot_fingerprint,
                )
                self._store.bind(
                    session_key, vendor_session_id, slot_fingerprint,
                )
                if not self._store.begin_turn(session_key):
                    raise SimularError(
                        CODE_SESSION_BUSY,
                        "session already has a turn in flight",
                    )
                bound_key = session_key
        else:
            vendor_session_id = await self._new_session(
                client, machine_id, slot_fingerprint,
            )
        submitted_session = None
        try:
            try:
                submitted = await client.submit_message(
                    prompt, model=self.settings.get("model") or "auto",
                    session_id=vendor_session_id,
                    machine_id=machine_id,
                )
                submitted_session = submitted["session_id"]
            except SimularError as error:
                submit_unknown = bool(
                    getattr(error, "submit_unknown", False)
                )
                raise
            result = await client.wait_turn(
                submitted["session_id"],
                wait=self.poll_wait_s,
                max_duration_s=self.max_polling_duration_s,
                on_text=on_text,
            )
            result.turn_id = submitted.get("turn_id")
            result.submit_unknown = submit_unknown
            return result, vendor_session_id
        except asyncio.CancelledError:
            # TJ-031.53: cancellation actually stops the vendor
            # turn -- abort_turn finally has a caller. The abort
            # is shielded so it completes even though this task
            # is being cancelled, and it targets the submitted
            # session (or the rotated session when cancellation
            # landed during submit, whose outcome is unknown and
            # must never be resubmitted). Best effort: abort_turn
            # itself never raises.
            target = submitted_session or vendor_session_id
            if target:
                await asyncio.shield(client.abort_turn(target))
            raise
        finally:
            if bound_key is not None:
                self._store.end_turn(bound_key)

    def _record_detail(self, result, *, session_key=None,
                       slot_fingerprint="", duration_ms=0):
        usage = result.usage
        detail = {
            "provider": "simular",
            "actual_model": usage.actual_model or result.model,
            "model": result.model,
            "session_id": result.session_id,
            "session_key_hash": _session_key_hash(session_key)
            if session_key is not None else "",
            "slot_fingerprint": slot_fingerprint,
            "turn_id": result.turn_id,
            "input_tokens": usage.input_tokens,
            "output_tokens": usage.output_tokens,
            "cache_read_tokens": usage.cache_read_tokens,
            "cache_write_tokens": usage.cache_write_tokens,
            "cost_usd": usage.cost_usd,
            "cost_usd_rounded_zero": usage.rounded_zero,
            "model_calls": usage.model_calls,
            "by_model": sorted(usage.by_model.keys()),
            "finish_reason": result.finish_reason,
            "polls": result.polls,
            "duration_ms": duration_ms or result.duration_ms,
            "submit_unknown": result.submit_unknown,
            "usage_missing": (
                usage.input_tokens == 0
                and usage.output_tokens == 0
                and usage.cost_usd is None
            ),
        }
        self.last_detail = detail
        return detail

    async def chat(self, messages, *, max_tokens, temperature=0,
                   session_key=None):
        """One text turn. Returns ``{'text', 'model', 'usage'}``.

        ``max_tokens`` / ``temperature`` have no vendor parameter
        and only bound the manager-side budget; the reply length
        is bounded by the polling budget and the response cap.
        Raises SimularError on any failure; never synthesises
        text.
        """
        started = time.monotonic()
        prompt = _messages_to_text(messages)
        slot, key, fingerprint = await self._resolve_slot()
        client = self._client_for_slot(key)
        error_code = None
        try:
            result, _ = await self._run_turn(
                client, prompt, session_key=session_key,
                slot=slot, slot_fingerprint=fingerprint,
            )
        except asyncio.CancelledError:
            error_code = "cancelled"
            raise
        except SimularError as error:
            error_code = error.code
            raise
        except Exception as error:  # noqa: BLE001 - typed below
            error_code = classify_exception(error)
            raise SimularError(error_code, str(error)) from error
        finally:
            duration_ms = int((time.monotonic() - started) * 1000)
            if slot is not None and self._pool is not None:
                self._pool.release(
                    slot, success=error_code is None,
                    error_code=error_code,
                )
        if not isinstance(result.text, str) or not result.text.strip():
            raise SimularError(
                "invalid_response", "turn returned no text",
            )
        self._record_detail(
            result, session_key=session_key,
            slot_fingerprint=fingerprint, duration_ms=duration_ms,
        )
        return {
            "text": result.text,
            "model": result.model,
            "usage": result.usage.as_openai_usage(),
        }

    async def chat_stream(self, messages, *, max_tokens, temperature=0,
                          usage=None, session_key=None):
        """Stream one text turn as text-delta chunks.

        Single attempt only: a stream cannot be safely replayed
        once chunks have been yielded. In the poll each delta
        carries a whole message, so chunks are message-sized. When
        the turn ends, the vendor usage is written into the
        caller-supplied ``usage`` dict in place (same contract as
        the OpenAI provider's stream).
        """
        started = time.monotonic()
        prompt = _messages_to_text(messages)
        slot, key, fingerprint = await self._resolve_slot()
        client = self._client_for_slot(key)
        chunks = []

        def _collect(delta):
            chunks.append(delta)

        error_code = None
        try:
            result, _ = await self._run_turn(
                client, prompt, session_key=session_key,
                slot=slot, slot_fingerprint=fingerprint,
                on_text=_collect,
            )
        except asyncio.CancelledError:
            error_code = "cancelled"
            raise
        except SimularError as error:
            error_code = error.code
            raise
        except Exception as error:  # noqa: BLE001 - typed below
            error_code = classify_exception(error)
            raise SimularError(error_code, str(error)) from error
        finally:
            duration_ms = int((time.monotonic() - started) * 1000)
            if slot is not None and self._pool is not None:
                self._pool.release(
                    slot, success=error_code is None,
                    error_code=error_code,
                )
        if not isinstance(result.text, str) or not result.text.strip():
            raise SimularError(
                "invalid_response", "turn returned no text",
            )
        self._record_detail(
            result, session_key=session_key,
            slot_fingerprint=fingerprint, duration_ms=duration_ms,
        )
        if usage is not None:
            usage.clear()
            usage.update(result.usage.as_openai_usage())
        for chunk in chunks:
            yield chunk


def probe_simular_status(settings, *, timeout_s=10.0, transport=None):
    """Non-generative Simular status probe (sync).

    GETs ``/models`` and ``/account`` with a short timeout, no
    redirects. Returns ``(access_ok, models, quota)``; never
    raises. ``models`` are the ids the plan allows; ``quota`` is
    composed only from fields the account payload actually
    carries, else ``"unknown"``. The ``/account`` response shape
    is unverified against the live API (the nine real tests
    exercised the endpoint but the brief records no payload
    shape), so parsing is defensive and reports unknown rather
    than inventing a balance.
    """
    client = SimularClient(
        settings, transport=transport,
    )

    async def _probe():
        access_ok = False
        models = []
        quota = "unknown"
        try:
            payload = await client.list_models()
        except (SimularError, httpx.HTTPError, ValueError):
            return False, [], "unknown"
        rows = None
        if isinstance(payload, dict):
            if isinstance(payload.get("data"), list):
                rows = payload["data"]
            elif isinstance(payload.get("models"), list):
                rows = payload["models"]
        if isinstance(rows, list):
            for row in rows:
                if not isinstance(row, dict):
                    continue
                model_id = row.get("id")
                if not isinstance(model_id, str) or not model_id:
                    continue
                allowed = row.get("allowed")
                if allowed is False:
                    continue
                models.append(model_id)
            access_ok = True
        try:
            account = await client.get_account()
        except (SimularError, httpx.HTTPError, ValueError):
            return access_ok, models, "unknown"
        parts = []
        if isinstance(account, dict):
            plan = account.get("plan")
            if isinstance(plan, str) and plan:
                parts.append(f"plan {plan}")
            credits = account.get("credits")
            if isinstance(credits, (int, float)):
                parts.append(f"credits {credits}")
            elif isinstance(credits, dict):
                usd = credits.get("usd")
                balance = credits.get("balance")
                remaining = credits.get("remaining")
                value = None
                for candidate in (remaining, balance, usd):
                    if isinstance(candidate, (int, float)):
                        value = candidate
                        break
                if value is not None:
                    parts.append(f"credits {value}")
                if isinstance(usd, (int, float)):
                    parts.append(f"${usd:.2f}")
            usd = account.get("usd")
            if isinstance(usd, (int, float)):
                parts.append(f"${usd:.2f}")
        if parts:
            quota = " · ".join(parts)
        return access_ok, models, quota

    async def _run():
        return await _probe()

    try:
        loop = asyncio.new_event_loop()
        try:
            return loop.run_until_complete(_run())
        finally:
            loop.close()
    except Exception:  # noqa: BLE001 - status never raises
        return False, [], "unknown"


__all__ = [
    "SimularClient",
    "SimularError",
    "SimularProvider",
    "SimularSessionStore",
    "SimularTurnResult",
    "SimularUsage",
    "get_session_store",
    "parse_events_payload",
    "parse_usage",
    "probe_simular_status",
    "reset_session_store",
]
