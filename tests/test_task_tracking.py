"""Regression tests for the strict one-task-and-log GitHub gate."""
from __future__ import annotations

import contextlib
import io
import json
import re
import unittest
from unittest.mock import patch

from scripts import check_task_tracking as task


class TaskTrackerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.wbs = task.read(task.WBS)
        cls.status = task.read(task.STATUS)
        cls.history = task.read(task.HISTORY)

    def test_real_wbs_task_count_tracks_status(self):
        # WBS 与状态表的一致性由 validate() 强制校验（缺任务/多任务都会抛错），
        # 此处只设数量下限：新增原子任务时无需手动修改期望值。
        rows, events = task.validate(self.wbs, self.status, self.history)
        self.assertGreaterEqual(len(rows), 92)
        self.assertGreaterEqual(len(events), 9)
        self.assertIn("TJ-004.3", rows)
        self.assertIn(rows["TJ-004.3"][3], {"待做", "进行中", "已提交PR", "CI待验", "阻塞", "已合并"})
        self.assertIn(rows["TJ-001.4"][3], task.VALID)

    def test_read_only_json_tracks_validated_ledger(self):
        rows, events = task.validate(self.wbs, self.status, self.history)
        stdout = io.StringIO()
        with patch("sys.argv", ["check_task_tracking.py", "--json"]), contextlib.redirect_stdout(stdout):
            self.assertEqual(task.main(), 0)
        payload = json.loads(stdout.getvalue())
        self.assertEqual(payload["schema_version"], 1)
        self.assertEqual(payload["source"], "validated_task_ledger")
        self.assertEqual(payload["total"], len(rows))
        self.assertEqual(payload["completed"], sum(row[3] in task.DONE for row in rows.values()))
        self.assertEqual(sum(payload["counts_by_status"].values()), len(rows))
        self.assertEqual(payload["event_count"], len(events))
        self.assertEqual(payload["latest_event"], events[-1][0])
        self.assertIsNone(payload["pr_change"])
        latest = {event[2]: event[0] for event in events}
        for actual in payload["tasks"]:
            task_id = actual["id"]
            row = rows[task_id]
            self.assertEqual(actual, {
                "id": task_id, "phase": row[1], "status": row[3],
                "updated": row[5], "latest_event": latest.get(task_id),
            })
        self.assertEqual([item["id"] for item in payload["tasks"]], sorted(rows))

    def test_json_rejects_invalid_ledger_without_emitting_state(self):
        stdout, stderr = io.StringIO(), io.StringIO()
        with patch("sys.argv", ["check_task_tracking.py", "--json"]), \
             patch.object(task, "validate", side_effect=task.Invalid("invalid ledger")), \
             contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
            self.assertEqual(task.main(), 1)
        self.assertEqual(stdout.getvalue(), "")
        self.assertIn("FAIL task tracking: invalid ledger", stderr.getvalue())

    def test_json_retains_pr_delta_gate(self):
        stdout, stderr = io.StringIO(), io.StringIO()
        with patch("sys.argv", ["check_task_tracking.py", "--json", "--base", "fake"]), \
             patch.object(task, "show", return_value="old"), \
             patch.object(task, "validate_pr_delta", side_effect=task.Invalid("bad PR delta")) as gate, \
             contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
            self.assertEqual(task.main(), 1)
        gate.assert_called_once_with("fake", "old", "old", self.status, self.history)
        self.assertEqual(stdout.getvalue(), "")
        self.assertIn("bad PR delta", stderr.getvalue())

    def test_duplicate_task_is_rejected(self):
        row = next(x for x in self.status.splitlines() if x.startswith("| TJ-004.3 |"))
        with self.assertRaisesRegex(task.Invalid, "duplicate"):
            task.status_rows(self.status + "\n" + row)

    def test_wbs_task_cannot_be_lost_silently(self):
        updated = "\n".join(x for x in self.status.splitlines() if not x.startswith("| TJ-004.3 |"))
        with self.assertRaisesRegex(task.Invalid, "mismatch"):
            task.validate(self.wbs, updated, self.history)

    def test_finished_event_requires_real_shaped_merged_sha(self):
        corrupted = re.sub(
            r"(E0007 \| 2026-10-11 \| TJ-004\.2 \| 已合并 \|.*? \| )"
            r"a9f0b276d2b506c0cb0768fcb74f57da01de72af",
            r"\1fake",
            self.history, count=1,
        )
        self.assertNotEqual(corrupted, self.history)
        with self.assertRaisesRegex(task.Invalid, "full SHA"):
            task.validate(self.wbs, self.status, corrupted)

    def next_event(self, task_id="TJ-001.4", state="已提交PR"):
        number = len(task.history_rows(self.history)) + 1
        return (f"| E{number:04d} | 2026-10-11 | {task_id} | {state} | "
                "已提交追踪 PR 尚未合并 | "
                "https://github.com/HelloMrDuan/tianji-knowledge-base/pull/9999 "
                "| — | — |")

    def changed_row(self, task_id="TJ-001.4", state="已提交PR"):
        rows = self.status.splitlines()
        for i, row in enumerate(rows):
            if row.startswith(f"| {task_id} |"):
                parts = task.cells(row)
                parts[3] = state
                parts[4] = ("[公开 #9999](https://github.com/"
                            "HelloMrDuan/tianji-knowledge-base/pull/9999)")
                parts[5] = "2026-10-11"
                rows[i] = "| " + " | ".join(parts) + " |"
                break
        else:
            self.fail(f"missing task {task_id}")
        return "\n".join(rows) + "\n"

    def appended_history(self, event):
        anchor = "\n## 怎样追加下一条"
        self.assertIn(anchor, self.history)
        return self.history.replace(anchor, "\n" + event + "\n" + anchor)

    def delta(self, new_status, new_history):
        with patch.object(task, "show", return_value=self.wbs):
            with patch.object(task, "read", return_value=self.wbs):
                return task.validate_pr_delta(
                    "base-sha", self.status, self.history, new_status, new_history
                )

    def test_exactly_one_updated_task_and_event_is_allowed(self):
        self.assertEqual(
            self.delta(self.changed_row(), self.appended_history(self.next_event())),
            "TJ-001.4",
        )

    def test_two_tasks_in_one_pr_is_rejected(self):
        rows = self.changed_row().splitlines()
        for i, row in enumerate(rows):
            if row.startswith("| TJ-004.3 |"):
                parts = task.cells(row)
                parts[3] = "阻塞" if parts[3] != "阻塞" else "进行中"
                rows[i] = "| " + " | ".join(parts) + " |"
                break
        with self.assertRaisesRegex(task.Invalid, "exactly one|status differs"):
            self.delta("\n".join(rows), self.appended_history(self.next_event()))

    def test_missing_new_event_is_rejected(self):
        with self.assertRaisesRegex(task.Invalid, "differs|exactly one"):
            self.delta(self.changed_row(), self.history)

    def test_rewriting_history_is_rejected(self):
        modified = self.appended_history(self.next_event()).replace(
            "原始视觉/场景基线", "人为改写旧事件", 1
        )
        with self.assertRaisesRegex(task.Invalid, "append-only"):
            self.delta(self.changed_row(), modified)

    def test_bootstrap_cannot_be_repeated_with_missing_one_side(self):
        with self.assertRaisesRegex(task.Invalid, "partial loss"):
            task.validate_pr_delta("base", self.status, None, self.status, self.history)


if __name__ == "__main__":
    unittest.main()
