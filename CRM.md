# TheViralZone CRM: setup and use

What's built:
- **CRM** at `/crm`: analytics, a live-chat inbox, leads, and team accounts.
- **Live chat bubble** on every public page.
- **Owner's Lounge:**
  - the **clips password** opens your clip feed;
  - your **CRM password** signs you in to the CRM as the administrator.

Everything runs on Cloudflare's free tier with a **D1 database** (no card needed).

## 1. Create the database (once, ~3 min)

1. Open https://dash.cloudflare.com → **Storage & databases → D1 SQL database → Create**.
2. Name it `theviralzone` and click **Create**.
3. Connect it to your site. The steps depend on how your project was created:

**If your project is a Worker (address ends in `.workers.dev`):**
copy the database's **Database ID** (it's not a secret) and send it to Claude, or add this block to `wrangler.jsonc` yourself:
```jsonc
"d1_databases": [
  { "binding": "DB", "database_name": "theviralzone", "database_id": "PASTE-THE-ID-HERE" }
]
```
Then push. Cloudflare redeploys automatically.

**If your project is a Pages project (address ends in `.pages.dev`):**
open the project → **Settings → Bindings → Add → D1 database**, set **Variable name** to `DB`, choose `theviralzone`, and save. Then go to **Deployments → ⋯ → Retry deployment**.

The tables are created automatically the first time the CRM is used.

> **Can't find "Retry deployment"?** Any new push to the branch redeploys the site, so ask Claude to push an update. In Pages it's under **Deployments** → the **⋯** menu at the right of the latest deployment. In Workers, saving a binding in the dashboard deploys it straight away, but the database also has to be listed in `wrangler.jsonc`, or the next push removes it.

## 2. Sign in

- **You (administrator):** click **Manage** in the footer (it opens the Owner's Lounge), type your CRM password and press Enter. You land in the CRM.
- **Moderators:** in the CRM, open **Team → Add a moderator**, choose a username, display name and password (at least 10 characters), and give them that plus the link `https://YOUR-SITE/crm`. They sign in there, or from the "Team member? Sign in" link on the Owner's Lounge page.

## 3. What each role can do

| | Administrator (you) | Moderator |
|---|---|---|
| Inbox: read and reply to chats, close or reopen | ✅ | ✅ |
| Delete chats | ✅ | — |
| Questions: read, reply, mark answered | ✅ | ✅ |
| Delete questions | ✅ | — |
| Overview (analytics) | ✅ | — |
| Leads (and CSV export) | ✅ | — |
| Team: add, disable, delete moderators, reset passwords | ✅ | — |
| Change passwords: your own (Account) and every moderator's (Team → New password) | ✅ | — |

## Sections

- **Overview:**
  - Visitors and page views per day
  - Funnel: visitors → added to cart → started checkout → went to payment → paid
  - Top pages, traffic sources (TikTok, Instagram…), countries, devices
  - quotes sent on WhatsApp and by email, chats started, and clicks on the WhatsApp / email / Telegram contact buttons
- **Inbox:** conversations from the website chat. It refreshes every 5 seconds, and the tab shows an unread count. Replies appear in the visitor's chat within a few seconds, signed with your display name.
- **Sales** (administrator):
  - revenue from **paid** deposits, number of paid orders, average order, and the share of checkouts that get paid
  - revenue per day, best-selling services, and every order with its status
  - an order turns **paid** only when Paymob's signed confirmation arrives (`PAYMOB_HMAC`, see PAYMENTS.md)
- **Abandoned carts** (administrator): card checkouts not paid within 30 minutes.
  - **Email reminder (Gmail)** opens a ready-written email to the customer from your Gmail, with a link that puts their cart back exactly as it was. **Mail app** does the same in your computer's email program.
  - Each cart shows how many reminders were sent; **Dismiss** removes it from the list.
- **Questions** (owner and moderators): questions sent from the "Ask us" form on the home page, with the person's name, email and business name. **Reply (Gmail)** opens a reply already addressed to them and moves the question to **Answered**. Only the owner can delete questions.
- **Leads:** everyone who started a checkout (name, email, phone, items, amount) sent their quote on **WhatsApp** or by **email** from the cart (name required), or left an email in the chat. Click a phone number to open WhatsApp. Use **Export CSV** for spreadsheets.

## Security notes

- **Passwords:** stored only as salted PBKDF2 hashes. The original CRM password is not stored anywhere in the code.
- **Sign-ins are never remembered.** The CRM keeps your sign-in only while its page is open (at most 8 hours). Reloading, closing the tab, or leaving the page always asks for the password again. Nothing is saved in the browser.
- **Brute-force protection:** after 8 wrong passwords from the same connection, sign-in is blocked for 15 minutes.
- **Revoking access:** disabling, deleting or resetting a moderator's password signs them out immediately. Changing your own password signs out your other devices.
- **Chat messages** are always shown as plain text, so nobody can inject code through the chat.
- **Analytics:** uses no cookies and stores no IP addresses. Visitors are counted with an anonymous code that changes daily. Bots are ignored.
- **Recommended:** change your CRM password in **Account** after your first sign-in, since it was shared in a chat.
