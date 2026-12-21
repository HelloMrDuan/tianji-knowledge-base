"""TJ-031.52 alerting minimal loop: mock-only, zero real outbound."""
import datetime
import importlib.util
import json
import os
import pathlib
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location(
    "alert_check", ROOT / "scripts" / "alert_check.py")
alert = importlib.util.module_from_spec(spec)
spec.loader.exec_module(alert)

NOW = datetime.datetime(2026, 12, 21, 12, 0,
                        tzinfo=datetime.timezone.utc)


class DetectTest(unittest.TestCase):
    def test_retention_log_and_quarantine(self):
        with tempfile.TemporaryDirectory() as d:
            log = os.path.join(d, "deploys.log")
            pathlib.Path(log).write_text(
                '{"result":"DEPLOYED"}\n'
                '{"result":"RETENTION_ARCHIVE_FAILED"}\n')
            q = os.path.join(d, ".quarantine")
            os.mkdir(q)
            pathlib.Path(q, "batch-1").mkdir()
            pathlib.Path(q, "batch-1.json").write_text("{}")
            got = alert.detect_retention(log, q)
            self.assertEqual(got, {"log_hits": 1, "quarantine_entries": 1})

    def test_retention_clean_is_none(self):
        with tempfile.TemporaryDirectory() as d:
            log = os.path.join(d, "deploys.log")
            pathlib.Path(log).write_text('{"result":"DEPLOYED"}\n')
            self.assertIsNone(alert.detect_retention(log, os.path.join(d, "none")))

    def test_low_space_threshold(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertIsNone(alert.detect_low_space(d, 1))
            got = alert.detect_low_space(d, 10 ** 18)
            self.assertEqual(got["threshold_bytes"], 10 ** 18)
            self.assertLess(got["free_bytes"], 10 ** 18)

    def test_accept_failed_markers(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertIsNone(alert.detect_accept_failed(d))
            pathlib.Path(d, "accept-failed-abc").touch()
            pathlib.Path(d, "tianji-prerelease.sha").touch()
            self.assertEqual(alert.detect_accept_failed(d), {"markers": 1})

    def test_health_and_ai_mismatch(self):
        def fetch(url):
            if url.endswith("/health"):
                return 200, {"status": "ok"}
            return 200, {"ai_enabled": True}
        got = alert.detect_health("http://x/health",
                                  "http://x/api/v1/ai/status",
                                  fetch=fetch)
        self.assertEqual(got, {"problems": ["ai_enabled_mismatch"]})

    def test_health_ok_and_unreachable(self):
        def ok(url):
            return 200, {"ai_enabled": False}
        self.assertIsNone(alert.detect_health(
            "http://x/health", "http://x/s", fetch=ok))

        def boom(url):
            raise OSError("down")
        got = alert.detect_health("http://x/health", None, fetch=boom)
        self.assertEqual(got, {"problems": ["health_unreachable"]})


class DispatchTest(unittest.TestCase):
    def _events(self):
        return [{"event": "low_space", "ts": NOW.isoformat(),
                 "detail": {"free_bytes": 1, "threshold_bytes": 2}}]

    def test_unconfigured_zero_outbound(self):
        calls = []
        sent = alert.dispatch(self._events(), "", None, now=NOW,
                              post=lambda u, p: calls.append(u) or 200)
        self.assertEqual(sent, [])
        self.assertEqual(calls, [])

    def test_send_and_dedup_six_hours(self):
        with tempfile.TemporaryDirectory() as d:
            state = os.path.join(d, "dedup.json")
            calls = []
            post = lambda u, p: calls.append(p) or 200
            sent = alert.dispatch(self._events(), "http://hook", state,
                                  now=NOW, post=post)
            self.assertEqual(sent, ["low_space"])
            later = NOW + datetime.timedelta(hours=5, minutes=59)
            self.assertEqual(alert.dispatch(
                self._events(), "http://hook", state, now=later,
                post=post), [])
            after = NOW + datetime.timedelta(hours=6, minutes=1)
            self.assertEqual(alert.dispatch(
                self._events(), "http://hook", state, now=after,
                post=post), ["low_space"])
            self.assertEqual(len(calls), 2)

    def test_send_failure_one_retry_never_raises(self):
        calls = []

        def post(url, payload):
            calls.append(1)
            raise OSError("down")
        sent = alert.dispatch(self._events(), "http://hook", None,
                              now=NOW, post=post, log=lambda m: None)
        self.assertEqual(sent, [])
        self.assertEqual(len(calls), 2)  # initial + exactly one retry

    def test_payload_has_no_sensitive_fields(self):
        events = alert.collect_events(
            {"log_path": None, "quarantine_dir": None, "state_dir": None,
             "space_path": "/", "low_space_bytes": 10 ** 18,
             "health_url": None, "ai_status_url": None})
        self.assertEqual([e["event"] for e in events], ["low_space"])
        blob = json.dumps(events).lower()
        for marker in ("birth", "secret", "token", "password", "api_key"):
            self.assertNotIn(marker, blob)
        self.assertEqual(set(events[0]), {"event", "ts", "detail"})

    def test_deploy_agent_hook_default_off(self):
        src = (ROOT / "scripts" / "deploy-agent-tj.sh").read_text()
        self.assertIn("alert_check.py", src)
        self.assertIn("|| true", src.split("alert_check.py")[-1][:400])
        # webhook URL is never hard-coded in the agent
        self.assertNotIn("TIANJI_ALERT_WEBHOOK_URL=", src)


if __name__ == "__main__":
    unittest.main()
