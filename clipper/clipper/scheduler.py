"""Assigns approved clips to US peak-time slots, per platform."""
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from . import db

PLATFORMS = ("instagram", "youtube", "tiktok")


def enabled_platforms(cfg):
    return [p for p in PLATFORMS if cfg["platforms"].get(p, {}).get("mode", "off") != "off"]


def _taken(platform):
    return [datetime.fromisoformat(r["scheduled_utc"]) for r in
            db.rows("SELECT scheduled_utc FROM posts WHERE platform=? AND status NOT IN ('failed','cancelled')", platform)]


def next_slot(cfg, platform, after=None, extra_taken=()):
    sch = cfg["schedule"]
    tz = ZoneInfo(sch["timezone"])
    gap = timedelta(minutes=sch["min_gap_minutes"])
    taken = _taken(platform) + list(extra_taken)
    start = (after or datetime.now(timezone.utc)) + timedelta(minutes=10)
    day = start.astimezone(tz).date()
    for _ in range(60):
        same_day = [t for t in taken if t.astimezone(tz).date() == day]
        for hhmm in sorted(sch["slots"]):
            h, m = map(int, hhmm.split(":"))
            slot = datetime(day.year, day.month, day.day, h, m, tzinfo=tz).astimezone(timezone.utc)
            if slot < start or len(same_day) >= sch["max_per_platform_per_day"]:
                continue
            if all(abs(slot - t) >= gap for t in taken):
                return slot
        day += timedelta(days=1)
    raise RuntimeError("No free slot in the next 60 days")


def schedule_clip(cfg, clip_id):
    """Creates one post per enabled platform at that platform's next free peak slot."""
    created = []
    for p in enabled_platforms(cfg):
        if db.one("SELECT id FROM posts WHERE clip_id=? AND platform=?", clip_id, p):
            continue
        slot = next_slot(cfg, p)
        mode = cfg["platforms"][p]["mode"]
        db.run("INSERT INTO posts(clip_id, platform, mode, scheduled_utc) VALUES(?,?,?,?)",
               clip_id, p, mode, slot.isoformat())
        created.append((p, slot))
    return created


def local(cfg, iso):
    tz = ZoneInfo(cfg["schedule"]["timezone"])
    return datetime.fromisoformat(iso).astimezone(tz)
