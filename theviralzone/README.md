# TheViralZone website

A static, four-page site with no build step:

- `index.html`: the home page
- `websites-that-sell.html`: the web design page
- `campaigns-that-convert.html`: the marketing page
- `manage.html` (the footer **Manage** button): the private clip feed, encrypted with its password and unlocked in the browser by `lounge.js`

## Put it online for free with Cloudflare Pages

1. Create a free account at https://dash.cloudflare.com/sign-up. No card is needed.
2. In the dashboard, open **Workers & Pages**, click **Create**, choose the **Pages** tab, then click **Connect to Git**.
3. Connect GitHub and pick the **Jarvis** repository.
4. Fill in the settings:
   - **Production branch:** `claude/pensive-lovelace-iqflk9` (or `main` once this is merged)
   - **Framework preset:** None
   - **Build command:** leave empty
   - **Build output directory:** `theviralzone`
5. Click **Save and Deploy**. The site goes live at `https://<project-name>.pages.dev`. Name the project `theviralzone` to get `theviralzone.pages.dev`, if that name is still free.

Every push to that branch redeploys the site automatically.

## Add theviralzone.eu.org later (free)

1. In Cloudflare, click **Add a domain**, enter `theviralzone.eu.org`, and choose the **Free** plan. Cloudflare shows two nameservers.
2. At https://nic.eu.org, create an account and request `theviralzone.eu.org`, entering those two nameservers. Approval is manual and can take days or weeks.
3. Once it's approved, open the Pages project, go to **Custom domains**, and add `theviralzone.eu.org`.

## Changing the Owner's Lounge password or videos

The lounge content is stored encrypted, so ask Claude to rebuild it. The build scripts encrypt the clip section with the password (PBKDF2 + AES-256-GCM). A wrong password can't decrypt it, and the video links can't be read from the page source.

## Images

The photos load from the WordPress preview site. If they ever stop loading, a cyan gradient shows in their place. Replace them with your own images in an `images/` folder whenever you're ready.

## Languages

The 🌐 button in the header switches the site between English, Arabic (right-to-left), Russian, Italian and Spanish.
Translations live in `i18n/<language>.json` as `"English text": "translation"` pairs. To fix a wording, edit the
translation on the right-hand side and keep the English key exactly as it is. `i18n.js` applies them in the browser.
