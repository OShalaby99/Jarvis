"""SQLite storage for sources, clips and scheduled posts."""
import json
import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime, timezone

from .config import DATA

_lock = threading.RLock()
PATH = DATA / "clipper.db"

SCHEMA = """
CREATE TABLE IF NOT EXISTS sources (
  id INTEGER PRIMARY KEY, campaign TEXT NOT NULL, ref TEXT NOT NULL, path TEXT, title TEXT,
  status TEXT NOT NULL DEFAULT 'new', error TEXT, created TEXT NOT NULL,
  UNIQUE(campaign, ref));
CREATE TABLE IF NOT EXISTS clips (
  id INTEGER PRIMARY KEY, campaign TEXT NOT NULL, source_id INTEGER NOT NULL,
  start REAL NOT NULL, end REAL NOT NULL, hook TEXT, reason TEXT, score REAL,
  path TEXT, thumb TEXT, captions TEXT, status TEXT NOT NULL DEFAULT 'draft', created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY, clip_id INTEGER NOT NULL, platform TEXT NOT NULL, mode TEXT NOT NULL,
  scheduled_utc TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'scheduled', url TEXT, remote_id TEXT,
  error TEXT, attempts INTEGER NOT NULL DEFAULT 0, posted_utc TEXT, whop_submitted INTEGER NOT NULL DEFAULT 0,
  UNIQUE(clip_id, platform));
"""


def now_utc():
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


@contextmanager
def conn():
    with _lock:
        c = sqlite3.connect(PATH, timeout=30)
        c.row_factory = sqlite3.Row
        try:
            yield c
            c.commit()
        finally:
            c.close()


def init():
    with conn() as c:
        c.executescript(SCHEMA)


def rows(sql, *args):
    with conn() as c:
        return [dict(r) for r in c.execute(sql, args).fetchall()]


def one(sql, *args):
    r = rows(sql, *args)
    return r[0] if r else None


def run(sql, *args):
    with conn() as c:
        cur = c.execute(sql, args)
        return cur.lastrowid


def clip_captions(clip):
    return json.loads(clip["captions"] or "{}")
