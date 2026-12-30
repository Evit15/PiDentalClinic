"""Synthetic rollouts only. Run with python3 -B scripts/test_check_codex_usage.py."""

import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

if __package__:
    from .check_codex_usage import MAX_AGE_SECONDS, check
else:
    from check_codex_usage import MAX_AGE_SECONDS, check


class UsageTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.path = self.root / "2026/12/30/rollout-date-example.jsonl"
        self.path.parent.mkdir(parents=True)
        self.now = datetime(2026, 12, 30, 7, tzinfo=timezone.utc)
        self.primary = dict(window_minutes=300, used_percent=56,
                            resets_at=int(self.now.timestamp()) + 3600)
        self.secondary = dict(window_minutes=10080, used_percent=9)
        self.info = dict(model_context_window=1000,
                         last_token_usage=dict(input_tokens=550, cached_input_tokens=300,
                                               output_tokens=50, total_tokens=600),
                         total_token_usage=dict(total_tokens=600))
        self.payload = dict(type="token_count", info=self.info,
                            rate_limits=dict(primary=self.primary, secondary=self.secondary))
        self.event = dict(type="event_msg", timestamp=self.now.isoformat(), payload=self.payload)

    def write(self):
        with self.path.open("a") as stream:
            print(json.dumps(self.event), file=stream)

    def read(self):
        return check(self.root, "example", self.now)

    def test_normal(self):
        self.write()
        self.assertEqual(self.read(), dict(
            five_hour_remaining_percent=44, weekly_remaining_percent=91,
            context_remaining_percent=40, effective_remaining_percent=40,
            five_hour_reset_at="2026-12-30T08:00:00Z", weekly_reset_at=None,
            metadata_timestamp="2026-12-30T07:00:00Z", metadata_age_seconds=0,
            checkpoint_mode="NORMAL"))

    def test_twenty(self):
        self.primary["used_percent"] = 80
        self.write()
        self.assertEqual(self.read()["checkpoint_mode"], "CHECKPOINT_FREQUENT")

    def test_ten(self):
        self.secondary["used_percent"] = 90
        self.write()
        self.assertEqual(self.read()["checkpoint_mode"], "HANDOFF_PREPARATION")

    def test_five(self):
        self.info["last_token_usage"].update(input_tokens=900, total_tokens=950)
        self.info["total_token_usage"]["total_tokens"] = 950
        self.write()
        self.assertEqual(self.read()["checkpoint_mode"], "SAFE_STOP")

    def test_exhausted(self):
        self.primary["used_percent"] = 100
        self.write()
        self.assertEqual(self.read()["effective_remaining_percent"], 0)
        self.assertEqual(self.read()["checkpoint_mode"], "SAFE_STOP")

    def test_missing(self):
        self.assertEqual(self.read()["checkpoint_mode"], "MILESTONE_FALLBACK")
        self.write()
        for thread in (None, "*", "../example", "ample", "other"):
            self.assertIsNone(check(self.root, thread, self.now)["metadata_timestamp"])

    def test_stale(self):
        self.write()
        later = self.now + timedelta(seconds=MAX_AGE_SECONDS + 1)
        result = check(self.root, "example", later)
        self.assertEqual(result["metadata_age_seconds"], MAX_AGE_SECONDS + 1)
        self.assertIsNone(result["effective_remaining_percent"])
        self.assertEqual(result["checkpoint_mode"], "MILESTONE_FALLBACK")

    def test_malformed(self):
        self.path.write_bytes(b'{"type":"token_count",\xff\n')
        self.assertIsNone(self.read()["effective_remaining_percent"])
        self.event.update(timestamp="invalid", secret="never-echo-this")
        self.write()
        self.assertNotIn("never-echo-this", json.dumps(self.read()))
        self.assertIsNone(self.read()["metadata_timestamp"])

    def test_wrong_windows(self):
        self.primary.update(window_minutes=10080)
        self.secondary.update(window_minutes=300)
        self.write()
        result = self.read()
        self.assertIsNone(result["five_hour_remaining_percent"])
        self.assertIsNone(result["weekly_remaining_percent"])
        self.assertEqual(result["effective_remaining_percent"], 40)

    def test_missing_context(self):
        self.payload["info"] = None
        self.write()
        self.assertIsNone(self.read()["context_remaining_percent"])
        self.assertEqual(self.read()["effective_remaining_percent"], 44)

    def test_invalid_percentages(self):
        for invalid in (-1, 101, True, "42", None, float("nan")):
            self.primary["used_percent"] = invalid
            self.write()
            self.assertIsNone(self.read()["five_hour_remaining_percent"])

    def test_expired_window(self):
        self.primary.update(resets_at=int(self.now.timestamp()), used_percent=99)
        self.write()
        self.assertIsNone(self.read()["five_hour_remaining_percent"])

    def test_diagnostic_accounting_and_duplicate(self):
        self.info["total_token_usage"]["total_tokens"] = 12819716
        self.write()
        self.info.update(model_context_window=258400,
                         last_token_usage=dict(input_tokens=155595, output_tokens=320,
                                               cached_input_tokens=154737, total_tokens=155915),
                         total_token_usage=dict(total_tokens=12975631))
        self.write()
        self.secondary.update(used_percent=97)
        self.write()
        self.assertAlmostEqual(self.read()["context_remaining_percent"], 39.66137770897833)
        self.assertEqual(self.read()["effective_remaining_percent"], 3)

    def test_inconsistent_usage(self):
        self.write()
        self.info["total_token_usage"]["total_tokens"] = 700
        self.write()
        self.assertIsNone(self.read()["context_remaining_percent"])
        self.info["last_token_usage"]["input_tokens"] = 2
        self.info["total_token_usage"]["total_tokens"] = 1300
        self.write()
        self.assertIsNone(self.read()["context_remaining_percent"])

    def test_ambiguous_session(self):
        self.write()
        (self.root / "another-example.jsonl").write_text("{}")
        self.assertIsNone(self.read()["effective_remaining_percent"])


if __name__ == "__main__":
    unittest.main()
