import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "collector"), str(ROOT / "tools")]
from src.reading import reading_state, summary_basis
from src.ai_client import analyze
from src.storage import Storage


class ReadingStateTests(unittest.TestCase):
    def test_success_flag_without_visible_text_is_summary_only(self):
        # Boilerplate filtering can remove all text from a successful fetch.
        self.assertEqual(reading_state({"fetch_status": "success", "article_text": "  "}), "summary")

    def test_partial_text_is_not_claimed_as_a_full_body(self):
        self.assertEqual(reading_state({"fetch_status": "summary_only", "article_text": "A partial paragraph"}), "excerpt")

    def test_body_availability_does_not_depend_on_score(self):
        self.assertEqual(reading_state({"score": 1, "fetch_status": "success", "article_text": "Source body"}), "full")

    def test_verified_legacy_bilingual_text_remains_readable(self):
        self.assertEqual(reading_state({"fetch_status": "failed", "article_text": "Source body", "article_text_cn": "已有译文", "translate_status": "success"}), "full")

    def test_fallback_summary_records_the_actual_input_basis_without_a_model_call(self):
        result = analyze({"title_original": "A technology update", "rss_summary": "Source RSS description"}, {}, "", force_no_ai=True)
        self.assertEqual(result["summary_basis"], "rss")
        self.assertEqual(summary_basis({"fetch_status": "summary_only", "article_text": "A fragment", "rss_summary": "Description"}), "excerpt")
        self.assertEqual(summary_basis({"fetch_status": "success", "article_text": "A body"}), "body")

    def test_recovered_body_does_not_relabel_an_existing_rss_summary(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = Storage(Path(tmp) / "news.db")
            try:
                store.save({"url": "https://example.com/news", "title_original": "News", "summary_basis": "rss", "fetch_status": "failed"})
                aid = store.conn.execute("select id from articles").fetchone()[0]
                store.update_metadata(aid, {"fetch_status": "success", "article_text": "Recovered original body"})
                row = dict(store.conn.execute("select * from articles").fetchone())
                self.assertEqual(row["summary_basis"], "rss")
                self.assertEqual(reading_state(row), "full")
            finally:
                store.close()


if __name__ == "__main__":
    unittest.main()
