"""Versioned news records are durable; SQLite is a disposable collection runner."""
from __future__ import annotations
import argparse,json,sqlite3,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"collector"))
from src.storage import Storage
from src.keywords import load_keywords,matched_keywords

def records():
    out=[]
    for p in sorted((ROOT/"content").glob("news-*.json")):out.extend(json.loads(p.read_text()))
    if len({a["id"] for a in out})!=len(out):raise ValueError("Duplicate IDs")
    if len({a["url"] for a in out})!=len(out):raise ValueError("Duplicate URLs")
    return sorted(out,key=lambda a:a["id"])

def save(rows):
    buckets={}
    for a in rows:buckets.setdefault(int(a["id"])//500,[]).append(a)
    folder=ROOT/"content";folder.mkdir(exist_ok=True)
    for n,items in buckets.items():(folder/f"news-{n:03}.json").write_text(json.dumps(sorted(items,key=lambda a:a["id"]),ensure_ascii=False,separators=(",",":")))
    for p in folder.glob("news-*.json"):
        if int(p.stem.split("-")[1]) not in buckets:p.unlink()

def restore():
    path=ROOT/"collector/data/news.db"
    if path.exists():raise RuntimeError("Refusing to overwrite a runner database.")
    store=Storage(path);columns=[r[1] for r in store.conn.execute("pragma table_info(articles)")]
    kws=load_keywords(ROOT/"collector/config/watch_keywords.json")
    for item in records():
        a=dict(item)
        if not a.get("matched_keywords"):
            found=matched_keywords(a,kws);a["matched_keywords"]="|"+"|".join(found)+"|" if found else ""
        if not a.get("fetch_status"):a["fetch_status"]="success" if a.get("article_text") else "summary_only"
        names=[k for k in columns if k in a]
        values=[json.dumps(a[k],ensure_ascii=False) if k in {"industry_tags","companies"} else a[k] for k in names]
        store.conn.execute("insert into articles("+",".join(names)+") values("+",".join("?" for _ in names)+")",values)
    store.conn.commit();store.close();print("Restored",len(records()),"records")

def snapshot():
    conn=sqlite3.connect(ROOT/"collector/data/news.db");conn.row_factory=sqlite3.Row
    fields={"summary_basis","canonical_url","fetch_error","link_resolver","ai_model","translate_model","id","url","original_url","title_original","title_cn","source_id","source_name","publisher","author","layer","published_at","updated_at","rss_published_at","date_source","crawled_at","archived_at","rss_summary","article_text","summary_cn","main_image","score","score_reason","industry_tags","companies","worth_attention","fetch_status","ai_status","matched_keywords","article_text_cn","translate_status"}
    old={a["id"]:a for a in records()};rows=[]
    for row in conn.execute("select * from articles"):
        a={k:row[k] for k in sorted(fields) if k in row.keys()}
        for k in ["industry_tags","companies"]:
            try:a[k]=json.loads(a.get(k) or "[]")
            except (ValueError,TypeError):a[k]=[]
        for k in ["migration_origin","migration_missing_fields"]:
            if k in old.get(a["id"],{}):a[k]=old[a["id"]][k]
        rows.append(a)
    conn.close()
    current={a["id"]:a for a in rows}
    if not set(old).issubset(current):raise RuntimeError("Refusing to lose historical IDs.")
    if any(current[i]["url"]!=a["url"] for i,a in old.items()):raise RuntimeError("Historical ID/URL mapping changed.")
    if len({a["url"] for a in rows})!=len(rows):raise RuntimeError("Duplicate archive URLs.")
    save(rows);print("Saved",len(rows),"durable records")

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("action",choices=["restore","snapshot","import"]);p.add_argument("--input",type=Path);args=p.parse_args()
    if args.action=="restore":restore()
    elif args.action=="snapshot":snapshot()
    else:
        if records():raise RuntimeError("Initial import requires an empty archive.")
        rows=json.loads(args.input.read_text());save(rows);print("Imported",len(rows),"records")
