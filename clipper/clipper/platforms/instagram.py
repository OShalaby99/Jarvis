"""Instagram Reels via the Instagram Graph API (Facebook Login), with resumable upload from this PC.

Needs: an Instagram Professional (Business or Creator) account linked to a Facebook Page, and a Meta app
in development mode where you are an admin. No app review is needed to post to your own account.
"""
import os
import time

import requests

from . import NotConnected, load_token, save_token

GRAPH = "https://graph.facebook.com/v21.0"


def auth():
    print("Instagram setup (see README section 'Instagram').")
    app_id = input("Meta App ID: ").strip()
    secret = input("Meta App Secret: ").strip()
    short = input("User access token from Graph API Explorer: ").strip()
    r = requests.get(f"{GRAPH}/oauth/access_token", params={
        "grant_type": "fb_exchange_token", "client_id": app_id, "client_secret": secret,
        "fb_exchange_token": short}, timeout=30)
    r.raise_for_status()
    long_user = r.json()["access_token"]
    pages = requests.get(f"{GRAPH}/me/accounts", params={
        "fields": "name,access_token,instagram_business_account{id,username}", "access_token": long_user},
        timeout=30).json().get("data", [])
    linked = [p for p in pages if p.get("instagram_business_account")]
    if not linked:
        raise SystemExit("No Facebook Page with a linked Instagram professional account was found for this login.")
    for i, p in enumerate(linked):
        print(f"  [{i}] {p['name']} -> @{p['instagram_business_account'].get('username')}")
    pick = linked[int(input("Which one? [0]: ") or 0)]
    save_token("instagram", {"ig_user_id": pick["instagram_business_account"]["id"],
                             "username": pick["instagram_business_account"].get("username"),
                             "page_token": pick["access_token"]})   # page tokens from a long-lived user token don't expire
    print(f"Instagram connected: @{pick['instagram_business_account'].get('username')}")


def post(cfg, clip, caps):
    tok = load_token("instagram")
    if not tok:
        raise NotConnected("Instagram is not connected. Run: clipper auth instagram")
    token, ig = tok["page_token"], tok["ig_user_id"]
    r = requests.post(f"{GRAPH}/{ig}/media", data={
        "media_type": "REELS", "upload_type": "resumable", "caption": caps["instagram"]["caption"],
        "share_to_feed": "true", "access_token": token}, timeout=60)
    r.raise_for_status()
    container = r.json()["id"]
    size = os.path.getsize(clip["path"])
    with open(clip["path"], "rb") as f:
        up = requests.post(f"https://rupload.facebook.com/ig-api-upload/v21.0/{container}",
                           headers={"Authorization": f"OAuth {token}", "offset": "0", "file_size": str(size)},
                           data=f, timeout=600)
    up.raise_for_status()
    for _ in range(90):                               # wait for Instagram to process the video (up to ~15 min)
        st = requests.get(f"{GRAPH}/{container}", params={"fields": "status_code,status", "access_token": token},
                          timeout=30).json()
        if st.get("status_code") == "FINISHED":
            break
        if st.get("status_code") in ("ERROR", "EXPIRED"):
            raise RuntimeError(f"Instagram processing failed: {st.get('status')}")
        time.sleep(10)
    else:
        raise RuntimeError("Instagram took too long to process the video")
    pub = requests.post(f"{GRAPH}/{ig}/media_publish", data={"creation_id": container, "access_token": token},
                        timeout=60)
    pub.raise_for_status()
    media_id = pub.json()["id"]
    link = requests.get(f"{GRAPH}/{media_id}", params={"fields": "permalink", "access_token": token},
                        timeout=30).json().get("permalink", "")
    return link, media_id
