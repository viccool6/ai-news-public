import json
import subprocess
import sys
import tempfile
import unittest
from types import SimpleNamespace
from pathlib import Path
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "collector"))
import run


class CandidateQuotaTests(unittest.TestCase):
    def item(self, name):
        return {"url": "https://example.com/" + name, "title_original": name,
                "rss_summary": "A source summary", "source_id": "openai_news"}

    def run_candidates(self, items, parsed, existing=lambda url: False):
        store = Mock()
        store.exists_url.side_effect = existing
        store.similar_title.return_value = False
        with patch.object(sys, "argv", ["run.py", "--source", "openai_news", "--max-items", "1", "--no-translate"]), patch.object(run, "logging_setup"), patch.object(run, "Storage", return_value=store), patch.object(run, "fetch_source", return_value=(items, None)) as fetch, patch.object(run, "extract_article", side_effect=parsed) as extract, patch.object(run, "analyze", return_value={"ai_status": "success", "score": 3, "title_cn": "测试新闻标题"}) as analyze, patch.object(run, "save_collection_status") as status:
            self.assertEqual(run.main(), 0)
        return store, fetch, extract, analyze, status

    def test_all_source_failures_do_not_advance_success_time(self):
        with patch.object(sys,"argv",["run.py","--source","openai_news"]), patch.object(run,"logging_setup"), patch.object(run,"Storage"), patch.object(run,"fetch_source",return_value=([],"[source_unavailable] Network unavailable")), patch.object(run,"save_collection_status") as save:
            with self.assertRaisesRegex(RuntimeError,"全部信源"):
                run.main()
            save.assert_not_called()

    def test_three_duplicates_do_not_hide_fourth_new_item(self):
        items = [self.item(name) for name in ["old1", "old2", "old3", "new4", "new5"]]
        parsed = [{"final_url": items[3]["url"], "text": "A full body. " * 80, "fetch_status": "success"}]
        store, fetch, extract, analyze, status = self.run_candidates(items, parsed, lambda url: "/old" in url)
        self.assertGreaterEqual(fetch.call_args.args[2], len(items))
        self.assertEqual(extract.call_count, 1)
        self.assertEqual(extract.call_args.args[0], items[3]["url"])
        analyze.assert_called_once()
        store.save.assert_called_once()
        self.assertEqual(status.call_args.args[0]["per_source"], {"openai_news": 1})

    def test_filtered_tombstone_does_not_use_model_quota(self):
        items = [self.item("podcast"), self.item("real-news"), self.item("later-news")]
        parsed = [{"final_url": items[0]["url"], "fetch_status": "excluded", "fetch_error": "url~/podcast/"},
                  {"final_url": items[1]["url"], "text": "A full body. " * 80, "fetch_status": "success"}]
        store, _, extract, analyze, status = self.run_candidates(items, parsed)
        self.assertEqual(extract.call_count, 2)
        analyze.assert_called_once()
        self.assertEqual(store.save.call_count, 2)
        self.assertEqual(status.call_args.args[0]["accepted_new"], 1)


class FeedHealthTests(unittest.TestCase):
    def test_valid_empty_feed_is_not_a_network_failure(self):
        from src.fetchers import fetch_source
        feed=SimpleNamespace(entries=[],feed={"title":"Valid empty feed"},status=200)
        with patch("src.fetchers.feedparser.parse",return_value=feed):
            self.assertEqual(fetch_source({"type":"rss","url":"https://example.com/rss"},18,30),([],None))

    def test_http_failure_has_an_explicit_failure_marker(self):
        from src.fetchers import fetch_source
        feed=SimpleNamespace(entries=[],feed={},status=403,bozo_exception=RuntimeError("HTTP 403"))
        with patch("src.fetchers.feedparser.parse",return_value=feed):
            items,warning=fetch_source({"type":"rss","url":"https://example.com/rss"},18,30)
        self.assertFalse(items)
        self.assertTrue(warning.startswith("[source_unavailable]"))


class UpdateTimeTests(unittest.TestCase):
    def test_shanghai_midnight_and_naive_sqlite_utc(self):
        script = """
const assert=require('node:assert/strict'),t=require('./assets/time.js');
assert.equal(t.minute('2026-12-03T16:07:42+00:00'),'2026-12-04 00:07');
assert.equal(t.day('2026-12-03T16:07:42Z'),'2026-12-04');
assert.equal(t.minute('2026-12-03T16:07:42.218757+00:00'),'2026-12-04 00:07');
assert.equal(t.minute('2026-12-03 16:07:42'),'2026-12-04 00:07');
assert.equal(t.day('2026-12-03'),'2026-12-03');
assert.equal(t.minute('invalid'),'');
"""
        subprocess.run(["node", "-e", script], cwd=ROOT, check=True)

    def test_completed_collection_timestamp_is_saved_even_without_new_news(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(run, "BASE", Path(tmp) / "collector"):
            report = {"completed_at": "2026-12-03T16:07:42Z", "accepted_new": 0, "partial": False}
            run.save_collection_status(report)
            self.assertEqual(json.loads((Path(tmp) / "collection-status.json").read_text()), report)


if __name__ == "__main__":
    unittest.main()
