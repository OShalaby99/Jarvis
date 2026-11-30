# TheViralZone Clipper

Turns Whop / Content Rewards campaign videos into captioned vertical clips, puts them in a review queue on your PC, and posts the ones you approve at US peak times on Instagram, YouTube and TikTok.

```
campaign video ─► transcribe (GTX 1050) ─► AI picks best moments ─► 9:16 clip + captions + hook
      ─► review queue (you approve) ─► scheduled at US peak slots ─► posted ─► links ready for Whop
```

**Posting modes**, set per platform in `config.yaml`:

| Mode | What happens at the scheduled time | Use it for |
|---|---|---|
| `auto` | Posts by itself through the official API | Instagram from day 1; YouTube and TikTok once approved |
| `assist` | Shows the clip and caption under **Your turn**; you schedule it in YouTube Studio / TikTok Studio with the time shown | YouTube and TikTok while their reviews are pending |
| `inbox` | TikTok only: sends the clip to your TikTok drafts, and you tap Post | Optional |

Why assist mode exists: Google keeps uploads from new YouTube API projects **private** until the project passes a free compliance audit, and TikTok lets unreviewed apps post only privately. Both reviews are free; submitting them is part of the setup below. Native scheduling still publishes at the US peak time while you sleep.

US peak slots (default) and your time in Egypt:

| US Eastern | US Pacific | Cairo |
|---|---|---|
| 12:30 | 09:30 | 19:30 |
| 16:00 | 13:00 | 23:00 |
| 19:30 | 16:30 | 02:30 |
| 21:30 | 18:30 | 04:30 |

---

## 1. Get the files (2 min)

1. Open https://github.com/OShalaby99/Jarvis/tree/claude/pensive-lovelace-iqflk9 (signed in to GitHub).
2. Click **Code → Download ZIP** and extract it to `C:\TheViralZone`.
3. Open the `clipper` folder inside it. Everything below happens in that folder.

## 2. Update the NVIDIA driver (5 min)

Install the latest GeForce driver for the GTX 1050 from https://www.nvidia.com/Download/index.aspx (or the GeForce Experience app). Transcription uses the card when the driver is recent; otherwise it falls back to the processor, which is slower but works.

## 3. Run the installer (10–15 min)

Right-click `setup.ps1` → **Run with PowerShell**. It installs Python 3.12, FFmpeg and everything the clipper needs, creates `config.yaml` and `.env`, and puts **TheViralZone Clipper** on your desktop.

If Windows blocks the script, open PowerShell in this folder and run:
`powershell -ExecutionPolicy Bypass -File setup.ps1`

Then:
- **AI key:** get a free key at https://openrouter.ai/keys, open `.env` with Notepad and replace `paste-your-openrouter-key-here` with it.
- **Campaigns:** open `config.yaml` and edit the `campaigns:` block: one block per campaign, with the source video links from the campaign's Whop page (YouTube and Google Drive file links work, or download the files and put their path, like `C:\Users\you\Videos\ep12.mp4`). Copy each campaign's required caption text or tags into `caption_must_include`, and its rules into `rules`.

## 4. Connect your accounts

Your website already has the pages the platforms ask for:
- Privacy policy: `https://YOUR-SITE.pages.dev/privacy.html`
- Terms: `https://YOUR-SITE.pages.dev/terms.html`
- Login callback (TikTok): `https://YOUR-SITE.pages.dev/oauth-callback.html`

Replace `YOUR-SITE` with your Cloudflare address.

### Instagram (auto from day 1, ~15 min)
1. In the Instagram app: **Settings → Account type and tools → Switch to professional account** (Creator or Business).
2. Link it to a Facebook Page: create a Page if you don't have one, then in Instagram go to **Accounts Center → Accounts → Add accounts** (or on the Page: **Settings → Linked accounts → Instagram**).
3. Go to https://developers.facebook.com → **My Apps → Create app**. Choose the use case for managing content on Instagram, app type **Business**, and leave it in **Development** mode. You're the admin, so no review is needed for your own account.
4. Open **Tools → Graph API Explorer**, pick your app, click **Generate Access Token** and tick: `instagram_basic`, `instagram_content_publish`, `pages_show_list`, `pages_read_engagement`, `business_management`. Approve, then copy the token.
5. In your app: **App settings → Basic**. Note the **App ID** and **App Secret**.
6. Double-click `connect.bat` → `1`, and paste the App ID, App Secret and token. Pick your account from the list.

### YouTube (assist now, auto after audit, ~20 min)
1. https://console.cloud.google.com → create a project named "TheViralZone Clipper".
2. **APIs & Services → Library → YouTube Data API v3 → Enable**.
3. **Google Auth Platform → Branding**: app name, your email, home page `https://YOUR-SITE.pages.dev`, plus the privacy and terms links above. Under **Audience**: User type **External**, add your Google account as a test user, then click **Publish app → In production**. This stops Google logging you out every 7 days. The "unverified app" warning you'll see when logging in is fine: click **Advanced → Go to TheViralZone Clipper**.
4. **Clients → Create client → Desktop app**, download the JSON and save it as `clipper\secrets\youtube_client_secret.json`.
5. Double-click `connect.bat` → `2` and log in with the channel account.
6. **Request the audit:** https://support.google.com/youtube/contact/yt_api_form. Select the API compliance audit, describe the app as "Internal tool that uploads my own edited Shorts to my own channel after manual review", and use your website links. When Google approves it, change `youtube: mode:` to `auto` in `config.yaml`.

### TikTok (assist now, auto after review, ~25 min)
1. https://developers.tiktok.com → log in → **Manage apps → Connect an app**.
2. Fill in the app details (name, icon, category, description) and your website's **Terms** and **Privacy** links. Platform: **Web**, with your website address.
3. Add products:
   - **Login Kit**, with redirect URI `https://YOUR-SITE.pages.dev/oauth-callback.html`.
   - **Content Posting API**, with **Direct Post** turned on.

   Scopes: `user.info.basic`, `video.upload`, `video.publish`.
4. **Submit for review.** In the explanation, say you post your own edited clips after manual review in a private desktop tool. TikTok asks for a short screen recording: record the dashboard, approving a clip and the post going out.
5. **Optional, before approval:** open the **Sandbox** tab, add your TikTok account as a target user, then double-click `connect.bat` → `3` and paste the sandbox Client key, Client secret and the redirect URI. Open the link, approve, and copy the code from the page into the window. With `tiktok: mode: inbox` clips arrive in your TikTok drafts.
6. Once approved, connect with the live keys the same way and set `tiktok: mode: auto`.

## 5. Daily use

1. Double-click **TheViralZone Clipper** on the desktop. A black window opens (keep it open) and the dashboard opens in your browser at http://localhost:8765.
2. It processes new campaign videos automatically. Press **Process new videos** after adding new sources to `config.yaml`.
3. **Review queue:** watch each draft, edit captions if you like, then **Approve & schedule** or **Reject**. Each campaign makes 8 drafts by default so you can keep the best 4.
4. **Your turn:** for YouTube and TikTok in assist mode, download each clip and schedule it in YouTube Studio or TikTok Studio at the time shown. Times are shown in US Eastern and your own time. Then press **Mark done** and paste the link.
5. **Posted:** copy each link into the campaign on Whop, then press **Mark submitted**.
6. **Campaign progress** shows how many of the 4 clips per platform each campaign has.

For Instagram's automatic posts, leave the PC **on and plugged in** with the window open. The clipper stops Windows sleeping while it runs, and if the PC was off at a posting time, that clip moves to the next US peak slot instead of posting at a bad hour. To start it with Windows: press `Win + R`, type `shell:startup`, and copy the desktop shortcut into that folder.

## Settings worth knowing (`config.yaml`)

- `schedule.slots`: posting times in US Eastern.
- `max_per_platform_per_day` and `min_gap_minutes`: limits that keep accounts from looking spammy. 2–4 posts a day is safe.
- `whisper.model`: `small` is accurate; use `base` if transcription is too slow.
- `render.max_seconds` / `min_seconds`: clip length range.
- `candidates`: drafts made per campaign.

## Troubleshooting

- **Run `python -m clipper check`** inside `.venv` (or look at the top of the black window) to see what's connected.
- **"Graphics card not usable"** on start: update the NVIDIA driver. It still works on the processor, just slower.
- **A campaign video won't download:** download it in your browser and put the file path in `sources` instead.
- **Instagram "token expired":** run `connect.bat` → `1` again.
- **AI unavailable:** check the OpenRouter key in `.env`. Without it the clipper still picks moments automatically, just less cleverly.

Your logins live only in the `secrets` folder on your PC and are never uploaded to GitHub.
