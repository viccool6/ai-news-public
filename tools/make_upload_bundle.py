"""Export Git-tracked project files for browser upload, never runtime files."""
import argparse,json,shutil,subprocess,zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]

def main():
    p=argparse.ArgumentParser();p.add_argument('--output',type=Path,required=True);a=p.parse_args()
    out=a.output.resolve()
    if out.exists():raise RuntimeError('Output already exists; choose a fresh folder.')
    names=subprocess.check_output(['git','ls-files','-z'],cwd=ROOT).decode().split('\0')
    files=[ROOT/n for n in names if n]
    forbidden={'.git','.env','.venv','.cache','.taste-skill','__pycache__'}
    assert all(not forbidden.intersection(f.relative_to(ROOT).parts) for f in files)
    assert all('collector/data' not in str(f.relative_to(ROOT)) for f in files)
    assert len(files)<=100 and all(f.stat().st_size<24_000_000 for f in files)
    for f in files:
        dest=out/f.relative_to(ROOT);dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(f,dest)
    print(json.dumps({'files':len(files),'largest_file_bytes':max(f.stat().st_size for f in files),'output':str(out)},ensure_ascii=False))

if __name__=='__main__':main()
