# Holiday 2026 stores: Halo Hour, Pocket Ember, Hearthwear

Three single-product dropshipping stores built around this season's strongest products, ready to connect and publish.

| Store | Product | Price ladder | Look |
|---|---|---|---|
| **Halo Hour** (`stores/halo-hour`) | LED red-light therapy face mask | $89 / 2 for $149 / 3 for $199 | ![](docs/screenshots/halo-hour-desktop.png) |
| **Pocket Ember** (`stores/pocket-ember`) | Rechargeable magnetic hand warmer (splits into 2) | $34.99 / 2 for $59.99 / 4 for $99.99 | ![](docs/screenshots/pocket-ember-desktop.png) |
| **Hearthwear** (`stores/hearthwear`) | Oversized sherpa wearable blanket hoodie | $59 / 2 for $99 / 3 for $139 | ![](docs/screenshots/hearthwear-desktop.png) |

- **Why these three, and what discounts look like this season:** [`RESEARCH.md`](RESEARCH.md)
- **Per-store launch kit** (supplier spec, unit economics, discount codes, ad hooks and scripts, emails): `stores/<slug>/LAUNCH.md`
- Mobile and policy-page screenshots: [`docs/screenshots/`](docs/screenshots)

## Two ways to launch: pick one per store

| | **Option 1: Shopify only** | **Option 2: Shopify + Cloudflare** |
|---|---|---|
| Storefront | Shopify theme (`themes/<slug>.zip`) | Static site on Cloudflare Pages (`stores/<slug>/public`) |
| Checkout, orders, payments | Shopify | Shopify |
| Setup time | ~20 min per store | ~45 min per store |
| Edit copy | Shopify theme editor (drag/drop sections) | `store.json` → `node build.mjs` → push |
| Email sign-ups | Shopify customers (tagged `newsletter`) | Cloudflare KV and/or webhook |
| Hosting cost | Included in Shopify plan | Free (Cloudflare) |
| Best for | Simplest setup, one dashboard | Fastest pages, many ad landing-page variants, own infrastructure |

Both versions look the same, use the same products, SKUs, discount codes and policies, and come from the same `store.json`. **If you're unsure, start with Option 1**; you can add the Cloudflare site later without changing anything in Shopify.

### Option 1: Shopify-only theme

![Shopify theme](docs/screenshots/shopify-hearthwear-desktop.png)

- `themes/<slug>.zip` is a complete Online Store 2.0 theme: product landing page (home + product template), benefits, how it works, comparison, specs, gift banner, FAQ, guarantee, plus cart, collection, search, blog, page, 404, password and gift-card templates.
- Every section is editable in the theme editor; holiday text, cutoff date and popup code live in **Theme settings → Holiday / Email popup**.
- Checkout button replaces the cart with the chosen variant and goes straight to Shopify checkout, applying any saved discount code (`?code=` links and the popup code).
- The email popup uses Shopify's native newsletter form, so subscribers land in **Customers** with marketing consent.
- Validated with Shopify's official Theme Check (0 errors) and rendered in a browser with mock store data (variant picking, sold-out handling, checkout redirect, popup).
- To use real photos instead of the illustration: upload them to the product, then tick **"Show the product's main photo"** in the Product landing section.

**Steps:** create the store → run `scripts/shopify-setup.mjs` (product, variants, discount codes, policies) or import the CSV → Online Store → Themes → **Add theme → Upload zip** → `themes/<slug>.zip` → Publish. Then Payments, free shipping rate, fulfillment app and domain (steps A2, A3, A7, A10 below).

## Option 2: Shopify + Cloudflare

```
 Ad (TikTok / Meta) ──▶ Cloudflare Pages storefront (fast static page, your domain)
                              │  "Get my mask" → POST /api/checkout  (Pages Function)
                              ▼
                        Shopify Storefront API: cartCreate (+ discount code, UTM attributes)
                              ▼
                        Shopify hosted checkout (Shop Pay, cards, tax, fraud)
                              ▼
                        Shopify order ──▶ DSers / CJ / AutoDS ──▶ supplier ships from US warehouse
```

- `stores/<slug>/store.json` is the single source of truth: copy, prices, bundles, colors, cutoff date, discount codes, pixels.
- `node build.mjs` regenerates every Cloudflare site, its config, the Shopify product CSV and policy text from that file. `node build-theme.mjs` regenerates the Shopify themes. No dependencies.
- `stores/<slug>/public/` is the deployable site. `stores/<slug>/functions/api/` holds `checkout.js` (cart → Shopify checkout, with a cart-permalink fallback) and `subscribe.js` (email sign-ups to Cloudflare KV and/or a webhook).
- The Christmas countdown counts to the real shipping cutoff (Dec 16, 11:59pm ET), then switches to a gift-card message. No fake timers, no fake reviews, and compare-at prices are honest (multi-packs compared with N × the real single price).

## ☕ 9 AM review checklist

Things only you can decide or provide. Everything else is done.

1. **Read `RESEARCH.md`** and confirm the three products. Swapping one is a `store.json` + two SVG edit.
2. **Pick a supplier per product** using the spec in each `LAUNCH.md`. It must ship from a **US warehouse** (China-shipped orders placed now won't arrive by Christmas). Then update in `store.json`:
   - `product.unitCost` (landed cost incl. shipping), `product.specs` / `bullets` / `inBox` to match **the exact listing** (wavelengths, battery size, dimensions)
   - `cutoff` / `cutoffHuman` if the supplier's processing + transit is longer than 1–2 + 3–5 days
3. **Fill the business details** (`business.legalName`, `email`, `address`, `phone`). They're highlighted in yellow on the policy pages and footer until filled; `node build.mjs` lists anything still missing.
4. **Brand names and domains**: Halo Hour (`halohour.co`), Pocket Ember (`pocketember.com`), Hearthwear (`hearthwear.co`) are suggestions. Check domain availability and do a quick USPTO trademark search before buying. Change `brand` and `domain` in `store.json` if needed.
5. **Product photos/video**: the stores ship with on-brand illustrations so they look finished, but real photos convert better. Order 1 sample of each (or use the supplier's photos with permission) and shoot 3–5 short UGC clips. Add photos to the Shopify product too (Shopify needs JPG/PNG).
6. **Promises to confirm**: 30-day returns + holiday returns until Jan 31, free US shipping, and Pocket Ember's 12-month replacement warranty. Make sure your supplier will back these, or edit the copy.
7. **Holiday operations the copy promises**: gift notes at checkout (Shopify: Settings → Checkout → turn on order notes / add a gift-note field), no prices on packing slips (ask the supplier for "no invoice" shipping; CJ and most US warehouses support it), and after Dec 16, a printable gift card emailed to late buyers (a simple Canva template sent manually or via a Shopify Flow email).

## Launch steps (≈45 minutes per store)

### A. Shopify (back office + checkout)
1. Create a Shopify store (Basic plan is enough), e.g. `halo-hour.myshopify.com`.
2. Settings → Payments: activate **Shopify Payments** (+ Shop Pay, Apple Pay, Google Pay).
3. Settings → Shipping: one **free** US rate ("Free tracked shipping, 4–7 business days").
4. Add the product, either way:
   - **Script (fastest):** create a custom app (Settings → Apps and sales channels → Develop apps) with scopes `write_products, write_discounts, read_publications, write_publications, write_legal_policies`, install it, then:
     ```bash
     cd holiday-stores
     SHOPIFY_STORE_DOMAIN=halo-hour.myshopify.com SHOPIFY_ADMIN_TOKEN=shpat_... node scripts/shopify-setup.mjs halo-hour
     ```
     It creates the product with all variants, SKUs and costs, publishes it to every sales channel, creates the three discount codes and fills the five store policies. (Written for the 2026-10 Admin API; it hasn't been run against a live store yet, so watch its output.)
   - **Manual:** Products → Import → `stores/<slug>/shopify/products.csv`, then create the codes listed in `LAUNCH.md` under Discounts.
5. Set the **Product category** in the product page (Shopify's taxonomy; suggested value is `product.shopifyCategory` in `store.json`) and upload photos.
6. Install the **Headless** sales channel → Create storefront → copy the **public Storefront API token**. Make sure the product is published to Headless.
7. Install your fulfillment app (DSers, CJ Dropshipping or AutoDS), link the product to the supplier listing variant by variant (SKUs are `HH-MASK-2`, `PE-WARM-GRA-4`, `HW-HOOD-SAG-1`, etc.) and turn on auto-fulfilment and tracking sync.
8. Settings → Policies: paste the text from the Cloudflare policy pages so checkout shows them too.
9. Online Store → Preferences: password-protect the Shopify theme (the Cloudflare site is the storefront) or redirect it to your domain.
10. Marketing: connect the **Facebook & Instagram** and **TikTok** apps so purchases are tracked from checkout (Conversions API).

### B. Cloudflare (storefront)
1. Cloudflare dashboard → Workers & Pages → Create → Pages → **Connect to Git** → this repo.
   - Root directory: `holiday-stores/stores/halo-hour` · Build command: *(empty)* · Output: `public`
   - Or from a terminal: `cd holiday-stores/stores/halo-hour && npx wrangler pages deploy`
2. Settings → Variables: `SHOPIFY_STORE_DOMAIN` = `halo-hour.myshopify.com`, `SHOPIFY_STOREFRONT_TOKEN` = token from A6. Redeploy.
3. Optional email storage: create a KV namespace, bind it as `SUBSCRIBERS` (see `wrangler.toml`), and/or set `SUBSCRIBE_WEBHOOK_URL` to a Klaviyo/Zapier hook.
4. Custom domains → add your domain (buy it on Cloudflare Registrar at cost). SSL is automatic.
5. Turn on Web Analytics (paste the token into `pixels.cloudflareBeacon`) and add your Meta/TikTok pixel IDs to `pixels` in `store.json`, rebuild, redeploy.
6. **Test order:** open the live site, pick the 2-pack, click checkout. You should land on Shopify checkout with the right variant (and code, if you unlocked one). Use Shopify's test mode (Bogus Gateway) for a full order, then refund.

### C. Go live
- Follow the ad plan in each store's `LAUNCH.md` (TikTok + Meta, $40–60/day per store to start, kill/scale rules included).
- Change copy, prices or dates any time: edit `store.json` → `node build.mjs` → commit (Cloudflare redeploys automatically).

## Commands

```bash
node build.mjs                 # rebuild all Cloudflare sites (or: node build.mjs halo-hour)
node build-theme.mjs           # rebuild all Shopify themes + zips
node scripts/economics.mjs     # unit economics / break-even ROAS per bundle
node scripts/shopify-setup.mjs <slug> --dry-run   # preview what the Shopify script will create
node scripts/test-functions.mjs  # test checkout/subscribe functions against a mocked Shopify
```
