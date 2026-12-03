"""Tiny OpenAI-compatible chat client (OpenRouter by default) that returns parsed JSON."""
import json
import os
import re
import time

import requests


class LLMUnavailable(Exception):
    pass


_free_cache = []


def _free_models(base):
    """Currently available free models, biggest context first (the free list changes over time)."""
    if not _free_cache:
        try:
            data = requests.get(base.rstrip("/") + "/models", timeout=30).json()["data"]
            free = [m for m in data if m["id"].endswith(":free") and (m.get("context_length") or 0) >= 32000]
            free.sort(key=lambda m: -(m.get("context_length") or 0))
            _free_cache.extend(m["id"] for m in free[:4])
        except Exception:
            pass
    return list(_free_cache)


def chat_json(cfg, system, user, max_tokens=2000):
    llm = cfg["llm"]
    key = os.environ.get(llm.get("api_key_env", "OPENROUTER_API_KEY"), "")
    if not key:
        raise LLMUnavailable("No OPENROUTER_API_KEY in .env")
    queue = [llm["model"]] + list(llm.get("fallback_models") or [])
    last, tried, added_free = None, set(), False
    while True:
        if not queue:
            if added_free:
                break
            added_free = True                               # configured models failed: try whatever is free now
            queue = [m for m in _free_models(llm["base_url"]) if m not in tried]
            continue
        model = queue.pop(0)
        if model in tried:
            continue
        tried.add(model)
        for attempt in range(2):
            try:
                r = requests.post(
                    llm["base_url"].rstrip("/") + "/chat/completions",
                    headers={"Authorization": f"Bearer {key}", "HTTP-Referer": "https://theviralzone.pages.dev",
                             "X-Title": "TheViralZone Clipper"},
                    json={"model": model, "temperature": 0.4, "max_tokens": max_tokens,
                          "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]},
                    timeout=180)
                if r.status_code in (400, 404):              # model gone or not usable: next model
                    last = RuntimeError(f"{model}: HTTP {r.status_code}")
                    break
                if r.status_code == 429:
                    time.sleep(8 * (attempt + 1))
                    continue
                r.raise_for_status()
                text = r.json()["choices"][0]["message"]["content"] or ""
                return _parse(text)
            except Exception as e:
                last = e
                time.sleep(2)
    raise LLMUnavailable(f"All models failed: {last}")


def _parse(text):
    text = text.strip()
    m = re.search(r"```(?:json)?\s*(.*?)```", text, re.S)
    if m:
        text = m.group(1)
    start = min([i for i in (text.find("{"), text.find("[")) if i >= 0], default=-1)
    if start < 0:
        raise ValueError("No JSON in model reply")
    end = max(text.rfind("}"), text.rfind("]"))
    return json.loads(text[start:end + 1])
