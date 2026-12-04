"""Keep body availability separate from the evidence used for a summary."""


def reading_state(article):
    original = bool((article.get("article_text") or "").strip())
    translated = bool((article.get("article_text_cn") or "").strip())
    if not (original or translated):
        return "summary"
    complete = article.get("fetch_status") == "success" or (
        original and translated and article.get("translate_status") == "success")
    return "full" if complete else "excerpt"


def summary_basis(article):
    """Call when producing a summary, never infer it later from a repaired body."""
    if (article.get("article_text") or "").strip():
        return "body" if article.get("fetch_status") == "success" else "excerpt"
    return "rss" if (article.get("rss_summary") or "").strip() else "unknown"
