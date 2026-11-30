"""Regression tests for security boundaries, date filtering, and English output.

Synthetic data only; never read a real user's conversations.
"""
import contextlib
import importlib.util
import io
import os
import sqlite3
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]


def load(path, name):
    spec = importlib.util.spec_from_file_location(name, ROOT / path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


ag = load("agy-cache-watch/agy_cache.py", "agy_cache_review")
cd = load("codex-cache-watch/codex_cache.py", "codex_cache_review")


class ReviewRegressions(unittest.TestCase):
    def test_protobuf_rejects_truncated_fixed_width_fields(self):
        for wire in (b"\x09\x01", b"\x0d\x01"):
            with self.subTest(wire=wire):
                with self.assertRaises(ValueError):
                    list(ag.fields(wire))

    def test_sqlite_uri_handles_hash_in_filename(self):
        with tempfile.TemporaryDirectory() as temp:
            db = Path(temp) / "conversation #1.db"
            with contextlib.closing(sqlite3.connect(db)) as con:
                con.execute("CREATE TABLE gen_metadata (idx INTEGER, data BLOB)")
                con.commit()
            self.assertEqual(ag.read_db(str(db)), [])

    def test_unknown_quota_must_not_be_misreported_as_full(self):
        groups = cd.format_quota({"primary": {}, "plan_type": None})
        self.assertEqual(groups[0]["plan"], "unknown")
        self.assertEqual(groups[0]["buckets"], [])
        real = cd.format_quota({"primary": {"used_percent": 30}, "plan_type": "pro"})
        self.assertEqual(real[0]["buckets"][0]["remaining"], 70)
        self.assertEqual(real[0]["plan"], "pro")

    def test_expired_quota_window_resets_and_event_timestamp_beats_touched_mtime(self):
        # Past resets_at should be reported as already reset (100% remaining, 0% used)
        past_rl = {
            "plan_type": "plus",
            "primary": {"used_percent": 85, "resets_at": 1000},
            "secondary": {"used_percent": 30, "resets_at": 9000},
        }
        groups = cd.format_quota(past_rl, now=2000)
        self.assertEqual(groups[0]["name"], "週額度 / 五小額度")
        bw, b5 = groups[0]["buckets"]
        self.assertEqual(bw["window"], "week")
        self.assertEqual(bw["remaining"], 70)
        self.assertEqual(bw["used"], 30.0)
        self.assertEqual(b5["window"], "5h")
        self.assertEqual(b5["remaining"], 100)
        self.assertEqual(b5["used"], 0.0)
        self.assertIn("已重置", b5["reset"])

        # Event ISO timestamp should beat touched file mtime
        ts_oct = cd.parse_event_ts("2026-10-11T18:31:55Z", None, fallback=9999999999.0)
        ts_nov = cd.parse_event_ts("2026-11-18T12:53:35Z", None, fallback=100.0)
        self.assertGreater(ts_nov, ts_oct)

    def test_codex_days_filter_never_expands_to_older_threads(self):
        with tempfile.TemporaryDirectory() as temp:
            db = Path(temp) / "state_5.sqlite"
            with contextlib.closing(sqlite3.connect(db)) as con:
                con.execute("""CREATE TABLE threads (
                    id TEXT, title TEXT, model TEXT, tokens_used INTEGER,
                    updated_at_ms INTEGER, rollout_path TEXT,
                    agent_nickname TEXT, agent_role TEXT,
                    attached_thread_parent_id TEXT, source TEXT
                )""")
                older = int((time.time() - 10 * 86400) * 1000)
                con.execute("INSERT INTO threads VALUES (?,?,?,?,?,?,?,?,?,?)",
                            ("old", "old thread", "gpt-test", 2000, older, "",
                             "", "", "", ""))
                con.commit()
            with patch.object(cd, "CODEX_DIR", temp), \
                 patch.object(cd, "STATE_DB", str(db)), \
                 patch.object(cd, "HIST_DB", str(Path(temp) / "missing.sqlite")), \
                 patch.object(cd, "SESS_DIRS", [str(Path(temp) / "missing-sessions")]):
                models, recent, quota = cd.collect(days=1)
            self.assertEqual(recent, [])
            self.assertEqual(dict(models), {})
            self.assertIsNone(quota)

    def test_english_terminal_outputs(self):
        models = {"unsafe<script>": [1, 60, 40, 10, 0]}
        with patch.object(ag, "collect", return_value=(models, [])):
            buf = io.StringIO()
            with contextlib.redirect_stdout(buf):
                ag.summary_en(days=7)
            self.assertIn("Cache hit rate by model", buf.getvalue())
            self.assertIn("unsafe<script>", buf.getvalue())
        demo = {
            "quota": [{"name": "週額度 / 五小額度", "plan": "plus", "buckets": [
                {"window": "week", "label": "每週", "remaining": 86, "used": 14, "reset": "11/27 13:34 重置"},
                {"window": "5h", "label": "五小時", "remaining": 9, "used": 91, "reset": "11/20 18:34 重置"},
            ]}], "hit": 40.0, "cache": 40, "uncached": 60, "output": 10,
            "models": [{"name": "unsafe<script>", "calls": 1, "hit": 40.0,
                        "zero": 0, "subs": []}], "recent": [], "updated": "12:00"
        }
        with patch.object(cd, "build_json", return_value=demo):
            buf = io.StringIO()
            with contextlib.redirect_stdout(buf):
                cd.summary_en(days=7)
            self.assertIn("== Weekly / 5h quota (plus): weekly remaining 86%", buf.getvalue())
            self.assertIn("Cache hit rate by model", buf.getvalue())

    def test_english_html_escapes_user_fields(self):
        models = {"unsafe<script>": [1, 60, 40, 10, 0]}
        with tempfile.TemporaryDirectory() as temp:
            with patch.object(ag, "collect", return_value=(models, [])), \
                 patch.object(ag, "__file__", str(Path(temp) / "ag.py")):
                report = Path(ag.html_report_en(days=7, refresh=0))
                self.assertIn('<html lang="en">', report.read_text(encoding="utf-8"))
                self.assertIn("unsafe&lt;script&gt;", report.read_text(encoding="utf-8"))
            demo = {
                "quota": [], "hit": 40.0, "cache": 40, "uncached": 60, "output": 10,
                "models": [{"name": "unsafe<script>", "calls": 1, "hit": 40.0,
                            "zero": 0, "subs": []}],
                "recent": [{"title": "a <bad> title", "calls": [], "estimated": True,
                            "hit": 0.0}], "updated": "12:00"
            }
            with patch.object(cd, "build_json", return_value=demo), \
                 patch.object(cd, "__file__", str(Path(temp) / "cd.py")):
                report = Path(cd.html_report_en(days=7, refresh=0))
                body = report.read_text(encoding="utf-8")
                self.assertIn('<html lang="en">', body)
                self.assertIn("unsafe&lt;script&gt;", body)
                self.assertIn("a &lt;bad&gt; title", body)

    def test_agy_conversations_use_wal_mtime_for_sort_and_filter(self):
        with tempfile.TemporaryDirectory() as temp:
            old_db, new_db = Path(temp) / "a.db", Path(temp) / "b.db"
            for f in (old_db, new_db):
                f.write_bytes(b"")
            now = time.time()
            os.utime(old_db, (now - 100, now - 100))
            os.utime(new_db, (now - 50, now - 50))
            wal = Path(str(old_db) + "-wal")
            wal.write_bytes(b"")
            os.utime(wal, (now, now))
            with patch.object(ag, "DIRS", [temp]):
                self.assertEqual(ag.conversations(), [str(old_db), str(new_db)])
                self.assertEqual(ag.conversations(days=1)[0], str(old_db))

    def test_codex_home_env_is_honored(self):
        with tempfile.TemporaryDirectory() as temp, patch.dict(os.environ, {"CODEX_HOME": temp}):
            mod = load("codex-cache-watch/codex_cache.py", "codex_cache_home")
            self.assertEqual(mod.CODEX_DIR, temp)
            self.assertEqual(mod.SESS_DIRS[0], os.path.join(temp, "sessions"))

    def test_hermes_summary_days_zero_means_all_history(self):
        hm = load("hermes-cache-watch/hermes_cache.py", "hermes_cache_review")
        empty = {"quota": [], "models": [], "recent": []}
        with patch.object(hm, "build_json", return_value=empty) as bj, \
             contextlib.redirect_stdout(io.StringIO()):
            hm.summary(0)
        bj.assert_called_once_with(0)


if __name__ == "__main__":
    unittest.main()
