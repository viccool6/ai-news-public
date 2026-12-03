"""Read-only diagnostics: no database, model credentials, commits or deployment."""
import json, time, importlib.metadata
from pathlib import Path
from urllib.parse import urlparse
import requests
from googlenewsdecoder import gnewsdecoder
ROOT=Path(__file__).resolve().parents[1]
rows=[a for p in (ROOT/"content").glob("news-*.json") for a in json.loads(p.read_text())]
rows=sorted([a for a in rows if 2718<=int(a["id"])<=2729],key=lambda a:a["id"])
original_get,original_post=requests.get,requests.post
trace=[]
def wrap(fn):
    def request(url,*args,**kwargs):
        kwargs.setdefault("timeout",20)
        r=fn(url,*args,**kwargs)
        u=urlparse(r.url)
        trace.append({"method":"POST" if fn is original_post else "GET","request_path":"batch" if "batchexecute" in url else ("rss/articles" if "/rss/articles/" in url else "articles"),"status":r.status_code,"final_host":u.hostname,"final_path":u.path[:45],"has_signature":"data-n-a-sg" in r.text,"has_selector":"jscontroller" in r.text})
        return r
    return request
requests.get,requests.post=wrap(original_get),wrap(original_post)
print(json.dumps({"decoder_version":importlib.metadata.version("googlenewsdecoder"),"candidates":len(rows)}),flush=True)
results=[]
for a in rows:
    trace.clear();start=time.monotonic()
    result=gnewsdecoder(a["url"],interval=0)
    item={"id":a["id"],"result":result,"trace":list(trace),"elapsed_seconds":round(time.monotonic()-start,2)}
    results.append(item);print(json.dumps(item,ensure_ascii=False),flush=True)
    if any(t["status"]==429 for t in trace):
        print("Stopped after rate limit; no proxy or retry.",flush=True);break
print("DIAGNOSTIC_SUMMARY",json.dumps({"tested":len(results),"decoded":sum(bool(r["result"].get("status")) for r in results)},ensure_ascii=False),flush=True)
