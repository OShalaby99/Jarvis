#!/usr/bin/env python3
"""Serves the Jarvis HUD and relays chat requests to the OpenJarvis server.

Standard library only. The HUD talks to this server (same origin), and this
server forwards /api/* to OpenJarvis, adding its API key when one is set.

    python3 hud/server.py            # http://127.0.0.1:8000

Environment:
    HUD_HOST / HUD_PORT      where to listen          (default 127.0.0.1:8000)
    JARVIS_UPSTREAM          OpenJarvis base URL      (default http://127.0.0.1:10000)
    OPENJARVIS_API_KEY       sent as a Bearer token to OpenJarvis, if set
    JARVIS_MODEL             model name shown and used (default openrouter/openrouter/free)
"""

from __future__ import annotations

import http.client
import json
import os
import urllib.parse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
UPSTREAM = urllib.parse.urlsplit(os.environ.get("JARVIS_UPSTREAM", "http://127.0.0.1:10000"))
API_KEY = os.environ.get("OPENJARVIS_API_KEY", "")
MODEL = os.environ.get("JARVIS_MODEL", "openrouter/openrouter/free")
ROUTES = {"/api/chat": ("POST", "/v1/chat/completions"), "/api/health": ("GET", "/health")}


def _connect() -> http.client.HTTPConnection:
    cls = http.client.HTTPSConnection if UPSTREAM.scheme == "https" else http.client.HTTPConnection
    return cls(UPSTREAM.hostname, UPSTREAM.port, timeout=300)


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=HERE, **kwargs)

    def log_message(self, fmt, *args):  # keep the terminal quiet
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):
        if self.path == "/api/config":
            body = json.dumps({"model": MODEL}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif self.path in ROUTES:
            self._relay("GET")
        elif self.path.startswith("/api/"):
            self.send_error(404)
        else:
            super().do_GET()

    def do_POST(self):
        if self.path in ROUTES:
            self._relay("POST")
        else:
            self.send_error(404)

    def _relay(self, method: str) -> None:
        want, target = ROUTES[self.path]
        if method != want:
            self.send_error(405)
            return
        body = None
        if method == "POST":
            length = int(self.headers.get("Content-Length") or 0)
            body = self.rfile.read(length)
            try:  # always use the configured model
                payload = json.loads(body or b"{}")
                payload["model"] = MODEL
                body = json.dumps(payload).encode()
            except ValueError:
                self.send_error(400, "Invalid JSON")
                return
        headers = {"Content-Type": "application/json"}
        if API_KEY:
            headers["Authorization"] = f"Bearer {API_KEY}"
        try:
            conn = _connect()
            conn.request(method, target, body=body, headers=headers)
            resp = conn.getresponse()
        except OSError as exc:
            msg = json.dumps({"error": f"Jarvis core unreachable: {exc}"}).encode()
            self.send_response(502)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(msg)))
            self.end_headers()
            self.wfile.write(msg)
            return

        self.send_response(resp.status)
        self.send_header("Content-Type", resp.getheader("Content-Type", "application/json"))
        self.send_header("Connection", "close")
        self.end_headers()
        try:  # stream through as it arrives (server-sent events)
            while True:
                chunk = resp.read1(8192)
                if not chunk:
                    break
                self.wfile.write(chunk)
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass
        finally:
            conn.close()
            self.close_connection = True


def main() -> None:
    host = os.environ.get("HUD_HOST", "127.0.0.1")
    port = int(os.environ.get("HUD_PORT", "8000"))
    server = ThreadingHTTPServer((host, port), Handler)
    print(f"Jarvis HUD on http://{host}:{port}  ->  {UPSTREAM.geturl()}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
