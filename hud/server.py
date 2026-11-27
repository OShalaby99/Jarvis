#!/usr/bin/env python3
"""Serves the Jarvis HUD and relays chat requests to the OpenJarvis server.

The HUD talks to this server (same origin), and this server forwards chat to
OpenJarvis, adding its API key when one is set. If the optional Kokoro voice is
installed (kokoro-onnx + model files), it also speaks replies via /api/tts.
Everything else is standard library.

    python3 hud/server.py            # http://127.0.0.1:8000

Environment:
    HUD_HOST / HUD_PORT      where to listen          (default 127.0.0.1:8000)
    JARVIS_UPSTREAM          OpenJarvis base URL      (default http://127.0.0.1:10000)
    OPENJARVIS_API_KEY       sent as a Bearer token to OpenJarvis, if set
    JARVIS_MODELS            comma-separated fallback chain, tried in order until one
                             answers (default: JARVIS_MODEL, else openrouter/openrouter/free)
    JARVIS_TTS_DIR           folder with kokoro-v1.0.onnx + voices-v1.0.bin (default ~/.jarvis-tts)
"""

from __future__ import annotations

import http.client
import io
import json
import os
import threading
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
TTS_DIR = os.environ.get("JARVIS_TTS_DIR", os.path.expanduser("~/.jarvis-tts"))
_tts = {"engine": None, "error": None, "lock": threading.Lock()}


def _load_tts():
    """Load the Kokoro voice once, on first use. Returns None if unavailable."""
    with _tts["lock"]:
        if _tts["engine"] is None and _tts["error"] is None:
            try:
                from kokoro_onnx import Kokoro

                _tts["engine"] = Kokoro(
                    os.path.join(TTS_DIR, "kokoro-v1.0.onnx"), os.path.join(TTS_DIR, "voices-v1.0.bin")
                )
            except Exception as exc:  # not installed, or model files missing
                _tts["error"] = str(exc)
        return _tts["engine"]


# Kokoro voice ids start with a language letter: a=US, b=UK English, f=French, ...
TTS_LANGS = {"a": "en-us", "b": "en-gb", "f": "fr-fr", "e": "es", "i": "it", "p": "pt-br", "h": "hi"}


def tts_available() -> bool:
    if _tts["engine"] is not None:
        return True
    if _tts["error"] is not None:
        return False
    try:
        import importlib.util

        return importlib.util.find_spec("kokoro_onnx") is not None and os.path.exists(
            os.path.join(TTS_DIR, "kokoro-v1.0.onnx")
        )
    except Exception:
        return False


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
            body = json.dumps({"model": MODELS[0], "models": MODELS, "tts": tts_available()}).encode()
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
        if self.path == "/api/tts":
            self._tts()
        elif self.path in ROUTES:
            self._relay("POST")
        else:
            self.send_error(404)

    def _tts(self) -> None:
        length = int(self.headers.get("Content-Length") or 0)
        try:
            req = json.loads(self.rfile.read(length) or b"{}")
            text = str(req.get("text", "")).strip()[:1000]
            voice = str(req.get("voice") or "bm_george")
            speed = min(max(float(req.get("speed") or 1.0), 0.5), 2.0)
        except (ValueError, TypeError):
            self.send_error(400, "Invalid JSON")
            return
        engine = _load_tts() if text else None
        if engine is None:
            self._send_json(503 if text else 400, {"error": _tts["error"] or "No text"})
            return
        try:
            import soundfile as sf

            if voice not in engine.get_voices():
                voice = "bm_george"
            lang = TTS_LANGS.get(voice[0], "en-gb")
            with _tts["lock"]:  # one synthesis at a time keeps the small machine responsive
                audio, rate = engine.create(text, voice=voice, speed=speed, lang=lang)
            buf = io.BytesIO()
            sf.write(buf, audio, rate, format="WAV", subtype="PCM_16")
            data = buf.getvalue()
        except Exception as exc:
            self._send_json(500, {"error": f"Voice synthesis failed: {exc}"})
            return
        self.send_response(200)
        self.send_header("Content-Type", "audio/wav")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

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
    if tts_available():  # load the voice now so the first reply isn't delayed
        threading.Thread(target=_load_tts, daemon=True).start()
    print(f"Jarvis HUD on http://{host}:{port}  ->  {UPSTREAM.geturl()}  models: {', '.join(MODELS)}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
