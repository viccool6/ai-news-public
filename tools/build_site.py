"""Generate public catalog and article chunks, with no secrets or SQLite file."""
from __future__ import annotations
import hashlib,json,sys
from collections import defaultdict
from datetime import datetime,timezone
from content_store import ROOT,records
sys.path.insert(0,str(ROOT/"collector"))
from src.keywords import load_keywords,matched_keywords
from src.search import article_paragraphs,filter_boilerplate_pairs
GROUPS=[("产业动向",["算力","数据中心","先进封装","资本开支","出口管制","液冷","光模块"]),("关键技术",["HBM","GPU","ASIC","CoWoS","CPO","DRAM"]),("芯片厂商",["NVIDIA/英伟达","TSMC/台积电","SK Hynix/海力士","Broadcom/博通"]),("大模型",["OpenAI","Anthropic"])]
META={"canonical_url","fetch_status","id","url","title_original","title_cn","source_name","publisher","summary_cn","rss_summary","score","industry_tags","companies","published_at","rss_published_at","crawled_at","archived_at","date_source","ai_status","matched_keywords"}
def main():
    source=records()
    if not source:raise RuntimeError("No historical records.")
    kws=load_keywords(ROOT/"collector/config/watch_keywords.json");known={k for _,g in GROUPS for k in g}
    groups=[{"category":cat,"items":[k for k in items if k in kws]} for cat,items in GROUPS]
    extras=[k for k in kws if k not in known]
    if extras:groups.append({"category":"其他","items":extras})
    chunks=defaultdict(dict);index=[]
    for source_article in source:
        if source_article.get("fetch_status") in {"paywalled","excluded"}:continue
        a=dict(source_article);a["id"]=int(a["id"])
        for k in ["industry_tags","companies"]:
            if not isinstance(a.get(k),list):a[k]=[]
        if not a.get("matched_keywords"):
            found=matched_keywords(a,kws);a["matched_keywords"]="|"+"|".join(found)+"|" if found else ""
        en,cn=filter_boilerplate_pairs(article_paragraphs(a.get("article_text")),article_paragraphs(a.get("article_text_cn")))
        cut=next((i for i,p in enumerate(en) if p.strip().upper().startswith("THE DECODER+")),None)
        if cut is not None:en,cn=en[:cut],cn[:cut]
        a["article_text"]="\n".join(en);a["article_text_cn"]="\n".join(cn)
        chunks[a["id"]//250][str(a["id"])]={k:a.get(k,"") for k in sorted(META|{"article_text","article_text_cn","translate_status","main_image","score_reason","migration_origin","migration_missing_fields"})}
        index.append({k:a.get(k,"") for k in sorted(META)})
    data=ROOT/"data";data.mkdir(exist_ok=True)
    for n,items in chunks.items():(data/f"articles-{n}.json").write_text(json.dumps(items,ensure_ascii=False,separators=(",",":")))
    for p in data.glob("articles-*.json"):
        if int(p.stem.split("-")[1]) not in chunks:p.unlink()
    catalog={"schema":1,"site":json.loads((ROOT/"site.json").read_text()),"articles":index,"groups":groups,"chunks":sorted(chunks),"last_crawled_at":max(str(a.get("crawled_at") or "") for a in source),"generated_at":datetime.now(timezone.utc).isoformat()}
    (ROOT/"catalog.json").write_text(json.dumps(catalog,ensure_ascii=False,separators=(",",":")))
    topics={"site":catalog["site"],"groups":[{"category":g["category"],"items":[{"name":name,"count":sum(name in str(a.get("matched_keywords") or "").split("|") for a in index)} for name in g["items"]]} for g in groups],"total":len(index),"date":catalog["last_crawled_at"][:10]}
    (ROOT/"topics-data.json").write_text(json.dumps(topics,ensure_ascii=False,separators=(",",":")))
    public=[a for chunk in chunks.values() for a in chunk.values()]
    report={"archive_records":len(source),"published_records":len(index),"archive_records_with_chinese_text":sum(bool(a.get("article_text_cn")) for a in source),"bilingual_records":sum(bool(a.get("article_text") and a.get("article_text_cn")) for a in public),"article_id_sha256":hashlib.sha256(",".join(str(a["id"]) for a in source).encode()).hexdigest(),"max_public_file_bytes":max(p.stat().st_size for p in data.glob("*.json"))}
    (ROOT/"build-report.json").write_text(json.dumps(report,ensure_ascii=False,indent=2))
    print(json.dumps(report,ensure_ascii=False))
if __name__=="__main__":main()
