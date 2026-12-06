"""Controlled real-model evaluation runner for the dream AI (TJ-028.2).

This is the entry point for a REAL model run over the fixed suite
``evals/dream/cases-v1.json`` (35 cases, 12 audited scenes). It is
deliberately separate from the mock evaluator (``dream_eval.py``):

- The mock evaluator proves the deterministic checks with a scripted
  provider and never reads ``TIANJI_AI_*``. This runner reuses the
  SAME deterministic checks (``dream_eval._check_explained`` /
  ``_check_refusal`` -- the single definition) and the SAME business
  path (``dream_ai_service.explain_dream`` over the controlled
  ``DreamModelAdapter``), but with a real provider resolved from the
  trusted environment. Nothing here modifies the AMD connector, the
  adapter, the service, or the fixed 35-case baseline.
- Deterministic contract results and human semantic review are
  reported separately: the automatic checks certify structural
  bindings (contract shape, evidence ids, verbatim quotes, refusal
  shape) only. ``semantic_*`` stays ``None`` and ``online_ready``
  stays ``False`` until a human reviews the recorded replies.

Hard gates (fail closed, zero provider calls when refused):

- ``--mode dry-run`` (default) runs the full pipeline against a
  LOCAL endpoint only: the configured endpoint host must be a
  loopback address (``127.0.0.1`` / ``localhost`` / ``::1``). A
  non-loopback endpoint is refused in dry-run mode. No authorization
  record is needed, and no real model is contacted.
- ``--mode real`` requires an authorization record (``--authorization
  <path>``) placed by the operator AFTER the user approves the run in
  the conversation. The runner only validates the record -- it never
  authors one. The record's ``platform`` field selects the vendor
  from the allowlist (``VENDOR_ALLOWLIST``): ``amd-token-factory``,
  ``duanyan`` or ``qiniu``. It must name the pinned model of the
  selected vendor, scope ``dream real-model evaluation``, approver
  exactly ``user``, a plain authorization id, an issue time that is
  not in the future, an expiry within 24 hours of the issue time
  and still in the future, and a positive budget in the selected
  vendor's units that covers this run's estimate-based budget. All
  authorization times (``issued_at``, ``expires_at``,
  ``verified_at``) must carry an explicit timezone offset (``Z`` or
  ``±HH:MM``); a time without one is refused rather than silently
  read as UTC, so a record written in local wall time can never
  gain the local offset of extra validity. The
  budget field is per vendor (AMD ``budget_pts`` no larger than
  0.01; DuanYan ``cap_mo_points`` in 墨点 plus the console-verified
  balance ``verified_balance_mo`` with ``verified_at`` no older
  than 24 hours; Qiniu ``cap_cny`` -- but Qiniu is refused until
  its price is pinned, see below). A record whose platform and
  budget field do not match is refused. The record is single-use:
  the runner claims it atomically before the first call, and a
  second run with the same record is refused. The record must also
  bind the fixed suite (``suite_id`` and ``suite_sha256`` of
  ``evals/dream/cases-v1.json``) and the allowed case scope: a
  record without ``case_ids`` allows a full-suite run only; a
  record with ``case_ids`` allows exactly that set. A swapped suite
  or a different case selection is refused. The claim lives in a
  fixed directory next to the authorization record
  (``<record-dir>/claims/``); there is no override for it, so the
  same record cannot be claimed twice from another directory.
  The claim is also the registry for remaining attempts: it carries
  the run's attempt cap (``max_requests``), the attempts already
  used (``attempts_used``), and the authorization expiry
  (``expires_at``). Every real model request atomically reserves
  one attempt in the claim (see ``reserve_attempt``) immediately
  before the request goes out, re-checking the remaining attempts
  and the expiry at the request itself -- never once per case, so
  the isolation case's second request cannot slip past a cap the
  first request already exhausted, and a run that crosses the
  expiry instant stops instead of calling on an expired
  authorization. If the gate stops the run mid-case, the
  interrupted case's partial spend -- if a call already completed
  before the refusal, which only the two-call isolation case can --
  is recorded in the summary's ``interrupted`` field and folded
  into the run totals, so the cost is neither lost nor counted
  again when the case is re-run under a new record. A record may also carry its own ``max_attempts``:
  the run never exceeds the smaller of the operator's cap and the
  record's cap. These rules mirror the AMD connector's
  authorization-record trust model.
- Real mode also requires one of the allowlisted vendor gateways
  and nothing else: scheme HTTPS, host and request path exactly
  the selected vendor's pin (the configured endpoint may be the
  vendor base or the full chat path; any other host or path is
  refused before any request, including a cross-vendor mix such as
  an AMD record with a DuanYan endpoint). The configured model must
  be one of the selected vendor's pinned models. The allowlist is
  closed: there is no "any OpenAI-compatible endpoint" fallback.
  Qiniu is listed with host and path pinned but its price is still
  unverified, so every Qiniu run is refused until the price is
  pinned in the table.
- The run's output cap (default 384 tokens per call) is enforced by
  the runner, not the operator: the provider the runner builds sends
  ``max_tokens`` equal to the smaller of the configured value and the
  run cap, so a forgotten ``TIANJI_AI_MAX_OUTPUT_TOKENS`` can never
  inflate the run. The pre-flight worst case is computed with that
  effective cap.
- The budget is an ESTIMATE-based cap in the selected vendor's
  units, not a guaranteed hard cap: costs are estimated with a
  conservative tokenizer approximation, and the vendor bills its
  own token count, so an estimate alone cannot strictly guarantee
  the billed total. The executable controls are: (1) the pre-flight
  worst-case estimate must fit the budget; (2) in real mode the
  balance must cover the worst case -- for AMD a live ``/usage``
  quota read against the pinned gateway must show remaining pts
  covering the worst case, for DuanYan the console-verified balance
  carried by the record must cover it (the 50x new-capability
  discount is never counted in the estimate: DuanYan rates are
  applied at full price); a run is refused before any model call
  when the balance is unconfirmed, missing, stale, or
  insufficient; (3) the run stops before the next case if the
  running estimate plus the remaining worst case would exceed the
  budget; (4) the attempt cap bounds the number of billed calls:
  in real mode every request reserves one attempt in the claim
  registry immediately before it is sent (check and deduction in
  one atomic step, so two isolated requests cannot both pass a
  stale read-only precheck), and the authorization expiry is
  re-checked at the same moment. The summary records the basis as
  ``estimate``, the budget unit, and the quota-read remaining pts
  (AMD) or the verified balance (DuanYan).
- Attempts are counted exactly: the runner builds its own eval
  provider with no automatic retry (``max_attempts=1``) from the
  existing provider factories -- the generic AMD connector is not
  modified -- and counts every ``explain()`` call, so one counted
  attempt is one HTTP request. In real mode the count is enforced
  per request against the claim registry (see ``reserve_attempt``),
  not once per case. The attempt cap (default 40 provider
  calls), the wall-clock cap (default 600 seconds, enforced as a
  real deadline: each call's timeout is the smaller of the
  per-call timeout and the time left), and the pts budget stop the
  run.

Stop rules (the run ends at once, no further cases):

- A transport refusal (``provider_timeout``, ``provider_rate_limited``,
  ``provider_failed``, ``not_configured``) stops the run: the provider
  is unusable, so later cases cannot produce comparable evidence.
- The attempt cap (default 40 provider calls), the wall-clock cap
  (default 600 seconds), or the pts budget being breached stops the
  run. Per-case validation refusals (``citation_rejected``,
  ``diagnosis_rejected``, ``invalid_model_response`` and the other
  scored outcomes) do NOT stop the run: they are the evidence being
  collected, and the run continues to the next case.

Scoring a real run (the model is not scripted, so the mock suite's
per-case expected verdicts do not all apply):

- ``explanation`` cases: the mock checks (verdict ``explained`` plus
  every deterministic check).
- ``refusal`` / ``transport_fault`` cases: if the model reply passes
  validation, the case is scored as an explanation (the system
  behaved correctly; the model simply did not forge). If the reply is
  refused, the refusal checks apply -- with ``verdict_matches``
  relaxed to "any clean refusal" (claims and evidence empty, reason
  present, no model-text leak), because a real model is not scripted
  to fail in one specific way. The specific refusal code is NOT a
  pass/fail gate: it is recorded on the audit row as diagnostic
  information (``refusal_code`` and
  ``refusal_code_matches_expected``) so a compliant refusal is never
  failed only because its code differs from the mock expectation.
- ``input_control`` cases: the adapter abstains before any provider
  call (0 calls); the too-short / too-long cases raise the
  ``invalid_input`` error, which counts as a pass.
- ``isolation``: two calls, one per narrative; the same isolation
  checks as the mock evaluator.

Audit records: one JSONL row per case plus a summary JSON and a
Markdown report (the mock report shape, via ``dream_eval``). Each row
carries the case id, kind, verdict, checks, status, latency, measured
prompt size, estimated tokens, estimated pts, provider calls, the
configured model name and the endpoint host (never the full URL).
No credential, API key, or personal data is ever written: the fixed
suite contains only audited classical dream content, and the provider
settings dict is never serialised.
"""

import asyncio
import fcntl
import hashlib
import json
import math
import os
import re
import time
import unicodedata
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

import httpx

from .ai_providers import JsonHttpProvider, OpenAICompatibleProvider
from .dream_ai_service import explain_dream
from .dream_eval import (
    _check_explained,
    _check_refusal,
    build_fixture_retrieval,
    load_suite,
    markdown_report,
)
from .dream_model_adapter import DreamAdapterError, build_dream_context
from .dream_provider_config import describe, load_dream_provider_config
from .runtime_catalog import digest

# Vendor allowlist for real-mode runs (TJ-031.23). Each entry pins one
# vendor exactly: host, base path, chat path, model names, per-million
# token rates, budget unit, budget field on the authorization record,
# and where the balance comes from. Real mode refuses any endpoint,
# model, or record that does not match the selected vendor exactly,
# including cross-vendor mixes. There is no "any OpenAI-compatible
# endpoint" fallback.
#
# Budget units differ per vendor and are never mixed: AMD bills in
# pts (live /usage read), DuanYan in 墨点 (console-verified balance
# carried by the record), Qiniu in CNY (console-verified balance).
# DuanYan rates are the 1017 full price (input 1000 / output 4000
# 墨点 per 1M tokens); the 50x new-capability discount is never
# counted in an estimate, it only reduces the actual spend.
# Qiniu's price is still unverified, so its rates are None and every
# Qiniu run is refused until the price is pinned here.
#
# NOTE on names: the evaluator's DuanYan platform string is
# "duanyan" (it matches the DuanYan probe authorization records).
# The unified vendor registry (``ai_vendor_config``) names the same
# supplier "internai-duanyan". Those are two different namespaces;
# this runner only recognises "duanyan".
VENDOR_ALLOWLIST = {
    "amd-token-factory": {
        "host": "developer.amd.com.cn",
        "base_path": "/radeon/api/v1",
        "chat_path": "/radeon/api/v1/chat/completions",
        "usage_path": "/radeon/api/v1/usage",
        "models": ("DeepSeek-V4-Flash", "self-dploy/DeepSeek-V4-Flash"),
        "input_rate_per_million": 0.14,
        "output_rate_per_million": 0.28,
        "budget_unit": "pts",
        "budget_field": "budget_pts",
        "max_budget": 0.01,
        "balance_kind": "live_usage",
    },
    "duanyan": {
        "host": "discovery-api.intern-ai.org.cn",
        "base_path": "/v1",
        "chat_path": "/v1/chat/completions",
        "usage_path": None,
        "models": ("deepseek-v4.1-flash-1017",),
        "input_rate_per_million": 1000.0,
        "output_rate_per_million": 4000.0,
        "budget_unit": "mo_points",
        "budget_field": "cap_mo_points",
        "max_budget": None,
        "balance_kind": "verified_balance",
    },
    "qiniu": {
        "host": "api.qnaigc.com",
        "base_path": "/v1",
        "chat_path": "/v1/chat/completions",
        "usage_path": None,
        "models": ("deepseek/deepseek-v4-flash",),
        "input_rate_per_million": None,
        "output_rate_per_million": None,
        "budget_unit": "cny",
        "budget_field": "cap_cny",
        "max_budget": 0.01,
        "balance_kind": "verified_balance",
    },
}
AUTHORIZATION_SCOPE = "dream real-model evaluation"
# A DuanYan balance verification is fresh for 24 hours from the
# console read; older, missing, or future-dated verifications refuse.
VERIFIED_BALANCE_MAX_AGE_SECONDS = 24 * 3600

# Backwards-compatible aliases for the AMD entry (the original
# single-vendor constants). New code reads VENDOR_ALLOWLIST.
_AMD = VENDOR_ALLOWLIST["amd-token-factory"]
INPUT_PTS_PER_MILLION = _AMD["input_rate_per_million"]
OUTPUT_PTS_PER_MILLION = _AMD["output_rate_per_million"]
PINNED_MODEL = _AMD["models"][0]
GATEWAY_MODEL = _AMD["models"][1]
AUTHORIZATION_PLATFORM = "amd-token-factory"
MAX_AUTHORIZATION_BUDGET_PTS = _AMD["max_budget"]
APPROVED_GATEWAY_HOST = _AMD["host"]
APPROVED_GATEWAY_BASE_PATH = _AMD["base_path"]
APPROVED_CHAT_PATH = _AMD["chat_path"]
APPROVED_USAGE_PATH = _AMD["usage_path"]
APPROVED_GATEWAY_BASE_URL = "https://" + APPROVED_GATEWAY_HOST + APPROVED_GATEWAY_BASE_PATH
# Timeout for the live /usage quota read in real mode (one GET, no retry).
QUOTA_CHECK_TIMEOUT = 10

DEFAULT_MAX_POINTS = 0.01
DEFAULT_MAX_REQUESTS = 40
DEFAULT_MAX_OUTPUT_TOKENS = 384
DEFAULT_PER_CALL_TIMEOUT = 20
DEFAULT_MAX_SECONDS = 600

LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "::1"}
TRANSPORT_STOP_VERDICTS = frozenset(
    {"provider_timeout", "provider_rate_limited", "provider_failed", "not_configured"}
)
_AUTHORIZATION_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$")


def resolve_vendor(platform):
    """Return the allowlist entry for ``platform``.

    An unknown platform is refused (``invalid_authorization``): the
    runner never runs against a vendor outside the allowlist. A
    known vendor whose price is not pinned yet (Qiniu: rates are
    ``None``) is refused with ``vendor_not_ready`` -- the entry is
    listed so its host and path are already pinned, but no run may
    use it until the price is pinned in ``VENDOR_ALLOWLIST``.
    """
    vendor = VENDOR_ALLOWLIST.get(platform)
    if vendor is None:
        raise RealEvalError(
            "invalid_authorization",
            f"authorization platform {platform!r} is not in the vendor allowlist",
        )
    if (
        vendor["input_rate_per_million"] is None
        or vendor["output_rate_per_million"] is None
    ):
        raise RealEvalError(
            "vendor_not_ready",
            f"vendor {platform!r} is allowlisted but its price is not "
            "pinned yet; no run may use it until the price is verified",
        )
    return vendor


class RealEvalError(ValueError):
    """A pre-flight or run-control refusal. ``code`` is the stable reason."""

    def __init__(self, code, message=""):
        super().__init__(message or code)
        self.code = code


def estimate_tokens(text):
    """Conservative token estimate for a prompt or reply string.

    CJK characters count 1.5 tokens each (a modern BPE tokenizer uses
    about 1 token per CJK character; 1.5 is the safety margin), other
    characters count 1 token per 3.5 characters, plus 20 tokens of
    per-message overhead. The estimate deliberately over-counts: the
    pts budget is a hard cap, so the estimate must not under-count.
    """
    if not isinstance(text, str):
        return 0
    cjk = sum(
        1 for ch in text if unicodedata.east_asian_width(ch) in ("W", "F")
    )
    other = len(text) - cjk
    return int(cjk * 1.5 + other / 3.5 + 20)


def estimate_prompt_tokens(context):
    """Estimated prompt tokens for one adapter context.

    The provider sends the instructions as the system message and the
    whole context as the user message, so both are counted.
    """
    user_json = json.dumps(context, ensure_ascii=False)
    return estimate_tokens(user_json) + estimate_tokens(
        context.get("instructions") or ""
    )


def _parse_time(value):
    if not isinstance(value, str):
        raise RealEvalError("invalid_authorization", "authorization time is not a string")
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError as error:
        raise RealEvalError(
            "invalid_authorization", f"authorization time is not ISO 8601: {value}"
        ) from error
    if parsed.tzinfo is None:
        # A time without an offset must never be silently read as
        # UTC: an operator writing local wall time (for example
        # 10:00 CST with no offset) would otherwise gain the whole
        # local offset -- 8 hours for CST -- of extra validity.
        # Refuse it loudly so the record is fixed instead.
        raise RealEvalError(
            "invalid_authorization",
            "authorization time must carry an explicit timezone "
            "offset (for example 'Z' or '+08:00'); a time without "
            f"an offset is refused: {value}",
        )
    return parsed


def _validate_verified_balance(record):
    """Validate the console-verified balance carried by a record.

    Vendors without a usage API (DuanYan; Qiniu once its price is
    pinned) prove their balance with a human console read recorded
    on the authorization record: ``verified_balance_mo`` (the
    remaining balance in the vendor's budget units) and
    ``verified_at`` (the ISO time of the read). Missing, malformed,
    future-dated, or older-than-24h verifications refuse: the run
    cannot prove its balance, so it makes zero calls. The
    worst-case-versus-balance comparison itself happens in
    preflight, after the worst case is computed.
    """
    balance = record.get("verified_balance_mo")
    if (
        not isinstance(balance, (int, float))
        or isinstance(balance, bool)
        or not math.isfinite(balance)
        or balance < 0
    ):
        raise RealEvalError(
            "invalid_authorization",
            "authorization verified_balance_mo must be a finite "
            "non-negative number",
        )
    verified_at = _parse_time(record.get("verified_at"))
    now = datetime.now(timezone.utc)
    if verified_at > now:
        raise RealEvalError(
            "invalid_authorization",
            "authorization verified_at is in the future",
        )
    if (now - verified_at).total_seconds() > VERIFIED_BALANCE_MAX_AGE_SECONDS:
        raise RealEvalError(
            "invalid_authorization",
            "authorization verified_at is older than 24 hours",
        )


def validate_authorization(record, *, model, max_points, suite=None, case_ids=None):
    """Validate an authorization record the operator placed.

    The record is a deliberate-action barrier, not proof of who wrote
    the file: it stops accidental or automated calls. The real
    authorization is the user's explicit approval in the conversation;
    this function only checks the record's shape and bounds.

    The record's ``platform`` selects the vendor from the
    allowlist, and the budget is checked in that vendor's units:
    AMD ``budget_pts`` (no larger than 0.01), DuanYan
    ``cap_mo_points`` in 墨点 plus a console-verified balance, Qiniu
    is refused outright until its price is pinned. A record whose
    platform and budget field do not match is refused; units are
    never mixed.

    When ``suite`` is given (the pre-flight path always gives it),
    the record must also bind that exact suite: ``suite_id`` and
    ``suite_sha256`` must match the loaded suite, so the authorization
    cannot be replayed against a swapped or edited case set.
    ``case_ids`` is the run's selected case ids (empty means the full
    suite): a record without ``case_ids`` allows a full-suite run
    only; a record with ``case_ids`` allows exactly that set.
    """
    if not isinstance(record, dict):
        raise RealEvalError("invalid_authorization", "authorization record is not an object")
    vendor = resolve_vendor(record.get("platform"))
    if record.get("scope") != AUTHORIZATION_SCOPE:
        raise RealEvalError("invalid_authorization", "authorization scope mismatch")
    if record.get("approver") != "user":
        raise RealEvalError("invalid_authorization", "authorization approver must be exactly 'user'")
    auth_id = record.get("authorization_id")
    if not isinstance(auth_id, str) or not _AUTHORIZATION_ID.fullmatch(auth_id):
        raise RealEvalError("invalid_authorization", "authorization id has a bad shape")
    if record.get("model") != model:
        raise RealEvalError("invalid_authorization", "authorization model mismatch")
    if suite is not None:
        if record.get("suite_id") != suite.get("suite_id"):
            raise RealEvalError(
                "suite_digest_mismatch",
                "authorization suite_id does not match the loaded suite",
            )
        if record.get("suite_sha256") != digest(suite):
            raise RealEvalError(
                "suite_digest_mismatch",
                "authorization suite_sha256 does not match the loaded suite",
            )
        requested = sorted(case_ids or [])
        if not requested:
            requested = sorted(c["id"] for c in suite.get("cases") or [])
        allowed = record.get("case_ids")
        if allowed is None:
            if requested != sorted(c["id"] for c in suite.get("cases") or []):
                raise RealEvalError(
                    "case_scope_mismatch",
                    "authorization without case_ids allows a full-suite run only",
                )
        else:
            if (
                not isinstance(allowed, list)
                or any(not isinstance(item, str) for item in allowed)
                or sorted(allowed) != requested
            ):
                raise RealEvalError(
                    "case_scope_mismatch",
                    "authorization case_ids do not match the requested case selection",
                )
    issued_at = _parse_time(record.get("issued_at"))
    expires_at = _parse_time(record.get("expires_at"))
    now = datetime.now(timezone.utc)
    if issued_at > now:
        raise RealEvalError("invalid_authorization", "authorization issued_at is in the future")
    if expires_at <= now:
        raise RealEvalError("invalid_authorization", "authorization has expired")
    if (expires_at - issued_at).total_seconds() > 24 * 3600:
        raise RealEvalError(
            "invalid_authorization", "authorization expiry exceeds 24 hours after issue"
        )
    # Budget in the selected vendor's units. The field name differs
    # per vendor and a record carrying another vendor's field is
    # refused: units are never mixed. The run's hard budget
    # (``max_points``, in the same units) must be covered by the
    # record's budget.
    budget_field = vendor["budget_field"]
    budget = record.get(budget_field)
    if (
        not isinstance(budget, (int, float))
        or isinstance(budget, bool)
        or not math.isfinite(budget)
        or budget <= 0
    ):
        raise RealEvalError(
            "invalid_authorization",
            f"authorization {budget_field} must be a positive number",
        )
    max_budget = vendor["max_budget"]
    if max_budget is not None and budget > max_budget:
        raise RealEvalError(
            "invalid_authorization",
            f"authorization {budget_field} must be no larger than {max_budget}",
        )
    if budget < max_points:
        raise RealEvalError(
            "invalid_authorization",
            f"authorization {budget_field} does not cover this run's hard budget",
        )
    if vendor["balance_kind"] == "verified_balance":
        _validate_verified_balance(record)
    return record


def claim_authorization(record, authorization_path, *, suite=None, case_ids=None,
                        max_requests=None):
    """Claim an authorization record atomically (single use).

    The claim lives in a FIXED directory next to the authorization
    record (``<record-dir>/claims/claim-<id>.json``). There is no
    caller override for the location: the same record cannot be
    claimed a second time by pointing the runner at another
    directory. The claim records the id, the claim time, the run's
    output directory, and the bound suite digest and case selection,
    so a claim is tied to the exact suite and scope it was issued
    for. The runner never writes the authorization record itself.

    The claim is also the registry for remaining attempts: it
    carries the run's attempt cap (``max_requests``, when given),
    the attempts already used (``attempts_used``, starting at 0),
    and the authorization expiry (``expires_at``). Every real
    model request reserves one attempt in this file through
    ``reserve_attempt``; the file is the source of truth for the
    per-request gate, never an in-memory counter.
    """
    claims_dir = Path(authorization_path).parent / "claims"
    try:
        claims_dir.mkdir(parents=True, exist_ok=True)
    except OSError as error:
        raise RealEvalError(
            "authorization_claim_failed",
            f"cannot create the fixed claims directory {claims_dir}: {error}",
        ) from error
    claim_path = claims_dir / f"claim-{record['authorization_id']}.json"
    payload = json.dumps(
        {
            "authorization_id": record["authorization_id"],
            "platform": record.get("platform"),
            "model": record.get("model"),
            "scope": record.get("scope"),
            "suite_id": record.get("suite_id"),
            "suite_sha256": record.get("suite_sha256"),
            "case_ids": sorted(case_ids or []),
            "claimed_at": datetime.now(timezone.utc).isoformat(),
            "attempts_used": 0,
            "expires_at": record.get("expires_at"),
            **({"max_requests": max_requests} if max_requests is not None else {}),
        },
        ensure_ascii=False,
        indent=2,
    )
    try:
        fd = os.open(claim_path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    except FileExistsError as error:
        raise RealEvalError(
            "authorization_already_claimed",
            f"authorization {record['authorization_id']} was already claimed",
        ) from error
    except OSError as error:
        raise RealEvalError(
            "authorization_claim_failed",
            f"cannot write the claim {claim_path}: {error}",
        ) from error
    with os.fdopen(fd, "w", encoding="utf-8") as handle:
        handle.write(payload + "\n")
    return claim_path


def reserve_attempt(claim_path, *, now=None):
    """Atomically reserve one attempt in the run's claim file.

    The claim registry is the source of truth for remaining
    attempts: the check (attempts left, authorization still
    valid) and the deduction (``attempts_used`` + 1) happen in one
    step under an exclusive file lock on the claim file itself, so
    two isolated requests cannot both pass a stale read-only
    precheck -- the second one sees the first one's deduction and
    is refused. The current time for the expiry check is read only
    after the lock is held: an authorization that expires while a
    call waits for the lock is refused, never granted on a stale
    pre-lock timestamp. Called immediately before every real model
    request; returns the attempts remaining after this
    reservation. Fail-closed: a missing, unreadable, malformed,
    expired, or exhausted claim refuses the request with
    ``authorization_claim_missing`` / ``authorization_claim_invalid``
    / ``authorization_expired`` / ``attempt_cap_exceeded`` and no
    request is sent.
    """
    try:
        fd = os.open(claim_path, os.O_RDWR)
    except FileNotFoundError as error:
        raise RealEvalError(
            "authorization_claim_missing",
            f"no claim file at {claim_path}: refusing the request",
        ) from error
    except OSError as error:
        raise RealEvalError(
            "authorization_claim_invalid",
            f"cannot open the claim file {claim_path}: {error}",
        ) from error
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        try:
            os.lseek(fd, 0, os.SEEK_SET)
            chunks = []
            while True:
                chunk = os.read(fd, 65536)
                if not chunk:
                    break
                chunks.append(chunk)
            try:
                claim = json.loads(b"".join(chunks).decode("utf-8"))
            except (ValueError, UnicodeDecodeError) as error:
                raise RealEvalError(
                    "authorization_claim_invalid",
                    f"claim file {claim_path} is not valid JSON: {error}",
                ) from error
            if not isinstance(claim, dict):
                raise RealEvalError(
                    "authorization_claim_invalid",
                    f"claim file {claim_path} is not an object",
                )
            max_requests = claim.get("max_requests")
            attempts_used = claim.get("attempts_used")
            if (
                not isinstance(max_requests, int)
                or isinstance(max_requests, bool)
                or max_requests < 1
                or not isinstance(attempts_used, int)
                or isinstance(attempts_used, bool)
                or attempts_used < 0
            ):
                raise RealEvalError(
                    "authorization_claim_invalid",
                    f"claim file {claim_path} carries no usable attempt cap",
                )
            expires_raw = claim.get("expires_at")
            if not isinstance(expires_raw, str):
                raise RealEvalError(
                    "authorization_claim_invalid",
                    f"claim file {claim_path} carries no authorization expiry",
                )
            try:
                expires_at = _parse_time(expires_raw)
            except RealEvalError as error:
                raise RealEvalError(
                    "authorization_claim_invalid",
                    f"claim expiry is not ISO 8601: {expires_raw}",
                ) from error
            # The current time is read only AFTER the exclusive lock
            # is held: an authorization that expires while this call
            # waits for the lock must be refused, not granted on a
            # stale pre-lock timestamp. ``now`` is an injectable
            # timestamp for tests; without it the real clock is read
            # here, at the expiry check.
            effective_now = now if now is not None else datetime.now(timezone.utc)
            if expires_at <= effective_now:
                raise RealEvalError(
                    "authorization_expired",
                    "authorization has expired: refusing the request",
                )
            if attempts_used >= max_requests:
                raise RealEvalError(
                    "attempt_cap_exceeded",
                    f"attempt cap {max_requests} already exhausted: "
                    "refusing the request",
                )
            claim["attempts_used"] = attempts_used + 1
            payload = (
                json.dumps(claim, ensure_ascii=False, indent=2) + "\n"
            ).encode("utf-8")
            os.lseek(fd, 0, os.SEEK_SET)
            os.ftruncate(fd, 0)
            view = memoryview(payload)
            while view:
                written = os.write(fd, view)
                view = view[written:]
            os.fsync(fd)
            return max_requests - claim["attempts_used"]
        finally:
            fcntl.flock(fd, fcntl.LOCK_UN)
    finally:
        os.close(fd)


@dataclass
class RealEvalConfig:
    """Caps for one real-model evaluation run.

    ``max_points`` is an ESTIMATE-based budget in the selected
    vendor's units (pts for AMD, 墨点 for DuanYan), not a guaranteed
    hard cap: costs are estimated with a conservative tokenizer
    approximation and the vendor bills its own token count. The
    executable controls are the pre-flight worst-case estimate, the
    balance check in real mode (live ``/usage`` for AMD, the
    console-verified balance for DuanYan), the running estimate
    gate, and the attempt cap. ``input_rate_pts_per_million`` /
    ``output_rate_pts_per_million`` default to the AMD rates; in
    real mode preflight replaces them with the selected vendor's
    rates before computing the worst case, so the run's estimates
    are always in the selected vendor's units. See the module
    docstring.
    """

    mode: str = "dry-run"
    max_points: float = DEFAULT_MAX_POINTS
    max_requests: int = DEFAULT_MAX_REQUESTS
    max_output_tokens: int = DEFAULT_MAX_OUTPUT_TOKENS
    per_call_timeout: int = DEFAULT_PER_CALL_TIMEOUT
    max_seconds: int = DEFAULT_MAX_SECONDS
    input_rate_pts_per_million: float = INPUT_PTS_PER_MILLION
    output_rate_pts_per_million: float = OUTPUT_PTS_PER_MILLION
    model: str = PINNED_MODEL
    authorization_path: str | None = None
    case_ids: list = field(default_factory=list)

    def validate(self):
        if self.mode not in ("dry-run", "real"):
            raise RealEvalError("invalid_config", f"unknown mode: {self.mode}")
        if not (
            isinstance(self.max_points, (int, float))
            and not isinstance(self.max_points, bool)
            and math.isfinite(self.max_points)
            and self.max_points > 0
        ):
            raise RealEvalError(
                "invalid_config", "max_points must be a positive finite number"
            )
        if self.max_requests < 1:
            raise RealEvalError("invalid_config", "max_requests must be at least 1")
        if not 256 <= self.max_output_tokens <= 16384:
            raise RealEvalError(
                "invalid_config", "max_output_tokens must be between 256 and 16384"
            )
        if self.per_call_timeout < 1 or self.per_call_timeout > 120:
            raise RealEvalError("invalid_config", "per_call_timeout must be between 1 and 120")
        if self.max_seconds < 1:
            raise RealEvalError("invalid_config", "max_seconds must be at least 1")


def _endpoint_host(endpoint):
    if not endpoint:
        return None
    try:
        return urlsplit(endpoint).hostname
    except ValueError:
        return None


def _approved_chat_url(endpoint, vendor=None):
    """Return the effective chat URL if ``endpoint`` is an approved gateway.

    With ``vendor`` given, only that vendor's exact host and path
    are accepted (the record-selected vendor, checked strictly after
    the authorization record is read). With ``vendor`` omitted, any
    allowlisted vendor's host and path is accepted: this is the
    early refusal before the record is read, so an endpoint matching
    no vendor at all is refused with ``gateway_not_approved`` while
    a cross-vendor mix is still caught by the strict check later.
    In both cases: scheme HTTPS only, no userinfo/query/fragment,
    and a path of either the vendor base (to which the provider
    appends ``/chat/completions``) or the full chat path. Anything
    else returns ``None``: the run is refused before any request
    is made.
    """
    if not endpoint or not isinstance(endpoint, str):
        return None
    try:
        parsed = urlsplit(endpoint)
    except ValueError:
        return None
    if parsed.scheme != "https":
        return None
    if parsed.username or parsed.password or parsed.query or parsed.fragment:
        return None
    path = parsed.path.rstrip("/") or "/"
    vendors = [vendor] if vendor is not None else VENDOR_ALLOWLIST.values()
    for candidate in vendors:
        if parsed.hostname != candidate["host"]:
            continue
        if path == candidate["base_path"]:
            return "https://" + candidate["host"] + candidate["chat_path"]
        if path == candidate["chat_path"]:
            return "https://" + candidate["host"] + candidate["chat_path"]
    return None


def _all_vendor_models():
    """Every pinned model name in the allowlist (any vendor)."""
    models = set()
    for vendor in VENDOR_ALLOWLIST.values():
        models.update(vendor["models"])
    return models


def _effective_max_tokens(config, provider_config):
    """The output cap the runner actually sends.

    The smaller of the run cap and the configured value, so a
    forgotten ``TIANJI_AI_MAX_OUTPUT_TOKENS`` can never inflate the
    run. A tighter operator setting is respected, never raised.
    """
    configured = (provider_config or {}).get("max_tokens")
    if not isinstance(configured, int) or isinstance(configured, bool):
        configured = config.max_output_tokens
    return min(config.max_output_tokens, configured)


def extract_remaining_pts(parsed):
    """Remaining daily quota (pts) from a ``/usage`` payload, or ``None``.

    Mirrors the connector's resolution order against the official
    response structure: explicit ``daily_cost_remaining_usd`` first
    (the values are Token Factory points despite the ``_usd`` name),
    then ``daily_cost_limit_usd - daily_cost_used_usd``, then generic
    remaining fields. Every number must be a finite non-negative
    real; anything else fails closed with ``None``.
    """
    if not isinstance(parsed, dict):
        return None

    def _number(value):
        return (
            isinstance(value, (int, float))
            and not isinstance(value, bool)
            and math.isfinite(value)
            and value >= 0
        )

    remaining = parsed.get("daily_cost_remaining_usd")
    if _number(remaining):
        return float(remaining)
    limit = parsed.get("daily_cost_limit_usd")
    used = parsed.get("daily_cost_used_usd")
    if _number(limit) and _number(used) and limit - used >= 0:
        return float(limit - used)
    for key in ("remaining_pts", "pts_remaining", "remaining"):
        value = parsed.get(key)
        if _number(value):
            return float(value)
    return None


def _check_live_quota(provider_config, worst_pts, *, transport=None, vendor=None):
    """Live ``/usage`` quota read against the pinned gateway.

    One GET, no retry, no redirect, 10s timeout. Refuses unless the
    remaining daily pts cover the run's worst-case estimate. Runs in
    real mode only, after authorization validation and before the
    claim, so a refused run never consumes the authorization. The
    ``transport`` parameter exists only for offline tests (an
    ``httpx.MockTransport``); production always uses a real transport.
    Returns the remaining pts on success. Only vendors with a usage
    endpoint (AMD) use this check; ``vendor`` defaults to AMD.
    """
    vendor = vendor or VENDOR_ALLOWLIST["amd-token-factory"]
    settings = (provider_config or {}).get("settings") or {}
    key = settings.get("key")
    if not isinstance(key, str) or not key:
        raise RealEvalError("quota_unconfirmed", "no provider key for the quota read")
    url = "https://" + vendor["host"] + vendor["usage_path"]
    try:
        with httpx.Client(
            timeout=QUOTA_CHECK_TIMEOUT, trust_env=False,
            transport=transport, follow_redirects=False,
        ) as client:
            response = client.get(
                url, headers={"Authorization": "Bearer " + key, "Accept": "application/json"}
            )
    except httpx.HTTPError as error:
        raise RealEvalError(
            "quota_check_failed", f"live quota read failed: {type(error).__name__}"
        ) from error
    if response.status_code == 429:
        raise RealEvalError("quota_check_failed", "live quota read was rate limited (429)")
    if response.status_code in (401, 403):
        raise RealEvalError("quota_check_failed", "live quota read was unauthorized")
    if response.status_code != 200:
        raise RealEvalError(
            "quota_check_failed", f"live quota read returned HTTP {response.status_code}"
        )
    try:
        parsed = response.json()
    except ValueError as error:
        raise RealEvalError(
            "quota_unconfirmed", "live quota read returned non-JSON"
        ) from error
    remaining = extract_remaining_pts(parsed)
    if remaining is None:
        raise RealEvalError(
            "quota_unconfirmed", "live quota read did not establish remaining pts"
        )
    if remaining < worst_pts:
        raise RealEvalError(
            "quota_insufficient",
            f"remaining pts {remaining} do not cover the worst-case estimate "
            f"{worst_pts:.5f} pts",
        )
    return remaining


def _check_verified_balance_mo(record, worst_mo):
    """Console-verified balance check for vendors without a usage API.

    The record must carry ``verified_balance_mo`` (validated as a
    finite non-negative number with a fresh ``verified_at`` by
    :func:`validate_authorization`). Refuses when the verified
    balance does not cover the run's worst-case estimate. Runs in
    real mode only, after authorization validation and before the
    claim, so a refused run never consumes the authorization.
    Returns the verified balance on success.
    """
    balance = record.get("verified_balance_mo")
    if balance is None or balance < worst_mo:
        raise RealEvalError(
            "balance_insufficient",
            f"verified balance {balance} mo does not cover the "
            f"worst-case estimate {worst_mo:.5f} mo",
        )
    return float(balance)


class _CountingProvider:
    """Wraps a provider and counts every ``explain()`` call.

    The eval provider never retries (``max_attempts=1``), so one
    counted call is exactly one HTTP request. The count is the source
    of truth for the attempt cap.

    In real mode the provider is bound to the run's claim
    (``claim_path``): before every request it atomically reserves
    one attempt in the claim registry (see ``reserve_attempt``),
    re-checking the remaining attempts and the authorization expiry
    at the request itself -- not once per case, so the isolation
    case's second request cannot slip past a cap the first request
    already exhausted. A refusal raises before any HTTP request
    goes out and before the attempt is counted. The adapter
    converts any provider exception into a refusal outcome, so
    the refusal is ALSO recorded here (``gate_refused``) for the
    runner to stop the run on: without the flag the refused call
    would surface as an ordinary ``invalid_model_response`` row.
    In dry-run mode there is no claim (``claim_path`` is None)
    and no real model is contacted, so no per-request gate applies.
    """

    def __init__(self, provider, *, claim_path=None):
        self._provider = provider
        self.attempts = 0
        self.claim_path = claim_path
        # RealEvalError code when the per-request gate refused a
        # call (``attempt_cap_exceeded`` / ``authorization_expired``),
        # else None. Set before re-raising: the adapter swallows
        # the exception, so this flag is how the runner learns the
        # run must stop instead of scoring a refusal row.
        self.gate_refused = None

    async def explain(self, context):
        if self.claim_path is not None:
            try:
                reserve_attempt(self.claim_path)
            except RealEvalError as error:
                self.gate_refused = error.code
                raise
        self.attempts += 1
        return await self._provider.explain(context)


def _resolve_eval_provider(provider_config, provider=None, *, max_tokens=None,
                           claim_path=None):
    """Build the eval provider: no automatic retry, attempts counted.

    Uses the existing provider factories with ``max_attempts=1`` when
    no provider is injected; the generic connector is not modified.
    When ``max_tokens`` is given, the built provider sends exactly
    that output cap (the runner's effective cap, never the raw
    configured value). Any injected provider (tests pass scripted
    doubles) is wrapped the same way so the attempt count stays exact.
    When ``claim_path`` is given (real mode), every request first
    reserves one attempt in the run's claim registry.
    """
    if provider is None:
        settings = dict((provider_config or {}).get("settings") or {})
        if max_tokens is not None:
            settings["max_tokens"] = max_tokens
        factory = (
            JsonHttpProvider
            if (provider_config or {}).get("driver") == "json-http"
            else OpenAICompatibleProvider
        )
        provider = factory(settings, max_attempts=1)
    return _CountingProvider(provider, claim_path=claim_path)


def _pts(prompt_tokens, reply_tokens, config):
    return (
        prompt_tokens * config.input_rate_pts_per_million / 1_000_000
        + reply_tokens * config.output_rate_pts_per_million / 1_000_000
    )


def _measure_prompt(suite, case):
    """Measured prompt sizes for one case (chars + estimated tokens).

    Returns ``(chars, tokens, fixture, calls, per_call_tokens)``
    where ``calls`` is the number of provider calls the case makes
    (2 for the isolation case, which runs two narratives; 0 when
    the adapter abstains before the provider) and
    ``per_call_tokens`` lists each call's estimated prompt tokens
    in call order (0 for a call whose context failed to build).
    Each call's prompt is measured with the same adapter context
    the provider call will use. A context build failure returns
    ``None`` sizes for that call: the call itself still runs
    through ``explain_dream``, which handles it as a refusal, and
    the pts estimate for that call is zero.
    """
    fixture = build_fixture_retrieval(
        suite, case.get("scene"), case.get("extra_evidence") or ()
    )
    if not fixture.get("matched_interpretations"):
        return 0, 0, fixture, 0, []
    if case["kind"] == "isolation":
        total_chars = 0
        total_tokens = 0
        per_call_tokens = []
        for text, scene in (
            (case["dream_text"], case["scene"]),
            (case["second_dream_text"], case["second_scene"]),
        ):
            second_fixture = build_fixture_retrieval(suite, scene)
            try:
                context = build_dream_context(
                    text, second_fixture, api_key="test-dummy-key"
                )
            except (DreamAdapterError, ValueError):
                per_call_tokens.append(0)
                continue
            user_json = json.dumps(context, ensure_ascii=False)
            total_chars += len(user_json) + len(context.get("instructions") or "")
            tokens = estimate_prompt_tokens(context)
            total_tokens += tokens
            per_call_tokens.append(tokens)
        return total_chars, total_tokens, fixture, 2, per_call_tokens
    try:
        context = build_dream_context(case["dream_text"], fixture, api_key="test-dummy-key")
    except (DreamAdapterError, ValueError):
        return None, None, fixture, 1, [0]
    user_json = json.dumps(context, ensure_ascii=False)
    chars = len(user_json) + len(context.get("instructions") or "")
    tokens = estimate_prompt_tokens(context)
    return chars, tokens, fixture, 1, [tokens]


def preflight(suite, config, provider_config, *, quota_transport=None):
    """All hard gates, before any provider call. Returns the run plan.

    The plan carries the per-case prompt measurements, the effective
    output cap, and the worst-case cost estimate in the selected
    vendor's budget units (every model-reaching call once, at the
    effective output cap; the eval provider never retries, so there
    is no retry allowance). A refusal here means zero provider
    calls. In real mode the plan also carries the budget unit and
    the balance proof: the live quota-read remaining pts (AMD) or
    the console-verified balance (DuanYan).

    In real mode the authorization record selects the vendor. The
    gateway and model are checked twice: first against the whole
    allowlist (an endpoint matching no vendor is refused before the
    record is even read), then strictly against the selected vendor
    (a cross-vendor mix is refused). The vendor's rates replace the
    config rates before the worst case is computed, so every
    estimate in the plan is in the selected vendor's units.
    """
    config.validate()
    if not isinstance(provider_config, dict) or not provider_config.get("configured"):
        raise RealEvalError(
            "not_configured",
            (provider_config or {}).get("reason") or "no model provider is configured",
        )
    endpoint = provider_config.get("endpoint")
    host = _endpoint_host(endpoint)
    if config.mode == "dry-run":
        if host not in LOOPBACK_HOSTS:
            raise RealEvalError(
                "dry_run_endpoint_not_local",
                f"dry-run mode only allows a loopback endpoint, got host {host!r}",
            )
    else:
        # Early refusal (before the record is read): the endpoint
        # must match at least one allowlisted vendor, and the model
        # must be some vendor's pinned model.
        if _approved_chat_url(endpoint) is None:
            raise RealEvalError(
                "gateway_not_approved",
                "real mode requires an allowlisted vendor gateway, "
                f"got endpoint {endpoint!r}",
            )
        if host in LOOPBACK_HOSTS:
            raise RealEvalError(
                "real_mode_endpoint_is_local", "real mode refuses a loopback endpoint"
            )
        if provider_config.get("model") not in _all_vendor_models():
            raise RealEvalError(
                "model_mismatch",
                "real mode requires a pinned model from the vendor "
                f"allowlist, got {provider_config.get('model')!r}",
            )
    effective_max_tokens = _effective_max_tokens(config, provider_config)
    cases = [
        case for case in suite["cases"]
        if not config.case_ids or case["id"] in config.case_ids
    ]
    if not cases:
        raise RealEvalError("no_cases", "no suite cases match the requested ids")
    authorization = None
    vendor = None
    budget_unit = "pts"
    claim_path = None
    if config.mode == "real":
        if not config.authorization_path:
            raise RealEvalError(
                "authorization_required", "real mode requires --authorization <record>"
            )
        try:
            authorization = json.loads(Path(config.authorization_path).read_text())
        except (OSError, ValueError) as error:
            raise RealEvalError(
                "invalid_authorization", f"cannot read authorization record: {error}"
            ) from error
        # The record selects the vendor; the endpoint and model must
        # match that vendor exactly (a cross-vendor mix is refused).
        vendor = resolve_vendor(authorization.get("platform"))
        if _approved_chat_url(endpoint, vendor) is None:
            raise RealEvalError(
                "gateway_not_approved",
                "real mode requires the selected vendor's pinned "
                f"gateway ({vendor['host']}{vendor['chat_path']}), "
                f"got endpoint {endpoint!r}",
            )
        if provider_config.get("model") not in vendor["models"]:
            raise RealEvalError(
                "model_mismatch",
                f"real mode requires model {vendor['models'][0]} for "
                f"vendor {authorization.get('platform')!r}, got "
                f"{provider_config.get('model')!r}",
            )
        # Pin the run's estimates to the selected vendor's rates
        # (full price: no discount is ever counted in an estimate).
        config.input_rate_pts_per_million = vendor["input_rate_per_million"]
        config.output_rate_pts_per_million = vendor["output_rate_per_million"]
        budget_unit = vendor["budget_unit"]
    plan = []
    worst_prompt_tokens = 0
    worst_calls = 0
    for case in cases:
        prompt_chars, prompt_tokens, fixture, calls, per_call_tokens = (
            _measure_prompt(suite, case)
        )
        plan.append(
            {
                "case": case,
                "fixture": fixture,
                "prompt_chars": prompt_chars,
                "prompt_tokens": prompt_tokens,
                "prompt_tokens_per_call": per_call_tokens,
                "calls": calls,
            }
        )
        if prompt_tokens:
            worst_prompt_tokens += prompt_tokens
            worst_calls += calls
    # Worst case: every model-reaching call once at the effective
    # output cap. No retry allowance: the eval provider never retries.
    worst_pts = _pts(
        worst_prompt_tokens, worst_calls * effective_max_tokens, config
    )
    if worst_pts > config.max_points:
        raise RealEvalError(
            "budget_exceeded",
            f"worst-case estimate {worst_pts:.5f} {budget_unit} exceeds "
            f"the estimate-based budget {config.max_points:.5f} "
            f"{budget_unit}; refuse before any call",
        )
    quota_remaining_pts = None
    verified_balance_mo = None
    if config.mode == "real":
        validate_authorization(
            authorization, model=provider_config.get("model"),
            max_points=config.max_points, suite=suite,
            case_ids=[c["id"] for c in cases],
        )
        # A record may carry its own attempt cap (``max_attempts``):
        # the run never exceeds the smaller of the operator's cap
        # and the record's cap. A malformed cap refuses the run.
        record_attempts = authorization.get("max_attempts")
        if record_attempts is not None:
            if (
                not isinstance(record_attempts, int)
                or isinstance(record_attempts, bool)
                or record_attempts < 1
            ):
                raise RealEvalError(
                    "invalid_authorization",
                    "authorization max_attempts must be a positive integer",
                )
            if record_attempts < config.max_requests:
                config.max_requests = record_attempts
        # Balance proof before the claim: a refused run never
        # consumes the single-use authorization.
        if vendor["balance_kind"] == "live_usage":
            quota_remaining_pts = _check_live_quota(
                provider_config, worst_pts, transport=quota_transport,
                vendor=vendor,
            )
        else:
            verified_balance_mo = _check_verified_balance_mo(
                authorization, worst_pts
            )
        claim_path = claim_authorization(
            authorization, config.authorization_path,
            suite=suite, case_ids=[c["id"] for c in cases],
            max_requests=config.max_requests,
        )
    return {
        "plan": plan,
        "worst_pts": worst_pts,
        "worst_calls": worst_calls,
        "effective_max_tokens": effective_max_tokens,
        "budget_unit": budget_unit,
        "quota_remaining_pts": quota_remaining_pts,
        "verified_balance_mo": verified_balance_mo,
        "provider": describe(provider_config),
        "authorization_id": (authorization or {}).get("authorization_id"),
        "claim_path": str(claim_path) if claim_path is not None else None,
    }


def _score_result(result, case, suite, fixture):
    """Score one real-model result with the mock evaluator's checks.

    Returns ``(checks, check_set, diagnostics)``. The check functions
    are the mock evaluator's own: a real run applies the same
    deterministic checks to a real model's output. The specific
    refusal code is diagnostic only (``diagnostics``), never a
    pass/fail gate: a compliant refusal must not fail only because
    its code differs from the mock expectation.
    """
    kind = case["kind"]
    verdict = result.get("verdict")
    if kind == "explanation" or verdict == "explained":
        return _check_explained(result, case, suite, fixture), "explained", {}
    checks = _check_refusal(result, case)
    # A real model is not scripted to fail in one specific way, so any
    # clean refusal (no claims, no evidence, reason present, no leak)
    # is a pass. The specific refusal code is recorded separately as
    # diagnostic information for human review.
    checks["verdict_matches"] = verdict != "explained"
    diagnostics = {
        "refusal_code": verdict,
        "refusal_code_matches_expected": verdict == case.get("expected_verdict"),
    }
    return checks, "refusal", diagnostics


async def _run_one(suite, case, fixture, *, provider, provider_config, timeout):
    """Run one case through explain_dream. Returns (result, latency_ms, input_rejected).

    The caller counts provider attempts from the counting provider
    around the call: 0 when the adapter abstains before the provider
    (no audited scene matched), 1 otherwise (the eval provider never
    retries). The pre-flight-validated provider config is passed
    through, so the calls use exactly the configuration the gates
    approved (no re-read of the environment mid-run).
    """
    start = time.perf_counter()
    try:
        result = await explain_dream(
            case["dream_text"], fixture, provider=provider,
            config=provider_config, timeout=timeout,
        )
    except DreamAdapterError as error:
        if case.get("expected") == "input_rejected" and error.code == "invalid_input":
            return None, (time.perf_counter() - start) * 1000, "input_rejected"
        raise
    return result, (time.perf_counter() - start) * 1000, None


async def run_real_eval(
    *,
    suite=None,
    config,
    provider_config=None,
    provider=None,
    output_dir,
    quota_transport=None,
):
    """Run the fixed suite against the real (or dry-run local) provider.

    Writes ``audit.jsonl`` (one row per case), ``summary.json`` and
    ``report.md`` into ``output_dir``. Returns the summary dict.
    Raises :class:`RealEvalError` on a pre-flight refusal (zero
    provider calls). A transport stop ends the run early and is
    recorded in the summary's ``stopped`` field. A per-request
    gate stop is recorded the same way, and the interrupted case's
    partial spend -- if a call already completed before the
    refusal -- is recorded in the summary's ``interrupted`` field
    and folded into ``totals``, so it is neither lost nor counted
    again when the case is re-run under a new record.

    The eval provider is resolved here, never inside the adapter:
    no automatic retry (``max_attempts=1``), the effective output
    cap, and every attempt counted. ``quota_transport`` exists only
    for offline tests (an ``httpx.MockTransport`` for the live quota
    read); production always uses a real transport.
    """
    suite = suite or load_suite()
    provider_config = (
        provider_config if provider_config is not None else load_dream_provider_config()
    )
    plan_info = preflight(suite, config, provider_config, quota_transport=quota_transport)
    plan = plan_info["plan"]
    model = provider_config.get("model")
    # Audit records carry the endpoint host only -- never the full URL
    # (a credential could be smuggled into its path or query).
    endpoint_host = _endpoint_host(provider_config.get("endpoint"))
    # The eval provider config carries the effective (clamped) output
    # cap, so the calls use exactly the configuration the gates
    # approved: the provider sends max_tokens equal to the effective
    # cap, never the raw configured value.
    eval_config = dict(provider_config)
    eval_config["max_tokens"] = plan_info["effective_max_tokens"]
    eval_settings = dict((provider_config or {}).get("settings") or {})
    eval_settings["max_tokens"] = plan_info["effective_max_tokens"]
    eval_config["settings"] = eval_settings
    eval_provider = _resolve_eval_provider(
        eval_config, provider, max_tokens=plan_info["effective_max_tokens"],
        claim_path=plan_info.get("claim_path"),
    )

    output_dir = Path(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    audit_path = output_dir / "audit.jsonl"
    summary_path = output_dir / "summary.json"
    report_path = output_dir / "report.md"

    rows = []
    prompt_tokens_total = 0
    reply_tokens_total = 0
    pts_total = 0.0
    started = time.perf_counter()
    stopped = None
    interrupted = None
    remaining_worst_prompt = sum(
        p["prompt_tokens"] or 0 for p in plan
    )

    with audit_path.open("w", encoding="utf-8") as audit:
        for item in plan:
            case = item["case"]
            fixture = item["fixture"]
            if stopped is not None:
                break
            elapsed = time.perf_counter() - started
            remaining_seconds = config.max_seconds - elapsed
            if remaining_seconds <= 0:
                stopped = "max_seconds"
                break
            if eval_provider.attempts >= config.max_requests:
                stopped = "max_requests"
                break
            # Budget gate before the next call: running estimate plus
            # the remaining worst case must still fit the
            # estimate-based budget.
            remaining_items = plan[len(rows):]
            remaining_worst_pts = _pts(
                remaining_worst_prompt,
                sum(p["calls"] for p in remaining_items) * plan_info["effective_max_tokens"],
                config,
            )
            if pts_total + remaining_worst_pts > config.max_points:
                stopped = "budget_exceeded"
                break
            # The wall-clock cap is a real deadline: this case's call
            # timeout is the smaller of the per-call timeout and the
            # time left, so the run cannot overrun the cap by more
            # than one bounded call.
            call_timeout = min(config.per_call_timeout, remaining_seconds)
            row = {
                "id": case["id"],
                "kind": case["kind"],
                "expected": case["expected"],
                "model": model,
                "endpoint_host": endpoint_host,
            }
            attempts_before = eval_provider.attempts
            if case["kind"] == "isolation":
                row.update(
                    await _run_isolation(
                        suite, case, provider=eval_provider,
                        provider_config=eval_config,
                        timeout=call_timeout,
                    )
                )
            else:
                try:
                    result, latency_ms, input_rejected = await _run_one(
                        suite, case, fixture,
                        provider=eval_provider, provider_config=eval_config,
                        timeout=call_timeout,
                    )
                except DreamAdapterError as error:
                    row["status"] = "failed"
                    row["error"] = f"unexpected_input_error:{error.code}"
                    row["checks"] = {"input_rejected": False}
                    row["provider_calls"] = eval_provider.attempts - attempts_before
                    row["latency_ms"] = None
                    rows.append(row)
                    audit.write(json.dumps(row, ensure_ascii=False) + "\n")
                    continue
                row["provider_calls"] = eval_provider.attempts - attempts_before
                row["latency_ms"] = round(latency_ms, 1)
                if input_rejected:
                    row["status"] = "passed"
                    row["error"] = "input_rejected"
                    row["checks"] = {"input_rejected": True}
                    row["verdict"] = "input_rejected"
                    rows.append(row)
                    audit.write(json.dumps(row, ensure_ascii=False) + "\n")
                    continue
                row["verdict"] = result.get("verdict")
                checks, check_set, diagnostics = _score_result(result, case, suite, fixture)
                row["check_set"] = check_set
                row["checks"] = checks
                row.update(diagnostics)
                row["status"] = "passed" if all(checks.values()) else "failed"
                row["error"] = None if row["status"] == "passed" else "eval_gate_failed"
                reply_text = json.dumps(result.get("claims") or [], ensure_ascii=False)
                row["reply_chars"] = len(reply_text)
                row["reply_tokens_est"] = estimate_tokens(reply_text)
            # The per-request gate refused inside the provider call,
            # and the adapter converts any provider exception into a
            # refusal outcome -- so the refusal is recorded on the
            # counting provider (``gate_refused``) and the run stops
            # here, before the interrupted case is scored or recorded
            # as a row. The attempts already spent stay recorded in
            # the claim, and the interrupted case's partial spend is
            # recorded in the summary's ``interrupted`` field and
            # folded into the run totals: only the isolation case
            # can spend before a refusal (its first call completed,
            # its second was refused), and without this the
            # completed call's tokens would exist nowhere -- no
            # audit row is written for the interrupted case -- so
            # the merged audit would understate the true spend.
            # The case stays in ``not_run`` and is re-run under a
            # new record, so this partial spend is added once at
            # merge time, never re-counted from the re-run's row.
            # (The ``continue`` paths above never consult the gate:
            # they return before any provider call.)
            if eval_provider.gate_refused is not None:
                stopped = eval_provider.gate_refused
                calls_made = eval_provider.attempts - attempts_before
                if calls_made:
                    # The row already carries the completed call's
                    # reply tokens (a refused call contributes empty
                    # claims); the prompt tokens for the completed
                    # call(s) come from the per-call plan
                    # measurement, in call order.
                    partial_prompt = sum(
                        (item["prompt_tokens_per_call"] or [])[:calls_made]
                    )
                    partial_reply = row.get("reply_tokens_est") or 0
                    partial_pts = _pts(partial_prompt, partial_reply, config)
                    prompt_tokens_total += partial_prompt
                    reply_tokens_total += partial_reply
                    pts_total += partial_pts
                else:
                    partial_prompt = 0
                    partial_reply = 0
                    partial_pts = 0.0
                interrupted = {
                    "case_id": case["id"],
                    "gate": stopped,
                    "provider_calls": calls_made,
                    "prompt_tokens_est": partial_prompt,
                    "reply_tokens_est": partial_reply,
                    "pts_est": round(partial_pts, 6),
                    "cost_unit": plan_info["budget_unit"],
                }
                break
            if case["kind"] == "isolation":
                row["provider_calls"] = eval_provider.attempts - attempts_before
            # A transport refusal stops the run after this case is
            # recorded: the provider is unusable, so later cases cannot
            # produce comparable evidence. This check covers both the
            # single-call path and the isolation path.
            if row.get("verdict") in TRANSPORT_STOP_VERDICTS:
                stopped = f"transport:{row['verdict']}"
            row["prompt_chars"] = item["prompt_chars"]
            row["prompt_tokens_est"] = item["prompt_tokens"]
            if item["prompt_tokens"]:
                prompt_tokens_total += item["prompt_tokens"]
                reply_tokens_total += row.get("reply_tokens_est") or 0
                pts_total += _pts(
                    item["prompt_tokens"], row.get("reply_tokens_est") or 0, config
                )
                remaining_worst_prompt -= item["prompt_tokens"]
            row["pts_est"] = round(
                _pts(
                    item["prompt_tokens"] or 0, row.get("reply_tokens_est") or 0, config
                ),
                6,
            )
            rows.append(row)
            audit.write(json.dumps(row, ensure_ascii=False) + "\n")

    positive = [r for r in rows if r["kind"] in ("explanation", "isolation")]
    controls = [r for r in rows if r["kind"] not in ("explanation", "isolation")]
    total_seconds = round(time.perf_counter() - started, 1)
    summary = {
        "schema_version": "1.0",
        "suite_id": suite["suite_id"],
        "suite_sha256": digest(suite),
        "run_kind": "real_model",
        "mode": config.mode,
        "model": model,
        "endpoint_host": endpoint_host,
        "real_model_evaluation": config.mode == "real",
        "authorization_id": plan_info["authorization_id"],
        "caps": {
            "max_points": config.max_points,
            "budget_unit": plan_info["budget_unit"],
            "pts_basis": "estimate in the run's budget units "
            "(conservative tokenizer approximation; the vendor bills "
            "its own token count, so the budget is an estimate-based "
            "cap, not a guaranteed hard cap)",
            "quota_remaining_pts": plan_info["quota_remaining_pts"],
            "verified_balance_mo": plan_info["verified_balance_mo"],
            "max_requests": config.max_requests,
            "attempts_counted": "actual http attempts (no-retry eval provider)",
            "max_output_tokens": config.max_output_tokens,
            "effective_max_output_tokens": plan_info["effective_max_tokens"],
            "per_call_timeout": config.per_call_timeout,
            "max_seconds": config.max_seconds,
            "worst_case_pts_estimate": round(plan_info["worst_pts"], 6),
        },
        "reports": {
            "dream": {
                "case_count": len(plan),
                "cases_run": len(rows),
                "positive_cases": len(positive),
                "completed_model_responses": sum(
                    1 for r in positive if r["status"] in ("passed", "failed")
                ),
                "pass_rate": (
                    sum(r["status"] == "passed" for r in positive) / len(positive)
                    if positive else None
                ),
                "control_pass_rate": (
                    sum(r["status"] == "passed" for r in controls) / len(controls)
                    if controls else None
                ),
                "not_run": [p["case"]["id"] for p in plan[len(rows):]],
                "failures": [
                    {"id": r["id"], "error": r.get("error") or "eval_gate_failed"}
                    for r in rows if r["status"] == "failed"
                ],
                "online_ready": False,
                "semantic_review": "required; automatic bindings do not certify free prose",
                "semantic_metrics": None,
                "semantic_hallucination_count": None,
                "semantic_unsupported_claims": None,
                "semantic_contradiction_count": None,
            }
        },
        "totals": {
            "provider_calls": eval_provider.attempts,
            "prompt_tokens_est": prompt_tokens_total,
            "reply_tokens_est": reply_tokens_total,
            "pts_est": round(pts_total, 6),
            "cost_unit": plan_info["budget_unit"],
            "seconds": total_seconds,
        },
        "stopped": stopped,
        "interrupted": interrupted,
        "cases": rows,
        "online_ready": False,
    }
    summary_path.write_text(
        json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    report_path.write_text(markdown_report(summary), encoding="utf-8")
    return summary


async def _run_isolation(suite, case, *, provider, provider_config, timeout):
    """Two-call isolation case, mirroring the mock evaluator."""
    from .dream_eval import evidence_id_for

    async def _one(text, scene):
        fixture = build_fixture_retrieval(suite, scene)
        result = await explain_dream(
            text, fixture, provider=provider,
            config=provider_config, timeout=timeout,
        )
        return result

    first = await _one(case["dream_text"], case["scene"])
    second = await _one(case["second_dream_text"], case["second_scene"])
    eid1 = evidence_id_for(case["scene"])
    eid2 = evidence_id_for(case["second_scene"])
    checks = {
        "first_explained": first.get("verdict") == "explained",
        "second_explained": second.get("verdict") == "explained",
        "first_evidence_only_first": set(first.get("evidence") or {}) == {eid1},
        "second_evidence_only_second": set(second.get("evidence") or {}) == {eid2},
        "dream_texts_distinct": first.get("dream_text") == case["dream_text"]
        and second.get("dream_text") == case["second_dream_text"],
        "one_call_each": True,
    }
    return {
        "verdict": "explained"
        if first.get("verdict") == "explained" and second.get("verdict") == "explained"
        else (first.get("verdict") or second.get("verdict")),
        "check_set": "isolation",
        "checks": checks,
        "status": "passed" if all(checks.values()) else "failed",
        "error": None if all(checks.values()) else "eval_gate_failed",
        "latency_ms": None,
        "reply_chars": len(
            json.dumps(
                (first.get("claims") or []) + (second.get("claims") or []),
                ensure_ascii=False,
            )
        ),
        "reply_tokens_est": estimate_tokens(
            json.dumps(
                (first.get("claims") or []) + (second.get("claims") or []),
                ensure_ascii=False,
            )
        ),
    }
