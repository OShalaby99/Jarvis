"""Command line: python -m clipper <command>"""
import argparse
import shutil
import threading
import webbrowser

from . import config, db


def main():
    ap = argparse.ArgumentParser(prog="clipper", description="TheViralZone automated clipping pipeline")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("check", help="check that everything is installed and connected")
    a = sub.add_parser("auth", help="connect a platform account")
    a.add_argument("platform", choices=["youtube", "instagram", "tiktok"])
    sub.add_parser("process", help="download, transcribe, pick and render new clips, then exit")
    s = sub.add_parser("serve", help="open the review dashboard and run the scheduled poster")
    s.add_argument("--no-browser", action="store_true")
    s.add_argument("--process", action="store_true", help="also process new videos on start")
    args = ap.parse_args()

    if args.cmd == "auth":
        config.load_env()
        from .platforms import instagram, tiktok, youtube
        {"youtube": youtube, "instagram": instagram, "tiktok": tiktok}[args.platform].auth()
        return

    cfg = config.load()
    db.init()
    if args.cmd == "check":
        check(cfg)
    elif args.cmd == "process":
        from . import pipeline
        pipeline.process_all(cfg)
    elif args.cmd == "serve":
        from . import pipeline, web, worker
        worker.start(cfg)
        if args.process:
            threading.Thread(target=pipeline.process_all, args=(cfg,), daemon=True).start()
        url = f"http://localhost:{cfg['web']['port']}"
        print(f"\nTheViralZone Clipper is running: {url}\nKeep this window open. Close it to stop posting.\n")
        if not args.no_browser:
            threading.Timer(1.5, lambda: webbrowser.open(url)).start()
        web.serve(cfg)


def check(cfg):
    import os
    from .config import SECRETS
    ok = lambda b: "OK " if b else "-- "
    print(ok(shutil.which("ffmpeg")) + "ffmpeg")
    from . import render
    print("   video encoder:", render.encoder(cfg)[1])
    try:
        from .transcribe import _load
        _load(cfg, print)
    except Exception as e:
        print("-- whisper:", e)
    print(ok(os.environ.get(cfg["llm"]["api_key_env"])) + "OpenRouter API key (.env)")
    for p, f in (("youtube", "youtube_token.json"), ("instagram", "instagram.json"), ("tiktok", "tiktok.json")):
        mode = cfg["platforms"][p]["mode"]
        need = mode in ("auto", "inbox")
        print(ok((SECRETS / f).exists() or not need) + f"{p} (mode: {mode}{', connected' if (SECRETS / f).exists() else ''})")
    print(f"   campaigns: {len(cfg['campaigns'])}")
