"""Generate public catalog and article chunks, with no secrets or SQLite file."""
from __future__ import annotations
import hashlib,json,sys
from collections import defaultdict
from datetime import datetime,timezone
from zoneinfo import ZoneInfo
from content_store import ROOT,records
sys.path.insert(0,str(ROOT/"collector"))
from src.keywords import load_keywords,matched_keywords
from src.reading import reading_state
from src.companies import normalize as normalize_companies,catalog as company_catalog
from src.taxonomy import classify,topic_groups,config as taxonomy_config
from src.search import article_paragraphs,filter_boilerplate_pairs
LEGACY_GROUPS=[("产业动向",["算力","数据中心","先进封装","资本开支","出口管制","液冷","光模块"]),("关键技术",["HBM","GPU","ASIC","CoWoS","CPO","DRAM"]),("芯片厂商",["NVIDIA/英伟达","TSMC/台积电","SK Hynix/海力士","Broadcom/博通"]),("大模型",["OpenAI","Anthropic"])]
META={"company_ids","related_company_ids","product_ids","companies_normalized","company_registry_version","sectors","event_types","sector_review","taxonomy_version","reading_state","summary_basis","canonical_url","fetch_status","id","url","title_original","title_cn","source_name","publisher","summary_cn","rss_summary","score","industry_tags","companies","published_at","rss_published_at","crawled_at","archived_at","date_source","ai_status","matched_keywords"}
def select_featured(ordered,limit=5):
    selected=[a for a in ordered if a.get("score",0)>=4 and a.get("ai_status")=="success" and a.get("title_cn") and a["title_cn"]!=a.get("title_original")][:limit]
    selected_ids={a["id"] for a in selected}
    selected.extend(a for a in ordered if a["id"] not in selected_ids)
    return selected[:limit]


def main():
    source=records()
    if not source:raise RuntimeError("No historical records.")
    kws=load_keywords(ROOT/"collector/config/watch_keywords.json")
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
        a["reading_state"]=reading_state(a)
        a.update(classify(a))
        a.update(normalize_companies(a))
        chunks[a["id"]//250][str(a["id"])]={k:a.get(k,"") for k in sorted(META|{"article_text","article_text_cn","translate_status","main_image","score_reason","migration_origin","migration_missing_fields","sector_evidence","sector_review_reason","company_evidence"})}
        index.append({k:a.get(k,"") for k in sorted(META)})
    data=ROOT/"data";data.mkdir(exist_ok=True)
    for n,items in chunks.items():(data/f"articles-{n}.json").write_text(json.dumps(items,ensure_ascii=False,separators=(",",":")))
    for p in data.glob("articles-*.json"):
        if int(p.stem.split("-")[1]) not in chunks:p.unlink()
    articles_dir=ROOT/"articles";articles_dir.mkdir(exist_ok=True)
    public_ids=set()
    for items in chunks.values():
        for key,article in items.items():
            public_ids.add(key)
            (articles_dir/f"{key}.json").write_text(json.dumps(article,ensure_ascii=False,separators=(",",":")))
    for path in articles_dir.glob("*.json"):
        if path.stem.isdigit() and path.stem not in public_ids:path.unlink()
    search_dir=ROOT/"search";search_dir.mkdir(exist_ok=True)
    shards=[]
    for number,items in sorted(chunks.items()):
        payload=json.dumps({"documents":[[int(key),(a["article_text"]+" "+a["article_text_cn"]).lower()] for key,a in items.items()]},ensure_ascii=False,separators=(",",":")).encode()
        name=f"bodies-{number}.json";(search_dir/name).write_bytes(payload)
        shards.append("search/"+name+"?v="+hashlib.sha256(payload).hexdigest()[:12])
    for path in search_dir.glob("bodies-*.json"):
        if int(path.stem.split("-")[1]) not in chunks:path.unlink()
    search_bytes=json.dumps({"schema":1,"shards":shards},separators=(",",":")).encode()
    (ROOT/"search-index.json").write_bytes(search_bytes)
    search_url="search-index.json?v="+hashlib.sha256(search_bytes).hexdigest()[:12]
    worker_url="assets/search-worker.js?v="+hashlib.sha256((ROOT/"assets/search-worker.js").read_bytes()).hexdigest()[:12]
    status_path=ROOT/"collection-status.json"
    status=json.loads(status_path.read_text()) if status_path.exists() else {}
    topic_sections=topic_groups(index,kws)
    groups=[{"category":name,"items":[kw for kw in items if kw in kws]} for name,items in LEGACY_GROUPS]
    cfg=taxonomy_config()
    taxonomy={"version":cfg["version"],"sectors":[{"id":s["id"],"name":s["name"]} for s in cfg["sectors"]],"events":[{"id":e["id"],"name":e["name"]} for e in cfg["events"]],"review_count":sum(bool(a["sector_review"]) for a in index)}
    companies,products=company_catalog(index)
    catalog={"company_catalog":companies,"product_catalog":products,"taxonomy":taxonomy,"search_index":search_url,"search_worker":worker_url,"collection_status":status,"schema":1,"site":json.loads((ROOT/"site.json").read_text()),"articles":index,"groups":groups,"chunks":sorted(chunks),"last_crawled_at":max(str(a.get("crawled_at") or "") for a in source),"generated_at":datetime.now(timezone.utc).isoformat()}
    (ROOT/"catalog.json").write_text(json.dumps(catalog,ensure_ascii=False,separators=(",",":")))
    def display_day(a):
        value=str(a.get("published_at") or a.get("rss_published_at") or a.get("crawled_at") or a.get("archived_at") or "")
        if len(value)==10:return value
        try:
            parsed=datetime.fromisoformat(value.replace("Z","+00:00"))
            if not parsed.tzinfo:parsed=parsed.replace(tzinfo=timezone.utc)
            return parsed.astimezone(ZoneInfo("Asia/Shanghai")).strftime("%Y-%m-%d")
        except ValueError:return value[:10]
    ordered=sorted(index,key=lambda a:(display_day(a),a["id"]),reverse=True)
    leads=select_featured(ordered)
    home={k:v for k,v in catalog.items() if k not in {"articles","chunks"}}
    home.update(total=len(index),articles=ordered[:20],lead=leads[0] if leads else None,leads=leads)
    (ROOT/"home.json").write_text(json.dumps(home,ensure_ascii=False,separators=(",",":")))
    updated_at=status.get("completed_at") or catalog["last_crawled_at"]
    topics={"updated_at":updated_at,"update_label":"最近采集" if status else "数据更新","partial":bool(status.get("partial")),"site":catalog["site"],"groups":topic_sections,"review_count":taxonomy["review_count"],"total":len(index),"date":catalog["last_crawled_at"][:10]}
    (ROOT/"topics-taxonomy.json").write_text(json.dumps(topics,ensure_ascii=False,separators=(",",":")))
    legacy_topics=dict(topics)
    legacy_topics["groups"]=[{"category":g["category"],"items":[{"name":name,"count":sum(name in str(a.get("matched_keywords") or "").split("|") for a in index)} for name in g["items"]]} for g in groups]
    (ROOT/"topics-data.json").write_text(json.dumps(legacy_topics,ensure_ascii=False,separators=(",",":")))
    public=[a for chunk in chunks.values() for a in chunk.values()]
    report={"archive_records":len(source),"published_records":len(index),"archive_records_with_chinese_text":sum(bool(a.get("article_text_cn")) for a in source),"bilingual_records":sum(bool(a.get("article_text") and a.get("article_text_cn")) for a in public),"article_id_sha256":hashlib.sha256(",".join(str(a["id"]) for a in source).encode()).hexdigest(),"max_public_file_bytes":max(p.stat().st_size for p in data.glob("*.json"))}
    report.update(sector_counts={s["id"]:sum(s["id"] in a["sectors"] for a in index) for s in cfg["sectors"]},sector_review_count=taxonomy["review_count"])
    article_sizes=sorted(p.stat().st_size for p in articles_dir.glob("*.json") if p.stem in public_ids)
    report.update(max_article_file_bytes=max(article_sizes),median_article_file_bytes=article_sizes[len(article_sizes)//2],reading_counts={state:sum(a["reading_state"]==state for a in public) for state in ["full","excerpt","summary"]})
    (ROOT/"build-report.json").write_text(json.dumps(report,ensure_ascii=False,indent=2))
    print(json.dumps(report,ensure_ascii=False))
if __name__=="__main__":main()
