"""TJ-031.56 alert historical baseline: mock-only, zero real outbound."""
import datetime
import importlib.util
import io
import json
import os
import pathlib
import tempfile
import unittest
from contextlib import redirect_stdout
from unittest import mock

ROOT = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location(
    "alert_check", ROOT / "scripts" / "alert_check.py")
alert = importlib.util.module_from_spec(spec)
spec.loader.exec_module(alert)

NOW = datetime.datetime(2026, 12, 23, 12, 0,
                        tzinfo=datetime.timezone.utc)


def _events(log_hits=119, quarantine=1, markers=39, low=False,
            problems=()):
    events = []
    if log_hits or quarantine:
        events.append({"event": "retention_failed",
                       "ts": NOW.isoformat(),
                       "detail": {"log_hits": log_hits,
                                  "quarantine_entries": quarantine}})
    if low:
        events.append({"event": "low_space", "ts": NOW.isoformat(),
                       "detail": {"path": "/data", "free_bytes": 1,
                                  "threshold_bytes": 2}})
    if markers:
        events.append({"event": "accept_failed", "ts": NOW.isoformat(),
                       "detail": {"markers": markers}})
    if problems:
        events.append({"event": "health", "ts": NOW.isoformat(),
                       "detail": {"problems": list(problems)}})
    return events


class BaselineTest(unittest.TestCase):
    def test_historical_counts_do_not_trigger(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "alert-baseline.json")
            alert.write_baseline(path, _events(), now=NOW)
            baseline = alert.load_baseline(path)
            self.assertEqual(
                alert.apply_baseline(_events(), baseline), [])
            # counts below baseline (e.g. log rotated) also stay quiet
            self.assertEqual(alert.apply_baseline(
                _events(log_hits=3, quarantine=0, markers=2),
                baseline), [])

    def test_increment_triggers_only_that_class(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "alert-baseline.json")
            alert.write_baseline(path, _events(), now=NOW)
            baseline = alert.load_baseline(path)
            kept = alert.apply_baseline(_events(markers=40), baseline)
            self.assertEqual([e["event"] for e in kept],
                             ["accept_failed"])
            kept = alert.apply_baseline(_events(quarantine=2), baseline)
            self.assertEqual([e["event"] for e in kept],
                             ["retention_failed"])
            kept = alert.apply_baseline(_events(log_hits=120), baseline)
            self.assertEqual([e["event"] for e in kept],
                             ["retention_failed"])

    def test_low_space_and_health_state_baseline(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "alert-baseline.json")
            alert.write_baseline(
                path, _events(low=True,
                              problems=("health_unreachable",)), now=NOW)
            baseline = alert.load_baseline(path)
            self.assertEqual(alert.apply_baseline(
                _events(low=True, problems=("health_unreachable",)),
                baseline), [])
            kept = alert.apply_baseline(
                _events(low=True,
                        problems=("health_unreachable",
                                  "ai_enabled_mismatch")), baseline)
            self.assertEqual([e["event"] for e in kept], ["health"])
            # fresh low-space crossing after a clean baseline triggers
            alert.write_baseline(path, _events(), now=NOW)
            baseline = alert.load_baseline(path)
            kept = alert.apply_baseline(_events(low=True), baseline)
            self.assertEqual([e["event"] for e in kept], ["low_space"])

    def test_baseline_file_human_readable_with_timestamp(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "alert-baseline.json")
            alert.write_baseline(path, _events(), now=NOW)
            data = json.loads(pathlib.Path(path).read_text())
            self.assertEqual(data["acked_at"], NOW.isoformat())
            self.assertEqual(data["counts"]["retention_log_hits"], 119)
            self.assertEqual(data["counts"]["quarantine_entries"], 1)
            self.assertEqual(data["counts"]["accept_failed_markers"], 39)
            self.assertIn("\n", pathlib.Path(path).read_text())

    def test_missing_or_corrupt_baseline_is_none(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertIsNone(alert.load_baseline(
                os.path.join(d, "nope.json")))
            bad = os.path.join(d, "bad.json")
            pathlib.Path(bad).write_text("{not json")
            self.assertIsNone(alert.load_baseline(bad))
            pathlib.Path(bad).write_text('{"counts": 3}')
            self.assertIsNone(alert.load_baseline(bad))

    def test_ack_resets_counts(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "alert-baseline.json")
            alert.write_baseline(path, _events(), now=NOW)
            later = _events(log_hits=125, markers=41)
            baseline = alert.load_baseline(path)
            self.assertEqual(
                len(alert.apply_baseline(later, baseline)), 2)
            alert.write_baseline(path, later, now=NOW)
            baseline = alert.load_baseline(path)
            self.assertEqual(alert.apply_baseline(later, baseline), [])

    def _run_main(self, argv, events, env=None):
        buf = io.StringIO()
        with mock.patch.object(alert, "collect_events",
                               return_value=events), \
                mock.patch.object(alert, "dispatch") as dispatch, \
                mock.patch.dict(os.environ, env or {}, clear=False), \
                redirect_stdout(buf):
            rc = alert.main(argv)
        lines = [json.loads(x) for x in buf.getvalue().splitlines()
                 if x.strip()]
        return rc, lines, dispatch

    def test_main_missing_baseline_fail_closed_no_send(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "alert-baseline.json")
            rc, lines, dispatch = self._run_main(
                ["--baseline-state", path], _events(),
                env={"TIANJI_ALERT_WEBHOOK_URL": "http://hook"})
            self.assertEqual(rc, 0)
            self.assertEqual([x["event"] for x in lines],
                             ["alert_baseline_missing"])
            dispatch.assert_not_called()

    def test_main_ack_then_quiet_then_increment(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "alert-baseline.json")
            rc, lines, dispatch = self._run_main(
                ["--baseline-state", path, "--ack-baseline"], _events())
            self.assertEqual(rc, 0)
            self.assertEqual([x["event"] for x in lines],
                             ["alert_baseline_acked"])
            self.assertEqual(
                lines[0]["detail"]["counts"]["retention_log_hits"], 119)
            dispatch.assert_not_called()
            # historical round: nothing logged, nothing dispatched
            rc, lines, dispatch = self._run_main(
                ["--baseline-state", path], _events())
            self.assertEqual(lines, [])
            self.assertEqual(dispatch.call_args[0][0], [])
            # increment round: only the new event is logged/dispatched
            rc, lines, dispatch = self._run_main(
                ["--baseline-state", path], _events(markers=40))
            self.assertEqual([x["event"] for x in lines],
                             ["accept_failed"])
            self.assertEqual(
                [e["event"] for e in dispatch.call_args[0][0]],
                ["accept_failed"])
            # payload fields unchanged
            self.assertEqual(set(lines[0]), {"event", "ts", "detail"})
            self.assertEqual(lines[0]["detail"], {"markers": 40})

    def test_main_no_baseline_path_keeps_legacy_behavior(self):
        rc, lines, dispatch = self._run_main([], _events())
        self.assertEqual(rc, 0)
        self.assertEqual(len(lines), 2)
        self.assertEqual(len(dispatch.call_args[0][0]), 2)

    def test_deploy_agent_hook_passes_baseline_state(self):
        src = (ROOT / "scripts" / "deploy-agent-tj.sh").read_text()
        self.assertIn(
            'TIANJI_ALERT_BASELINE_STATE="$STATE/alert-baseline.json"',
            src)
        self.assertNotIn("TIANJI_ALERT_WEBHOOK_URL=", src)


if __name__ == "__main__":
    unittest.main()
