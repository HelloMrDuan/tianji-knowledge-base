"""Unified vendor configuration for the AI provider layer (TJ-031.20, E0428).

Server-side only. This module holds the vendor registry the unified
call manager (`ai_call_manager`) and the provider factories
(`ai_providers`) build from. It never holds a credential value: keys
are read from the trusted process environment at call time
(per-vendor ``TIANJI_AI_KEY_<VENDOR>`` only -- TJ-031.49 removed
the shared ``TIANJI_AI_API_KEY`` cross-vendor fallback, so one
vendor's credential is never sent to another), and every
descriptive function in this module
reports only whether a key is present, never the key itself and never
a full endpoint URL.

Vendor state verified 2026-11-29 (non-generative reads only --
``/models`` list and ``/usage`` quota reads through the registered
connector helpers; no generative probe call was made):

- amd-token-factory: credential verified, ``DeepSeek-V4-Flash``
  listed with JSON output. Live ``/usage`` read: 1 pt remaining,
  daily limit 1 pt (the earlier record of a 5 pt daily cap is stale;
  the live value wins and is re-read at runtime by
  ``ai_call_manager.get_vendor_status``). Rates 0.14 / 0.28 pts per
  1M input / output tokens. Trial service: calls consume the daily
  pts allowance, never money; production load is prohibited by the
  vendor terms.
- internai-duanyan: credential verified, but the pinned
  ``deepseek-v4-flash-0731`` is delisted (not in the live list).
  ``deepseek-v4.1-flash-1017`` IS listed and is the candidate
  replacement; its price is unverified and there is no usage API,
  so balance still needs the user's console check.
- zhipu-glm: credential verified 2026-12-03 (13 models listed;
  ``glm-4.7-flash`` was NOT in the live list), but the user paused
  Zhipu use on 2026-12-03. Recorded disabled; never selected until
  the user resumes it. (TJ-031.53 registry-drift cleanup.)
- qiniu: registered 2026-12-21 (TJ-031.53). Credential verified
  and ``deepseek/deepseek-v4-flash`` listed 2026-12-04, but the
  price is NOT pinned and the free-pack applicability is
  unverified, so the vendor stays DISABLED until the user checks
  the console price/balance and explicitly enables it.
- simular: registered 2026-12-10 (TJ-031.38, offline phase).
  Async agent API (``POST /message`` + ``GET /events``), not
  OpenAI-compatible; free plan, model ``auto`` only, 1 live key,
  1 pooled cloud computer. Registered but NOT in the default
  failover order -- select it explicitly via
  ``TIANJI_AI_FAILOVER_ORDER``. Terms of Use (2026-11-16) allow
  internal business or personal productivity use only;
  customer-facing use needs an enterprise agreement, and
  rotating credentials to circumvent rate limits is prohibited,
  so multi-key pooling stays simulated until that question is
  resolved. No real Simular call has been made from this codebase
  (offline phase: mock transport only).

Free vs paid quota is separated in the registry: ``quota_kind`` is
``free_daily_pts`` (AMD trial allowance), ``free_monthly_mo``
(DuanYan monthly free allowance) or ``paid``. A paid vendor is
disabled in the registry unless explicitly enabled, and
``ai_call_manager`` additionally refuses paid calls without a valid
authorization record. No paid vendor is enabled today.

This module does NOT enable user-facing AI and performs no model
call: it only describes vendors and resolves settings from the
environment. ``ai_enabled`` stays False until a valid authorization
record exists (see ``ai_call_manager.is_ai_enabled``).
"""
import os
from dataclasses import dataclass
from urllib.parse import urlsplit

from .explanation import ExplanationFailure

# Failover order when the operator does not override it.
# DuanYan first (TJ-031.53): AMD's terms prohibit production
# load, so the trial vendor must never be the default primary;
# it stays selectable only as the explicit fallback. DuanYan's
# balance/price still need the user's console check before AI
# opens -- ai_enabled stays False regardless.
DEFAULT_FAILOVER_ORDER = ("internai-duanyan", "amd-token-factory")

ENV_FAILOVER_ORDER = "TIANJI_AI_FAILOVER_ORDER"
ENV_VENDOR = "TIANJI_AI_VENDOR"
ENV_SHARED_KEY = "TIANJI_AI_API_KEY"
ENV_MODEL = "TIANJI_AI_MODEL"
ENV_TIMEOUT = "TIANJI_AI_TIMEOUT_SECONDS"
ENV_MAX_TOKENS = "TIANJI_AI_MAX_OUTPUT_TOKENS"
ENV_SIMULAR_MACHINE_ID = "TIANJI_AI_SIMULAR_MACHINE_ID"
# TJ-031.54: optional on-disk cache for a resolved machineId so
# a restart reuses it instead of re-listing /machines. Unset =
# process-memory cache only. Corrupt/expired entries re-resolve.
ENV_SIMULAR_MACHINE_ID_CACHE = "TIANJI_AI_SIMULAR_MACHINE_ID_CACHE_FILE"
# TJ-031.49 enterprise-agreement gate: Simular's terms allow
# internal/personal use only; customer-facing use needs an
# enterprise agreement. Simular therefore never enters the
# failover order (and its provider is never built for the
# customer path) unless the operator explicitly confirms such
# an agreement with this variable set to exactly "1". Default
# unset = gate closed, fail-closed.
ENV_SIMULAR_ENTERPRISE_VERIFIED = (
    "TIANJI_AI_SIMULAR_ENTERPRISE_AGREEMENT_VERIFIED"
)


def simular_enterprise_verified():
    """True only on explicit operator confirmation (exactly "1")."""
    return os.environ.get(ENV_SIMULAR_ENTERPRISE_VERIFIED, "") == "1"

# AMD Token Factory rates for DeepSeek-V4-Flash (connector docs):
# 0.14 pts / 1M input tokens, 0.28 pts / 1M output tokens.
AMD_INPUT_PTS_PER_MILLION = 0.14
AMD_OUTPUT_PTS_PER_MILLION = 0.28


@dataclass(frozen=True)
class VendorConfig:
    """One vendor's static, server-side configuration.

    ``models`` is the model list observed on the live ``/models``
    read (2026-11-29); ``pinned_model`` is the model this codebase
    actually calls. ``key_env`` names the per-vendor key variable,
    the only credential source for that vendor. ``enabled``
    is False for vendors that must never be selected (no key, or
    paid without an explicit enablement).
    """

    name: str
    platform: str
    base_url: str | None
    models: tuple
    pinned_model: str | None
    quota_kind: str  # "free_daily_pts" | "free_monthly_mo" | "paid" | "free_daily_credits"
    key_env: str
    failover_priority: int
    enabled: bool
    input_pts_per_million: float | None = None
    output_pts_per_million: float | None = None
    daily_cap_pts: float | None = None
    usage_path: str | None = None
    notes: str = ""
    # Transport driver ("openai-compatible" or "simular") and the
    # status-probe shape ("openai" or "simular"). Simular is the
    # first non-OpenAI vendor; its driver speaks the async agent
    # API (POST /message + GET /events) instead of chat
    # completions, and its probe reads /models + /account in the
    # vendor's own shapes.
    driver: str = "openai-compatible"
    probe_kind: str = "openai"


def _registry():
    return {
        "amd-token-factory": VendorConfig(
            name="amd-token-factory",
            platform="amd-token-factory",
            base_url="https://developer.amd.com.cn/radeon/api/v1",
            models=(
                "DeepSeek-V4-Flash",
                "DeepSeek-V4.1-Flash",
                "GLM-5.3-Flash",
                "Qwen3.8-27B",
                "Gemma-4-31B-IT",
                "Hy4-flash",
                "MiMo-V2.6-Flash",
                "MiniCPM5-2B",
                "d3-flash",
                "Clef",
                "d3",
            ),
            pinned_model="DeepSeek-V4-Flash",
            quota_kind="free_daily_pts",
            key_env="TIANJI_AI_KEY_AMD",
            failover_priority=2,
            enabled=True,
            input_pts_per_million=AMD_INPUT_PTS_PER_MILLION,
            output_pts_per_million=AMD_OUTPUT_PTS_PER_MILLION,
            # Live /usage read 2026-11-29: remaining 1 pt, daily
            # limit 1 pt. Earlier record said 5 pts/day; the live
            # value wins. Re-read at runtime, never trusted blindly.
            daily_cap_pts=1.0,
            usage_path="/usage",
            notes=(
                "Trial service: calls consume the daily pts allowance, "
                "never money; production load prohibited. Daily "
                "allowance resets 00:00 Beijing time."
            ),
        ),
        "internai-duanyan": VendorConfig(
            name="internai-duanyan",
            platform="internai-duanyan",
            base_url="https://discovery-api.intern-ai.org.cn/v1",
            models=(
                "deepseek-v4.1-flash-1017",
                "glm-5.3",
                "kimi-k3.1-pro",
                "qwen3.8-27b",
                "Sage-A1.5",
                "Sage-A1.5-Taiyi",
                "Sage-S2.1-Flash",
                "Agents-A1",
                "Atria-Dawn",
                "intern-s2",
            ),
            pinned_model="deepseek-v4.1-flash-1017",
            quota_kind="free_monthly_mo",
            key_env="TIANJI_AI_KEY_DUANYAN",
            failover_priority=1,
            enabled=True,
            usage_path=None,
            notes=(
                "Pinned deepseek-v4.1-flash-1017 (listed 2026-12-05; "
                "the earlier deepseek-v4-flash-0731 pin is delisted "
                "and no longer referenced). No usage API: balance "
                "and price need the user's console check."
            ),
        ),
        "zhipu-glm": VendorConfig(
            name="zhipu-glm",
            platform="zhipu-glm",
            base_url=None,
            models=("glm-5.3-flash", "glm-4.7-flash"),
            pinned_model="glm-5.3-flash",
            quota_kind="paid",
            key_env="TIANJI_AI_KEY_ZHIPU",
            failover_priority=3,
            enabled=False,
            notes=(
                "Paused by the user 2026-12-03: credential verified "
                "that day (13 models listed, glm-4.7-flash NOT among "
                "them) and a probe hit 429. Disabled until the user "
                "explicitly resumes Zhipu; never selected meanwhile."
            ),
        ),
        "simular": VendorConfig(
            name="simular",
            platform="simular",
            base_url="https://api.simular.ai/v1/agents",
            # Free plan: the model is always "auto"; the plan
            # allowlist gates anything else, and the actual
            # inference model is reported per call in usage.byModel
            # (observed: openrouter-deepseek/deepseek-v4.1-flash).
            models=("auto",),
            pinned_model="auto",
            # Free daily credit grant, refreshes at UTC midnight.
            # costUsd is vendor-reported per task (a live guide,
            # not the billing figure); there is no published
            # per-token rate, so the manager reserves against a
            # provisional rate derived from the nine observed real
            # tests (see ai_call_manager.SIMULAR_USD_PER_1K_TOKENS).
            quota_kind="free_daily_credits",
            key_env="TIANJI_AI_KEY_SIMULAR",
            failover_priority=4,
            enabled=True,
            usage_path="/account",
            driver="simular",
            probe_kind="simular",
            notes=(
                "Simular Sai async agent API (not OpenAI-compatible). "
                "Free plan: 1 live key, 1 pooled Windows cloud "
                "computer, one task at a time, model auto only. "
                "Registered but NOT in the default failover order: "
                "select it explicitly via ``TIANJI_AI_FAILOVER_ORDER``. "
                "Terms of Use (2026-11-16): internal business or "
                "personal productivity use only; customer-facing "
                "resale / managed-service provisioning for "
                "third-party end users needs an enterprise "
                "agreement; rotating credentials to circumvent "
                "rate limits is prohibited. Multi-key pooling "
                "stays simulated until that terms question is "
                "resolved (see ai_key_pool). Text-only: the API "
                "has no tool-disable switch; the provider fails "
                "any turn with a non-text event."
            ),
        ),
        "qiniu": VendorConfig(
            name="qiniu",
            platform="qiniu",
            base_url="https://api.qnaigc.com/v1",
            models=("deepseek/deepseek-v4-flash",),
            pinned_model="deepseek/deepseek-v4-flash",
            quota_kind="paid",
            key_env="TIANJI_AI_KEY_QINIU",
            failover_priority=5,
            enabled=False,
            usage_path=None,
            notes=(
                "DISABLED (TJ-031.53): credential verified and the "
                "pinned model listed 2026-12-04, but the price is "
                "NOT pinned and free-pack applicability/balance "
                "are unverified. Never selected until the user "
                "checks the console price and remaining balance "
                "and explicitly enables it."
            ),
        ),
    }


def list_vendors():
    """All registered vendors, in failover-priority order."""
    return sorted(_registry().values(), key=lambda v: v.failover_priority)


def get_vendor(name):
    """The registry entry for ``name`` (None when unknown)."""
    if not isinstance(name, str):
        return None
    return _registry().get(name)


def failover_order():
    """Vendor names to try, in order.

    ``TIANJI_AI_FAILOVER_ORDER`` (comma-separated) overrides the
    default; unknown names are dropped and disabled vendors are
    never selected. An empty result falls back to the default order.
    """
    raw = os.environ.get(ENV_FAILOVER_ORDER, "")
    names = [item.strip() for item in raw.split(",") if item.strip()]
    if not names:
        names = list(DEFAULT_FAILOVER_ORDER)
    registry = _registry()
    ordered = [
        name for name in names
        if name in registry and registry[name].enabled
        and (name != "simular" or simular_enterprise_verified())
    ]
    if not ordered:
        ordered = [
            name for name in DEFAULT_FAILOVER_ORDER
            if registry[name].enabled
        ]
    return ordered


def primary_vendor_name():
    """The primary vendor: ``TIANJI_AI_VENDOR`` or the failover head."""
    name = os.environ.get(ENV_VENDOR, "").strip()
    vendor = get_vendor(name) if name else None
    if vendor is not None and vendor.enabled:
        return vendor.name
    return failover_order()[0]


def key_present(vendor):
    """True when the vendor's own key is present (never its value).

    TJ-031.49: the shared ``TIANJI_AI_API_KEY`` no longer counts
    for any vendor -- a credential issued by one vendor must
    never be presented to another.
    """
    return bool(os.environ.get(vendor.key_env, ""))


def _endpoint_host(base_url):
    if not base_url:
        return None
    try:
        return urlsplit(base_url).hostname
    except ValueError:
        return None


def describe_vendor(vendor):
    """Log-safe description: no key, no full URL, host only."""
    return {
        "name": vendor.name,
        "platform": vendor.platform,
        "endpoint_host": _endpoint_host(vendor.base_url),
        "pinned_model": vendor.pinned_model,
        "quota_kind": vendor.quota_kind,
        "key_present": key_present(vendor),
        "enabled": vendor.enabled,
        "failover_priority": vendor.failover_priority,
        "driver": vendor.driver,
        "notes": vendor.notes,
    }


def load_vendor_settings(name, *, timeout_s=None, max_tokens=None):
    """Build an ``ai_providers`` settings dict for one vendor.

    The key comes from the trusted process environment only,
    from the vendor's own per-vendor variable (TJ-031.49: no
    shared-key fallback across vendors).
    The model is the vendor's pinned model, unless
    ``TIANJI_AI_MODEL`` names a model on this vendor's verified
    list. Raises :class:`ExplanationFailure` when the vendor is
    unknown, disabled, unconfigured, or the values fail validation
    -- the same failure contract as ``settings_from_environment``.
    The returned dict carries the key and must be passed straight
    to the transport, never logged or serialised.
    """
    vendor = get_vendor(name)
    if vendor is None:
        raise ExplanationFailure("provider_configuration_invalid")
    if not vendor.enabled or not vendor.base_url:
        raise ExplanationFailure("provider_not_configured")
    key = os.environ.get(vendor.key_env, "")
    if not key:
        raise ExplanationFailure("provider_not_configured")
    model = vendor.pinned_model
    override = os.environ.get(ENV_MODEL, "").strip()
    if override and override in vendor.models:
        model = override
    if not model:
        raise ExplanationFailure("provider_not_configured")
    if timeout_s is None:
        try:
            timeout_s = float(os.environ.get(ENV_TIMEOUT, "20"))
        except ValueError as error:
            raise ExplanationFailure(
                "provider_configuration_invalid"
            ) from error
    if not 0 < timeout_s <= 120:
        raise ExplanationFailure("provider_configuration_invalid")
    if max_tokens is None:
        try:
            max_tokens = int(os.environ.get(ENV_MAX_TOKENS, "4096"))
        except ValueError as error:
            raise ExplanationFailure(
                "provider_configuration_invalid"
            ) from error
    if not 1 <= max_tokens <= 16384:
        raise ExplanationFailure("provider_configuration_invalid")
    settings = {
        "driver": vendor.driver,
        "endpoint": vendor.base_url,
        "key": key,
        "model": model,
        "timeout": timeout_s,
        "max_tokens": max_tokens,
        "vendor": vendor.name,
        "quota_kind": vendor.quota_kind,
    }
    if vendor.driver == "simular":
        # Stable computer id for POST /new-session (required by
        # the real API). Empty means: resolve via GET /machines
        # at call time, exactly-one-computer only, fail closed.
        settings["machine_id"] = os.environ.get(
            ENV_SIMULAR_MACHINE_ID, "",
        ).strip()
        settings["machine_id_cache_file"] = os.environ.get(
            ENV_SIMULAR_MACHINE_ID_CACHE, "",
        ).strip()
    return settings
