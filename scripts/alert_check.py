#!/usr/bin/env python3
"""TJ-031.52: minimal alerting loop (audit P1: zero alert channel).

Read-only event detection + optional webhook delivery. The webhook URL
comes from TIANJI_ALERT_WEBHOOK_URL and is unset by default, in which
case this script makes ZERO outbound calls. Payloads carry only the
event type, timestamp and threshold/observed values -- never birth
data, secrets or user content. Same-type events are deduplicated for
6 hours via a small JSON state file. Delivery failure is logged and
never blocks the caller (exit code stays 0); at most one retry.

TJ-031.56: historical baseline. Cumulative counters (retention log
hits, quarantine entries, accept-failed markers) plus the low-space /
health state at ack time are recorded in a human-readable JSON
baseline file (--ack-baseline, TIANJI_ALERT_BASELINE_STATE). Normal
runs only trigger on increments beyond the baseline, so historical
events no longer repeat every round. When a baseline path is
configured but the file is missing or corrupt, the run is fail-closed:
it logs one baseline-missing record and sends nothing. Nothing is
ever deleted; payload fields are unchanged.
"""
import argparse
import datetime
import json
import os
import shutil
import sys
import urllib.error
import urllib.request

DEDUP_SECONDS = 6 * 3600
DEFAULT_LOW_SPACE_BYTES = 2 * 1024 ** 3
RETENTION_RESULTS = ("RETENTION_ARCHIVE_FAILED", "RETENTION_QUARANTINED")


def _now():
    return datetime.datetime.now(datetime.timezone.utc)


def detect_retention(log_path, quarantine_dir):
    """Retention archive failure in the deploy log, or quarantine entries."""
    hits = 0
    if log_path and os.path.isfile(log_path):
        with open(log_path, "r", encoding="utf-8", errors="replace") as fh:
            for line in fh:
                if any(r in line for r in RETENTION_RESULTS):
                    hits += 1
    quarantined = 0
    if quarantine_dir and os.path.isdir(quarantine_dir):
        quarantined = len([n for n in os.listdir(quarantine_dir)
                           if not n.endswith(".json")])
    if hits or quarantined:
        return {"log_hits": hits, "quarantine_entries": quarantined}
    return None


def detect_low_space(path, threshold_bytes):
    try:
        free = shutil.disk_usage(path).free
    except OSError:
        return None
    if free < threshold_bytes:
        return {"path": path, "free_bytes": free,
                "threshold_bytes": threshold_bytes}
    return None


def detect_accept_failed(state_dir):
    if not state_dir or not os.path.isdir(state_dir):
        return None
    markers = sorted(n for n in os.listdir(state_dir)
                     if n.startswith("accept-failed-"))
    if markers:
        return {"markers": len(markers)}
    return None


def _fetch_json(url, timeout=5):
    with urllib.request.urlopen(url, timeout=timeout) as resp:
        return resp.status, json.loads(resp.read(65536) or b"{}")


def detect_health(health_url, ai_status_url, expected_ai_enabled=False,
                  fetch=_fetch_json):
    problems = []
    if health_url:
        try:
            status, _ = fetch(health_url)
            if status != 200:
                problems.append("health_status_%s" % status)
        except Exception:
            problems.append("health_unreachable")
    if ai_status_url:
        try:
            status, payload = fetch(ai_status_url)
            if status != 200:
                problems.append("ai_status_%s" % status)
            elif payload.get("ai_enabled") is not expected_ai_enabled:
                problems.append("ai_enabled_mismatch")
        except Exception:
            problems.append("ai_status_unreachable")
    if problems:
        return {"problems": problems}
    return None


def collect_events(cfg, fetch=_fetch_json):
    checks = (
        ("retention_failed",
         detect_retention(cfg.get("log_path"), cfg.get("quarantine_dir"))),
        ("low_space",
         detect_low_space(cfg.get("space_path", "/data"),
                          cfg.get("low_space_bytes",
                                  DEFAULT_LOW_SPACE_BYTES))),
        ("accept_failed", detect_accept_failed(cfg.get("state_dir"))),
        ("health", detect_health(cfg.get("health_url"),
                                 cfg.get("ai_status_url"),
                                 cfg.get("expected_ai_enabled", False),
                                 fetch=fetch)),
    )
    return [{"event": name, "ts": _now().isoformat(), "detail": detail}
            for name, detail in checks if detail is not None]


def counts_from_events(events):
    """Four-class counters for the baseline file (absent event = zero)."""
    counts = {"retention_log_hits": 0, "quarantine_entries": 0,
              "accept_failed_markers": 0, "low_space": 0,
              "health_problems": []}
    for event in events:
        detail = event.get("detail") or {}
        if event["event"] == "retention_failed":
            counts["retention_log_hits"] = detail.get("log_hits", 0)
            counts["quarantine_entries"] = detail.get(
                "quarantine_entries", 0)
        elif event["event"] == "accept_failed":
            counts["accept_failed_markers"] = detail.get("markers", 0)
        elif event["event"] == "low_space":
            counts["low_space"] = 1
        elif event["event"] == "health":
            counts["health_problems"] = list(detail.get("problems", []))
    return counts


def load_baseline(path):
    """Baseline dict, or None when missing/corrupt (fail-closed)."""
    try:
        with open(path, "r", encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError):
        return None
    if not isinstance(data, dict) or not isinstance(
            data.get("counts"), dict):
        return None
    return data


def write_baseline(path, events, now=None):
    """Record current counters as the acked baseline (atomic replace)."""
    baseline = {"version": 1,
                "acked_at": (now or _now()).isoformat(),
                "counts": counts_from_events(events)}
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(baseline, fh, indent=2, ensure_ascii=False)
        fh.write("\n")
    os.replace(tmp, path)
    return baseline


def apply_baseline(events, baseline):
    """Keep only events that increment beyond the acked baseline."""
    base = baseline["counts"]
    kept = []
    for event in events:
        detail = event.get("detail") or {}
        name = event["event"]
        if name == "retention_failed":
            if (detail.get("log_hits", 0) > base.get(
                    "retention_log_hits", 0)
                    or detail.get("quarantine_entries", 0) > base.get(
                        "quarantine_entries", 0)):
                kept.append(event)
        elif name == "accept_failed":
            if detail.get("markers", 0) > base.get(
                    "accept_failed_markers", 0):
                kept.append(event)
        elif name == "low_space":
            if not base.get("low_space", 0):
                kept.append(event)
        elif name == "health":
            known = set(base.get("health_problems", []))
            if set(detail.get("problems", [])) - known:
                kept.append(event)
        else:
            kept.append(event)
    return kept


def _load_state(path):
    try:
        with open(path, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def _save_state(path, state):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(state, fh)
    os.replace(tmp, path)


def _post(url, payload, timeout=5):
    req = urllib.request.Request(
        url, data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.status


def dispatch(events, webhook_url, state_path, now=None, post=_post,
             log=lambda msg: print(msg, file=sys.stderr)):
    """Send non-deduplicated events. Returns list of sent event names.

    No webhook configured -> zero outbound calls. Send failure is
    logged, retried at most once, and never raises.
    """
    if not webhook_url:
        return []
    now = now or _now()
    state = _load_state(state_path) if state_path else {}
    sent = []
    for event in events:
        last = state.get(event["event"])
        if last:
            try:
                last_dt = datetime.datetime.fromisoformat(last)
                if (now - last_dt).total_seconds() < DEDUP_SECONDS:
                    continue
            except ValueError:
                pass
        ok = False
        for _attempt in range(2):  # initial + at most one retry
            try:
                if 200 <= post(webhook_url, event) < 300:
                    ok = True
                    break
            except Exception as exc:  # never block the caller
                log("alert webhook send failed for %s: %s"
                    % (event["event"], type(exc).__name__))
        if ok:
            state[event["event"]] = now.isoformat()
            sent.append(event["event"])
    if state_path and sent:
        try:
            _save_state(state_path, state)
        except OSError as exc:
            log("alert state save failed: %s" % type(exc).__name__)
    return sent


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--log-path", default=os.environ.get(
        "TIANJI_ALERT_LOG_PATH", ""))
    parser.add_argument("--quarantine-dir", default=os.environ.get(
        "TIANJI_ALERT_QUARANTINE_DIR", ""))
    parser.add_argument("--state-dir", default=os.environ.get(
        "TIANJI_ALERT_STATE_DIR", ""))
    parser.add_argument("--space-path", default=os.environ.get(
        "TIANJI_ALERT_SPACE_PATH", "/data"))
    parser.add_argument("--low-space-bytes", type=int, default=int(
        os.environ.get("TIANJI_ALERT_LOW_SPACE_BYTES",
                       DEFAULT_LOW_SPACE_BYTES)))
    parser.add_argument("--health-url", default=os.environ.get(
        "TIANJI_ALERT_HEALTH_URL", ""))
    parser.add_argument("--ai-status-url", default=os.environ.get(
        "TIANJI_ALERT_AI_STATUS_URL", ""))
    parser.add_argument("--dedup-state", default=os.environ.get(
        "TIANJI_ALERT_DEDUP_STATE", ""))
    parser.add_argument("--baseline-state", default=os.environ.get(
        "TIANJI_ALERT_BASELINE_STATE", ""))
    parser.add_argument("--ack-baseline", action="store_true",
                        help="record current counters as the baseline "
                             "and exit without sending")
    args = parser.parse_args(argv)
    cfg = {"log_path": args.log_path or None,
           "quarantine_dir": args.quarantine_dir or None,
           "state_dir": args.state_dir or None,
           "space_path": args.space_path,
           "low_space_bytes": args.low_space_bytes,
           "health_url": args.health_url or None,
           "ai_status_url": args.ai_status_url or None,
           "expected_ai_enabled": False}
    events = collect_events(cfg)
    if args.ack_baseline:
        if not args.baseline_state:
            print(json.dumps({"event": "alert_baseline_ack_failed",
                              "ts": _now().isoformat(),
                              "detail": {"reason": "no_baseline_path"}},
                             ensure_ascii=False))
            return 0
        try:
            baseline = write_baseline(args.baseline_state, events)
        except OSError as exc:
            print(json.dumps({"event": "alert_baseline_ack_failed",
                              "ts": _now().isoformat(),
                              "detail": {"reason": type(exc).__name__}},
                             ensure_ascii=False))
            return 0
        print(json.dumps({"event": "alert_baseline_acked",
                          "ts": baseline["acked_at"],
                          "detail": {"counts": baseline["counts"]}},
                         ensure_ascii=False))
        return 0
    if args.baseline_state:
        baseline = load_baseline(args.baseline_state)
        if baseline is None:
            # Fail-closed: log only, never send historical noise.
            print(json.dumps({"event": "alert_baseline_missing",
                              "ts": _now().isoformat(),
                              "detail": {"action": "ack_required"}},
                             ensure_ascii=False))
            return 0
        events = apply_baseline(events, baseline)
    for event in events:
        print(json.dumps(event, ensure_ascii=False))
    dispatch(events, os.environ.get("TIANJI_ALERT_WEBHOOK_URL", ""),
             args.dedup_state or None)
    return 0  # alerting never blocks deployment/retention/business


if __name__ == "__main__":
    sys.exit(main())
