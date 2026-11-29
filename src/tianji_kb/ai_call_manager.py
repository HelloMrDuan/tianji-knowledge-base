"""Unified AI call manager (TJ-031.20, E0428).

The single entry point Lane B codes against for product AI calls.
It sits on the existing infrastructure -- it does not rebuild it:

- Vendor configuration: ``ai_vendor_config`` (registry, failover
  order, free-vs-paid split, per-vendor keys from the environment).
- Transport: ``ai_providers.OpenAICompatibleProvider`` over the
  controlled ``model_client.ControlledModelClient`` (bounded retry:
  at most 3 attempts in total, transient failures only; typed
  errors; the key sent only as a Bearer header; birth instants and
  credentials stripped from payloads by ``sanitize_context``).
- Authorization: the same record rules as
  ``dream_real_eval.validate_authorization`` (approver exactly
  ``"user"``, plain id, issue time not in the future, expiry within
  24h and still in the future, budget cap, single atomic claim via
  the fixed ``<record-dir>/claims/`` directory). One difference is
  documented, not hidden: the connector helpers and the on-disk
  records use the field ``approved_by``, while ``dream_real_eval``
  checks ``approver``. This manager accepts either field (value
  must still be exactly ``"user"``); the dream-eval scope keeps
  its stricter ``approver``-only rule.
- Metering: ``ai_metering`` (counts / tokens / latency / error /
  estimated cost only -- never prompts or responses).

Gating contract (fail closed, no exceptions into the product path):

- ``is_ai_enabled()`` is False unless a valid, unexpired,
  unclaimed (or claimed-by-this-process) authorization record is
  present at ``TIANJI_AI_AUTHORIZATION_PATH`` for the primary
  vendor and model. The record is placed by the operator AFTER
  the user approves the run in the conversation; this module never
  authors one. Scope is ``"ai product call"``; a dream-eval scope
  record does not enable product calls and vice versa.
- ``complete_text`` returns an ``AiCallResult`` with ``error`` set
  and ``text`` empty on ANY failure -- it never raises into the
  product path and never synthesizes content. A degraded result
  (``degraded=True``) means the call failed or fell back to a
  non-primary vendor.
- Paid vendors are refused at the config level (no paid vendor is
  enabled) and additionally require a valid authorization record;
  free-quota vendors (AMD daily pts, DuanYan monthly mo) still
  require the authorization record: the record is the deliberate-
  action barrier for every real model call.
- The authorization record is claimed atomically (single use) on
  the first real call in a process, after a provider has been
  resolved -- a run refused for lack of a provider never consumes
  the record. A second process seeing the claim file is refused.

Per-call bounds: default timeout 20s per call (matching
``dream_real_eval``), output cap ``max_tokens`` (default 384),
retry budget lives in the controlled client (max 3 attempts,
transient only) and is NOT multiplied by the failover loop: each
vendor is tried once through that client, then the next vendor in
``failover_order`` is tried. Streaming makes a single attempt
(a stream cannot be replayed once chunks have been yielded).
"""
import asyncio
import json
import math
import queue
import re
import threading
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator

import httpx

from .ai_metering import get_meter_store, record_metered_call
from .ai_vendor_config import (
    failover_order,
    get_vendor,
    list_vendors,
    load_vendor_settings,
    primary_vendor_name,
)
from .explanation import ExplanationFailure
from .model_client import sanitize_context

ENV_AUTHORIZATION_PATH = "TIANJI_AI_AUTHORIZATION_PATH"
AUTHORIZATION_SCOPE = "ai product call"
MAX_AUTHORIZATION_BUDGET_PTS = 0.01
MAX_PROMPT_CHARS = 12000
DEFAULT_TIMEOUT_S = 20.0
DEFAULT_MAX_TOKENS = 384
STATUS_TIMEOUT_S = 10.0

_AUTHORIZATION_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$")

# Authorization ids this process has claimed (single-use records).
_CLAIMED_IDS = set()
_CLAIMED_LOCK = threading.Lock()


class AuthorizationError(ValueError):
    """An authorization record failed validation or claiming."""

    def __init__(self, code, message=""):
        self.code = code
        super().__init__(message or code)


@dataclass
class AiCallResult:
    """One unified AI call outcome. ``error`` set means failure."""

    text: str
    model: str
    provider: str
    prompt_tokens: int
    completion_tokens: int
    latency_ms: int
    error: str | None
    degraded: bool


def _failure(error, *, provider="", model="", latency_ms=0):
    return AiCallResult(
        text="",
        model=model,
        provider=provider,
        prompt_tokens=0,
        completion_tokens=0,
        latency_ms=max(0, int(latency_ms)),
        error=error,
        degraded=True,
    )


def _parse_time(value):
    if not isinstance(value, str):
        raise AuthorizationError(
            "invalid_authorization", "authorization time is not a string"
        )
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError as error:
        raise AuthorizationError(
            "invalid_authorization",
            f"authorization time is not ISO 8601: {value}",
        ) from error
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed


def _approver(record):
    """Approver field: ``approver`` (dream_real_eval) or
    ``approved_by`` (connector helpers / on-disk records)."""
    return record.get("approver", record.get("approved_by"))


def validate_authorization_record(record, *, platform, model):
    """Validate a product-call authorization record (no claiming).

    Mirrors ``dream_real_eval.validate_authorization`` with the
    product scope: platform and model must match the vendor being
    called, scope exactly ``"ai product call"``, approver exactly
    ``"user"``, plain id, issue time not in the future, expiry
    within 24h of issue and still in the future, and a budget cap
    (AMD: ``budget_pts`` positive and <= 0.01; DuanYan:
    ``cap_mo_points`` exactly the integer 1). Raises
    :class:`AuthorizationError` on the first failed rule.
    """
    if not isinstance(record, dict):
        raise AuthorizationError(
            "invalid_authorization", "authorization record is not an object"
        )
    if record.get("platform") != platform:
        raise AuthorizationError(
            "invalid_authorization", "authorization platform mismatch"
        )
    if record.get("scope") != AUTHORIZATION_SCOPE:
        raise AuthorizationError(
            "invalid_authorization", "authorization scope mismatch"
        )
    if _approver(record) != "user":
        raise AuthorizationError(
            "invalid_authorization",
            "authorization approver must be exactly 'user'",
        )
    auth_id = record.get("authorization_id")
    if not isinstance(auth_id, str) or not _AUTHORIZATION_ID.fullmatch(auth_id):
        raise AuthorizationError(
            "invalid_authorization", "authorization id has a bad shape"
        )
    if record.get("model") != model:
        raise AuthorizationError(
            "invalid_authorization", "authorization model mismatch"
        )
    issued_at = _parse_time(record.get("issued_at"))
    expires_at = _parse_time(record.get("expires_at"))
    now = datetime.now(timezone.utc)
    if issued_at > now:
        raise AuthorizationError(
            "invalid_authorization", "authorization issued_at is in the future"
        )
    if expires_at <= now:
        raise AuthorizationError(
            "invalid_authorization", "authorization has expired"
        )
    if (expires_at - issued_at).total_seconds() > 24 * 3600:
        raise AuthorizationError(
            "invalid_authorization",
            "authorization expiry exceeds 24 hours after issue",
        )
    if platform == "internai-duanyan":
        cap = record.get("cap_mo_points")
        if type(cap) is not int or cap != 1:
            raise AuthorizationError(
                "invalid_authorization",
                "authorization cap_mo_points must be exactly the integer 1",
            )
    else:
        budget = record.get("budget_pts")
        if (
            not isinstance(budget, (int, float))
            or isinstance(budget, bool)
            or not math.isfinite(budget)
            or budget <= 0
            or budget > MAX_AUTHORIZATION_BUDGET_PTS
        ):
            raise AuthorizationError(
                "invalid_authorization",
                "authorization budget_pts must be a positive number "
                "no larger than 0.01",
            )
    return record


def _effective_model(vendor):
    """The model a vendor would actually be called with."""
    import os

    override = os.environ.get("TIANJI_AI_MODEL", "").strip()
    if override and override in vendor.models:
        return override
    return vendor.pinned_model


def _authorization_state():
    """(record, path, status) for the configured authorization.

    Status is one of ``missing`` (no path configured, unreadable,
    or invalid JSON), ``invalid`` (fails validation),
    ``valid_unclaimed``, ``valid_claimed_by_us`` or
    ``claimed_elsewhere`` (a claim file exists that this process
    did not make). Pure read: never claims, never writes.
    """
    import os

    path = os.environ.get(ENV_AUTHORIZATION_PATH, "").strip()
    if not path:
        return None, None, "missing"
    try:
        record = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None, path, "missing"
    vendor = get_vendor(primary_vendor_name())
    if vendor is None:
        return record, path, "invalid"
    try:
        validate_authorization_record(
            record,
            platform=vendor.platform,
            model=_effective_model(vendor),
        )
    except AuthorizationError:
        return record, path, "invalid"
    auth_id = record.get("authorization_id")
    claim_path = Path(path).parent / "claims" / f"claim-{auth_id}.json"
    with _CLAIMED_LOCK:
        claimed_by_us = auth_id in _CLAIMED_IDS
    if claim_path.exists():
        return record, path, (
            "valid_claimed_by_us" if claimed_by_us else "claimed_elsewhere"
        )
    return record, path, "valid_unclaimed"


def is_ai_enabled() -> bool:
    """True only when a valid authorization record is present.

    The record must name the primary vendor and model, scope
    ``"ai product call"``, approver exactly ``"user"``, and be
    unexpired, within its 24h validity, and either unclaimed or
    claimed by this process. No record (or an invalid, expired, or
    already-claimed-elsewhere record) means AI stays off. This
    function never claims and never makes a network call.
    """
    _, _, status = _authorization_state()
    return status in ("valid_unclaimed", "valid_claimed_by_us")


def _claim_authorization(record, path):
    """Claim the record atomically (single use) for this process.

    Reuses ``dream_real_eval.claim_authorization``: the claim file
    lives in the fixed ``<record-dir>/claims/`` directory and a
    second claim (same record, any process) is refused. The id is
    remembered in-process so later calls in this process do not
    re-claim. Raises :class:`AuthorizationError` when the record
    was already claimed elsewhere.
    """
    auth_id = record.get("authorization_id")
    with _CLAIMED_LOCK:
        if auth_id in _CLAIMED_IDS:
            return
    from .dream_real_eval import RealEvalError, claim_authorization

    try:
        claim_authorization(record, path)
    except RealEvalError as error:
        raise AuthorizationError(error.code, str(error)) from error
    with _CLAIMED_LOCK:
        _CLAIMED_IDS.add(auth_id)


def _build_provider(name, *, timeout_s, max_tokens):
    """(vendor, provider) for one failover vendor, or None.

    None means this vendor cannot be used right now (disabled,
    unconfigured, no key): the caller moves to the next vendor.
    Paid vendors are refused here -- none is enabled.
    """
    from .ai_providers import OpenAICompatibleProvider

    vendor = get_vendor(name)
    if vendor is None or not vendor.enabled:
        return None
    if vendor.quota_kind == "paid":
        return None
    try:
        settings = load_vendor_settings(
            name, timeout_s=timeout_s, max_tokens=max_tokens
        )
    except ExplanationFailure:
        return None
    return vendor, OpenAICompatibleProvider(settings, max_attempts=3)


def _sanitize_prompt(prompt, system, *, api_key):
    """Privacy-bounded prompt via the shared sanitizer.

    Birth instants are redacted and the call fails closed when the
    provider key appears anywhere in the prompt. Returns
    ``(prompt, system)`` from the sanitized copy.
    """
    context = {
        "instructions": system or "",
        "facts": {"prompt": prompt},
    }
    clean = sanitize_context(context, api_key=api_key)
    return clean["facts"]["prompt"], clean.get("instructions") or ""


def _usage_tokens(usage):
    """(prompt_tokens, completion_tokens) from a usage payload."""
    if not isinstance(usage, dict):
        return 0, 0
    prompt = usage.get("prompt_tokens", 0)
    completion = usage.get("completion_tokens", 0)
    if not isinstance(prompt, int) or isinstance(prompt, bool):
        prompt = 0
    if not isinstance(completion, int) or isinstance(completion, bool):
        completion = 0
    return max(0, prompt), max(0, completion)


def _run_sync(coro):
    """Drive one coroutine in a worker thread with a fresh loop.

    Works whether or not the caller already runs an event loop
    (``asyncio.run`` in the calling thread would fail there).
    """
    outcome = {}

    def _target():
        try:
            outcome["value"] = asyncio.run(coro)
        except BaseException as error:  # noqa: BLE001 - re-raised below
            outcome["error"] = error

    worker = threading.Thread(target=_target, daemon=True)
    worker.start()
    worker.join()
    if "error" in outcome:
        raise outcome["error"]
    return outcome["value"]


def _messages(prompt, system):
    messages = []
    if system:
        messages.append({"role": "system", "content": system})
    messages.append({"role": "user", "content": prompt})
    return messages


def complete_text(prompt: str, *, system: str | None = None,
                  max_tokens: int = 384,
                  timeout_s: float = 20.0) -> AiCallResult:
    """One plain text completion through the failover order.

    Never raises into the product path: every failure returns an
    ``AiCallResult`` with ``error`` set and ``text`` empty. The
    authorization record is claimed (single use) only after a
    provider has been resolved, so a refused run never consumes
    it. Each vendor is tried once through the controlled client
    (transient retry inside the client, max 3 attempts); failure
    moves to the next vendor. Every terminal outcome (including
    refusals) is metered once via :func:`record_call`.
    """
    started = time.perf_counter()

    def _finish(result):
        record_call(result)
        return result

    if not isinstance(prompt, str) or not prompt.strip():
        return _finish(_failure("invalid_request"))
    if not isinstance(max_tokens, int) or isinstance(max_tokens, bool) \
            or not 1 <= max_tokens <= 16384:
        return _finish(_failure("invalid_request"))
    try:
        timeout = float(timeout_s)
    except (TypeError, ValueError):
        return _finish(_failure("invalid_request"))
    if not math.isfinite(timeout) or not 0 < timeout <= 120:
        return _finish(_failure("invalid_request"))
    if len(prompt) > MAX_PROMPT_CHARS:
        return _finish(_failure("invalid_request"))
    if not is_ai_enabled():
        return _finish(
            _failure(
                "ai_disabled",
                latency_ms=(time.perf_counter() - started) * 1000,
            )
        )
    providers = []
    for name in failover_order():
        built = _build_provider(name, timeout_s=timeout, max_tokens=max_tokens)
        if built is not None:
            providers.append(built)
    if not providers:
        return _finish(
            _failure(
                "not_configured",
                latency_ms=(time.perf_counter() - started) * 1000,
            )
        )
    record, auth_path, _ = _authorization_state()
    try:
        _claim_authorization(record, auth_path)
    except AuthorizationError as error:
        return _finish(
            _failure(
                error.code,
                latency_ms=(time.perf_counter() - started) * 1000,
            )
        )
    primary_name = providers[0][0].name
    primary_key = providers[0][1].settings.get("key")
    try:
        safe_prompt, safe_system = _sanitize_prompt(
            prompt, system, api_key=primary_key
        )
    except Exception:  # noqa: BLE001 - sanitizer failure is fail-closed
        return _finish(
            _failure(
                "context_rejected",
                latency_ms=(time.perf_counter() - started) * 1000,
            )
        )
    messages = _messages(safe_prompt, safe_system)
    last_error = "provider_failed"
    for vendor, provider in providers:
        attempt_started = time.perf_counter()
        try:
            reply = _run_sync(
                provider.chat(messages, max_tokens=max_tokens, temperature=0)
            )
        except Exception as error:  # noqa: BLE001 - per-vendor failure
            code = getattr(error, "code", None)
            last_error = code if isinstance(code, str) else "provider_failed"
            continue
        prompt_tokens, completion_tokens = _usage_tokens(reply.get("usage"))
        result = AiCallResult(
            text=reply.get("text") or "",
            model=reply.get("model") or provider.settings.get("model") or "",
            provider=vendor.name,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            latency_ms=int((time.perf_counter() - attempt_started) * 1000),
            error=None,
            degraded=vendor.name != primary_name,
        )
        record_call(result)
        return result
    return _finish(
        _failure(
            last_error,
            latency_ms=(time.perf_counter() - started) * 1000,
        )
    )


def complete_text_stream(prompt: str, *, system: str | None = None,
                         max_tokens: int = 384,
                         timeout_s: float = 20.0) -> Iterator[str]:
    """Stream a text completion as chunks through the failover order.

    A sync generator: yields text chunks, then stops. On ANY
    failure (AI disabled, no provider, authorization, transport,
    mid-stream error) it yields nothing further and records the
    failure in metering -- the caller sees an empty stream, never
    an exception and never synthesized text. Only the primary
    vendor is streamed (a mid-stream failure cannot be replayed
    onto a fallback vendor without duplicating output); the
    non-streaming ``complete_text`` is the failover path. The call
    is metered once, when the stream ends, with the token usage
    the gateway reported if any.
    """
    started = time.perf_counter()
    if not isinstance(prompt, str) or not prompt.strip():
        record_call(_failure("invalid_request"))
        return
    if not isinstance(max_tokens, int) or isinstance(max_tokens, bool) \
            or not 1 <= max_tokens <= 16384:
        record_call(_failure("invalid_request"))
        return
    try:
        timeout = float(timeout_s)
    except (TypeError, ValueError):
        record_call(_failure("invalid_request"))
        return
    if not math.isfinite(timeout) or not 0 < timeout <= 120 \
            or len(prompt) > MAX_PROMPT_CHARS:
        record_call(_failure("invalid_request"))
        return
    if not is_ai_enabled():
        record_call(
            _failure(
                "ai_disabled",
                latency_ms=(time.perf_counter() - started) * 1000,
            )
        )
        return
    built = None
    for name in failover_order():
        built = _build_provider(
            name, timeout_s=timeout, max_tokens=max_tokens
        )
        if built is not None:
            break
    if built is None:
        record_call(
            _failure(
                "not_configured",
                latency_ms=(time.perf_counter() - started) * 1000,
            )
        )
        return
    vendor, provider = built
    record, auth_path, _ = _authorization_state()
    try:
        _claim_authorization(record, auth_path)
    except AuthorizationError as error:
        record_call(
            _failure(
                error.code,
                latency_ms=(time.perf_counter() - started) * 1000,
            )
        )
        return
    try:
        safe_prompt, safe_system = _sanitize_prompt(
            prompt, system, api_key=provider.settings.get("key")
        )
    except Exception:  # noqa: BLE001 - sanitizer failure is fail-closed
        record_call(
            _failure(
                "context_rejected",
                latency_ms=(time.perf_counter() - started) * 1000,
            )
        )
        return
    messages = _messages(safe_prompt, safe_system)
    stream_started = time.perf_counter()
    chunks = queue.Queue()
    usage = {}

    async def _pump():
        try:
            async for chunk in provider.chat_stream(
                messages, max_tokens=max_tokens, temperature=0, usage=usage
            ):
                chunks.put(("chunk", chunk))
            chunks.put(("end", None))
        except BaseException as error:  # noqa: BLE001 - forwarded below
            chunks.put(("error", error))

    def _pump_sync():
        try:
            asyncio.run(_pump())
        except BaseException as error:  # noqa: BLE001 - forwarded below
            chunks.put(("error", error))

    worker = threading.Thread(target=_pump_sync, daemon=True)
    worker.start()
    error = None
    while True:
        try:
            kind, value = chunks.get(timeout=timeout + 10)
        except queue.Empty:
            error = "timeout"
            break
        if kind == "chunk":
            yield value
        elif kind == "end":
            break
        else:
            code = getattr(value, "code", None)
            error = code if isinstance(code, str) else "provider_failed"
            break
    worker.join(timeout=1)
    prompt_tokens, completion_tokens = _usage_tokens(usage)
    latency_ms = int((time.perf_counter() - stream_started) * 1000)
    result = AiCallResult(
        text="",
        model=provider.settings.get("model") or "",
        provider=vendor.name,
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        latency_ms=latency_ms,
        error=error,
        degraded=error is not None,
    )
    record_call(result)


def _probe_vendor(vendor, key):
    """One live status probe of a vendor (sync, non-generative).

    GETs ``/models`` (and ``/usage`` where the vendor has one) with
    a 10s timeout, no redirects. Returns ``(access_ok, models,
    quota)``; never raises -- transport failures report
    ``access_ok=False`` with empty models and unknown quota.
    """
    base = (vendor.base_url or "").rstrip("/")
    if not base or not key:
        return False, [], "unknown"
    headers = {"Authorization": "Bearer " + key, "Accept": "application/json"}
    try:
        with httpx.Client(
            timeout=STATUS_TIMEOUT_S, trust_env=True, follow_redirects=False
        ) as client:
            response = client.get(base + "/models", headers=headers)
            if response.status_code != 200:
                return False, [], "unknown"
            payload = response.json()
    except (httpx.HTTPError, ValueError):
        return False, [], "unknown"
    models = []
    if isinstance(payload, dict) and isinstance(payload.get("data"), list):
        for row in payload["data"]:
            if isinstance(row, dict) and isinstance(row.get("id"), str):
                models.append(row["id"])
    quota = "unknown"
    if vendor.usage_path:
        try:
            with httpx.Client(
                timeout=STATUS_TIMEOUT_S, trust_env=True,
                follow_redirects=False,
            ) as client:
                usage_response = client.get(
                    base + vendor.usage_path, headers=headers
                )
                if usage_response.status_code == 200:
                    from .dream_real_eval import extract_remaining_pts

                    remaining = extract_remaining_pts(
                        usage_response.json()
                    )
                    if remaining is not None:
                        quota = f"{remaining} pts remaining"
        except (httpx.HTTPError, ValueError):
            quota = "unknown"
    return True, models, quota


def get_vendor_status() -> list[dict]:
    """Per-vendor live status (non-generative reads only).

    Each entry: ``name``, ``access_ok``, ``models`` (live ``/models``
    ids, empty when the probe failed), ``quota`` and ``balance``
    (same value: remaining quota, or ``"unknown"``), ``expiry``
    (``"unknown"`` -- no vendor endpoint returns one), ``notes``.
    Vendors without a key are reported without any network call.
    Never raises: a probe failure is an ``access_ok=False`` entry.
    """
    import os

    status = []
    for vendor in list_vendors():
        key = os.environ.get(vendor.key_env, "") or os.environ.get(
            "TIANJI_AI_API_KEY", ""
        )
        if not vendor.enabled:
            status.append(
                {
                    "name": vendor.name,
                    "access_ok": False,
                    "models": [],
                    "quota": "unknown",
                    "balance": "unknown",
                    "expiry": "unknown",
                    "notes": vendor.notes,
                }
            )
            continue
        if not key:
            status.append(
                {
                    "name": vendor.name,
                    "access_ok": False,
                    "models": [],
                    "quota": "unknown",
                    "balance": "unknown",
                    "expiry": "unknown",
                    "notes": "no key configured: " + vendor.notes,
                }
            )
            continue
        try:
            access_ok, models, quota = _probe_vendor(vendor, key)
        except Exception:  # noqa: BLE001 - status never raises
            access_ok, models, quota = False, [], "unknown"
        status.append(
            {
                "name": vendor.name,
                "access_ok": access_ok,
                "models": models,
                "quota": quota,
                "balance": quota,
                "expiry": "unknown",
                "notes": vendor.notes,
            }
        )
    return status


def record_call(result: AiCallResult) -> None:
    """Meter one call outcome (counts / tokens / latency / error).

    Never stores prompts or responses. Unknown provider/model
    degrades to ``"unknown"``; the quota kind comes from the
    vendor registry when the provider is known.
    """
    vendor = get_vendor(result.provider) if result.provider else None
    record_metered_call(
        provider=result.provider or "unknown",
        model=result.model or "unknown",
        prompt_tokens=result.prompt_tokens,
        completion_tokens=result.completion_tokens,
        latency_ms=result.latency_ms,
        error=result.error,
        quota_kind=vendor.quota_kind if vendor else "unknown",
        store=get_meter_store(),
    )


# Re-exported for tests and Lane B introspection.
__all__ = [
    "AiCallResult",
    "AuthorizationError",
    "AUTHORIZATION_SCOPE",
    "MAX_AUTHORIZATION_BUDGET_PTS",
    "complete_text",
    "complete_text_stream",
    "get_vendor_status",
    "is_ai_enabled",
    "record_call",
    "validate_authorization_record",
]
