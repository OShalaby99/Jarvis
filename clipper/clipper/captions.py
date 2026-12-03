"""Burned-in word-by-word captions (ASS) and per-platform post text."""
import re

from .llm import LLMUnavailable, chat_json


def _ts(t):
    t = max(0.0, t)
    h, rem = divmod(t, 3600)
    m, s = divmod(rem, 60)
    return f"{int(h)}:{int(m):02d}:{s:05.2f}"


def _esc(text):
    return text.replace("\\", "").replace("{", "(").replace("}", ")").replace("\n", " ")


def ass(segments, start, end, hook, cfg, w=1080, h=1920):
    """Builds an .ass subtitle file: 1-3 word chunks, active word highlighted, hook title for the first 3 s."""
    font = cfg["render"]["caption_font"]
    hl = cfg["render"]["highlight_color"].lstrip("#")
    hl_bgr = f"&H00{hl[4:6]}{hl[2:4]}{hl[0:2]}"          # style colour
    hl_tag = f"&H{hl[4:6]}{hl[2:4]}{hl[0:2]}&"            # inline colour override
    words = [wd for s in segments for wd in s.get("words", []) if wd["end"] > start and wd["start"] < end]
    header = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {w}
PlayResY: {h}
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,{font},92,&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,7,3,2,70,70,560,1
Style: Hook,{font},66,&H00140F0A,&H00140F0A,{hl_bgr},&H00000000,-1,0,0,0,100,100,0,0,3,22,0,8,90,90,230,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    lines = []
    if hook:
        lines.append(f"Dialogue: 1,{_ts(0)},{_ts(min(3.2, end - start))},Hook,,0,0,0,,{_esc(hook.upper())}")
    # group words into chunks of up to 3 words / 1.3 s, breaking on punctuation
    chunks, cur = [], []
    for wd in words:
        cur.append(wd)
        txt = wd["word"].strip()
        if len(cur) >= 3 or txt[-1:] in ".?!," or cur[-1]["end"] - cur[0]["start"] > 1.3:
            chunks.append(cur)
            cur = []
    if cur:
        chunks.append(cur)
    for ch in chunks:
        for i, wd in enumerate(ch):
            a = max(wd["start"], start) - start
            b = (ch[i + 1]["start"] if i + 1 < len(ch) else wd["end"] + 0.15) - start
            b = min(b, end - start)
            if b <= a:
                continue
            parts = []
            for j, x in enumerate(ch):
                word = _esc(x["word"].strip().upper())
                parts.append(f"{{\\c{hl_tag}}}{word}{{\\c&HFFFFFF&}}" if j == i else word)
            pop = "{\\fscx108\\fscy108}" if i == 0 else ""
            lines.append(f"Dialogue: 0,{_ts(a)},{_ts(b)},Cap,,0,0,0,,{pop}{' '.join(parts)}")
    return header + "\n".join(lines) + "\n"


# ---------------------------------------------------------------- post text
SYSTEM = """You write short-form video captions that maximise views from US audiences.
Write in natural US English, curiosity-driven, no clickbait lies, no misleading claims, max 2 emojis. Reply with JSON only."""

PROMPT = """Campaign: {name}
Rules: {rules}
Clip hook: {hook}
Clip transcript: {text}

Return JSON:
{{"youtube_title": "<max 80 chars, curiosity hook, no hashtags>",
  "youtube_description": "<1-2 sentences>",
  "instagram": "<caption, 1-3 short lines, end with a question to drive comments>",
  "tiktok": "<caption, max 120 chars, punchy>",
  "hashtags": ["<3-5 relevant hashtags popular in the US for this topic>"]}}"""


def _clean_tags(tags):
    out = []
    for t in tags or []:
        t = "#" + re.sub(r"[^\w]", "", str(t).lstrip("#"))
        if len(t) > 1 and t.lower() not in [o.lower() for o in out]:
            out.append(t)
    return out


def post_text(cfg, campaign, hook, text):
    base_tags = _clean_tags(campaign.get("hashtags"))
    try:
        d = chat_json(cfg, SYSTEM, PROMPT.format(name=campaign["name"], rules=campaign.get("rules") or "none",
                                                 hook=hook, text=text[:3000]), max_tokens=700)
    except (LLMUnavailable, ValueError):
        d = {"youtube_title": hook or "Wait for it", "youtube_description": "", "instagram": hook, "tiktok": hook,
             "hashtags": []}
    tags = base_tags + [t for t in _clean_tags(d.get("hashtags")) if t.lower() not in [b.lower() for b in base_tags]]
    tags = tags[:8]
    must = (campaign.get("caption_must_include") or "").strip()
    tagline = " ".join(tags)

    def finish(body, limit):
        body = (body or hook or "").strip()
        extra = " ".join(x for x in (must, tagline) if x)
        room = limit - len(extra) - 2
        return (body[:room].rstrip() + ("\n\n" + extra if extra else "")).strip()

    title = (d.get("youtube_title") or hook or "Wait for it").strip()[:90]
    return {
        "youtube": {"title": (title + " #Shorts")[:100],
                    "description": finish(d.get("youtube_description", ""), 4500)},
        "instagram": {"caption": finish(d.get("instagram"), 2100)},
        "tiktok": {"caption": finish(d.get("tiktok"), 2100)},
    }
