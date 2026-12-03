"""Local review dashboard at http://localhost:8765 (only reachable from this PC)."""
import json
import threading
from datetime import datetime, timezone

from flask import Flask, abort, jsonify, redirect, render_template, request, send_file

from . import db, pipeline, scheduler
from .config import SECRETS

app = Flask(__name__)
CFG = {}


def _fmt(iso, tz=None):
    if not iso:
        return ""
    dt = datetime.fromisoformat(iso)
    us = scheduler.local(CFG, iso).strftime("%a %b %d, %I:%M %p ET")
    mine = dt.astimezone().strftime("%a %I:%M %p your time")
    return f"{us} · {mine}"


def _connected():
    return {"youtube": (SECRETS / "youtube_token.json").exists(),
            "instagram": (SECRETS / "instagram.json").exists(),
            "tiktok": (SECRETS / "tiktok.json").exists()}


@app.route("/")
def index():
    clips = db.rows("SELECT * FROM clips ORDER BY id DESC")
    posts = db.rows("SELECT p.*, c.campaign, c.hook, c.thumb FROM posts p JOIN clips c ON c.id=p.clip_id "
                    "ORDER BY p.scheduled_utc")
    for c in clips:
        c["caps"] = db.clip_captions(c)
        c["dur"] = round(c["end"] - c["start"])
    for p in posts:
        p["when"] = _fmt(p["scheduled_utc"])
        p["caps"] = db.clip_captions(db.one("SELECT captions FROM clips WHERE id=?", p["clip_id"]))
    counts = {}
    for p in posts:
        if p["status"] in ("posted", "in_drafts", "done"):
            k = (p["campaign"], p["platform"])
            counts[k] = counts.get(k, 0) + 1
    progress = [{"name": c["name"], "need": c["clips_needed"],
                 "have": {pl: counts.get((c["name"], pl), 0) for pl in scheduler.enabled_platforms(CFG)}}
                for c in CFG["campaigns"]]
    return render_template("index.html", clips=clips, posts=posts, cfg=CFG, connected=_connected(),
                           sources=db.rows("SELECT * FROM sources ORDER BY id DESC"), log=pipeline.LOG[-60:],
                           busy=pipeline.is_busy(), progress=progress,
                           platforms=scheduler.enabled_platforms(CFG))


@app.route("/media/<int:cid>.<kind>")
def media(cid, kind):
    c = db.one("SELECT * FROM clips WHERE id=?", cid)
    if not c:
        abort(404)
    path = c["thumb"] if kind == "jpg" else c["path"]
    if not path:
        abort(404)
    return send_file(path, conditional=True, download_name=f"clip{cid}.{kind}", as_attachment=bool(request.args.get("dl")))


@app.post("/process")
def process():
    threading.Thread(target=pipeline.process_all, args=(CFG,), daemon=True).start()
    return redirect("/#log")


@app.post("/clip/<int:cid>/approve")
def approve(cid):
    c = db.one("SELECT * FROM clips WHERE id=?", cid)
    caps = db.clip_captions(c)
    f = request.form
    if "yt_title" in f:
        caps["youtube"]["title"] = f["yt_title"][:100]
        caps["youtube"]["description"] = f["yt_desc"]
        caps["instagram"]["caption"] = f["ig_caption"]
        caps["tiktok"]["caption"] = f["tt_caption"]
    db.run("UPDATE clips SET status='approved', captions=? WHERE id=?", json.dumps(caps), cid)
    scheduler.schedule_clip(CFG, cid)
    return redirect("/#queue")


@app.post("/clip/<int:cid>/reject")
def reject(cid):
    db.run("UPDATE clips SET status='rejected' WHERE id=?", cid)
    return redirect("/#review")


@app.post("/clip/<int:cid>/restore")
def restore(cid):
    db.run("UPDATE clips SET status='draft' WHERE id=?", cid)
    return redirect("/#review")


@app.post("/post/<int:pid>/<action>")
def post_action(pid, action):
    if action == "done":          # assist post handled by you (posted or scheduled natively)
        url = request.form.get("url", "").strip()
        db.run("UPDATE posts SET status='done', url=COALESCE(NULLIF(?,''), url), posted_utc=? WHERE id=?",
               url, db.now_utc(), pid)
    elif action == "retry":
        db.run("UPDATE posts SET status='scheduled', attempts=0, error=NULL, scheduled_utc=? WHERE id=?",
               datetime.now(timezone.utc).isoformat(), pid)
    elif action == "cancel":
        db.run("UPDATE posts SET status='cancelled' WHERE id=?", pid)
    elif action == "whop":
        db.run("UPDATE posts SET whop_submitted=1-whop_submitted WHERE id=?", pid)
    elif action == "url":
        db.run("UPDATE posts SET url=? WHERE id=?", request.form.get("url", "").strip(), pid)
    return redirect(request.referrer or "/")


@app.get("/api/status")
def status():
    return jsonify(busy=pipeline.is_busy(), log=pipeline.LOG[-60:])


def serve(cfg):
    CFG.clear()
    CFG.update(cfg)
    app.run(host="127.0.0.1", port=cfg["web"]["port"], debug=False, threaded=True)
