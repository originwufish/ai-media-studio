"""Serve this archive page with the APIs/static assets of the running backend.

Usage: python serve.py [--port 8091] [--backend http://127.0.0.1:8080]
"""
import argparse
import http.server
import os
import socketserver
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
INDEX = os.path.join(HERE, "index.html")
FRONTEND = os.path.abspath(os.path.join(HERE, "..", "..", "frontend"))

parser = argparse.ArgumentParser()
parser.add_argument("--port", type=int, default=8091)
parser.add_argument("--backend", default="http://127.0.0.1:8080")
args = parser.parse_args()
BACKEND = args.backend.rstrip("/")


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send_file(self, path, ctype):
        with open(path, "rb") as f:
            data = f.read()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def proxy(self, path):
        try:
            req = urllib.request.Request(BACKEND + path)
            with urllib.request.urlopen(req, timeout=20) as r:
                data = r.read()
                self.send_response(r.status)
                for k, v in r.headers.items():
                    if k.lower() not in ("content-length", "transfer-encoding", "connection"):
                        self.send_header(k, v)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
        except Exception as e:
            self.send_response(502)
            self.end_headers()
            self.wfile.write(str(e).encode())

    def do_GET(self):
        path = urllib.parse.unquote(self.path.split("?")[0])
        if path in ("/", "/index.html"):
            self.send_file(INDEX, "text/html; charset=utf-8")
            return
        if path.startswith("/static/"):
            fp = os.path.normpath(os.path.join(FRONTEND, path[len("/static/"):].lstrip("/")))
            if fp.startswith(FRONTEND) and os.path.isfile(fp):
                import mimetypes
                self.send_file(fp, mimetypes.guess_type(fp)[0] or "application/octet-stream")
                return
        if path.startswith(("/api/", "/output/", "/voices/")):
            self.proxy(path)
            return
        self.send_response(404)
        self.end_headers()


socketserver.TCPServer.allow_reuse_address = True
with socketserver.TCPServer(("127.0.0.1", args.port), Handler) as s:
    print(f"serving http://127.0.0.1:{args.port}/  (backend {BACKEND})")
    s.serve_forever()
