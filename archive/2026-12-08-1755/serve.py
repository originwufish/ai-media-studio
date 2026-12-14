"""Serve this archive page with the APIs/static assets of the running backend.

Usage: python serve.py [--port 8091] [--backend http://127.0.0.1:8080]
"""
import argparse
import http.server
import os
import socketserver
import urllib.error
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

    def proxy(self, path, data=None, ctype=None):
        try:
            req = urllib.request.Request(BACKEND + path, data=data)
            if ctype:
                req.add_header("Content-Type", ctype)
            with urllib.request.urlopen(req, timeout=1900) as r:
                body = r.read()
                self.send_response(r.status)
                for k, v in r.headers.items():
                    if k.lower() not in ("content-length", "transfer-encoding", "connection"):
                        self.send_header(k, v)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
        except urllib.error.HTTPError as e:
            body = e.read()
            self.send_response(e.code)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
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

    def do_POST(self):
        path = urllib.parse.unquote(self.path.split("?")[0])
        if path.startswith("/api/"):
            length = int(self.headers.get("Content-Length") or 0)
            body = self.rfile.read(length) if length else b""
            self.proxy(path, body, self.headers.get("Content-Type"))
            return
        self.send_response(404)
        self.end_headers()


class ThreadedServer(socketserver.ThreadingTCPServer):
    """多线程：一个慢请求（视频生成等长转发）不再冻结整站。"""
    allow_reuse_address = True
    daemon_threads = True

with ThreadedServer(("127.0.0.1", args.port), Handler) as s:
    print(f"serving http://127.0.0.1:{args.port}/  (backend {BACKEND})")
    s.serve_forever()
