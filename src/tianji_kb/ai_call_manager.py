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
  the fixed ``<record-dir>/claims/`` directory), plus the hard
  constraints added in the ChatGPT final-review fix round: an
  attempt cap (``max_attempts``, required) and a concurrency cap
  (``max_concurrent``, default 1). One difference is
  documented, not hidden: the connector helpers and the on-disk
  records use the field ``approved_by``, while ``dream_real_eval``
  checks ``approver``. This manager accepts either field (value
  must still be exactly ``"user"``); the dream-eval scope keeps
  its stricter ``approver``-only rule.
- Metering: ``ai_metering`` (counts / tokens / latency / error /
  estimated cost only -- never prompts or responses).
- Simular (TJ-031.38): ``ai_simular.SimularProvider`` over the
  process-wide credential pool (``ai_key_pool``). The Simular
  authorization budget is in USD (``budget_usd`` <= 0.50) and the
  per-try reserve uses a provisional rate (see
  ``SIMULAR_USD_PER_1K_TOKENS``). Simular turns are never
  retried at this level -- POST /message is not idempotent, so a
  retry would submit a duplicate task; the provider's poll loop
  retries transient poll failures internally instead.
  Multi-turn calls go through ``complete_text_session`` (one
  attempt, bound session + credential slot). Simular is never
  in the default failover order; it runs only when explicitly
  selected. Terms of use are NOT verified for customer-facing
  use, so the multi-key pool gates extra slots behind
  ``TIANJI_AI_MULTIKEY_TOS_VERIFIED=1``.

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
``dream_real_eval``), output cap ``max_tokens`` (default 384).
Every provider try -- including retries -- is pre-checked and
charged against the authorization record before any request is
issued (attempt budget, cumulative budget with a worst-case
reserve, concurrency cap; see ``_acquire_attempt``). Retries are
owned by this manager (at most 3 attempts per vendor, transient
failures only); the controlled client is built with
``max_attempts=1`` so no attempt is invisible to the ledger. A
vendor the record does not authorize is never called, and a
vendor without a published rate cannot pass the budget check, so
its calls are blocked. Streaming makes a single attempt
(a stream cannot be replayed once chunks have been yielded).
"""
import asyncio
import json
import math
import queue
import re
import threading
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator

import httpx

from .ai_metering import estimate_cost, get_meter_store, record_metered_call
from .ai_vendor_config import (
    failover_order,
    get_vendor,
    list_vendors,
    load_vendor_settings,
    primary_vendor_name,
    simular_enterprise_verified,
)
from .explanation import ExplanationFailure
from .model_client import MAX_RESPONSE_BYTES, is_retryable, sanitize_context

ENV_AUTHORIZATION_PATH = "TIANJI_AI_AUTHORIZATION_PATH"
AUTHORIZATION_SCOPE = "ai product call"
MAX_AUTHORIZATION_BUDGET_PTS = 0.01
# Simular (TJ-031.38): the authorization budget for a Simular run
# is in USD, capped at $0.50 per record (half of one free daily
# grant, about $1.00). The per-try reserve uses a provisional rate
# derived from the nine observed real API tests (worst observed
# unit cost about $0.0013 per 1k tokens; the reserve rate is about
# 7.6x that). The residual gap is the vendor's cent rounding of
# costUsd (a rounded-zero call can hide up to half a cent), at
# most $0.025 per record at the 5-attempt cap. PROVISIONAL:
# Simular publishes no per-token rate, so the rate must be
# re-verified against official pricing before any production use;
# the reserve test pins it to the observed costs so a silent
# under-reserve is caught.
MAX_AUTHORIZATION_BUDGET_USD = 0.50
SIMULAR_USD_PER_1K_TOKENS = 0.01
MAX_PROMPT_CHARS = 12000
DEFAULT_TIMEOUT_S = 20.0
DEFAULT_MAX_TOKENS = 384
STATUS_TIMEOUT_S = 10.0
# TJ-031.49 stream-timeout alignment: a Simular turn is polled
# for up to ai_simular.DEFAULT_MAX_POLLING_DURATION_S (300s) and
# its stream yields only after the turn completes, so the
# manager's per-chunk queue wait must cover that whole budget
# plus the single-request timeout -- the old timeout+10 (30s at
# the default) abandoned legitimate Simular turns mid-flight.
# OpenAI-compatible streams keep timeout+10. submit_unknown
# turns are still never resubmitted.
SIMULAR_STREAM_QUEUE_TIMEOUT_S = 330.0
# Multi-turn session keys (complete_text_session): opaque caller
# keys, plain ASCII, at most 128 chars. They are never logged.
_SESSION_KEY_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,127}")

_AUTHORIZATION_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$")

# Authorization ids this process has claimed (single-use records).
_CLAIMED_IDS = set()
_CLAIMED_LOCK = threading.Lock()

# Hard authorization enforcement (ChatGPT final review, PR #600):
# every provider try is pre-checked atomically against the record
# before any request is issued (see _acquire_attempt). One try is
# one attempt: the controlled client's internal retry is disabled
# here (max_attempts=1) and the manager retries transient failures
# itself, so every retry is counted. Retries per vendor are bounded
# by MAX_TRIES_PER_VENDOR, matching the old 3-attempt client bound.
MAX_TRIES_PER_VENDOR = 3
# Concurrency cap when the record omits max_concurrent: serial.
DEFAULT_MAX_CONCURRENT = 1

# Per-record hard-constraint ledger, keyed by authorization_id.
# The claim file serializes processes (a second process with the
# same record is refused before any call), so this ledger only
# needs to serialize threads inside this process.
_AUTH_LEDGER = {}
_AUTH_LEDGER_LOCK = threading.Lock()


class AuthorizationError(ValueError):
    """An authorization record failed validation or claiming."""

    def __init__(self, code, message=""):
        self.code = code
        super().__init__(message or code)


@dataclass
class AiCallResult:
    """One unified AI call outcome. ``error`` set means failure.

    ``extra`` carries vendor-reported accounting for metering
    only (Simular: actual model, cache tokens, vendor costUsd,
    credential fingerprint, vendor session id, model calls).
    It never holds prompt or response text.
    """

    text: str
    model: str
    provider: str
    prompt_tokens: int
    completion_tokens: int
    latency_ms: int
    error: str | None
    degraded: bool
    extra: dict = field(default_factory=dict)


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
        # A time without an offset must never be silently read as
        # UTC: an operator writing local wall time (for example
        # 10:00 CST with no offset) would otherwise gain the whole
        # local offset -- 8 hours for CST -- of extra validity.
        # Refuse it loudly so the record is fixed instead.
        raise AuthorizationError(
            "invalid_authorization",
            "authorization time must carry an explicit timezone "
            "offset (for example 'Z' or '+08:00'); a time without "
            f"an offset is refused: {value}",
        )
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
    ``cap_mo_points`` exactly the integer 1; Simular:
    ``budget_usd`` positive and <= 0.50). Raises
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
    elif platform == "simular":
        # Simular budgets are in USD (the vendor reports costUsd
        # per task; there is no pts rate). The cap is per record
        # (24h validity, single use): $0.50, half of one free
        # daily grant. A record carrying budget_pts instead of
        # budget_usd is invalid for this platform.
        budget = record.get("budget_usd")
        if (
            not isinstance(budget, (int, float))
            or isinstance(budget, bool)
            or not math.isfinite(budget)
            or budget <= 0
            or budget > MAX_AUTHORIZATION_BUDGET_USD
        ):
            raise AuthorizationError(
                "invalid_authorization",
                "authorization budget_usd must be a positive number "
                "no larger than 0.50",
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
    # Hard constraints (ChatGPT final review, PR #600): the record
    # must carry an attempt cap, and an optional concurrency cap.
    # A record without an attempt cap cannot be enforced, so it is
    # invalid -- the check fails closed rather than defaulting to
    # unlimited. max_concurrent defaults to 1 (serial) when absent.
    attempts = record.get("max_attempts")
    if type(attempts) is not int or attempts < 1:
        raise AuthorizationError(
            "invalid_authorization",
            "authorization max_attempts must be a positive integer",
        )
    concurrent = record.get("max_concurrent", DEFAULT_MAX_CONCURRENT)
    if type(concurrent) is not int or concurrent < 1:
        raise AuthorizationError(
            "invalid_authorization",
            "authorization max_concurrent must be a positive integer",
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


@dataclass
class _AuthorizationUsage:
    """Per-record hard-constraint ledger entry (in-process only).

    ``attempts_used`` counts every provider try including retries.
    ``pts_spent`` / ``pts_reserved`` hold the spent / reserved
    amounts in the record's budget unit (``unit``: ``"pts"`` for
    AMD, ``"usd"`` for Simular; the field names stay ``pts_*``
    because existing tests read them). The amounts are the
    estimated cost of completed tries (actual cost on success
    with complete valid vendor usage, worst-case reserve
    otherwise -- failure, or unreported/invalid usage -- when
    the cost is unknowable, never zero). ``pts_reserved`` is
    the worst-case cost of tries currently in flight. The
    semaphore holds ``max_concurrent`` permits: one permit per
    in-flight try.
    """

    max_attempts: int
    max_concurrent: int
    budget_units: float | None
    unit: str = "pts"
    attempts_used: int = 0
    pts_spent: float = 0.0
    pts_reserved: float = 0.0
    semaphore: threading.Semaphore = None  # type: ignore[assignment]


@dataclass
class _AttemptGuard:
    """One charged provider try: released exactly once by settle().

    The guard is created by :func:`_acquire_attempt` only after
    every hard check passed. ``settle`` must be called exactly
    once (the manager does this in a ``finally``, or -- for a
    stream whose worker is still running when the consumer closes
    early -- hands it to a background settler thread that joins
    the worker to completion first): it removes the worst-case
    reserve, books the actual cost on success with complete valid
    usage (or the reserve itself on failure, on unreported or
    invalid usage, or on a zero actual -- when the cost is
    unknowable, never zero), and frees the concurrency permit.
    """

    entry: _AuthorizationUsage
    reserve_pts: float
    settled: bool = False

    def settle(self, *, success, actual_pts=None):
        with _AUTH_LEDGER_LOCK:
            if self.settled:
                return
            self.settled = True
            self.entry.pts_reserved -= self.reserve_pts
            if success and actual_pts is not None and actual_pts > 0:
                self.entry.pts_spent += actual_pts
            else:
                # Failure, unreported/incomplete usage, or a zero
                # actual: the provider may have consumed the input
                # already, so the worst case is booked rather than
                # zero. A successful call whose vendor reported no
                # usable usage is settled at the reserve, never at
                # zero (ChatGPT review round 2, PR #600).
                self.entry.pts_spent += self.reserve_pts
        self.entry.semaphore.release()


# Conservative prompt-token upper bound (ChatGPT review round 2,
# PR #600). A BPE token is at least one byte long: in byte-level
# BPE every token decodes to a byte sequence of length >= 1, so
# the number of tokens in a text can never exceed its UTF-8 byte
# length. That makes the byte length a sound upper bound -- unlike
# the old one-token-per-character bound, which under-reserves
# multibyte/CJK text (one CJK character is three UTF-8 bytes and
# can tokenize to more than one token: up to one token per byte).
# Each chat message additionally carries framing tokens (role
# marker, delimiters, reply priming); _MESSAGE_FRAMING_TOKENS per
# message is a conservative allowance for that framing.
_MESSAGE_FRAMING_TOKENS = 8


def _prompt_token_upper_bound(prompt_text, system_text):
    """Conservative upper bound on prompt tokens for one request.

    Sum over the messages actually sent (system first when
    present, then user): UTF-8 byte length plus framing overhead
    per message. Never below the real prompt-token count for a
    byte-level-BPE vendor, by the argument above.
    """
    total = 0
    messages = []
    if system_text:
        messages.append(system_text)
    messages.append(prompt_text)
    for text in messages:
        total += len(text.encode("utf-8")) + _MESSAGE_FRAMING_TOKENS
    return total


def _worst_case_cost_pts(vendor, *, prompt_text, system_text,
                         max_tokens):
    """Worst-case pts for one try, or None when unverifiable.

    Prompt tokens are bounded by
    :func:`_prompt_token_upper_bound` (UTF-8 byte length plus
    per-message framing) plus the full output cap. A vendor
    without published rates (DuanYan: unpriced, no usage API)
    returns None: its cost cannot be bounded, so no call to it
    can pass the pre-request budget check. Simular also returns
    None here: its budget is in USD, not pts -- see
    :func:`_worst_case_cost_units` for the per-vendor dispatch.
    """
    if vendor.name == "simular":
        return None
    in_rate = vendor.input_pts_per_million
    out_rate = vendor.output_pts_per_million
    if in_rate is None or out_rate is None:
        return None
    prompt_tokens = _prompt_token_upper_bound(prompt_text, system_text)
    return (
        prompt_tokens * in_rate / 1_000_000
        + max_tokens * out_rate / 1_000_000
    )


def _worst_case_cost_units(vendor, *, prompt_text, system_text,
                           max_tokens):
    """(worst-case cost, unit) for one try, or (None, unit).

    AMD: pts from the published rates (None when the vendor has
    no rates -- DuanYan -- so its calls stay blocked). Simular:
    USD at the provisional rate (``SIMULAR_USD_PER_1K_TOKENS``,
    about 7.6x the worst unit cost observed across the nine real
    API tests; flagged provisional pending official pricing). The
    prompt-token bound is the same conservative UTF-8 byte-length
    bound used for every vendor.
    """
    prompt_tokens = _prompt_token_upper_bound(prompt_text, system_text)
    total_tokens = prompt_tokens + max_tokens
    if vendor.name == "simular":
        return (
            total_tokens * SIMULAR_USD_PER_1K_TOKENS / 1000,
            "usd",
        )
    return (
        _worst_case_cost_pts(
            vendor, prompt_text=prompt_text, system_text=system_text,
            max_tokens=max_tokens,
        ),
        "pts",
    )


def _acquire_attempt(record, vendor, *, prompt_text, system_text,
                     max_tokens):
    """Atomically enforce the hard constraints for ONE provider try.

    Re-validates the record for this vendor (platform, model,
    scope, approver, expiry, budget cap) and then, under one lock,
    checks the attempt budget, the cumulative budget (spent +
    reserved + worst-case reserve for this try) and the concurrency
    cap, and charges all three. Returns an :class:`_AttemptGuard`
    the caller must settle exactly once. Raises
    :class:`AuthorizationError` with a specific code when any check
    fails; nothing is charged then, and no provider request has
    been made.
    """
    validate_authorization_record(
        record, platform=vendor.platform, model=_effective_model(vendor)
    )
    auth_id = record["authorization_id"]
    reserve, unit = _worst_case_cost_units(
        vendor, prompt_text=prompt_text, system_text=system_text,
        max_tokens=max_tokens,
    )
    if reserve is None:
        raise AuthorizationError(
            "authorization_budget_unverifiable",
            "authorization budget cannot be verified for this vendor: "
            "no published rate",
        )
    budget = (
        record.get("budget_usd")
        if vendor.name == "simular"
        else record.get("budget_pts")
    )
    with _AUTH_LEDGER_LOCK:
        entry = _AUTH_LEDGER.get(auth_id)
        if entry is None:
            entry = _AuthorizationUsage(
                max_attempts=record["max_attempts"],
                max_concurrent=record.get(
                    "max_concurrent", DEFAULT_MAX_CONCURRENT
                ),
                budget_units=budget,
                unit=unit,
                semaphore=threading.Semaphore(
                    record.get("max_concurrent", DEFAULT_MAX_CONCURRENT)
                ),
            )
            _AUTH_LEDGER[auth_id] = entry
        if entry.attempts_used >= entry.max_attempts:
            raise AuthorizationError(
                "authorization_attempts_exhausted",
                "authorization attempt budget is exhausted",
            )
        if (
            entry.budget_units is None
            or entry.pts_spent + entry.pts_reserved + reserve
            > entry.budget_units
        ):
            raise AuthorizationError(
                "authorization_budget_exhausted",
                "authorization budget would be exceeded by this try",
            )
        if not entry.semaphore.acquire(blocking=False):
            raise AuthorizationError(
                "authorization_concurrency_exceeded",
                "authorization concurrency cap is reached",
            )
        entry.attempts_used += 1
        entry.pts_reserved += reserve
    return _AttemptGuard(entry, reserve)


def _build_provider(name, *, timeout_s, max_tokens):
    """(vendor, provider) for one failover vendor, or None.

    None means this vendor cannot be used right now (disabled,
    unconfigured, no key): the caller moves to the next vendor.
    Paid vendors are refused here -- none is enabled. Simular
    builds the async-agent provider over the process-wide key
    pool (single-key mode when the pool is empty).
    TJ-031.49: Simular is refused here unless the enterprise
    agreement gate is explicitly verified -- customer-facing
    use without one breaches the vendor terms, so no customer
    path (complete/stream/session) can build it by default.
    """
    from .ai_providers import OpenAICompatibleProvider

    vendor = get_vendor(name)
    if vendor is None or not vendor.enabled:
        return None
    if vendor.quota_kind == "paid":
        return None
    if vendor.driver == "simular" and not simular_enterprise_verified():
        return None
    try:
        settings = load_vendor_settings(
            name, timeout_s=timeout_s, max_tokens=max_tokens
        )
    except ExplanationFailure:
        return None
    if vendor.driver == "simular":
        from .ai_key_pool import get_pool
        from .ai_simular import SimularProvider

        pool = get_pool("simular")
        if not pool.slots:
            pool = None
        return vendor, SimularProvider(settings, pool=pool)
    return vendor, OpenAICompatibleProvider(settings, max_attempts=1)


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


def _valid_usage_tokens(usage):
    """(prompt, completion) when the vendor reported complete valid
    usage, else None.

    Complete means both counts are present as plain ints:
    prompt_tokens >= 1 (every real call sends a non-empty prompt,
    so a reported 0 -- or a missing/non-int/negative count -- is
    not usable usage) and completion_tokens >= 0 (an empty
    completion is possible). Anything else is unknown usage, and
    the caller must settle at the reserve, never at zero (ChatGPT
    review round 2, PR #600).
    """
    if not isinstance(usage, dict):
        return None
    prompt = usage.get("prompt_tokens")
    completion = usage.get("completion_tokens")
    if type(prompt) is not int or prompt < 1:
        return None
    if type(completion) is not int or completion < 0:
        return None
    return prompt, completion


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
    it. Each vendor is tried with at most ``MAX_TRIES_PER_VENDOR``
    attempts (transient failures only, same bound the controlled
    client used to enforce internally); every attempt -- including
    retries -- is pre-checked and charged against the record
    (attempt budget, cumulative budget with a worst-case reserve,
    concurrency cap) before any request is issued, and a vendor
    the record does not authorize is never called. Every terminal
    outcome (including refusals) is metered once via
    :func:`record_call`.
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
    last_vendor = None
    for vendor, provider in providers:
        # Hard authorization gate for THIS vendor (failover guard):
        # the record authorizes exactly one platform+model, so a
        # fallback vendor it does not name is never called -- the
        # block comes from this check, not from a missing key.
        try:
            validate_authorization_record(
                record, platform=vendor.platform,
                model=_effective_model(vendor),
            )
        except AuthorizationError:
            continue
        last_vendor = vendor
        tries = 0
        while tries < MAX_TRIES_PER_VENDOR:
            tries += 1
            try:
                guard = _acquire_attempt(
                    record, vendor,
                    prompt_text=safe_prompt,
                    system_text=safe_system,
                    max_tokens=max_tokens,
                )
            except AuthorizationError as error:
                # A hard limit is exhausted: no vendor can proceed
                # under this record, so stop instead of failing over.
                return _finish(
                    _failure(
                        error.code,
                        latency_ms=(time.perf_counter() - started) * 1000,
                    )
                )
            attempt_started = time.perf_counter()
            try:
                reply = _run_sync(
                    provider.chat(messages, max_tokens=max_tokens,
                                  temperature=0)
                )
            except Exception as error:  # noqa: BLE001 - per-try failure
                code = getattr(error, "code", None)
                last_error = (
                    code if isinstance(code, str) else "provider_failed"
                )
                guard.settle(success=False)
                # Simular turns are never retried at this level: a
                # retry would submit a duplicate task (and
                # double-charge it) because POST /message is not
                # idempotent. The provider's poll loop already
                # retries transient poll failures internally, inside
                # the polling budget, keeping the cursor.
                if (
                    is_retryable(last_error)
                    and tries < MAX_TRIES_PER_VENDOR
                    and vendor.name != "simular"
                ):
                    time.sleep(0.1 * (2 ** (tries - 1)))
                    continue
                break
            prompt_tokens, completion_tokens = _usage_tokens(
                reply.get("usage")
            )
            # Settle at the actual cost only on complete valid
            # usage; missing/incomplete/invalid usage settles at
            # the reserve, never at zero (see _valid_usage_tokens
            # and _AttemptGuard.settle). For Simular the actual
            # cost is the vendor-reported per-task costUsd when
            # present and positive; a reported 0 (display rounding)
            # settles at the reserve, never at zero.
            valid_usage = _valid_usage_tokens(reply.get("usage"))
            detail = getattr(provider, "last_detail", None)
            if not isinstance(detail, dict):
                detail = {}
            actual_pts = None
            if valid_usage is not None:
                if vendor.name == "simular":
                    reported = detail.get("cost_usd")
                    if isinstance(reported, (int, float)) \
                            and not isinstance(reported, bool) \
                            and reported > 0:
                        actual_pts = float(reported)
                else:
                    actual_pts = estimate_cost(
                        vendor.name, valid_usage[0], valid_usage[1]
                    )
            guard.settle(success=True, actual_pts=actual_pts)
            result = AiCallResult(
                text=reply.get("text") or "",
                model=reply.get("model")
                or provider.settings.get("model") or "",
                provider=vendor.name,
                prompt_tokens=prompt_tokens,
                completion_tokens=completion_tokens,
                latency_ms=int(
                    (time.perf_counter() - attempt_started) * 1000
                ),
                error=None,
                degraded=vendor.name != primary_name,
                extra=detail,
            )
            record_call(result)
            return result
    return _finish(
        _failure(
            last_error,
            # TJ-031.53: a terminal failure row must name the last
            # vendor/model actually attempted, never "unknown".
            provider=last_vendor.name if last_vendor else "",
            model=(
                _effective_model(last_vendor) if last_vendor else ""
            ),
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
    # Hard authorization gate for the streamed vendor (primary
    # only -- the stream never fails over) and one charged attempt
    # held for the whole stream.
    try:
        validate_authorization_record(
            record, platform=vendor.platform,
            model=_effective_model(vendor),
        )
    except AuthorizationError:
        record_call(
            _failure(
                "invalid_authorization",
                latency_ms=(time.perf_counter() - started) * 1000,
            )
        )
        return
    try:
        guard = _acquire_attempt(
            record, vendor,
            prompt_text=safe_prompt,
            system_text=safe_system,
            max_tokens=max_tokens,
        )
    except AuthorizationError as error:
        record_call(
            _failure(
                error.code,
                latency_ms=(time.perf_counter() - started) * 1000,
            )
        )
        return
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

    def _settle_and_record():
        """Settle the attempt guard and meter the call, once.

        Books the actual cost only on complete valid vendor usage;
        missing/incomplete/invalid usage settles at the reserve,
        never at zero (see _valid_usage_tokens). Runs inline when
        the worker has ended, or from the settler thread after the
        worker ends; _AttemptGuard.settle is idempotent, so it can
        never double-book. For Simular the actual cost is the
        vendor-reported per-task costUsd when present and positive
        (a reported 0 settles at the reserve, never at zero).
        """
        prompt_tokens, completion_tokens = _usage_tokens(usage)
        valid_usage = _valid_usage_tokens(usage)
        detail = getattr(provider, "last_detail", None)
        if not isinstance(detail, dict):
            detail = {}
        actual_pts = None
        if valid_usage is not None:
            if vendor.name == "simular":
                reported = detail.get("cost_usd")
                if isinstance(reported, (int, float)) \
                        and not isinstance(reported, bool) \
                        and reported > 0:
                    actual_pts = float(reported)
            else:
                actual_pts = estimate_cost(
                    vendor.name, valid_usage[0], valid_usage[1]
                )
        guard.settle(
            success=(error is None),
            actual_pts=actual_pts,
        )
        result = AiCallResult(
            text="",
            model=provider.settings.get("model") or "",
            provider=vendor.name,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            latency_ms=int(
                (time.perf_counter() - stream_started) * 1000
            ),
            error=error,
            degraded=error is not None,
            extra=detail,
        )
        record_call(result)

    def _settle_after_worker():
        """Background owner of final settlement (design choice for
        the round-2 streaming fix, PR #600).

        The provider's ``chat_stream`` exposes no cancellation
        handle, so cancelling the in-flight request would need a
        new provider contract; instead, when the consumer closes
        the generator early (or the queue times out) while the
        worker is still running, settlement is handed to this
        daemon thread, which joins the worker to completion and
        then settles exactly once. The permit and the reservation
        are therefore NEVER released while the background vendor
        request may still be running -- the old code settled
        unconditionally after a 1s join, which released the permit
        (and could book zero) while the request was still in
        flight. A hung vendor stream holds one permit until it
        ends; that is fail-closed, bounded by max_concurrent.
        """
        worker.join()
        _settle_and_record()

    try:
        while True:
            try:
                kind, value = chunks.get(
                    timeout=(
                        SIMULAR_STREAM_QUEUE_TIMEOUT_S
                        if vendor.driver == "simular"
                        else timeout + 10
                    )
                )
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
    finally:
        # Settle inline only once the worker has actually ended.
        # If it is still alive, hand settlement to the background
        # settler thread -- never settle (and never release the
        # permit) while the vendor request may still be running.
        if worker.is_alive():
            threading.Thread(
                target=_settle_after_worker, daemon=True
            ).start()
        else:
            _settle_and_record()


def complete_text_session(session_key: str, prompt: str, *,
                          system: str | None = None,
                          max_tokens: int = 384,
                          timeout_s: float = 20.0) -> AiCallResult:
    """One multi-turn completion inside a bound Simular session.

    ``session_key`` is the caller's opaque conversation key (the
    API layer derives it from the caller's anonymous id + scene;
    it is never logged in full). The first call for a key rotates
    a fresh vendor session and binds the key to it (and to one
    credential slot); follow-ups reuse that binding, so context
    stays in one conversation and never migrates across slots or
    users. A session accepts one in-flight turn at a time: a
    second turn on a busy session fails with ``session_busy``.

    Gates are the same as :func:`complete_text` (authorization
    record, attempt / cumulative USD budget with a worst-case
    reserve, concurrency cap, prompt sanitisation), and the call
    is metered once. Differences, all deliberate: only Simular
    supports sessions (any other primary vendor returns
    ``sessions_unsupported`` with no call made), and a session
    turn is attempted exactly once -- a retry would submit a
    duplicate task on the same session, so transient failures
    end the turn instead of retrying it. Never raises into the
    product path: every failure returns an ``AiCallResult`` with
    ``error`` set and empty text.
    """
    started = time.perf_counter()

    def _finish(result):
        record_call(result)
        return result

    if not isinstance(session_key, str) or not session_key.strip() \
            or len(session_key) > 128 \
            or not _SESSION_KEY_RE.fullmatch(session_key):
        return _finish(_failure("invalid_request"))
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
    vendor = get_vendor(primary_vendor_name())
    if vendor is None or vendor.name != "simular":
        return _finish(
            _failure(
                "sessions_unsupported",
                latency_ms=(time.perf_counter() - started) * 1000,
            )
        )
    built = _build_provider(
        "simular", timeout_s=timeout, max_tokens=max_tokens
    )
    if built is None:
        return _finish(
            _failure(
                "not_configured",
                latency_ms=(time.perf_counter() - started) * 1000,
            )
        )
    _, provider = built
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
    try:
        validate_authorization_record(
            record, platform=vendor.platform,
            model=_effective_model(vendor),
        )
    except AuthorizationError:
        return _finish(
            _failure(
                "invalid_authorization",
                latency_ms=(time.perf_counter() - started) * 1000,
            )
        )
    try:
        safe_prompt, safe_system = _sanitize_prompt(
            prompt, system, api_key=provider.settings.get("key")
        )
    except Exception:  # noqa: BLE001 - sanitizer failure is fail-closed
        return _finish(
            _failure(
                "context_rejected",
                latency_ms=(time.perf_counter() - started) * 1000,
            )
        )
    messages = _messages(safe_prompt, safe_system)
    try:
        guard = _acquire_attempt(
            record, vendor,
            prompt_text=safe_prompt,
            system_text=safe_system,
            max_tokens=max_tokens,
        )
    except AuthorizationError as error:
        return _finish(
            _failure(
                error.code,
                latency_ms=(time.perf_counter() - started) * 1000,
            )
        )
    attempt_started = time.perf_counter()
    try:
        reply = _run_sync(
            provider.chat(
                messages, max_tokens=max_tokens, temperature=0,
                session_key=session_key,
            )
        )
    except Exception as error:  # noqa: BLE001 - per-try failure
        code = getattr(error, "code", None)
        guard.settle(success=False)
        return _finish(
            _failure(
                code if isinstance(code, str) else "provider_failed",
                provider=vendor.name,
                model=_effective_model(vendor),
                latency_ms=(time.perf_counter() - started) * 1000,
            )
        )
    prompt_tokens, completion_tokens = _usage_tokens(reply.get("usage"))
    valid_usage = _valid_usage_tokens(reply.get("usage"))
    detail = getattr(provider, "last_detail", None)
    if not isinstance(detail, dict):
        detail = {}
    actual_pts = None
    if valid_usage is not None:
        reported = detail.get("cost_usd")
        if isinstance(reported, (int, float)) \
                and not isinstance(reported, bool) and reported > 0:
            actual_pts = float(reported)
    guard.settle(success=True, actual_pts=actual_pts)
    result = AiCallResult(
        text=reply.get("text") or "",
        model=reply.get("model")
        or provider.settings.get("model") or "",
        provider=vendor.name,
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        latency_ms=int(
            (time.perf_counter() - attempt_started) * 1000
        ),
        error=None,
        degraded=False,
        extra=detail,
    )
    return _finish(result)



def _get_json_capped(client, url, headers):
    """GET JSON with a hard response-body cap (TJ-031.51).

    Streams the body and raises ValueError past MAX_RESPONSE_BYTES
    (same cap as model_client) instead of buffering an unbounded
    vendor response. Returns (status_code, payload-or-None).
    """
    with client.stream("GET", url, headers=headers) as response:
        if response.status_code != 200:
            return response.status_code, None
        parts = []
        size = 0
        for block in response.iter_bytes():
            size += len(block)
            if size > MAX_RESPONSE_BYTES:
                raise ValueError("response exceeds allowed size")
            parts.append(block)
    return 200, json.loads(b"".join(parts))

def _probe_vendor(vendor, key):
    """One live status probe of a vendor (sync, non-generative).

    GETs ``/models`` (and ``/usage`` where the vendor has one) with
    a 10s timeout, no redirects. Returns ``(access_ok, models,
    quota)``; never raises -- transport failures report
    ``access_ok=False`` with empty models and unknown quota.
    Simular vendors probe through their own shapes (``/models`` +
    ``/account``) via ``ai_simular.probe_simular_status``.
    """
    if getattr(vendor, "probe_kind", "openai") == "simular":
        from .ai_simular import probe_simular_status

        return probe_simular_status(
            {
                "endpoint": vendor.base_url,
                "key": key,
                "model": vendor.pinned_model or "auto",
                "timeout": STATUS_TIMEOUT_S,
            }
        )
    base = (vendor.base_url or "").rstrip("/")
    if not base or not key:
        return False, [], "unknown"
    headers = {"Authorization": "Bearer " + key, "Accept": "application/json"}
    try:
        with httpx.Client(
            timeout=STATUS_TIMEOUT_S, trust_env=True, follow_redirects=False
        ) as client:
            status_code, payload = _get_json_capped(
                client, base + "/models", headers)
            if status_code != 200:
                return False, [], "unknown"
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
                usage_status, usage_payload = _get_json_capped(
                    client, base + vendor.usage_path, headers
                )
                if usage_status == 200:
                    from .dream_real_eval import extract_remaining_pts

                    remaining = extract_remaining_pts(usage_payload)
                    if remaining is not None:
                        quota = f"{remaining} pts remaining"
        except (httpx.HTTPError, ValueError):
            quota = "unknown"
    return True, models, quota


def get_vendor_status(*, probe: bool = False) -> list[dict]:
    """Per-vendor status; local-only unless ``probe=True``.

    TJ-031.49: the public ``/ai/status`` endpoint is
    unauthenticated, so by default this makes ZERO outbound
    requests -- it reports only local configuration state
    (``access_ok=False``, empty models, unknown quota, notes
    saying the probe was not run). Live probing with a vendor
    key happens only when an internal caller explicitly passes
    ``probe=True``; no HTTP handler does. Each entry: ``name``,
    ``access_ok``, ``models``, ``quota`` and ``balance`` (same
    value), ``expiry`` (``"unknown"``), ``notes``. Never raises.
    The key read is the vendor's own slot only (no shared-key
    fallback).
    """
    import os

    status = []
    for vendor in list_vendors():
        key = os.environ.get(vendor.key_env, "")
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
        if not probe:
            status.append(
                {
                    "name": vendor.name,
                    "access_ok": False,
                    "models": [],
                    "quota": "unknown",
                    "balance": "unknown",
                    "expiry": "unknown",
                    "notes": (
                        "key configured; live probe not run "
                        "(status is local-only): " + vendor.notes
                    ),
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
    vendor registry when the provider is known. ``result.extra``
    (Simular only) carries the vendor-reported per-task
    accounting -- cache tokens, costUsd, actual underlying model,
    desensitised credential fingerprint, vendor session id,
    model call count -- into the metered row; for other vendors
    it is empty and the defaults apply.
    """
    vendor = get_vendor(result.provider) if result.provider else None
    extra = result.extra if isinstance(result.extra, dict) else {}
    record_metered_call(
        provider=result.provider or "unknown",
        model=result.model or "unknown",
        prompt_tokens=result.prompt_tokens,
        completion_tokens=result.completion_tokens,
        latency_ms=result.latency_ms,
        error=result.error,
        quota_kind=vendor.quota_kind if vendor else "unknown",
        store=get_meter_store(),
        cache_read_tokens=extra.get("cache_read_tokens", 0),
        cache_write_tokens=extra.get("cache_write_tokens", 0),
        cost_usd=extra.get("cost_usd"),
        actual_model=extra.get("actual_model"),
        key_fingerprint=extra.get("slot_fingerprint"),
        session_id=extra.get("session_id"),
        model_calls=extra.get("model_calls", 0),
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
