"""Source video -> transcript -> picked moments -> rendered drafts in the review queue."""
import json
import threading
import traceback
from pathlib import Path

from . import captions, db, highlights, ingest, render, transcribe
from .config import DATA

_busy = threading.Lock()
LOG = []


def log(msg):
    line = str(msg)
    print(line, flush=True)
    LOG.append(line)
    del LOG[:-300]


def _campaign(cfg, name):
    return next((c for c in cfg["campaigns"] if c["name"] == name), None)


def process_source(cfg, src):
    camp = _campaign(cfg, src["campaign"])
    if not camp:
        return
    db.run("UPDATE sources SET status='working', error=NULL WHERE id=?", src["id"])
    path, title = ingest.fetch(src, log)
    db.run("UPDATE sources SET path=?, title=? WHERE id=?", path, title, src["id"])
    segs = transcribe.transcribe(cfg, path, DATA / "work" / f"source{src['id']}.json", log)

    have = db.one("SELECT COUNT(*) n FROM clips WHERE campaign=? AND status!='rejected'", camp["name"])["n"]
    want = max(0, camp["candidates"] - have)
    if want == 0:
        log(f"{camp['name']}: already has enough drafts")
    for c in highlights.pick(cfg, camp, segs, want, log) if want else []:
        text = " ".join(s["text"] for s in segs if s["end"] > c["start"] and s["start"] < c["end"])
        cid = db.run("INSERT INTO clips(campaign, source_id, start, end, hook, reason, score, created) "
                     "VALUES(?,?,?,?,?,?,?,?)", camp["name"], src["id"], c["start"], c["end"], c["hook"],
                     c["reason"], c["score"], db.now_utc())
        log(f"Rendering clip #{cid} ({c['end'] - c['start']:.0f}s, score {c['score']:.0f}): {c['hook']}")
        out = DATA / "clips" / f"clip{cid}.mp4"
        try:
            vid, thumb = render.render(cfg, path, segs, c, out, log)
            caps = captions.post_text(cfg, camp, c["hook"], text)
            db.run("UPDATE clips SET path=?, thumb=?, captions=? WHERE id=?", vid, thumb, json.dumps(caps), cid)
        except Exception as e:
            db.run("UPDATE clips SET status='error', reason=? WHERE id=?", f"Render failed: {e}"[:500], cid)
            log(f"Clip #{cid} failed: {e}")
    db.run("UPDATE sources SET status='done' WHERE id=?", src["id"])


def process_all(cfg):
    """Runs every new source through the pipeline. Safe to call repeatedly."""
    if not _busy.acquire(blocking=False):
        log("Already processing")
        return False
    try:
        ingest.register_sources(cfg)
        todo = db.rows("SELECT * FROM sources WHERE status IN ('new','error','working') ORDER BY id")
        if not todo:
            log("No new source videos")
        for src in todo:
            try:
                process_source(cfg, src)
            except Exception as e:
                db.run("UPDATE sources SET status='error', error=? WHERE id=?", str(e)[:500], src["id"])
                log(f"Source failed ({src['ref']}): {e}")
                traceback.print_exc()
        log("Processing finished. Open the review queue to approve clips.")
        return True
    finally:
        _busy.release()


def is_busy():
    return _busy.locked()


def remove_clip_files(clip):
    for k in ("path", "thumb"):
        if clip.get(k):
            Path(clip[k]).unlink(missing_ok=True)
