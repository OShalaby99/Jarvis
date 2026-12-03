"""Background loop: posts due clips on 'auto'/'inbox' platforms and keeps the PC awake while running."""
import sys
import threading
import time
import traceback
from datetime import datetime, timedelta, timezone

from . import db
from .pipeline import log
from .platforms import NotConnected, instagram, tiktok, youtube

MAX_ATTEMPTS = 3


def _keep_awake():
    if sys.platform == "win32":
        import ctypes
        # ES_CONTINUOUS | ES_SYSTEM_REQUIRED: stop Windows sleeping while the clipper runs (screen may still turn off)
        ctypes.windll.kernel32.SetThreadExecutionState(0x80000000 | 0x00000001)


def post_one(cfg, p):
    clip = db.one("SELECT * FROM clips WHERE id=?", p["clip_id"])
    caps = db.clip_captions(clip)
    db.run("UPDATE posts SET status='posting', attempts=attempts+1 WHERE id=?", p["id"])
    try:
        if p["platform"] == "instagram":
            url, rid = instagram.post(cfg, clip, caps)
        elif p["platform"] == "youtube":
            url, rid = youtube.post(cfg, clip, caps)
        else:
            url, rid = tiktok.post(cfg, clip, caps, mode="auto" if p["mode"] == "auto" else "inbox")
        status = "in_drafts" if p["platform"] == "tiktok" and p["mode"] == "inbox" else "posted"
        db.run("UPDATE posts SET status=?, url=?, remote_id=?, posted_utc=?, error=NULL WHERE id=?",
               status, url, rid, db.now_utc(), p["id"])
        log(f"{p['platform']}: clip #{clip['id']} {'sent to drafts' if status == 'in_drafts' else 'posted'} {url}")
    except NotConnected as e:
        db.run("UPDATE posts SET status='scheduled', error=?, scheduled_utc=? WHERE id=?", str(e),
               (datetime.now(timezone.utc) + timedelta(minutes=30)).isoformat(), p["id"])
        log(str(e))
    except Exception as e:
        traceback.print_exc()
        attempts = p["attempts"] + 1
        if attempts >= MAX_ATTEMPTS:
            db.run("UPDATE posts SET status='failed', error=? WHERE id=?", str(e)[:800], p["id"])
        else:
            db.run("UPDATE posts SET status='scheduled', error=?, scheduled_utc=? WHERE id=?", str(e)[:800],
                   (datetime.now(timezone.utc) + timedelta(minutes=15 * attempts)).isoformat(), p["id"])
        log(f"{p['platform']}: clip #{clip['id']} failed (attempt {attempts}): {e}")


LATE_LIMIT = timedelta(hours=2)


def tick(cfg):
    from . import scheduler
    now_dt = datetime.now(timezone.utc)
    now = now_dt.isoformat()
    due = db.rows("SELECT * FROM posts WHERE status='scheduled' AND mode IN ('auto','inbox') AND scheduled_utc<=? "
                  "ORDER BY scheduled_utc", now)
    posted = set()
    for p in due:
        late = now_dt - datetime.fromisoformat(p["scheduled_utc"])
        # PC was off/asleep: don't dump several posts at an off-peak hour, move to the next peak slot
        if (late > LATE_LIMIT and p["attempts"] == 0) or p["platform"] in posted:
            slot = scheduler.next_slot(cfg, p["platform"])
            db.run("UPDATE posts SET scheduled_utc=? WHERE id=?", slot.isoformat(), p["id"])
            log(f"{p['platform']}: clip #{p['clip_id']} missed its slot, moved to {scheduler.local(cfg, slot.isoformat()):%a %H:%M} ET")
            continue
        post_one(cfg, p)
        posted.add(p["platform"])
    # assist posts become "your turn" once due, if not already handled
    db.run("UPDATE posts SET status='due' WHERE status='scheduled' AND mode='assist' AND scheduled_utc<=?", now)


def start(cfg):
    db.run("UPDATE posts SET status='scheduled' WHERE status='posting'")     # recover after a crash/restart

    def loop():
        while True:
            try:
                _keep_awake()
                tick(cfg)
            except Exception:
                traceback.print_exc()
            time.sleep(60)
    threading.Thread(target=loop, daemon=True, name="poster").start()
