import importlib.util
import json
import os
import tempfile
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("codex_cache_scan", ROOT / "codex-cache-watch/codex_cache.py")
cd = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cd)


def write(path, rows):
    with open(path, "w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False, separators=(",", ":")) + "\n")


def token_count(ts, used):
    return {"timestamp": ts, "type": "event_msg",
            "payload": {"type": "token_count", "rate_limits": {"primary": {"used_percent": used}}}}


class CodexScanTests(unittest.TestCase):
    def test_scan_picks_newest_event_and_ignores_other_lines(self):
        with tempfile.TemporaryDirectory() as d:
            old = os.path.join(d, "rollout-old.jsonl")
            new = os.path.join(d, "rollout-new.jsonl")
            write(old, [token_count("2026-01-01T00:00:00Z", 10)])
            # 非 token_count 的行即使含 rate_limits 字樣也不採用
            write(new, [token_count("2026-03-01T00:00:00Z", 30),
                        {"timestamp": "2026-04-01T00:00:00Z", "type": "response_item",
                         "payload": {"type": "message", "role": "user", "content": [{"text": "rate_limits"}]}}])
            now = time.time()
            os.utime(old, (now - 86400 * 30,) * 2)
            os.utime(new, (now,) * 2)
            rl, ts = cd.scan_latest_rate_limits(dirs=[d])
            self.assertEqual(rl["primary"]["used_percent"], 30)
            self.assertGreater(ts, 0)

    def test_scan_none_found(self):
        with tempfile.TemporaryDirectory() as d:
            write(os.path.join(d, "rollout-a.jsonl"), [{"type": "turn_context", "payload": {"model": "m"}}])
            self.assertEqual(cd.scan_latest_rate_limits(dirs=[d]), (None, -1))

    def test_prefilter_keeps_developer_and_tools_lines(self):
        dev = {"timestamp": "2026-12-22T00:00:01Z", "type": "response_item",
               "payload": {"type": "message", "role": "developer",
                           "content": [{"type": "input_text", "text": "<app-context><skills_instructions>sk</skills_instructions></app-context>"}]}}
        tools = {"timestamp": "2026-12-22T00:00:01Z", "type": "response_item",
                 "payload": {"type": "additional_tools", "tools": [{"name": "mcp__gh", "tools": [{"name": "x"}]}]}}
        out = {"timestamp": "2026-12-22T00:00:01Z", "type": "response_item",
               "payload": {"type": "function_call_output", "output": "x" * 1000}}
        usage = {"timestamp": "2026-12-22T00:00:02Z", "type": "token_usage_record",
                 "payload": {"turn_id": 1, "usage": {"input_tokens": 5000, "cached_input_tokens": 4000, "output_tokens": 10}}}
        self.assertTrue(cd._RESPONSE_ITEM_HEAD.match(json.dumps(out, separators=(",", ":"))))
        self.assertTrue(cd._RESPONSE_ITEM_HEAD.match(json.dumps(out)))  # 有空白的格式也認得
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "rollout-x.jsonl")
            write(p, [tools, dev, out, usage])
            calls, breakdown, _, _ = cd.parse_rollout(p, "m")
            self.assertEqual(len(calls), 1)
            cats = {c["name"]: c["tokens"] for c in breakdown["cats"]}
            # developer 訊息與 additional_tools 沒有被預先過濾掉
            self.assertGreater(cats["Skills"], 0)
            self.assertGreater(cats["MCP 工具"], 0)
            self.assertIn("mcp__gh.x", json.dumps(breakdown, ensure_ascii=False))


if __name__ == "__main__":
    unittest.main()
