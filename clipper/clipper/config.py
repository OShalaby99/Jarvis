"""Loads config.yaml and .env, and knows where everything lives on disk."""
import os
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
SECRETS = ROOT / "secrets"
for d in (DATA, SECRETS, DATA / "sources", DATA / "clips", DATA / "work"):
    d.mkdir(parents=True, exist_ok=True)


def load_env():
    env = ROOT / ".env"
    if env.exists():
        for line in env.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


DEFAULTS = {
    "campaigns": [],
    "schedule": {"timezone": "America/New_York", "slots": ["12:30", "16:00", "19:30", "21:30"],
                 "max_per_platform_per_day": 4, "min_gap_minutes": 150},
    "platforms": {"instagram": {"mode": "auto"}, "youtube": {"mode": "assist", "privacy": "public"},
                  "tiktok": {"mode": "assist"}},
    "whisper": {"model": "small", "device": "auto"},
    "language": "en",
    "llm": {"base_url": "https://openrouter.ai/api/v1", "model": "google/gemma-4-31b-it:free",
            "fallback_models": ["nvidia/nemotron-3-ultra-550b-a55b:free", "google/gemma-4-26b-a4b-it:free"], "api_key_env": "OPENROUTER_API_KEY"},
    "render": {"min_seconds": 15, "max_seconds": 60, "encoder": "auto", "caption_font": "Arial Black",
               "highlight_color": "00E5FF"},
    "web": {"port": 8765},
}


def _merge(base, extra):
    out = dict(base)
    for k, v in (extra or {}).items():
        out[k] = _merge(base[k], v) if isinstance(v, dict) and isinstance(base.get(k), dict) else v
    return out


def load():
    load_env()
    path = ROOT / "config.yaml"
    if not path.exists():
        raise SystemExit("config.yaml not found. Copy config.example.yaml to config.yaml and edit it.")
    with open(path, encoding="utf-8") as f:
        cfg = _merge(DEFAULTS, yaml.safe_load(f) or {})
    for c in cfg["campaigns"]:
        c.setdefault("clips_needed", 4)
        c.setdefault("candidates", max(c["clips_needed"] * 2, c["clips_needed"]))
        c.setdefault("caption_must_include", "")
        c.setdefault("hashtags", [])
        c.setdefault("rules", "")
        c.setdefault("sources", [])
    return cfg
