"""Decode publisher bytes before extraction can remove misdecoded C1 characters."""
from __future__ import annotations

import codecs
import re


def decode_html(response) -> str:
    raw = response.content
    if raw.startswith(codecs.BOM_UTF8):
        return raw.decode("utf-8-sig", errors="replace")
    # Requests assumes ISO-8859-1 for text/html without an HTTP charset, even
    # when the HTML declares UTF-8. Decode strictly while we still have bytes.
    content_type = response.headers.get("Content-Type", "")
    if not re.search(r"(?:^|;)\s*charset\s*=", content_type, re.I):
        try:
            return raw.decode("utf-8")
        except UnicodeDecodeError:
            pass
    return response.text


def _punctuation_table() -> dict[str, str]:
    # Handle pages containing a mix of proper Unicode and already damaged
    # punctuation. Only replace complete, reversible UTF-8 sequences.
    table = {}
    for char in "‘’“”–—…→€•":
        for encoding in ("latin-1", "cp1252"):
            try:
                damaged = char.encode("utf-8").decode(encoding)
            except UnicodeDecodeError:
                continue
            table[damaged] = char
    return table


_PUNCTUATION = _punctuation_table()


def repair_punctuation(text: str) -> str:
    if "â" in text:
        for damaged, correct in _PUNCTUATION.items():
            text = text.replace(damaged, correct)
    return text
