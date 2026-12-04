"""Only public assets enter the Pages artifact."""
import hashlib,re,shutil
from pathlib import Path
root=Path(__file__).resolve().parents[1];out=root/".cache/pages"
# Change asset URLs when their contents change, including in existing browser tabs.
for page in ["index.html","topics.html"]:
    index=root/page;html=index.read_text()
    for asset in sorted((root/"assets").iterdir()):
        if asset.suffix not in {".css",".js"}:continue
        name=asset.name;version=hashlib.sha256(asset.read_bytes()).hexdigest()[:12]
        html=re.sub(r'assets/'+re.escape(name)+r'(?:\?v=[a-zA-Z0-9_-]+)?',"assets/"+name+"?v="+version,html)
    if html!=index.read_text():index.write_text(html)
if out.exists():shutil.rmtree(out)
out.mkdir(parents=True)
for name in ["index.html","topics.html","catalog.json","topics-data.json","topics-taxonomy.json","build-report.json","home.json","search-index.json"]:shutil.copy2(root/name,out/name)
for name in ["assets","data","search","articles"]:shutil.copytree(root/name,out/name)
(out/".nojekyll").touch()
print(out)
