#!/usr/bin/env python3
"""Run Bio Final Drill so every answer is saved to progress.txt in this folder.

    python3 serve.py            # opens http://localhost:8000
    python3 serve.py --lan      # also reachable from your phone on the same Wi-Fi
    python3 serve.py --port 9000

No packages needed: standard library only.
"""
import argparse
import http.server
import json
import os
import socket
import threading
import webbrowser

ROOT = os.path.dirname(os.path.abspath(__file__))
PROGRESS = os.path.join(ROOT, "progress.txt")
LOCK = threading.Lock()


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _json(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/api/ping":
            return self._json(200, {"ok": True})
        if path == "/progress.txt" and not os.path.exists(PROGRESS):
            open(PROGRESS, "a", encoding="utf-8").close()
        return super().do_GET()

    def do_POST(self):
        if self.path.split("?", 1)[0] != "/api/append":
            return self._json(404, {"ok": False})
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0 or n > 1_000_000:
            return self._json(400, {"ok": False})
        text = self.rfile.read(n).decode("utf-8", "replace").replace("\r\n", "\n")
        if not text.endswith("\n"):
            text += "\n"
        with LOCK:
            prefix = ""
            if os.path.exists(PROGRESS) and os.path.getsize(PROGRESS) > 0:
                with open(PROGRESS, "rb") as f:
                    f.seek(-1, os.SEEK_END)
                    if f.read(1) != b"\n":
                        prefix = "\n"
            with open(PROGRESS, "a", encoding="utf-8") as f:
                f.write(prefix + text)
                f.flush()
                os.fsync(f.fileno())
        return self._json(200, {"ok": True})

    def log_message(self, fmt, *args):
        if self.command == "POST":
            print("saved answer to progress.txt")


def lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except OSError:
        return None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--lan", action="store_true", help="listen on your local network, not just this computer")
    ap.add_argument("--no-browser", action="store_true")
    a = ap.parse_args()
    host = "0.0.0.0" if a.lan else "127.0.0.1"
    srv = http.server.ThreadingHTTPServer((host, a.port), Handler)
    url = f"http://localhost:{a.port}/"
    print(f"Bio Final Drill is running at {url}")
    if a.lan and lan_ip():
        print(f"On your phone (same Wi-Fi): http://{lan_ip()}:{a.port}/")
    print(f"Answers are saved to {PROGRESS}\nPress Ctrl+C to stop.")
    if not a.no_browser:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
