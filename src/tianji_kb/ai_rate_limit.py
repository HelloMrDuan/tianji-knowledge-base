"""Per-user daily rate limiting for product AI calls (D4, E0449).

A NEW layer stacked on top of :mod:`ai_call_manager` -- it does
not rebuild the AI infrastructure and does not touch the manager's
authorization record gate, its per-record budget/concurrency ledger,
or its metering. A request must pass BOTH gates: this per-user rate
limit (D4) AND the manager's per-authorization-record budget and
concurrency checks. Supplier budgets stay independently controlled:
each vendor's budget lives in its own authorization record (the
manager's ledger is keyed by ``authorization_id``), and this
module's counter files carry no provider, model, or budget fields
at all -- a rate-limit reservation never consumes, transfers, or
pools any supplier budget.

Quotas (user adjudication 2026-12-06, item 7):

- per user per UTC day: 5 AI interpretations (default);
- per user per scene per UTC day: 1 AI interpretation (default);
- both adjustable through ``TIANJI_AI_RATE_LIMIT_DAILY`` and
  ``TIANJI_AI_RATE_LIMIT_PER_SCENE_DAILY`` (0 means "allow none";
  an explicitly invalid value fails closed, it never silently
  falls back to a different quota).

Anonymous user identity (no personal data, ever):

- The client generates one random UUID v4, stores it in its own
  browser storage (``localStorage`` key ``tianji-anon-id``), and
  sends it as the ``X-Tianji-Anon`` header on every
  ``POST /api/v1/ai/interpret`` call. The server never asks for,
  and never accepts, any personal identifier: no account id, no
  phone number, no birth data, no IP address is used as identity.
- The server derives the rate-limit key as the SHA-256 hex digest
  of the token (``anonymous_user_key``). Only the digest is stored
  (as the counter file name and inside the file); the raw token is
  never written to disk, never logged, and never leaves the
  request handler. The same token always yields the same key
  (stable and reproducible across restarts); different tokens
  yield different keys. Clearing browser storage yields a new
  identity by design -- there is no account to recover, and that
  is the honest anonymous contract.
- A missing, empty, or malformed token is refused fail-closed
  (``rate_limit_identity_missing``): without a stable identity the
  quota cannot be enforced, and an ephemeral per-request identity
  would make the limit meaningless.

Persistence -- verified against the real production topology
(2026-12-06, checked on the trusted machine, not assumed):

- The production api runs as ONE container (``tianji-tianji-api-1``)
  on one host; the compose service defines no replicas.
- The api container is ``read_only: true`` with only ``/tmp`` as
  tmpfs (32 MB, ephemeral) and ONE bind mount: host
  ``/data/workspace/platform-deploy/data/tianji-admin`` mounted
  read-write at ``/var/lib/tianji`` (part of the api service
  definition in ``deploy-api-db-override.yml``, so every replica
  of the service on this host mounts the same host directory).
  The web container mounts nothing. No ``TIANJI_AI_*`` variable is
  set in the running api container (AI is off; the operator sets
  the paths per run). No Redis or shared database for AI state
  exists; the only durable, container-visible, shared path is
  ``/var/lib/tianji`` (it also holds ``tianji_admin.db``).
- The counter store therefore defaults to
  ``/var/lib/tianji/ai-rate-limit`` (``TIANJI_AI_RATE_LIMIT_DIR``
  overrides it) -- the only writable durable path the api
  container has. A directory anywhere else in the container
  filesystem is read-only, so a misconfigured directory fails
  closed instead of silently losing counts.
- One JSON file per (UTC date, user digest):
  ``<dir>/<YYYY-MM-DD>/<sha256(token)>.json``, mode 0600, holding
  ``{"version": 1, "date": ..., "user": <digest>, "daily_used": n,
  "scenes": {<scene>: n}}``. The check (both caps) and the
  deduction (both counters + 1) happen in one step under an
  exclusive ``fcntl`` lock on that file -- the exact pattern of
  ``dream_real_eval.reserve_attempt`` -- so two threads, two
  processes, or two api replicas cannot both pass a stale
  read-only precheck. The write is truncated, rewritten, and
  ``fsync``-ed inside the lock. Old day directories are inert
  (quotas are per UTC day); no cleanup job is needed for
  correctness.
- Multi-instance consistency is REAL for the deployed topology:
  replicas on this host share the same bind-mounted host
  directory, and ``fcntl`` locks are mediated by the host kernel
  on the same underlying inode, so they serialize across
  containers exactly as they do across processes. Re-verified
  live on 2026-12-06: exactly ONE api container runs
  (``tianji-tianji-api-1``), no ``replicas``/``scale`` directive
  exists in any compose file, and the single bind mount is the
  one above -- so "multi-instance" today means at most two api
  processes on this one host, and the shared-directory
  serialization is the whole story.

Gap, stated honestly (not solved in this PR):

- Single-host only, stated as a boundary, not a TODO: the file
  scheme is correct ONLY on one host. Cross-host consistency
  cannot be verified on the current topology -- there is no
  second host to test against, and a single-host multi-process
  test passing does NOT prove cross-host consistency. If the api
  service is ever scaled across hosts, the counters must move
  to a shared store first (see (c) below); until then, the file
  scheme must not be described as multi-host consistent.
- If the api service is ever scaled across MULTIPLE HOSTS, file
  counters stop being shared -- there is no cross-host filesystem
  in the deployment. Alternatives, in order: (a) keep the api
  service pinned to a single host (the current topology, sufficient
  today); (b) move the counters into the admin SQLite database at
  ``/var/lib/tianji/tianji_admin.db`` -- still host-local, same
  limit; (c) introduce a shared store (Redis/Postgres) -- a new
  external service, which needs separate user authorization and is
  NOT introduced here. The store is a small, replaceable class
  (``RateLimitStore``) so the backend can be swapped later without
  changing the limiter's contract or its tests' expectations.

Global daily cap and total hard budget (anti-abuse hardening,
E0449 fix round, user adjudication 2026-12-06 item 6):

- The anonymous UUID is a client-side convenience identifier,
  not a reliable user identity: clearing browser storage or
  generating a fresh UUID yields a new identity by design, so
  per-user quotas alone cannot stop rotation abuse. The
  mitigation is two deployment-level controls that do not depend
  on identity at all: (a) a GLOBAL daily cap
  (``TIANJI_AI_RATE_LIMIT_GLOBAL_DAILY``, default 500 calls per
  UTC day across all users and scenes); (b) a TOTAL hard cap
  (``TIANJI_AI_RATE_LIMIT_TOTAL_MAX``, default 10000 calls
  cumulative since the store was created). Both are checked and
  deducted atomically with the per-user caps, under one lock
  sequence (total file, then global-daily file, then per-user
  file), so no interleaving can over-issue.
- Defaults and their reasons: 500/day is 100 users at the full
  per-user quota of 5/day -- far above the expected daily AI
  users of this niche site (single digits to tens), so
  legitimate use is essentially never affected, while rotation
  abuse is bounded to 500 calls/day (a few dollars at most at
  flash-model pricing). 10000 total is a lifetime circuit
  breaker: at roughly $0.001-$0.01 per flash call it bounds
  lifetime spend to about $10-$100, and exhaustion forces an
  operator review (check console balances, then raise the cap
  or rotate suppliers) instead of silently burning budget. At
  sustained maximum global usage (500/day) the total cap trips
  after about 20 days -- by design, not by accident. Both caps
  are adjustable by environment variable; 0 allows no calls.
- The fee dimension, stated honestly: this limiter enforces a
  CALL-count hard cap. The fee dimension is enforced by the
  manager's own per-authorization-record budget ledger (each
  record's attempt cap) and by the operator's console-side
  budget controls; the total-call cap is set so that (cap x
  worst-case per-call cost) stays within acceptable spend. A
  true fee-based cap would need per-model price data, which
  this module deliberately does not carry (its counter files
  have no vendor, model, or budget fields) -- the call-count
  cap is the enforceable proxy, not a fee meter.
- Residual rotation abuse, stated honestly (NOT eliminated):
  rotating UUIDs can still consume up to the global daily cap
  and thereby deny service to legitimate users -- the budget
  is bounded, but per-user fairness under a rotation attack is
  NOT guaranteed. No IP address is used as an identity (it is
  personal data, and this module collects none by design). If
  rotation abuse is observed, the operator can lower the global
  cap; requiring a stronger identity (e.g. account login) is a
  product decision for the user, not taken here.
- Server contract for the J-branch frontend (not this batch's
  work, but the contract is ready): the frontend generates one
  random UUID v4, stores it under ``localStorage`` key
  ``tianji-anon-id``, and sends it as the ``X-Tianji-Anon``
  header on every ``POST /api/v1/ai/interpret`` call. Until the
  J branch wires that, enabled-state calls without the header
  are refused 422 by design (``rate_limit_identity_missing``).
- Crash consistency: the three counters are updated under one
  lock sequence, but a crash between the file writes can leave
  a small drift, bounded by the number of requests in flight
  during the crash. The per-user caps are never exceeded by
  this drift (the per-user check and its write happen inside
  the same locked step); the global/total counters can at most
  be under-counted by the in-flight requests, never
  over-counted past their caps by more than that bound.

Degradation -- fail-closed (the codebase's convention):

- The authorization gate is fail-closed everywhere it matters:
  ``dream_real_eval.reserve_attempt`` refuses on a missing,
  unreadable, or malformed claim file
  (``authorization_claim_missing`` /
  ``authorization_claim_invalid``), and
  ``ai_call_manager.validate_authorization_record`` rejects a
  record missing its attempt cap rather than defaulting to
  unlimited. This limiter follows the same rule: any counter-store
  failure (directory cannot be created, file cannot be opened or
  locked, file is malformed, write fails) or any invalid limiter
  configuration refuses the request with
  ``rate_limit_unavailable`` and no model call is made. A denied
  request consumes no quota. A malformed counter file is NEVER
  auto-reset -- resetting it would let a quota be evaded by
  corrupting the file, exactly as a malformed claim is refused
  rather than re-issued. (The one deliberate exception in the
  codebase is metering's best-effort JSONL append, which swallows
  ``OSError`` -- but metering is not a gate; this limiter is, so
  it follows the gate convention, not the metering one.)
- A reserved request is charged even if the model call later
  fails, matching the manager's attempt accounting
  (``_AttemptGuard.settle`` books the worst-case reserve on
  failure, never zero): the limit counts requests accepted, not
  successful interpretations.
"""
import fcntl
import hashlib
import json
import os
import re
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

ENV_RATE_LIMIT_DIR = "TIANJI_AI_RATE_LIMIT_DIR"
ENV_DAILY_LIMIT = "TIANJI_AI_RATE_LIMIT_DAILY"
ENV_PER_SCENE_DAILY_LIMIT = "TIANJI_AI_RATE_LIMIT_PER_SCENE_DAILY"
ENV_GLOBAL_DAILY_LIMIT = "TIANJI_AI_RATE_LIMIT_GLOBAL_DAILY"
ENV_TOTAL_MAX = "TIANJI_AI_RATE_LIMIT_TOTAL_MAX"

DEFAULT_DAILY_LIMIT = 5
DEFAULT_PER_SCENE_DAILY_LIMIT = 1
DEFAULT_GLOBAL_DAILY_LIMIT = 500
DEFAULT_TOTAL_MAX = 10000
DEFAULT_RATE_LIMIT_DIR = "/var/lib/tianji/ai-rate-limit"

# Counter-file layout under the store directory. The names are
# chosen so they can never collide with a per-user day directory
# (``YYYY-MM-DD``) or a per-user counter file (64 hex digits +
# ``.json``): the global-daily file lives in a ``_global``
# directory, the cumulative total in a single ``_total.json``.
_GLOBAL_DIRNAME = "_global"
_TOTAL_FILENAME = "_total.json"

MAX_TOKEN_LENGTH = 128
_SCENE_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$")


class RateLimitError(ValueError):
    """A rate-limit check failed. ``code`` names the failure.

    Codes: ``rate_limit_identity_missing`` (no usable anonymous
    token), ``rate_limit_daily_exceeded`` (per-user daily cap),
    ``rate_limit_scene_exceeded`` (per-user per-scene daily cap),
    ``rate_limit_global_daily_exceeded`` (global daily cap across
    all users), ``rate_limit_hard_budget_exceeded`` (cumulative
    total hard cap -- all AI calls refused), ``rate_limit_unavailable``
    (counter store or configuration failure -- fail-closed, no
    call is made).
    """

    def __init__(self, code, message=""):
        self.code = code
        super().__init__(message or code)


@dataclass(frozen=True)
class RateLimitConfig:
    """Quotas and store location for the D4 limiter.

    ``daily_limit`` is the per-user per-UTC-day cap,
    ``per_scene_daily_limit`` the per-user per-scene per-UTC-day
    cap (0 allows none); ``global_daily_limit`` is the cap on ALL
    calls per UTC day across every user and scene (the anti-abuse
    bound on UUID rotation); ``total_max`` is the cumulative
    lifetime hard cap -- once the store has served that many
    calls in total, every further call is refused until the
    operator raises it (0 allows none); ``store_dir`` is where
    counter files live. Defaults are the adjudicated quotas
    (5 / 1) plus the hardening defaults (500 / 10000, reasons in
    the module docstring).
    """

    daily_limit: int = DEFAULT_DAILY_LIMIT
    per_scene_daily_limit: int = DEFAULT_PER_SCENE_DAILY_LIMIT
    global_daily_limit: int = DEFAULT_GLOBAL_DAILY_LIMIT
    total_max: int = DEFAULT_TOTAL_MAX
    store_dir: Path = Path(DEFAULT_RATE_LIMIT_DIR)

    @classmethod
    def from_environment(cls):
        """Read the config from the environment.

        Unset variables keep the adjudicated defaults. An
        explicitly invalid value (not an integer, or negative)
        raises :class:`RateLimitError` with code
        ``rate_limit_unavailable`` -- fail-closed, never a silent
        fallback to a different quota.
        """
        return cls(
            daily_limit=_parse_limit(
                os.environ.get(ENV_DAILY_LIMIT),
                DEFAULT_DAILY_LIMIT,
                ENV_DAILY_LIMIT,
            ),
            per_scene_daily_limit=_parse_limit(
                os.environ.get(ENV_PER_SCENE_DAILY_LIMIT),
                DEFAULT_PER_SCENE_DAILY_LIMIT,
                ENV_PER_SCENE_DAILY_LIMIT,
            ),
            global_daily_limit=_parse_limit(
                os.environ.get(ENV_GLOBAL_DAILY_LIMIT),
                DEFAULT_GLOBAL_DAILY_LIMIT,
                ENV_GLOBAL_DAILY_LIMIT,
            ),
            total_max=_parse_limit(
                os.environ.get(ENV_TOTAL_MAX),
                DEFAULT_TOTAL_MAX,
                ENV_TOTAL_MAX,
            ),
            store_dir=Path(
                os.environ.get(ENV_RATE_LIMIT_DIR, "").strip()
                or DEFAULT_RATE_LIMIT_DIR
            ),
        )


def _parse_limit(raw, default, name):
    if raw is None or raw == "":
        return default
    try:
        value = int(raw.strip(), 10)
    except (ValueError, AttributeError) as error:
        raise RateLimitError(
            "rate_limit_unavailable",
            f"{name} is not an integer: {raw!r}",
        ) from error
    if value < 0:
        raise RateLimitError(
            "rate_limit_unavailable",
            f"{name} must be >= 0, got {value}",
        )
    return value


def anonymous_user_key(token):
    """Derive the stable rate-limit key for an anonymous token.

    The key is the SHA-256 hex digest of the token. The raw token
    is never stored or logged; only the digest is used (as the
    counter file name and inside the file). Raises
    :class:`RateLimitError` with code
    ``rate_limit_identity_missing`` for a missing, empty, or
    malformed token -- without a stable identity the quota cannot
    be enforced, so the request is refused rather than given an
    ephemeral identity that would make the limit meaningless.
    """
    if not isinstance(token, str) or not token:
        raise RateLimitError(
            "rate_limit_identity_missing",
            "no anonymous token supplied",
        )
    if len(token) > MAX_TOKEN_LENGTH or any(
        char.isspace() or ord(char) < 0x20 for char in token
    ):
        raise RateLimitError(
            "rate_limit_identity_missing",
            "anonymous token is malformed",
        )
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _validate_scene(scene):
    if not isinstance(scene, str) or not _SCENE_NAME.fullmatch(scene):
        raise ValueError(f"invalid AI scene for rate limiting: {scene!r}")
    return scene


def _validate_counter(record, *, date_str, user_key):
    """Validate a counter file's parsed JSON (fail-closed).

    Returns ``(daily_used, scenes)``. Any shape violation raises
    :class:`RateLimitError` with code ``rate_limit_unavailable``:
    a malformed counter is refused, never auto-reset.
    """
    invalid = RateLimitError(
        "rate_limit_unavailable",
        "rate-limit counter file is malformed",
    )
    if not isinstance(record, dict):
        raise invalid
    if set(record) != {"version", "date", "user", "daily_used", "scenes"}:
        raise invalid
    if record.get("version") != 1:
        raise invalid
    if record.get("date") != date_str or record.get("user") != user_key:
        raise invalid
    daily_used = record.get("daily_used")
    if type(daily_used) is not int or daily_used < 0:
        raise invalid
    scenes = record.get("scenes")
    if not isinstance(scenes, dict):
        raise invalid
    for name, used in scenes.items():
        if (
            not isinstance(name, str)
            or type(used) is not int
            or used < 0
        ):
            raise invalid
    return daily_used, scenes


def _validate_global_counter(record, *, date_str):
    """Validate a global-daily counter file (fail-closed).

    Returns the ``used`` count. Any shape violation raises
    :class:`RateLimitError` with code ``rate_limit_unavailable``:
    a malformed counter is refused, never auto-reset.
    """
    invalid = RateLimitError(
        "rate_limit_unavailable",
        "rate-limit global counter file is malformed",
    )
    if not isinstance(record, dict):
        raise invalid
    if set(record) != {"version", "date", "kind", "used"}:
        raise invalid
    if record.get("version") != 1 or record.get("kind") != "global_daily":
        raise invalid
    if record.get("date") != date_str:
        raise invalid
    used = record.get("used")
    if type(used) is not int or used < 0:
        raise invalid
    return used


def _validate_total_counter(record):
    """Validate the cumulative total counter file (fail-closed).

    Returns the ``used`` count. Any shape violation raises
    :class:`RateLimitError` with code ``rate_limit_unavailable``.
    """
    invalid = RateLimitError(
        "rate_limit_unavailable",
        "rate-limit total counter file is malformed",
    )
    if not isinstance(record, dict):
        raise invalid
    if set(record) != {"version", "kind", "used"}:
        raise invalid
    if record.get("version") != 1 or record.get("kind") != "total":
        raise invalid
    used = record.get("used")
    if type(used) is not int or used < 0:
        raise invalid
    return used


class RateLimitStore:
    """File-backed per-user daily counter store.

    One JSON file per (UTC date, user digest) under the store
    directory, plus one global-daily counter per UTC date and one
    cumulative total counter (see the module docstring for the
    layout and the anti-abuse rationale). Every read-modify-write
    runs under an exclusive ``fcntl`` lock on that file, so
    threads, processes, and api replicas sharing the directory
    cannot over-issue. The store holds no vendor, model, or
    budget state: supplier budgets stay in the manager's own
    authorization ledger.
    """

    def __init__(self, directory, *, config=None):
        self._directory = Path(directory)
        self._config = config or RateLimitConfig(
            store_dir=self._directory
        )

    @classmethod
    def from_environment(cls):
        """Build a store from the environment configuration."""
        config = RateLimitConfig.from_environment()
        return cls(config.store_dir, config=config)

    @property
    def config(self):
        return self._config

    def _day_dir(self, date_str):
        day_dir = self._directory / date_str
        try:
            day_dir.mkdir(parents=True, exist_ok=True)
        except OSError as error:
            raise RateLimitError(
                "rate_limit_unavailable",
                f"cannot create the rate-limit directory {day_dir}: {error}",
            ) from error
        return day_dir

    def _counter_path(self, user_key, date_str):
        return self._day_dir(date_str) / f"{user_key}.json"

    def _global_path(self, date_str):
        global_dir = self._directory / _GLOBAL_DIRNAME
        try:
            global_dir.mkdir(parents=True, exist_ok=True)
        except OSError as error:
            raise RateLimitError(
                "rate_limit_unavailable",
                f"cannot create the rate-limit directory {global_dir}: "
                f"{error}",
            ) from error
        return global_dir / f"{date_str}.json"

    def _total_path(self):
        try:
            self._directory.mkdir(parents=True, exist_ok=True)
        except OSError as error:
            raise RateLimitError(
                "rate_limit_unavailable",
                f"cannot create the rate-limit directory "
                f"{self._directory}: {error}",
            ) from error
        return self._directory / _TOTAL_FILENAME

    def _open_exclusive(self, path):
        """Open a counter file and take its exclusive lock."""
        try:
            fd = os.open(path, os.O_RDWR | os.O_CREAT, 0o600)
        except OSError as error:
            raise RateLimitError(
                "rate_limit_unavailable",
                f"cannot open the rate-limit counter {path}: {error}",
            ) from error
        try:
            fcntl.flock(fd, fcntl.LOCK_EX)
        except OSError as error:
            os.close(fd)
            raise RateLimitError(
                "rate_limit_unavailable",
                f"cannot lock the rate-limit counter {path}: {error}",
            ) from error
        return fd

    def _read_record_locked(self, fd):
        """Read one JSON record from a locked counter file.

        An empty file is a fresh counter (``None``). Malformed
        content fails closed -- never auto-reset.
        """
        chunks = []
        while True:
            chunk = os.read(fd, 65536)
            if not chunk:
                break
            chunks.append(chunk)
        raw = b"".join(chunks)
        if not raw:
            return None
        try:
            return json.loads(raw.decode("utf-8"))
        except (ValueError, UnicodeDecodeError) as error:
            raise RateLimitError(
                "rate_limit_unavailable",
                "rate-limit counter file is not valid JSON",
            ) from error

    def _write_record_locked(self, fd, record):
        payload = (
            json.dumps(record, ensure_ascii=False, indent=2) + "\n"
        ).encode("utf-8")
        os.lseek(fd, 0, os.SEEK_SET)
        os.ftruncate(fd, 0)
        view = memoryview(payload)
        while view:
            written = os.write(fd, view)
            view = view[written:]
        os.fsync(fd)

    def _read_total_locked(self, fd):
        record = self._read_record_locked(fd)
        if record is None:
            return 0
        return _validate_total_counter(record)

    def _write_total_locked(self, fd, *, used):
        self._write_record_locked(
            fd, {"version": 1, "kind": "total", "used": used}
        )

    def _read_global_locked(self, fd, *, date_str):
        record = self._read_record_locked(fd)
        if record is None:
            return 0
        return _validate_global_counter(record, date_str=date_str)

    def _write_global_locked(self, fd, *, date_str, used):
        self._write_record_locked(
            fd,
            {
                "version": 1,
                "date": date_str,
                "kind": "global_daily",
                "used": used,
            },
        )

    def _read_shared(self, path):
        """Read a counter read-only under a shared lock.

        Returns the parsed record, or ``None`` when the file is
        absent or empty (full quota). Malformed content fails
        closed. Never creates a file.
        """
        try:
            fd = os.open(path, os.O_RDONLY)
        except FileNotFoundError:
            return None
        except OSError as error:
            raise RateLimitError(
                "rate_limit_unavailable",
                f"cannot open the rate-limit counter {path}: {error}",
            ) from error
        try:
            fcntl.flock(fd, fcntl.LOCK_SH)
            try:
                return self._read_record_locked(fd)
            finally:
                fcntl.flock(fd, fcntl.LOCK_UN)
        finally:
            os.close(fd)

    def _read_locked(self, fd, *, date_str, user_key):
        """Read and validate the counter under the held lock.

        An empty file is a fresh counter (zero usage). Returns
        ``(daily_used, scenes)``.
        """
        chunks = []
        while True:
            chunk = os.read(fd, 65536)
            if not chunk:
                break
            chunks.append(chunk)
        raw = b"".join(chunks)
        if not raw:
            return 0, {}
        try:
            record = json.loads(raw.decode("utf-8"))
        except (ValueError, UnicodeDecodeError) as error:
            raise RateLimitError(
                "rate_limit_unavailable",
                "rate-limit counter file is not valid JSON",
            ) from error
        return _validate_counter(record, date_str=date_str, user_key=user_key)

    def _write_locked(self, fd, *, date_str, user_key, daily_used, scenes):
        payload = (
            json.dumps(
                {
                    "version": 1,
                    "date": date_str,
                    "user": user_key,
                    "daily_used": daily_used,
                    "scenes": scenes,
                },
                ensure_ascii=False,
                indent=2,
            )
            + "\n"
        ).encode("utf-8")
        os.lseek(fd, 0, os.SEEK_SET)
        os.ftruncate(fd, 0)
        view = memoryview(payload)
        while view:
            written = os.write(fd, view)
            view = view[written:]
        os.fsync(fd)

    def check_and_reserve(self, *, user_token, scene, now=None):
        """Atomically check all three caps and reserve one call.

        The total hard cap, the global daily cap, and the per-user
        caps are checked and deducted in one step, under one lock
        sequence (total file, then global-daily file, then the
        per-user file -- the order is fixed everywhere and no code
        path ever takes them in another order, so there is no
        deadlock). A denial at any cap consumes nothing anywhere.
        Returns ``{"daily_remaining": int, "scene_remaining": int,
        "global_remaining": int, "total_remaining": int,
        "date": str}`` after the reservation. Raises
        :class:`RateLimitError` when the identity is unusable, when
        any cap is already exhausted, or when a counter store fails
        (fail-closed). ``now`` is an injectable UTC instant for
        tests; naive values are read as UTC, matching the
        codebase's ``_parse_time`` rule.
        """
        user_key = anonymous_user_key(user_token)
        _validate_scene(scene)
        instant = now or datetime.now(timezone.utc)
        if instant.tzinfo is None:
            instant = instant.replace(tzinfo=timezone.utc)
        date_str = instant.date().isoformat()
        total_path = self._total_path()
        global_path = self._global_path(date_str)
        user_path = self._counter_path(user_key, date_str)
        total_fd = global_fd = user_fd = None
        try:
            total_fd = self._open_exclusive(total_path)
            total_used = self._read_total_locked(total_fd)
            if total_used >= self._config.total_max:
                raise RateLimitError(
                    "rate_limit_hard_budget_exceeded",
                    f"total AI call budget {self._config.total_max} "
                    "already reached",
                )
            global_fd = self._open_exclusive(global_path)
            global_used = self._read_global_locked(
                global_fd, date_str=date_str
            )
            if global_used >= self._config.global_daily_limit:
                raise RateLimitError(
                    "rate_limit_global_daily_exceeded",
                    f"global daily AI limit "
                    f"{self._config.global_daily_limit} already reached",
                )
            user_fd = self._open_exclusive(user_path)
            daily_used, scenes = self._read_locked(
                user_fd, date_str=date_str, user_key=user_key
            )
            if daily_used >= self._config.daily_limit:
                raise RateLimitError(
                    "rate_limit_daily_exceeded",
                    f"daily AI limit {self._config.daily_limit} "
                    "already reached",
                )
            scene_used = scenes.get(scene, 0)
            if scene_used >= self._config.per_scene_daily_limit:
                raise RateLimitError(
                    "rate_limit_scene_exceeded",
                    f"per-scene daily AI limit "
                    f"{self._config.per_scene_daily_limit} already "
                    f"reached for scene {scene!r}",
                )
            total_used += 1
            global_used += 1
            daily_used += 1
            scenes = dict(scenes)
            scenes[scene] = scene_used + 1
            self._write_total_locked(total_fd, used=total_used)
            self._write_global_locked(
                global_fd, date_str=date_str, used=global_used
            )
            self._write_locked(
                user_fd,
                date_str=date_str,
                user_key=user_key,
                daily_used=daily_used,
                scenes=scenes,
            )
            return {
                "daily_remaining": (
                    self._config.daily_limit - daily_used
                ),
                "scene_remaining": (
                    self._config.per_scene_daily_limit
                    - scenes[scene]
                ),
                "global_remaining": (
                    self._config.global_daily_limit - global_used
                ),
                "total_remaining": self._config.total_max - total_used,
                "date": date_str,
            }
        finally:
            for fd in (user_fd, global_fd, total_fd):
                if fd is not None:
                    try:
                        fcntl.flock(fd, fcntl.LOCK_UN)
                    finally:
                        os.close(fd)

    def refund(self, *, user_token, scene, now=None):
        """Give back one reservation (TJ-031.53).

        The API layer reserves before the interpretation
        judgement runs; when that judgement refuses without any
        model call (``model_calls == 0``) the reservation is
        refunded so a refused request consumes no quota. All
        three counters are decremented atomically under the same
        fixed lock order as :meth:`check_and_reserve`, floored at
        zero (a refund can never mint quota). Returns the
        remaining-quota dict after the refund.
        """
        user_key = anonymous_user_key(user_token)
        _validate_scene(scene)
        instant = now or datetime.now(timezone.utc)
        if instant.tzinfo is None:
            instant = instant.replace(tzinfo=timezone.utc)
        date_str = instant.date().isoformat()
        total_fd = global_fd = user_fd = None
        try:
            total_fd = self._open_exclusive(self._total_path())
            total_used = max(
                0, self._read_total_locked(total_fd) - 1
            )
            global_fd = self._open_exclusive(
                self._global_path(date_str)
            )
            global_used = max(
                0,
                self._read_global_locked(
                    global_fd, date_str=date_str
                ) - 1,
            )
            user_fd = self._open_exclusive(
                self._counter_path(user_key, date_str)
            )
            daily_used, scenes = self._read_locked(
                user_fd, date_str=date_str, user_key=user_key
            )
            daily_used = max(0, daily_used - 1)
            scenes = dict(scenes)
            scenes[scene] = max(0, scenes.get(scene, 0) - 1)
            self._write_total_locked(total_fd, used=total_used)
            self._write_global_locked(
                global_fd, date_str=date_str, used=global_used
            )
            self._write_locked(
                user_fd,
                date_str=date_str,
                user_key=user_key,
                daily_used=daily_used,
                scenes=scenes,
            )
            return {
                "daily_remaining": (
                    self._config.daily_limit - daily_used
                ),
                "scene_remaining": (
                    self._config.per_scene_daily_limit
                    - scenes[scene]
                ),
                "global_remaining": (
                    self._config.global_daily_limit - global_used
                ),
                "total_remaining": self._config.total_max - total_used,
                "date": date_str,
            }
        finally:
            for fd in (user_fd, global_fd, total_fd):
                if fd is not None:
                    try:
                        fcntl.flock(fd, fcntl.LOCK_UN)
                    finally:
                        os.close(fd)

    def remaining(self, *, user_token, scene, now=None):
        """Read the remaining quota without consuming anything.

        Returns ``daily_remaining``, ``scene_remaining``,
        ``global_remaining`` (all-users daily cap),
        ``total_remaining`` (cumulative hard budget), and
        ``date``. A missing counter file means the full quota is
        available. A malformed counter file fails closed with
        ``rate_limit_unavailable``. No file is created by a read.
        """
        user_key = anonymous_user_key(user_token)
        _validate_scene(scene)
        instant = now or datetime.now(timezone.utc)
        if instant.tzinfo is None:
            instant = instant.replace(tzinfo=timezone.utc)
        date_str = instant.date().isoformat()
        path = self._directory / date_str / f"{user_key}.json"
        try:
            fd = os.open(path, os.O_RDONLY)
        except FileNotFoundError:
            daily_remaining = self._config.daily_limit
            scene_remaining = self._config.per_scene_daily_limit
        except OSError as error:
            raise RateLimitError(
                "rate_limit_unavailable",
                f"cannot open the rate-limit counter {path}: {error}",
            ) from error
        else:
            try:
                fcntl.flock(fd, fcntl.LOCK_SH)
                try:
                    daily_used, scenes = self._read_locked(
                        fd, date_str=date_str, user_key=user_key
                    )
                finally:
                    fcntl.flock(fd, fcntl.LOCK_UN)
            finally:
                os.close(fd)
            daily_remaining = self._config.daily_limit - daily_used
            scene_remaining = (
                self._config.per_scene_daily_limit
                - scenes.get(scene, 0)
            )
        global_record = self._read_shared(
            self._directory / _GLOBAL_DIRNAME / f"{date_str}.json"
        )
        global_used = (
            0
            if global_record is None
            else _validate_global_counter(global_record, date_str=date_str)
        )
        total_record = self._read_shared(
            self._directory / _TOTAL_FILENAME
        )
        total_used = (
            0 if total_record is None
            else _validate_total_counter(total_record)
        )
        return {
            "daily_remaining": daily_remaining,
            "scene_remaining": scene_remaining,
            "global_remaining": (
                self._config.global_daily_limit - global_used
            ),
            "total_remaining": self._config.total_max - total_used,
            "date": date_str,
        }
