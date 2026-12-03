"""Picks the moments most likely to perform, using the transcript and an LLM (with a heuristic fallback)."""
import re

from .llm import LLMUnavailable, chat_json

SYSTEM = """You are a top short-form video editor for US audiences (TikTok, Instagram Reels, YouTube Shorts).
From a timestamped transcript, pick self-contained moments that will stop the scroll and keep viewers to the end.
Great clips: open on a strong hook in the first 2 seconds (bold claim, question, conflict, surprising fact, emotion),
make sense without context, have a payoff or punchline, and end on a satisfying beat.
Avoid clips that start mid-thought, depend on earlier context, or end before the payoff.
Reply with JSON only."""

PROMPT = """Campaign: {name}
Campaign rules: {rules}
Clip length: {min}-{max} seconds.
Find up to {n} of the best clips in this part of the transcript.

Return JSON: {{"clips": [{{"start": <seconds>, "end": <seconds>, "score": <1-100 predicted virality>,
"hook": "<on-screen hook text, max 7 words, no emojis>", "reason": "<why it works, one sentence>"}}]}}
Use the [seconds] timestamps from the transcript exactly.

Transcript:
{text}"""


def _lines(segments):
    return [f"[{s['start']:.1f}] {s['text']}" for s in segments]


def _windows(segments, max_chars=14000):
    win, size = [], 0
    for s in segments:
        line = f"[{s['start']:.1f}] {s['text']}"
        if win and size + len(line) > max_chars:
            yield win
            win, size = win[-6:], sum(len(f"[{x['start']:.1f}] {x['text']}") for x in win[-6:])
        win.append(s)
        size += len(line)
    if win:
        yield win


def _snap(segments, start, end, lo, hi):
    """Snap to sentence boundaries and enforce the length limits."""
    starts = [s["start"] for s in segments]
    ends = [s["end"] for s in segments]
    start = min(starts, key=lambda t: abs(t - start))
    end = min([e for e in ends if e > start] or [start + lo], key=lambda t: abs(t - end))
    if end - start < lo:
        later = [e for e in ends if e - start >= lo]
        end = later[0] if later else start + lo
    if end - start > hi:
        inside = [e for e in ends if lo <= e - start <= hi]
        end = inside[-1] if inside else start + hi
    return round(start, 2), round(end + 0.25, 2)


def _overlaps(a, b):
    return min(a["end"], b["end"]) - max(a["start"], b["start"]) > 3


def _heuristic(segments, n, lo, hi):
    """No LLM available: score windows by pace, questions, exclamations and strong words."""
    strong = re.compile(r"\b(never|always|secret|crazy|insane|money|million|truth|mistake|why|how|best|worst|biggest|"
                        r"nobody|everyone|stop|literally|honestly|shocking|actually)\b", re.I)
    cands = []
    for i, s in enumerate(segments):
        text, j = "", i
        while j < len(segments) and segments[j]["end"] - s["start"] <= hi:
            text += " " + segments[j]["text"]
            j += 1
        end = segments[max(i, j - 1)]["end"]
        dur = end - s["start"]
        if dur < lo:
            continue
        words = len(text.split())
        score = words / dur * 10 + text.count("?") * 6 + text.count("!") * 5 + len(strong.findall(text)) * 4
        score += 10 if strong.search(s["text"]) or "?" in s["text"] else 0
        hook = " ".join(s["text"].split()[:7]).strip(" ,.")
        cands.append({"start": s["start"], "end": end, "score": min(99, round(score)), "hook": hook,
                      "reason": "Fast-paced section with a strong opening line (automatic pick)."})
    return _dedupe(sorted(cands, key=lambda c: -c["score"]), n)


def _dedupe(cands, n):
    out = []
    for c in cands:
        if not any(_overlaps(c, o) for o in out):
            out.append(c)
        if len(out) >= n:
            break
    return out


def pick(cfg, campaign, segments, n, log=print):
    lo, hi = cfg["render"]["min_seconds"], cfg["render"]["max_seconds"]
    if not segments:
        return []
    cands = []
    try:
        windows = list(_windows(segments))
        per = max(2, -(-n * 2 // len(windows)))
        for k, win in enumerate(windows, 1):
            log(f"AI picking moments ({k}/{len(windows)})")
            data = chat_json(cfg, SYSTEM, PROMPT.format(
                name=campaign["name"], rules=campaign.get("rules") or "none", min=lo, max=hi, n=per,
                text="\n".join(_lines(win))))
            for c in (data.get("clips") if isinstance(data, dict) else data) or []:
                try:
                    s, e = _snap(segments, float(c["start"]), float(c["end"]), lo, hi)
                    cands.append({"start": s, "end": e, "score": float(c.get("score", 50)),
                                  "hook": str(c.get("hook", ""))[:60], "reason": str(c.get("reason", ""))[:300]})
                except (KeyError, ValueError, TypeError):
                    continue
    except LLMUnavailable as e:
        log(f"AI unavailable ({e}); using automatic picking")
    if not cands:
        cands = _heuristic(segments, n, lo, hi)
    picked = _dedupe(sorted(cands, key=lambda c: -c["score"]), n)
    return sorted(picked, key=lambda c: c["start"])
