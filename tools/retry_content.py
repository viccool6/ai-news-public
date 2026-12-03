"""Bounded recovery of incomplete articles, preserving IDs, URLs and good text."""
from __future__ import annotations

import argparse
import json
import os
import sys
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path

from content_store import ROOT, records

sys.path.insert(0, str(ROOT / "collector"))
from src.article_parser import extract_article, _is_aggregator_wrapper, _content_is_complete
from src.ai_client import analyze
from src.translator import translate_text
from src.storage import Storage
from src.keywords import load_keywords
from src.utils import normalize_url
from run import _should_translate


def eligible(article, state, now):
    if article.get("fetch_status") not in {"failed", "summary_only"}:
        return False
    # Never replace a previously translated historical article automatically.
    if article.get("article_text_cn"):
        return False
    retry = state.get(str(article["id"]), {})
    if retry.get("attempts", 0) >= 3:
        return False
    return str(retry.get("next_retry_at") or "") <= now.isoformat()


def repair(article, store, blacklist, skip_patterns, rules, prompt):
    """A failed or shorter re-fetch cannot erase an existing body or AI result."""
    target = article.get("canonical_url") or article.get("original_url") or article["url"]
    parsed = extract_article(target, expected_title=article.get("title_original", ""),
                             blacklist=blacklist, skip_patterns=skip_patterns)
    status = parsed["fetch_status"]
    metadata = {"fetch_error": parsed.get("fetch_error", ""),
                "link_resolver": parsed.get("link_resolver") or article.get("link_resolver", "")}
    canonical = normalize_url(parsed.get("final_url") or "")
    if canonical and not _is_aggregator_wrapper(canonical):
        metadata["canonical_url"] = canonical
    old_text = article.get("article_text") or ""
    new_text = parsed.get("text") or ""
    use_new_text = len(new_text) >= len(old_text)
    recovered = status == "success" and bool(new_text) and (
        use_new_text or _content_is_complete(old_text, article.get("title_original", "")))
    if status in {"excluded", "paywalled"}:
        metadata["fetch_status"] = status
    elif recovered or (new_text and len(new_text) > len(old_text)):
        metadata.update(article_text=new_text if use_new_text else old_text, fetch_status=status)
        for key in ("publisher", "author", "main_image", "published_at", "date_source"):
            if parsed.get(key):
                metadata[key] = parsed[key]
    elif not old_text:
        metadata["fetch_status"] = status
    # No url, id, title or existing translation is changed here.
    store.update_metadata(int(article["id"]), metadata)
    refreshed = dict(article, **metadata)
    ai_status = article.get("ai_status", "")
    translation = "unchanged"
    if recovered:
        if ai_status != "success":
            result = analyze(refreshed, rules, prompt)
            if result.get("ai_status") == "success":
                store.update_ai_result(int(article["id"]), result)
                refreshed.update(result)
                ai_status = "success"
        if _should_translate(refreshed) and not article.get("article_text_cn"):
            result = translate_text(refreshed["article_text"])
            translation = result.get("translate_status", "failed")
            if result.get("article_text_cn"):
                store.update_translation(int(article["id"]), result["article_text_cn"],
                                         translation, result.get("translate_model", ""))
    return {"id": article["id"], "fetch_status": status, "recovered": recovered,
            "translation": translation, "ai_status": ai_status,
            "error": parsed.get("fetch_error", "")}


def next_state(previous, result, now):
    attempts = previous.get("attempts", 0) + 1
    error = result.get("error", "")
    blocked = any(code in error for code in ("403", "429"))
    days = 7 if blocked else (1, 3, 7)[min(attempts - 1, 2)]
    return {"attempts": attempts, "last_checked_at": now.isoformat(),
            "next_retry_at": (now + timedelta(days=days)).isoformat(),
            "last_status": result["fetch_status"]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--limit", type=int, default=20)
    args = parser.parse_args()
    if not 1 <= args.limit <= 100:
        parser.error("--limit must be between 1 and 100")
    now = datetime.now(timezone.utc)
    state_path = ROOT / "content/retry-state.json"
    state = json.loads(state_path.read_text()) if state_path.exists() else {}
    candidates = [a for a in records() if eligible(a, state, now)]
    candidates.sort(key=lambda a: (str(a["id"]) in state, -int(a["id"])))
    config = ROOT / "collector/config"
    blacklist = json.loads((config / "publisher_blacklist.json").read_text())["domains"]
    skip = json.loads((config / "skip_content_patterns.json").read_text())
    rules = json.loads((config / "scoring_rules.json").read_text())
    prompt = (ROOT / "collector/prompts/news_analysis.md").read_text()
    store = Storage(ROOT / "collector/data/news.db", keywords=load_keywords(config / "watch_keywords.json"))
    results = []
    try:
        for article in candidates[:args.limit]:
            result = repair(article, store, blacklist, skip, rules, prompt)
            results.append(result)
            key = str(article["id"])
            if result["recovered"] or result["fetch_status"] in {"excluded", "paywalled"}:
                state.pop(key, None)
            else:
                state[key] = next_state(state.get(key, {}), result, now)
            print("CONTENT_RETRY", json.dumps(result, ensure_ascii=False), flush=True)
    finally:
        store.close()
    state_path.write_text(json.dumps(state, ensure_ascii=False, indent=2))
    report = {"checked_at": now.isoformat(), "eligible": len(candidates), "attempted": len(results),
              "recovered": sum(r["recovered"] for r in results),
              "statuses": dict(Counter(r["fetch_status"] for r in results)), "results": results}
    report_path = ROOT / ".cache/retry-report.json"
    report_path.parent.mkdir(exist_ok=True)
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2))
    print("CONTENT_RETRY_SUMMARY", json.dumps({k: v for k, v in report.items() if k != "results"}, ensure_ascii=False))
    if os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as stream:
            stream.write(f"### 正文补抓\n\n本轮尝试 {len(results)} 篇，恢复完整正文 {report['recovered']} 篇。\n\n")
            for status, count in report["statuses"].items():
                stream.write(f"- {status}: {count}\n")


if __name__ == "__main__":
    main()
