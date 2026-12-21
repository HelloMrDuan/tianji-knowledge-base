"""Server-side metering for AI calls (TJ-031.20, E0428).

Records counts, tokens, latency, error type and estimated cost per
call -- and nothing else. Prompts and responses are NEVER stored
here, never written to a log, and never leave the server: a metering
row carries only the provider, the model, token counts, latency in
milliseconds, the error code (if any), the estimated cost in the
vendor's own unit, and the quota kind (free vs paid).

Storage is an in-memory list by default. When the operator sets
``TIANJI_AI_METER_PATH`` to a server-side path, rows are also
appended as JSONL to that file (created mode 0600); the path must
never point inside the public repository. The file is append-only
from this module's point of view and is never read back by it.

Cost is an estimate from the vendor's published rates and the
vendor-reported (or, when absent, zero) token usage; the vendor
bills its own token count, so the estimate is a planning figure,
not a billing guarantee. Vendors without published rates record
``cost`` as None.
"""
import json
import os
import threading
import time
from dataclasses import dataclass, field

ENV_METER_PATH = "TIANJI_AI_METER_PATH"


@dataclass(frozen=True)
class MeterRecord:
    """One metered AI call. No prompt or response text, ever.

    The Simular fields are optional and vendor-reported: cache
    tokens, the vendor's own ``cost_usd`` for the task, the actual
    underlying model (``usage.byModel``), the desensitised
    credential fingerprint, the vendor session id, and the model
    call count. ``cost_usd`` is the vendor's live guide, not the
    billing figure, and a reported 0 with tokens consumed is
    unknown cost, never free (see ``ai_simular``).
    """

    provider: str
    model: str
    prompt_tokens: int
    completion_tokens: int
    latency_ms: int
    error: str | None
    cost: float | None
    cost_unit: str
    quota_kind: str
    timestamp: float = field(default_factory=time.time)
    cache_read_tokens: int = 0
    cache_write_tokens: int = 0
    cost_usd: float | None = None
    actual_model: str | None = None
    key_fingerprint: str | None = None
    session_id: str | None = None
    model_calls: int = 0
    # TJ-031.53 audit completeness: every row states its outcome
    # explicitly and whether its cost is actually known. Unknown
    # cost (cost None) is never summarised as free/zero.
    outcome: str = "error"
    cost_known: bool = False


def estimate_cost(provider, prompt_tokens, completion_tokens):
    """Estimated cost in the vendor's own unit, or None.

    AMD Token Factory: 0.14 / 0.28 pts per 1M input / output tokens
    (connector docs). Simular: no published per-token rate exists,
    so the cost is unknown rather than invented -- the vendor's
    own per-task ``cost_usd`` is recorded from usage instead (see
    ``record_metered_call``). Every other vendor: no published
    rate on record, so the cost is unknown rather than invented.
    """
    if provider == "amd-token-factory":
        return (
            prompt_tokens * 0.14 / 1_000_000
            + completion_tokens * 0.28 / 1_000_000
        )
    return None


def cost_unit_for(provider):
    if provider == "amd-token-factory":
        return "pts"
    if provider == "internai-duanyan":
        return "mo"
    if provider == "simular":
        return "usd"
    if provider in ("qiniu", "zhipu-glm"):
        return "cny"
    return "unknown"


class MeterStore:
    """Thread-safe in-memory metering store, optionally JSONL-backed."""

    def __init__(self, path=None):
        self._records = []
        self._lock = threading.Lock()
        self._path = path

    @classmethod
    def from_environment(cls):
        return cls(path=os.environ.get(ENV_METER_PATH) or None)

    def record(self, record):
        """Append one metering row (in memory, plus JSONL when set)."""
        if not isinstance(record, MeterRecord):
            raise ValueError("MeterStore.record expects a MeterRecord")
        row = {
            "timestamp": record.timestamp,
            "provider": record.provider,
            "model": record.model,
            "prompt_tokens": record.prompt_tokens,
            "completion_tokens": record.completion_tokens,
            "latency_ms": record.latency_ms,
            "error": record.error,
            "cost": record.cost,
            "cost_unit": record.cost_unit,
            "quota_kind": record.quota_kind,
            "cache_read_tokens": record.cache_read_tokens,
            "cache_write_tokens": record.cache_write_tokens,
            "cost_usd": record.cost_usd,
            "actual_model": record.actual_model,
            "key_fingerprint": record.key_fingerprint,
            "session_id": record.session_id,
            "model_calls": record.model_calls,
            "outcome": record.outcome,
            "cost_known": record.cost_known,
        }
        with self._lock:
            self._records.append(record)
            if self._path:
                self._append_row(row)
        return record

    def _append_row(self, row):
        line = json.dumps(row, ensure_ascii=False) + "\n"
        try:
            fd = os.open(
                self._path, os.O_CREAT | os.O_APPEND | os.O_WRONLY, 0o600
            )
        except OSError:
            return
        try:
            os.write(fd, line.encode("utf-8"))
        except OSError:
            pass
        finally:
            os.close(fd)

    def records(self):
        with self._lock:
            return list(self._records)

    def summary(self):
        """Totals only: calls, tokens, errors, cost per provider."""
        with self._lock:
            rows = list(self._records)
        total = len(rows)
        by_provider = {}
        for row in rows:
            entry = by_provider.setdefault(
                row.provider,
                {
                    "calls": 0,
                    "prompt_tokens": 0,
                    "completion_tokens": 0,
                    "errors": 0,
                    "cost": 0.0,
                    "cost_unit": cost_unit_for(row.provider),
                    "quota_kind": row.quota_kind,
                    "cache_read_tokens": 0,
                    "cache_write_tokens": 0,
                    "cost_usd": 0.0,
                    "model_calls": 0,
                    "unknown_cost_calls": 0,
                },
            )
            entry["calls"] += 1
            entry["prompt_tokens"] += row.prompt_tokens
            entry["completion_tokens"] += row.completion_tokens
            if row.error:
                entry["errors"] += 1
            if row.cost is not None:
                entry["cost"] += row.cost
            if not row.cost_known:
                entry["unknown_cost_calls"] += 1
            entry["cache_read_tokens"] += row.cache_read_tokens
            entry["cache_write_tokens"] += row.cache_write_tokens
            if row.cost_usd is not None:
                entry["cost_usd"] += row.cost_usd
            entry["model_calls"] += row.model_calls
        return {
            "calls": total,
            "errors": sum(1 for row in rows if row.error),
            "prompt_tokens": sum(row.prompt_tokens for row in rows),
            "completion_tokens": sum(
                row.completion_tokens for row in rows
            ),
            "cache_read_tokens": sum(
                row.cache_read_tokens for row in rows
            ),
            "cache_write_tokens": sum(
                row.cache_write_tokens for row in rows
            ),
            "cost_usd": sum(
                row.cost_usd for row in rows
                if row.cost_usd is not None
            ),
            "model_calls": sum(row.model_calls for row in rows),
            "unknown_cost_calls": sum(
                1 for row in rows if not row.cost_known
            ),
            "by_provider": by_provider,
        }


_DEFAULT_STORE = MeterStore.from_environment()


def get_meter_store():
    """The process-wide metering store."""
    return _DEFAULT_STORE


def record_metered_call(
    *, provider, model, prompt_tokens, completion_tokens,
    latency_ms, error, quota_kind, store=None,
    cache_read_tokens=0, cache_write_tokens=0, cost_usd=None,
    actual_model=None, key_fingerprint=None, session_id=None,
    model_calls=0,
):
    """Build and store one metering row from a call's outcome.

    The Simular keyword arguments carry the vendor-reported
    per-task accounting (cache tokens, ``cost_usd``, the actual
    underlying model, the desensitised credential fingerprint,
    the vendor session id, the model call count). They default
    to unknown/zero for vendors that do not report them.
    """
    estimated = estimate_cost(
        provider, prompt_tokens or 0, completion_tokens or 0
    )
    record = MeterRecord(
        provider=provider,
        model=model,
        prompt_tokens=max(0, int(prompt_tokens or 0)),
        completion_tokens=max(0, int(completion_tokens or 0)),
        latency_ms=max(0, int(latency_ms or 0)),
        error=error,
        cost=estimated,
        cost_unit=cost_unit_for(provider),
        quota_kind=quota_kind,
        cache_read_tokens=max(0, int(cache_read_tokens or 0)),
        cache_write_tokens=max(0, int(cache_write_tokens or 0)),
        cost_usd=(
            float(cost_usd) if isinstance(cost_usd, (int, float))
            and not isinstance(cost_usd, bool) and cost_usd >= 0
            else None
        ),
        actual_model=(
            actual_model if isinstance(actual_model, str) else None
        ),
        key_fingerprint=(
            key_fingerprint if isinstance(key_fingerprint, str)
            else None
        ),
        session_id=(
            session_id if isinstance(session_id, str) else None
        ),
        model_calls=max(0, int(model_calls or 0)),
        outcome="error" if error else "success",
        # Known only when a rate-based estimate exists or the
        # vendor reported a positive costUsd. A reported 0 with
        # tokens consumed is rounded/unknown, never free.
        cost_known=(
            estimated is not None
            or (
                isinstance(cost_usd, (int, float))
                and not isinstance(cost_usd, bool)
                and cost_usd > 0
            )
        ),
    )
    return (store or _DEFAULT_STORE).record(record)
