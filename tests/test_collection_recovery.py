import json
import sys
import tempfile
import unittest
from datetime import datetime, timezone, timedelta
from pathlib import Path
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "tools"), str(ROOT / "collector")]
import content_store
import retry_content
from src.article_parser import extract_article, _content_is_complete
from src.storage import Storage


class FilteringTests(unittest.TestCase):
    def test_resolved_podcast_is_filtered_before_publisher_request(self):
        with patch("src.article_parser._resolve_redirect_url", return_value=("https://example.com/podcast/episode", "decoder")), patch("src.article_parser.requests.get") as request:
            result = extract_article("https://news.google.com/rss/articles/opaque", "A news headline", skip_patterns={"url_patterns": ["/podcast/"]})
        self.assertEqual(result["fetch_status"], "excluded")
        request.assert_not_called()

    def test_redirect_destination_is_filtered_before_extracting_text(self):
        response = Mock(url="https://example.com/newsletters/daily")
        with patch("src.article_parser.requests.get", return_value=response), patch("src.article_parser._extract_readable_text") as extract:
            result = extract_article("https://example.com/redirect", skip_patterns={"url_patterns": ["/newsletters/"]})
        self.assertEqual(result["fetch_status"], "excluded")
        extract.assert_not_called()

    def test_short_real_article_is_not_rejected_for_containing_its_headline(self):
        title = "A semiconductor company announces a new manufacturing process"
        body = title + "\n" + "The company reports improved manufacturing output and lower energy use. " * 10
        self.assertLess(len(body), 1000)
        self.assertTrue(_content_is_complete(body, title))
        self.assertFalse(_content_is_complete(title, title))


class RecoveryTests(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.root = Path(self.folder.name)
        self.store = Storage(self.root / "collector/data/news.db")
        self.article = {"url": "https://news.google.com/rss/articles/opaque",
                        "original_url": "https://news.google.com/rss/articles/opaque",
                        "title_original": "A new semiconductor manufacturing process",
                        "title_cn": "保留原来的中文标题", "summary_cn": "保留原来的摘要",
                        "article_text": "Existing partial text.", "score": 3,
                        "ai_status": "success", "fetch_status": "summary_only"}
        self.store.save(self.article)
        self.article["id"] = self.store.conn.execute("select id from articles").fetchone()[0]

    def tearDown(self):
        self.store.close()
        self.folder.cleanup()

    def fetch_result(self, **kwargs):
        return dict({"final_url": "https://example.com/original", "fetch_status": "success",
                     "fetch_error": "", "link_resolver": "googlenewsdecoder",
                     "text": "A complete recovered article. " * 40}, **kwargs)

    def test_recovery_keeps_id_primary_url_and_successful_ai_results(self):
        with patch("retry_content.extract_article", return_value=self.fetch_result()), patch("retry_content.analyze") as ai, patch("retry_content.translate_text") as translate:
            result = retry_content.repair(self.article, self.store, [], {}, {}, "")
        row = dict(self.store.conn.execute("select * from articles").fetchone())
        self.assertTrue(result["recovered"])
        self.assertEqual(row["id"], self.article["id"])
        self.assertEqual(row["url"], self.article["url"])
        self.assertEqual(row["title_cn"], self.article["title_cn"])
        self.assertEqual(row["summary_cn"], self.article["summary_cn"])
        self.assertEqual(row["canonical_url"], "https://example.com/original")
        self.assertTrue(self.store.exists_url("https://example.com/original"))
        ai.assert_not_called()
        translate.assert_not_called()

    def test_failed_fetch_cannot_erase_existing_text(self):
        with patch("retry_content.extract_article", return_value=self.fetch_result(fetch_status="failed", text="", fetch_error="HTTP 403")):
            result = retry_content.repair(self.article, self.store, [], {}, {}, "")
        row = dict(self.store.conn.execute("select * from articles").fetchone())
        self.assertFalse(result["recovered"])
        self.assertEqual(row["article_text"], self.article["article_text"])
        self.assertEqual(row["fetch_status"], "summary_only")

    def test_revalidated_short_article_keeps_the_longer_existing_text(self):
        self.article["article_text"] = "The company reports improved manufacturing output and lower energy use. " * 12
        self.store.update_metadata(self.article["id"], {"article_text": self.article["article_text"]})
        with patch("retry_content.extract_article", return_value=self.fetch_result(text="The company reports improved manufacturing output and lower energy use. " * 10)):
            result = retry_content.repair(self.article, self.store, [], {}, {}, "")
        row = dict(self.store.conn.execute("select * from articles").fetchone())
        self.assertTrue(result["recovered"])
        self.assertEqual(row["article_text"], self.article["article_text"])
        self.assertEqual(row["fetch_status"], "success")

    def test_excluded_articles_never_call_models(self):
        with patch("retry_content.extract_article", return_value=self.fetch_result(fetch_status="excluded", text="", fetch_error="url~/podcast/")), patch("retry_content.analyze") as ai, patch("retry_content.translate_text") as translate:
            retry_content.repair(self.article, self.store, [], {}, {}, "")
        ai.assert_not_called()
        translate.assert_not_called()
        self.assertEqual(self.store.conn.execute("select fetch_status from articles").fetchone()[0], "excluded")

    def test_high_score_recovered_article_is_translated(self):
        self.article["score"] = 4
        translated = {"article_text_cn": "已恢复正文的译文", "translate_status": "success", "translate_model": "configured-model"}
        with patch("retry_content.extract_article", return_value=self.fetch_result()), patch("retry_content.translate_text", return_value=translated) as translate:
            retry_content.repair(self.article, self.store, [], {}, {}, "")
        translate.assert_called_once()
        self.assertEqual(self.store.conn.execute("select article_text_cn from articles").fetchone()[0], translated["article_text_cn"])

    def test_queue_backs_off_and_protects_existing_translations(self):
        now = datetime(2026, 12, 3, tzinfo=timezone.utc)
        key = str(self.article["id"])
        state = retry_content.next_state({}, {"fetch_status": "failed", "error": "HTTP 403"}, now)
        self.assertEqual(datetime.fromisoformat(state["next_retry_at"]), now + timedelta(days=7))
        self.assertFalse(retry_content.eligible(self.article, {key: state}, now))
        self.assertFalse(retry_content.eligible(self.article, {key: {"attempts": 3}}, now))
        self.assertFalse(retry_content.eligible(dict(self.article, article_text_cn="原有译文"), {}, now))

    def test_snapshot_preserves_recovery_metadata_and_rejects_id_url_rewrite(self):
        (self.root / "content").mkdir()
        (self.root / "content/news-000.json").write_text(json.dumps([self.article]))
        self.store.update_metadata(self.article["id"], {"canonical_url": "https://example.com/original", "fetch_error": "HTTP 403", "link_resolver": "decoder"})
        with patch.object(content_store, "ROOT", self.root):
            content_store.snapshot()
            saved = content_store.records()[0]
            self.assertEqual(saved["url"], self.article["url"])
            self.assertEqual(saved["canonical_url"], "https://example.com/original")
            self.assertEqual(saved["fetch_error"], "HTTP 403")
            self.store.update_metadata(self.article["id"], {"url": "https://example.com/rewritten"})
            with self.assertRaisesRegex(RuntimeError, "ID/URL"):
                content_store.snapshot()


if __name__ == "__main__":
    unittest.main()
