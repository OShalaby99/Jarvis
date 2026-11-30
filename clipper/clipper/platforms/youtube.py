"""YouTube Shorts upload via the YouTube Data API v3 (OAuth, desktop app).

Note: until your Google Cloud project passes the YouTube API audit, Google keeps API uploads private.
"""
from ..config import SECRETS
from . import NotConnected

SCOPES = ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly"]
CLIENT = SECRETS / "youtube_client_secret.json"
TOKEN = SECRETS / "youtube_token.json"


def _creds():
    from google.auth.transport.requests import Request
    from google.oauth2.credentials import Credentials
    if not TOKEN.exists():
        raise NotConnected("YouTube is not connected. Run: clipper auth youtube")
    creds = Credentials.from_authorized_user_file(str(TOKEN), SCOPES)
    if not creds.valid:
        creds.refresh(Request())
        TOKEN.write_text(creds.to_json(), encoding="utf-8")
    return creds


def auth():
    from google_auth_oauthlib.flow import InstalledAppFlow
    if not CLIENT.exists():
        raise SystemExit(f"Put your Google OAuth desktop client file at {CLIENT} first (see README).")
    flow = InstalledAppFlow.from_client_secrets_file(str(CLIENT), SCOPES)
    creds = flow.run_local_server(port=0, prompt="consent", access_type="offline")
    TOKEN.write_text(creds.to_json(), encoding="utf-8")
    from googleapiclient.discovery import build
    ch = build("youtube", "v3", credentials=creds).channels().list(part="snippet", mine=True).execute()
    name = ch["items"][0]["snippet"]["title"] if ch.get("items") else "(no channel)"
    print(f"YouTube connected: {name}")


def post(cfg, clip, caps):
    from googleapiclient.discovery import build
    from googleapiclient.http import MediaFileUpload
    yt = build("youtube", "v3", credentials=_creds(), cache_discovery=False)
    c = caps["youtube"]
    body = {
        "snippet": {"title": c["title"], "description": c["description"], "categoryId": "24",
                    "defaultLanguage": "en", "defaultAudioLanguage": "en"},
        "status": {"privacyStatus": cfg["platforms"]["youtube"].get("privacy", "public"),
                   "selfDeclaredMadeForKids": False},
    }
    req = yt.videos().insert(part="snippet,status", body=body,
                             media_body=MediaFileUpload(clip["path"], mimetype="video/mp4", chunksize=8 * 1024 * 1024,
                                                        resumable=True))
    resp = None
    while resp is None:
        _, resp = req.next_chunk()
    vid = resp["id"]
    return f"https://www.youtube.com/shorts/{vid}", vid
