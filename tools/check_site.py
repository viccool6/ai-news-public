"""Check archive coverage, chunk links and publish boundaries before deployment."""
import json,re
from pathlib import Path
from content_store import ROOT,records

catalog=json.loads((ROOT/"catalog.json").read_text())
archive=records();ids={a["id"] for a in catalog["articles"]};expected={a["id"] for a in archive if a.get("fetch_status") not in {"paywalled","excluded"}}
assert ids==expected, "Public index does not cover the expected archive"
data={}
for n in catalog["chunks"]:
    p=ROOT/"data"/f"articles-{n}.json";assert p.is_file()
    for key,a in json.loads(p.read_text()).items():
        assert str(a["id"])==key and int(key)//250==n
        assert key not in data
        assert not any(k in a for k in ["ai_error","fetch_error","AI_API_KEY","LOGIN_PASSWORD_HASH"])
        data[key]=a
assert {int(k) for k in data}==ids
article_paths={p.stem:p for p in (ROOT/"articles").glob("*.json")}
assert {int(k) for k in article_paths}==ids, "Per-article files do not match public IDs"
from src.reading import reading_state
for key,article in data.items():
    assert json.loads(article_paths[key].read_text())==article, "Single-article payload differs from archive export"
    assert article["reading_state"]==reading_state(article)
for article in catalog["articles"]:
    assert article["reading_state"]==data[str(article["id"])]["reading_state"]

home=json.loads((ROOT/"home.json").read_text())
assert home["total"]==len(ids) and len(home["articles"])<=20
assert {a["id"] for a in home["articles"]}<=ids
assert len(home["leads"])==min(5,len(ids))
assert len({a["id"] for a in home["leads"]})==len(home["leads"])
assert home["lead"]==home["leads"][0]
for article in home["articles"]+home["leads"]:
    assert article["reading_state"]==data[str(article["id"])]["reading_state"]
assert (ROOT/"home.json").stat().st_size<200_000, "Home payload exceeds 200KB"
manifest=json.loads((ROOT/"search-index.json").read_text());search={}
for name in manifest["shards"]:
    for aid,text in json.loads((ROOT/name.split("?")[0]).read_text())["documents"]:
        assert aid not in search
        search[aid]=text
assert set(search)==ids
for key,a in data.items():
    assert search[int(key)]==(a["article_text"]+" "+a["article_text_cn"]).lower(), "Full-text search lost article content"

for p in [ROOT/"catalog.json",*(ROOT/"data").glob("*.json"),*(ROOT/"content").glob("*.json")]:
    assert p.stat().st_size<24_000_000, f"{p.name} is too large for browser upload"
    s=p.read_text()
    assert not re.search(r"-----BEGIN (?:OPENSSH|RSA|EC) PRIVATE KEY-----",s)
assert (ROOT/"index.html").is_file()
assert all((ROOT/"assets"/n).is_file() for n in ["site.css","public.css","app.js","loading.js","lead-landscape.webp"])
assert not (ROOT/".env").exists()
topics=json.loads((ROOT/"topics-data.json").read_text())
assert topics["total"]==len(ids)
for group in topics["groups"]:
    for item in group["items"]:
        assert item["count"]==sum(item["name"] in str(a.get("matched_keywords") or "").split("|") for a in catalog["articles"])
for p in [ROOT/"index.html",ROOT/"topics.html",*(ROOT/"assets").glob("*.js")]:
    assert not re.search(r"https?://(?:127\.0\.0\.1|localhost)(?::\d+)?",p.read_text()),f"Localhost link in {p.name}"
assert all((ROOT/"assets"/name).is_file() for name in ["topic-glass.js","topic-glass.css"])
print("SITE_CHECK_OK",len(ids),"articles;",sum(bool(a.get("article_text") and a.get("article_text_cn")) for a in data.values()),"bilingual records")
