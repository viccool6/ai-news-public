"""Serve only the public bundle on localhost, without stale browser responses."""
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from functools import partial
from pathlib import Path
import argparse

class FreshPreview(SimpleHTTPRequestHandler):
    def do_GET(self):
        for name in ["If-Modified-Since","If-None-Match"]:
            if name in self.headers:del self.headers[name]
        super().do_GET()

    def end_headers(self):
        self.send_header("Cache-Control","no-store, no-cache, must-revalidate")
        super().end_headers()

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument('--port',type=int,default=8766);a=p.parse_args()
    root=Path(__file__).resolve().parents[1]/'.cache/pages'
    if not (root/'index.html').exists():raise SystemExit('Build the public bundle first.')
    server=ThreadingHTTPServer(('127.0.0.1',a.port),partial(FreshPreview,directory=str(root)))
    print(f'Preview: http://127.0.0.1:{a.port}/',flush=True)
    server.serve_forever()
