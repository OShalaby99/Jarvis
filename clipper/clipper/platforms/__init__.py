"""Official-API posting for each platform. Each module exposes auth() and post(cfg, clip, captions)."""
import json

from ..config import SECRETS


def load_token(name):
    p = SECRETS / f"{name}.json"
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None


def save_token(name, data):
    (SECRETS / f"{name}.json").write_text(json.dumps(data, indent=2), encoding="utf-8")


class NotConnected(Exception):
    pass
