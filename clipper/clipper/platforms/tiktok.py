"""TikTok via the Content Posting API.

mode 'inbox': video lands in your TikTok inbox/drafts; you finish posting in the app (works before app audit).
mode 'auto' : Direct Post, public (needs TikTok to audit your app; unaudited apps can only post privately).
"""
import math
import os
import secrets
import time
import urllib.parse

import requests

from . import NotConnected, load_token, save_token

API = "https://open.tiktokapis.com/v2"


def auth():
    print("TikTok setup (see README section 'TikTok').")
    key = input("Client key: ").strip()
    secret = input("Client secret: ").strip()
    redirect = input("Redirect URI registered in your TikTok app: ").strip()
    state = secrets.token_urlsafe(8)
    url = "https://www.tiktok.com/v2/auth/authorize/?" + urllib.parse.urlencode({
        "client_key": key, "scope": "user.info.basic,video.upload,video.publish", "response_type": "code",
        "redirect_uri": redirect, "state": state})
    print("\nOpen this link, log in and approve:\n" + url)
    import webbrowser
    webbrowser.open(url)
    code = input("\nPaste the code shown on the callback page (or the full URL you landed on): ").strip()
    if "code=" in code:
        code = urllib.parse.parse_qs(urllib.parse.urlparse(code).query)["code"][0]
    r = requests.post(f"{API}/oauth/token/", data={
        "client_key": key, "client_secret": secret, "code": urllib.parse.unquote(code),
        "grant_type": "authorization_code", "redirect_uri": redirect}, timeout=30)
    data = r.json()
    if "access_token" not in data:
        raise SystemExit(f"TikTok login failed: {data}")
    data.update(client_key=key, client_secret=secret, obtained=time.time())
    save_token("tiktok", data)
    print("TikTok connected.")


def _token():
    t = load_token("tiktok")
    if not t:
        raise NotConnected("TikTok is not connected. Run: clipper auth tiktok")
    if time.time() > t["obtained"] + t.get("expires_in", 86400) - 600:
        r = requests.post(f"{API}/oauth/token/", data={
            "client_key": t["client_key"], "client_secret": t["client_secret"],
            "grant_type": "refresh_token", "refresh_token": t["refresh_token"]}, timeout=30).json()
        if "access_token" not in r:
            raise NotConnected(f"TikTok login expired, run: clipper auth tiktok ({r})")
        t.update(r, obtained=time.time())
        save_token("tiktok", t)
    return t["access_token"]


def _check(r):
    j = r.json()
    if j.get("error", {}).get("code", "ok") != "ok":
        raise RuntimeError(f"TikTok: {j['error'].get('code')} {j['error'].get('message')}")
    return j.get("data", {})


def post(cfg, clip, caps, mode="inbox"):
    token = _token()
    h = {"Authorization": f"Bearer {token}", "Content-Type": "application/json; charset=UTF-8"}
    size = os.path.getsize(clip["path"])
    chunk = size if size <= 64 * 1024 * 1024 else 10 * 1024 * 1024
    count = max(1, size // chunk)
    source = {"source": "FILE_UPLOAD", "video_size": size, "chunk_size": chunk, "total_chunk_count": count}
    if mode == "auto":
        info = _check(requests.post(f"{API}/post/publish/creator_info/query/", headers=h, timeout=30))
        levels = info.get("privacy_level_options", [])
        level = "PUBLIC_TO_EVERYONE" if "PUBLIC_TO_EVERYONE" in levels else (levels[0] if levels else "SELF_ONLY")
        body = {"post_info": {"title": caps["tiktok"]["caption"][:2200], "privacy_level": level,
                              "disable_comment": False, "disable_duet": False, "disable_stitch": False},
                "source_info": source}
        data = _check(requests.post(f"{API}/post/publish/video/init/", headers=h, json=body, timeout=60))
    else:
        data = _check(requests.post(f"{API}/post/publish/inbox/video/init/", headers=h,
                                    json={"source_info": source}, timeout=60))
    with open(clip["path"], "rb") as f:
        for i in range(count):
            begin = i * chunk
            last = i == count - 1
            part = f.read(size - begin if last else chunk)
            end = begin + len(part) - 1
            r = requests.put(data["upload_url"], data=part, timeout=600, headers={
                "Content-Type": "video/mp4", "Content-Length": str(len(part)),
                "Content-Range": f"bytes {begin}-{end}/{size}"})
            if r.status_code not in (200, 201, 206):
                raise RuntimeError(f"TikTok upload failed: HTTP {r.status_code} {r.text[:200]}")
    pid = data["publish_id"]
    for _ in range(60):
        st = _check(requests.post(f"{API}/post/publish/status/fetch/", headers=h, json={"publish_id": pid},
                                  timeout=30))
        s = st.get("status")
        if s in ("PUBLISH_COMPLETE", "SEND_TO_USER_INBOX"):
            ids = st.get("publicaly_available_post_id") or st.get("publicly_available_post_id") or []
            url = f"https://www.tiktok.com/@me/video/{ids[0]}" if ids else ""
            return url, pid
        if s == "FAILED":
            raise RuntimeError(f"TikTok processing failed: {st.get('fail_reason')}")
        time.sleep(10)
    return "", pid
