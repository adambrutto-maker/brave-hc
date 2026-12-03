"""Regression checks for publication decisions, using fictional feed snapshots."""
import io
from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

import check


class FeedDeliveryTests(unittest.TestCase):
    def setUp(self):
        self.now = 0
        self.good = check.Observation("a", ("s1", "g1"), ())
        self.old = check.Observation("a", ("s1", "g1"), (check.FEEDS[0],))
        self.new = check.Observation("b", ("s1", "g2"), (check.FEEDS[1],))
        self.current = check.Observation("b", ("s1", "g2"), ())
        self.start_patch(check.time, "monotonic", side_effect=lambda: self.now)
        self.start_patch(check.time, "sleep", side_effect=self.advance)
        self.start_patch(check.sys, "stdout", new=io.StringIO())

    def advance(self, seconds):
        self.now += seconds

    def start_patch(self, target, attribute, **kwargs):
        stub = patch.object(target, attribute, **kwargs)
        self.addCleanup(stub.stop)
        return stub.start()

    def test_current_feeds_skip_repair(self):
        self.start_patch(check, "observe", return_value=self.good)
        self.start_patch(check, "active_publishers", return_value=[])
        dispatch = self.start_patch(check.subprocess, "run")
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "job-output"
            with patch.dict(os.environ, GITHUB_OUTPUT=str(path)), patch("sys.argv", ["check.py","inspect"]):
                check.main()
            self.assertEqual(path.read_text().strip(), "repair=false")
        dispatch.assert_not_called()

    def test_delayed_existing_publication_needs_no_dispatch(self):
        self.start_patch(check, "observe", side_effect=[self.old, self.old, self.good, self.good])
        self.start_patch(check, "active_publishers", side_effect=[[1234], []])
        dispatch = self.start_patch(check.subprocess, "run")
        check.recover()
        dispatch.assert_not_called()

    def test_confirmed_drift_dispatches_once_and_requires_public_readback(self):
        observed = self.start_patch(check, "observe", side_effect=[self.old] * 4 + [self.good, self.good])
        self.start_patch(check, "active_publishers", return_value=[])
        dispatch = self.start_patch(check.subprocess, "run")
        check.recover()
        self.assertEqual(observed.call_count, 6)
        dispatch.assert_called_once_with(["gh","workflow","run","pages.yml","--repo",check.REPO,"--ref","main"],
                                         timeout=20, check=True)

    def test_successor_satisfies_live_target_after_dispatch(self):
        self.start_patch(check, "observe", side_effect=[self.old] * 3 + [None, self.new, self.current, self.current])
        self.start_patch(check, "active_publishers", return_value=[])
        dispatch = self.start_patch(check.subprocess, "run")
        check.recover()
        self.assertEqual(dispatch.call_count, 1)

    def test_unavailable_source_cannot_trigger_a_dispatch(self):
        self.start_patch(check, "observe", side_effect=OSError("unavailable"))
        dispatch = self.start_patch(check.subprocess, "run")
        with self.assertRaises(RuntimeError):
            check.recover()
        dispatch.assert_not_called()

    def test_incomplete_publication_history_stops_recovery(self):
        self.start_patch(check, "observe", return_value=self.old)
        self.start_patch(check, "api", return_value={"total_count": 2, "workflow_runs": []})
        dispatch = self.start_patch(check.subprocess, "run")
        with self.assertRaisesRegex(RuntimeError,"not confirmed"):
            check.recover()
        dispatch.assert_not_called()

    def test_transient_actions_inventory_gap_can_clear_without_dispatch(self):
        self.start_patch(check, "observe", side_effect=[self.old, self.old, self.good, self.good])
        self.start_patch(check, "active_publishers", side_effect=[ValueError("incomplete inventory"), []])
        dispatch = self.start_patch(check.subprocess, "run")
        check.recover()
        dispatch.assert_not_called()

    def test_active_run_timeout_never_requests_a_second_release(self):
        self.start_patch(check, "observe", return_value=self.old)
        self.start_patch(check, "active_publishers", return_value=[1234])
        dispatch = self.start_patch(check.subprocess, "run")
        with self.assertRaises(RuntimeError):
            check.recover()
        dispatch.assert_not_called()

    def test_unknown_dispatch_result_is_not_retried(self):
        self.start_patch(check, "observe", return_value=self.old)
        self.start_patch(check, "active_publishers", return_value=[])
        dispatch = self.start_patch(check.subprocess, "run", side_effect=subprocess.TimeoutExpired("gh", 20))
        with self.assertRaises(subprocess.TimeoutExpired):
            check.recover()
        self.assertEqual(dispatch.call_count, 1)

    def test_no_success_when_post_dispatch_hosted_content_stays_stale(self):
        self.start_patch(check, "observe", return_value=self.old)
        self.start_patch(check, "active_publishers", return_value=[])
        dispatch = self.start_patch(check.subprocess, "run")
        with self.assertRaises(RuntimeError):
            check.recover()
        self.assertEqual(dispatch.call_count, 1)

    def test_observer_tracks_main_changing_while_reading(self):
        self.start_patch(check, "main_sha", side_effect=["a", "b", "c", "d"])
        self.start_patch(check, "expected_at", side_effect=[("s1","g1"), ("s1","g2"), ("s1","g1"), ("s1","g1")])
        hosted = self.start_patch(check, "hosted_digest", side_effect=["s1","g1","s1","g1"])
        self.assertIsNone(check.observe())
        self.assertEqual(check.observe(), check.Observation("d", ("s1","g1"), ()))
        self.assertEqual([c.args[0] for c in hosted.call_args_list], list(check.FEEDS) * 2)

    def test_hosted_checks_use_ordinary_routes_and_distinguish_outage_from_missing(self):
        path = check.FEEDS[0]
        url = check.SITE + path
        read = self.start_patch(check, "urlopen", side_effect=[
            HTTPError(url, 404, "missing", {}, None), HTTPError(url, 503, "unavailable", {}, None)])
        self.assertEqual(check.hosted_digest(path), "missing")
        with self.assertRaises(HTTPError):
            check.hosted_digest(path)
        self.assertTrue(all(c.args[0].full_url == url for c in read.call_args_list))

    def test_all_publisher_types_and_statuses_are_detected(self):
        known = [
            {"id":42,"path":".github/workflows/pages.yml","name":"site"},
            {"id":43,"path":"dynamic/workflows/pages","name":"pages build and deployment"},
            {"id":44,"path":".github/workflows/brave-record-source-refresh.yml","name":"records"},
            {"id":45,"path":".github/workflows/other.yml","name":"another job"},
        ]
        for row in known:
            row.update(status="in_progress", run_attempt=1)
        api = self.start_patch(check, "api", side_effect=[{"total_count":len(known),"workflow_runs":known}] +
                                  [{"total_count":0,"workflow_runs":[]}] * 4)
        self.assertEqual(check.active_publishers(), [42,43,44])
        self.assertEqual(api.call_count,5)

    def test_matching_initial_read_is_invalidated_by_old_publisher(self):
        self.start_patch(check, "observe", side_effect=[self.good, self.old, self.old, self.old])
        self.start_patch(check, "active_publishers", side_effect=[[1234], []])
        result = check.wait_for_result(100, decision=True)
        self.assertEqual(result, self.old)

    def test_matching_read_without_known_publisher_status_cannot_pass(self):
        self.start_patch(check, "observe", return_value=self.good)
        self.start_patch(check, "active_publishers", side_effect=ValueError("incomplete status"))
        with self.assertRaises(RuntimeError):
            check.wait_for_result(60)

    def test_post_dispatch_temporarily_correct_then_overwritten_fails(self):
        sequence = iter([self.old] * 3 + [self.good])
        self.start_patch(check, "observe", side_effect=lambda: next(sequence, self.old))
        self.start_patch(check, "active_publishers", side_effect=[[], [1234]])
        dispatch = self.start_patch(check.subprocess, "run")
        with self.assertRaises(RuntimeError):
            check.recover()
        self.assertEqual(dispatch.call_count, 1)

    def test_only_expired_jobless_first_attempt_queue_rows_may_be_ignored(self):
        now = datetime.now(timezone.utc)
        old = (now - timedelta(days=40)).isoformat()
        recent = (now - timedelta(days=1)).isoformat()
        run = {"id": 123, "status": "queued", "run_attempt": 1, "created_at": old, "updated_at": old}
        api = self.start_patch(check, "api", side_effect=[{"total_count":0,"jobs":[]}, {"total_count":1,"jobs":[{"id":1}]}])
        self.assertTrue(check.expired_queue_entry(run))
        self.assertFalse(check.expired_queue_entry(run))
        for fields in ({"updated_at": recent}, {"run_attempt":2}, {"status":"in_progress"}, {"created_at":recent}):
            self.assertFalse(check.expired_queue_entry({**run, **fields}))
        self.assertEqual(api.call_count, 2)

    def test_recovery_rechecks_both_feeds_after_publisher_search(self):
        self.start_patch(check, "observe", side_effect=[self.old,self.old,self.new,self.current,self.current])
        self.start_patch(check, "active_publishers", return_value=[])
        dispatch = self.start_patch(check.subprocess, "run")
        check.recover()
        dispatch.assert_not_called()


if __name__ == "__main__":
    unittest.main()
