import sys
import unittest
from pathlib import Path
from unittest.mock import patch

import requests

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "collector"))
from src.article_encoding import decode_html, repair_punctuation
from src.article_parser import extract_article


def response(body, content_type="text/html"):
    r = requests.Response()
    r.status_code = 200
    r.url = "https://example.com/research"
    r.headers["Content-Type"] = content_type
    r._content = body
    r.encoding = requests.utils.get_encoding_from_headers(r.headers)
    return r


class ArticleEncodingTests(unittest.TestCase):
    def test_header_default_is_not_a_charset_declaration(self):
        text = '<meta charset="UTF-8">Huang’s “test” — 5 µm → 8 µm'
        page = response(text.encode())
        self.assertNotEqual(page.text, text)
        self.assertEqual(decode_html(page), text)

    def test_true_legacy_and_explicit_encoding(self):
        note = "Équipe’s résumé — £5"
        raw = note.encode("cp1252")
        self.assertEqual(decode_html(response(raw, "text/html; charset=windows-1252")), note)
        self.assertEqual(decode_html(response(b"caf\xe9")), "café")

    def test_mixed_copy_preserves_names_and_valid_text(self):
        normal = "Châtaignier · Ngân Vũ · 中英 · What’s next? — €2"
        damaged = normal.replace("’", "â€™").replace("—", "â\x80\x94")
        self.assertEqual(repair_punctuation(damaged), normal)
        self.assertEqual(repair_punctuation(normal), normal)

    def test_extract_reads_utf8_before_text_cleanup(self):
        text = "Today’s analysis covers “chips” — demand rose 10–20% at the factory. "
        html = '<meta charset="utf-8"><article><p>' + text * 14 + "</p></article>"
        page = response(html.encode())
        with patch("src.article_parser.requests.get", return_value=page):
            result = extract_article(page.url, "Chips")
        self.assertIn("Today’s analysis covers “chips” — demand rose 10–20%", result["text"])
