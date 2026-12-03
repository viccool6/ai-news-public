"""Only public assets enter the Pages artifact."""
import shutil
from pathlib import Path
root=Path(__file__).resolve().parents[1];out=root/".cache/pages"
if out.exists():shutil.rmtree(out)
out.mkdir(parents=True)
for name in ["index.html","catalog.json","build-report.json"]:shutil.copy2(root/name,out/name)
for name in ["assets","data"]:shutil.copytree(root/name,out/name)
(out/".nojekyll").touch()
print(out)
