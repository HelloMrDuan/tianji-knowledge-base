"""Generic multi-key resource pool for AI vendors (TJ-031.45).

One pool per vendor. A slot is one API credential (one environment
variable holding one key). Slots are independent: an enabled flag,
a health state, a cooldown, a concurrency cap, call statistics and
a last-known balance. Scheduling picks the healthy, enabled,
non-cooling slot with the lowest in-flight count (ties: the
highest known balance); a slot that fails authentication is
isolated; a slot out of balance stops receiving new tasks; a
vendor failure degrades through the manager's existing failover.

No key material is ever logged or returned by a descriptive
function: a slot is identified only by the first 12 hex characters
of the SHA-256 of its key.

Terms gate (Simular): Simular's Terms of Use (last updated
2026-11-16) grant use for the customer's internal business or
personal productivity purposes only, and prohibit circumventing
rate limits or access restrictions, including by rotating
credentials (section 4). Pooling several accounts' keys to
aggregate free quotas is therefore NOT enabled by default: unless
the operator sets ``TIANJI_AI_MULTIKEY_TOS_VERIFIED=1`` after
verifying that the deployment is covered by an enterprise
agreement or written supplemental terms, only the first
configured slot is active and every further slot stays
``disabled_pending_tos``. Multi-key behaviour is acceptance-tested
only in simulation (a pool constructed directly with
``tos_verified=True`` in tests). See
``docs/product/SIMULAR_TOS_VERIFICATION.md``.
"""
import hashlib
import os
import threading
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone

ENV_MULTIKEY_TOS_VERIFIED = "TIANJI_AI_MULTIKEY_TOS_VERIFIED"
ENV_KEY_LIST_TEMPLATE = "TIANJI_AI_KEYS_{vendor}"
ENV_KEY_CONCURRENCY_TEMPLATE = "TIANJI_AI_KEY_{vendor}_MAX_CONCURRENCY"

# Cooldowns (seconds) after a failed release. Rate-limit and
# exhaustion cooldowns follow the vendor's documented reset: the
# free daily grant refreshes at UTC midnight, so an exhausted slot
# is not retried before then.
RATE_LIMIT_COOLDOWN_S = 60.0
TRANSIENT_COOLDOWN_S = 30.0
DEFAULT_MAX_CONCURRENCY = 1


def key_fingerprint(key):
    """Desensitised slot identifier: first 12 hex of SHA-256."""
    if not isinstance(key, str) or not key:
        return ""
    return hashlib.sha256(key.encode("utf-8")).hexdigest()[:12]


def _next_utc_midnight(now=None):
    """Seconds from ``now`` until the next UTC midnight."""
    current = now or datetime.now(timezone.utc)
    midnight = datetime(
        current.year, current.month, current.day, tzinfo=timezone.utc
    )
    from datetime import timedelta

    midnight += timedelta(days=1)
    return max(0.0, (midnight - current).total_seconds())


@dataclass
class ApiKeySlot:
    """One credential slot. The key value lives only in memory."""

    name: str
    # repr=False: the raw key must never appear in a repr, a log
    # line or a traceback -- only key_fingerprint identifies a
    # slot outside this module.
    key: str = field(repr=False)
    enabled: bool = True
    health: str = "unknown"  # unknown | healthy | unhealthy | cooling | isolated | exhausted
    cooldown_until: float = 0.0
    max_concurrency: int = DEFAULT_MAX_CONCURRENCY
    in_flight: int = 0
    calls: int = 0
    errors: int = 0
    balance_exhausted: bool = False
    last_balance: dict | None = None
    last_error: str | None = None
    disabled_reason: str | None = None

    @property
    def fingerprint(self):
        return key_fingerprint(self.key)

    def describe(self):
        """Log-safe slot status: fingerprint only, never the key."""
        return {
            "name": self.name,
            "fingerprint": self.fingerprint,
            "enabled": self.enabled,
            "health": self.health,
            "in_flight": self.in_flight,
            "max_concurrency": self.max_concurrency,
            "calls": self.calls,
            "errors": self.errors,
            "balance_exhausted": self.balance_exhausted,
            "last_balance": self.last_balance,
            "last_error": self.last_error,
            "disabled_reason": self.disabled_reason,
        }


class ApiKeyPool:
    """Thread-safe pool of credential slots for one vendor."""

    def __init__(self, vendor, slots, *, tos_verified=False,
                 clock=None):
        self.vendor = vendor
        self._slots = list(slots)
        self._tos_verified = bool(tos_verified)
        self._clock = clock or time.monotonic
        self._lock = threading.Lock()
        # Terms gate: without a verified enterprise basis only the
        # first slot may serve traffic; the rest are parked, never
        # silently used.
        if not self._tos_verified:
            for slot in self._slots[1:]:
                slot.enabled = False
                slot.health = "disabled_pending_tos"
                slot.disabled_reason = "multikey_tos_unverified"

    @property
    def slots(self):
        with self._lock:
            return list(self._slots)

    @property
    def tos_verified(self):
        return self._tos_verified

    @classmethod
    def from_environment(cls, vendor, *, key_env_names=None,
                         max_concurrency=None, tos_verified=None):
        """Build a pool from environment variables.

        ``key_env_names`` lists the environment variables holding
        keys (default: the vendor's single ``TIANJI_AI_KEY_<NAME>``
        variable). Empty entries and missing variables are skipped;
        a pool with no usable slot is still returned (its
        ``acquire`` reports None) so the caller can fail closed
        with ``not_configured`` instead of crashing.
        """
        upper = vendor.upper().replace("-", "_")
        if key_env_names is None:
            raw = os.environ.get(
                ENV_KEY_LIST_TEMPLATE.format(vendor=upper), ""
            )
            names = [item.strip() for item in raw.split(",") if item.strip()]
            if not names:
                names = [f"TIANJI_AI_KEY_{upper}"]
        else:
            names = list(key_env_names)
        if max_concurrency is None:
            try:
                max_concurrency = int(os.environ.get(
                    ENV_KEY_CONCURRENCY_TEMPLATE.format(vendor=upper),
                    DEFAULT_MAX_CONCURRENCY,
                ))
            except ValueError:
                max_concurrency = DEFAULT_MAX_CONCURRENCY
        max_concurrency = max(1, max_concurrency)
        if tos_verified is None:
            tos_verified = (
                os.environ.get(ENV_MULTIKEY_TOS_VERIFIED, "") == "1"
            )
        slots = []
        for name in names:
            key = os.environ.get(name, "")
            if not key:
                continue
            slots.append(ApiKeySlot(
                name=name, key=key, max_concurrency=max_concurrency,
            ))
        return cls(vendor, slots, tos_verified=tos_verified)

    def acquire(self):
        """Reserve the best available slot, or None.

        Best means: enabled, not isolated, not cooling, not
        balance-exhausted, under its concurrency cap; then lowest
        in-flight count, then highest known balance. The slot's
        in-flight count is raised before returning.
        """
        now = self._clock()
        with self._lock:
            candidates = []
            for slot in self._slots:
                if not slot.enabled:
                    continue
                if slot.health in ("isolated", "disabled_pending_tos"):
                    continue
                if slot.balance_exhausted:
                    # TJ-031.49 recovery: exhaustion parks a slot
                    # only until its cooldown (next UTC midnight
                    # grant refresh). Once that passes the slot
                    # returns to the pool automatically instead
                    # of staying exhausted forever; before then
                    # it stays parked (fail-closed).
                    if now < slot.cooldown_until:
                        continue
                    slot.balance_exhausted = False
                    slot.cooldown_until = 0.0
                    if slot.health == "exhausted":
                        slot.health = "unknown"
                if now < slot.cooldown_until:
                    continue
                if slot.in_flight >= slot.max_concurrency:
                    continue
                balance = 0.0
                if isinstance(slot.last_balance, dict):
                    raw = slot.last_balance.get("credits")
                    if isinstance(raw, (int, float)):
                        balance = float(raw)
                candidates.append((slot.in_flight, -balance, slot))
            if not candidates:
                return None
            candidates.sort(key=lambda item: (item[0], item[1]))
            slot = candidates[0][2]
            slot.in_flight += 1
            return slot

    def release(self, slot, *, success, error_code=None, balance=None):
        """Return a slot after a call, updating its health.

        ``error_code`` follows the model-client vocabulary
        (``auth``, ``rate_limit``, ``network``, ``timeout``,
        ``server``, ``invalid_response``) plus the Simular
        exhaustion codes (``insufficient_balance``,
        ``computer_time_exhausted``, ``spend_cap_reached``).
        Auth failure isolates the slot permanently (until the
        operator reconfigures); exhaustion parks it until the next
        UTC midnight; rate limits cool it for a minute; transient
        failures cool it briefly. ``balance`` (a dict, when the
        vendor reported one) refreshes the scheduling signal.
        """
        with self._lock:
            slot.in_flight = max(0, slot.in_flight - 1)
            slot.calls += 1
            if balance is not None:
                slot.last_balance = balance
            if success:
                slot.errors = 0
                slot.last_error = None
                if slot.health in ("unknown", "unhealthy", "cooling"):
                    slot.health = "healthy"
                return
            slot.errors += 1
            slot.last_error = error_code
            if error_code == "auth":
                slot.enabled = False
                slot.health = "isolated"
                slot.disabled_reason = "auth_failed"
            elif error_code in (
                "insufficient_balance", "computer_time_exhausted",
                "spend_cap_reached",
            ):
                slot.balance_exhausted = True
                slot.health = "exhausted"
                slot.cooldown_until = self._clock() + _next_utc_midnight()
            elif error_code == "rate_limit":
                slot.health = "cooling"
                slot.cooldown_until = (
                    self._clock() + RATE_LIMIT_COOLDOWN_S
                )
            else:
                slot.health = "unhealthy"
                slot.cooldown_until = (
                    self._clock() + TRANSIENT_COOLDOWN_S
                )

    def reset_exhaustion(self, slot):
        """Clear an exhaustion park (operator action after top-up)."""
        with self._lock:
            slot.balance_exhausted = False
            slot.cooldown_until = 0.0
            if slot.health == "exhausted":
                slot.health = "unknown"

    def describe(self):
        """Log-safe pool status: fingerprints only, never keys."""
        with self._lock:
            return {
                "vendor": self.vendor,
                "tos_verified": self._tos_verified,
                "slots": [slot.describe() for slot in self._slots],
            }


_POOLS = {}
_POOLS_LOCK = threading.Lock()


def get_pool(vendor, *, key_env_names=None, max_concurrency=None,
             tos_verified=None):
    """The process-wide pool for ``vendor`` (created once)."""
    with _POOLS_LOCK:
        pool = _POOLS.get(vendor)
        if pool is None:
            pool = ApiKeyPool.from_environment(
                vendor, key_env_names=key_env_names,
                max_concurrency=max_concurrency,
                tos_verified=tos_verified,
            )
            _POOLS[vendor] = pool
        return pool


def reset_pools():
    """Forget process-wide pools (tests only)."""
    with _POOLS_LOCK:
        _POOLS.clear()


__all__ = [
    "ApiKeyPool",
    "ApiKeySlot",
    "key_fingerprint",
    "get_pool",
    "reset_pools",
]
