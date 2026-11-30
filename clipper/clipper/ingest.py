"""Gets campaign source videos onto disk: links via yt-dlp, local files used in place."""
import hashlib
import shutil
from pathlib import Path

from . import db
from .config import DATA


def _key(ref):
    return hashlib.sha1(ref.encode()).hexdigest()[:12]


def register_sources(cfg):
    """Adds every source listed in config.yaml to the database (once)."""
    for camp in cfg["campaigns"]:
        for ref in camp["sources"]:
            ref = str(ref).strip()
            if ref and not db.one("SELECT id FROM sources WHERE campaign=? AND ref=?", camp["name"], ref):
                db.run("INSERT INTO sources(campaign, ref, created) VALUES(?,?,?)", camp["name"], ref, db.now_utc())


def fetch(source, log=print):
    ref = source["ref"]
    local = Path(ref.strip('"'))
    if local.exists():
        return str(local), local.stem
    if not ref.lower().startswith(("http://", "https://")):
        raise FileNotFoundError(f"File not found: {ref}")

    import yt_dlp

    out_dir = DATA / "sources" / _key(ref)
    out_dir.mkdir(parents=True, exist_ok=True)
    existing = [p for p in out_dir.iterdir() if p.suffix.lower() in (".mp4", ".mkv", ".webm", ".mov")]
    if existing:
        return str(existing[0]), existing[0].stem
    opts = {
        "outtmpl": str(out_dir / "%(title).80s.%(ext)s"),
        "format": "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080]/b",
        "merge_output_format": "mp4",
        "quiet": True, "no_warnings": True, "noprogress": True,
        "restrictfilenames": True,
    }
    if shutil.which("ffmpeg") is None:
        raise RuntimeError("ffmpeg is not installed or not on PATH")
    log(f"Downloading {ref}")
    with yt_dlp.YoutubeDL(opts) as ydl:
        info = ydl.extract_info(ref, download=True)
        path = Path(ydl.prepare_filename(info)).with_suffix(".mp4")
        if not path.exists():
            path = next(p for p in out_dir.iterdir() if p.suffix.lower() in (".mp4", ".mkv", ".webm"))
        return str(path), info.get("title") or path.stem
