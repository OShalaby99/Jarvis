#!/usr/bin/env python3
"""Serves the Jarvis HUD and relays chat requests to the OpenJarvis server.

Standard library only. The HUD talks to this server (same origin), and this
server forwards /api/* to OpenJarvis, adding its API key when one is set.

    python3 hud/server.py            # http://127.0.0.1:8000

Environment:
    HUD_HOST / HUD_PORT      where to listen          (default 127.0.0.1:8000)
    JARVIS_UPSTREAM          OpenJarvis base URL      (default http://127.0.0.1:10000)
    OPENJARVIS_API_KEY       sent as a Bearer token to OpenJarvis, if set
    JARVIS_MODELS            comma-separated fallback chain, tried in order until one
                             answers (default: JARVIS_MODEL, else openrouter/openrouter/free)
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
MODELS = [
    m.strip()
    for m in (os.environ.get("JARVIS_MODELS") or os.environ.get("JARVIS_MODEL") or "openrouter/openrouter/free").split(",")
    if m.strip()
]
ERROR_PREFIX = "Sorry, an error occurred"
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
            body = json.dumps({"model": MODELS[0], "models": MODELS}).encode()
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

    def _send_json(self, status: int, obj: dict) -> None:
        msg = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(msg)))
        self.end_headers()
        self.wfile.write(msg)

    def _relay(self, method: str) -> None:
        want, target = ROUTES[self.path]
        if method != want:
            self.send_error(405)
            return
        headers = {"Content-Type": "application/json"}
        if API_KEY:
            headers["Authorization"] = f"Bearer {API_KEY}"

        if method == "GET":
            try:
                conn = _connect()
                conn.request("GET", target, headers=headers)
                resp = conn.getresponse()
                data = resp.read()
                conn.close()
            except OSError as exc:
                self._send_json(502, {"error": f"Jarvis core unreachable: {exc}"})
                return
            self.send_response(resp.status)
            self.send_header("Content-Type", resp.getheader("Content-Type", "application/json"))
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        length = int(self.headers.get("Content-Length") or 0)
        try:
            payload = json.loads(self.rfile.read(length) or b"{}")
        except ValueError:
            self.send_error(400, "Invalid JSON")
            return

        # Try each model in the chain until one gives a real answer.
        errors = []
        for model in MODELS:
            payload["model"] = model
            try:
                conn = _connect()
                conn.request("POST", target, body=json.dumps(payload).encode(), headers=headers)
                resp = conn.getresponse()
            except OSError as exc:
                self._send_json(502, {"error": f"Jarvis core unreachable: {exc}"})
                return
            if resp.status != 200:
                errors.append(f"{model}: HTTP {resp.status} {resp.read()[:200]!r}")
                conn.close()
                continue

            # Buffer until the first piece of content so a failure can fall through.
            buffered, verdict = b"", None
            while verdict is None:
                line = resp.readline()
                if not line:
                    verdict = "empty"
                    break
                buffered += line
                text = line.decode("utf-8", "replace").strip()
                if not text.startswith("data:"):
                    continue
                data = text[5:].strip()
                if data == "[DONE]":
                    verdict = "empty"
                    break
                try:
                    obj = json.loads(data)
                except ValueError:
                    continue
                choice = (obj.get("choices") or [{}])[0]
                content = (choice.get("delta") or choice.get("message") or {}).get("content")
                if content:
                    verdict = "error" if content.startswith(ERROR_PREFIX) else "ok"
                    if verdict == "error":
                        errors.append(f"{model}: {content[len(ERROR_PREFIX):].lstrip(': ')[:300]}")

            if verdict != "ok":
                if verdict == "empty":
                    errors.append(f"{model}: empty reply")
                conn.close()
                continue

            self.send_response(200)
            self.send_header("Content-Type", resp.getheader("Content-Type", "text/event-stream"))
            self.send_header("X-Jarvis-Model", model)
            self.send_header("Connection", "close")
            self.end_headers()
            try:  # stream the rest through as it arrives
                self.wfile.write(buffered)
                self.wfile.flush()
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
            return

        self._send_json(502, {"error": "Every model in the chain failed. " + " | ".join(errors)})


def main() -> None:
    host = os.environ.get("HUD_HOST", "127.0.0.1")
    port = int(os.environ.get("HUD_PORT", "8000"))
    server = ThreadingHTTPServer((host, port), Handler)
    print(f"Jarvis HUD on http://{host}:{port}  ->  {UPSTREAM.geturl()}  models: {', '.join(MODELS)}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
