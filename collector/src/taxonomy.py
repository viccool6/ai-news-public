"""Transparent browse facets. Original article tags, summaries and scores stay intact."""
import json
import re
from functools import lru_cache
from pathlib import Path

MODEL = r"大模型|基础模型|多模态模型|世界模型|开源模型|模型.{0,12}(?:发布|开源|训练|推理|评测|性能|能力|基准)|(?:发布|推出|开源).{0,24}模型|\b(?:llms?|large language models?|foundation models?|language models?|world models?|AI models?|reasoning models?|multimodal models?)\b"
APP = r"AI.{0,6}(?:编程|浏览器|搜索|办公|客服|营销|应用|工具|产品|采用|落地)|企业.{0,8}(?:采用|部署|应用).{0,8}AI|智能体.{0,8}(?:应用|产品|工作流)|自动化工作流|\b(?:AI[- ]?(?:powered )?(?:coding|browser|search|application|tool|product)|coding assistants?|chatbots?|enterprise adoption|Replit|Cursor|Windsurf|Emergent|ChatGPT|Perplexity)\b"
INFRA = r"数据中心|算力|云计算|云服务|云业务|服务器|电力|液冷|散热|网络互联|GPU租赁|\b(?:cloud|datacenters?|data centers?|servers?|compute|infrastructure|power|cooling)\b"
AGENT = r"智能体|\bagents?\b"


@lru_cache(maxsize=1)
def config():
    return json.loads((Path(__file__).resolve().parents[1] / "config/taxonomy.json").read_text())


def matched(pattern, text):
    return bool(re.search(pattern, text, re.IGNORECASE))


def classify(article):
    cfg = config()
    by_id={s["id"]:s for s in cfg["sectors"]}
    tags = set(article.get("industry_tags") or [])
    headline = "\n".join(str(article.get(k) or "") for k in ("title_cn", "title_original"))
    summary = str(article.get("summary_cn") or article.get("rss_summary") or "")
    model = matched(MODEL, headline)
    app = matched(APP, headline) or bool(tags.intersection(by_id["applications"]["tags"]))
    sectors, evidence = [], {}
    for sector in cfg["sectors"]:
        if sector["id"] in {"models", "applications"}:
            continue
        hits = sorted(tags.intersection(sector["tags"]))
        if sector["id"]=="infrastructure" and hits==["云厂商"] and not matched(INFRA,headline):
            if model or app or not matched(INFRA,summary):
                continue
        if hits:
            sectors.append(sector["id"])
            evidence[sector["id"]] = ["existing_tag:" + t for t in hits]
    agent = matched(AGENT, headline)
    if model or (agent and not app):
        sectors.append("models"); evidence["models"] = ["headline:model_or_agent"]
    if app:
        sectors.append("applications"); evidence["applications"] = ["headline_or_tag:application"]
    review = False
    review_reason = ""
    if "大模型" in tags and not (model or app or agent):
        summary_model, summary_app = matched(MODEL, summary), matched(APP, summary)
        if summary_model and not summary_app:
            sectors.append("models"); evidence["models"] = ["summary:model"]
        elif summary_app and not summary_model:
            sectors.append("applications"); evidence["applications"] = ["summary:application"]
        else:
            review = True
            review_reason = "模型与应用边界待确认"
    if not sectors:
        review = True
        review_reason = review_reason or "缺少明确的产业方向线索"
    events = []
    for event in cfg["events"]:
        text = headline
        if any(matched(pattern, text) for pattern in event["patterns"]):
            if event["id"] == "product":
                if matched(r"发布.{0,6}(?:财报|业绩)|公布.{0,6}财报|releases?.{0,20}(?:earnings|financial results)", headline):
                    continue
                if not matched(r"模型|芯片|产品|平台|工具|服务|系统|应用|\b(?:model|chip|GPU|platform|tool|product|service|software|API)\b", headline):
                    continue
            events.append(event["id"])
    return {"sectors": sectors, "event_types": events, "sector_review": review,
            "sector_evidence": evidence, "sector_review_reason":review_reason, "taxonomy_version": cfg["version"]}


def topic_groups(rows, keywords):
    cfg = config()
    groups = [{"category": "产业方向", "dimension": "sector", "palette_index": 0,
               "items": [{"name": s["name"], "lines": s["lines"], "sector": s["id"],
                          "count": sum(s["id"] in a["sectors"] for a in rows)} for s in cfg["sectors"]]}]
    used = set(cfg["company_keywords"]) | {"资本开支", "出口管制"}
    for group in cfg["technical_groups"]:
        names = [name for name in group["items"] if name in keywords]
        used.update(names)
        groups.append({"category": group["category"], "dimension": "keyword", "palette_index": 1,
                       "items": [{"name": n, "count": sum(n in str(a.get("matched_keywords") or "").split("|") for a in rows)} for n in names]})
    names = [name for name in cfg["company_keywords"] if name in keywords]
    groups.append({"category": "重点企业", "dimension": "company", "palette_index": 2,
                   "items": [{"name": n, "count": sum(n in str(a.get("matched_keywords") or "").split("|") for a in rows)} for n in names]})
    groups.append({"category": "事件类型", "dimension": "event", "palette_index": 3,
                   "items": [{"name": e["name"], "event": e["id"], "count": sum(e["id"] in a["event_types"] for a in rows)} for e in cfg["events"]]})
    # A future watch keyword remains accessible instead of silently disappearing.
    extras = [name for name in keywords if name not in used]
    for offset in range(0, len(extras), 6):
        names = extras[offset:offset + 6]
        groups.append({"category": "其他监测词", "dimension": "keyword", "palette_index": 1,
                       "items": [{"name": n, "count": sum(n in str(a.get("matched_keywords") or "").split("|") for a in rows)} for n in names]})
    return groups
