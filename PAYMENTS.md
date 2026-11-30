# Taking payments on the website with Paymob

The cart and checkout are already built into the site:
- Every package has **Add to cart**, and the **Cart** button in the top bar shows the count.
- The **Get a Quote** page is the cart.
- **Pay deposit by card** (name and email required) takes the client to Paymob's secure card checkout and charges:
  - 50% of one-time projects
  - the first month of any monthly plan

Cards are charged in **EGP**, converted from the USD prices at the rate in `theviralzone/catalog.json`. Prices are always recalculated on the server, so nobody can change the amount in their browser.

Until the steps below are done, the checkout button says **"Online payment is coming soon"** and points people to WhatsApp.

## 1. Create your Paymob account (you, ~15 min + approval)

1. Sign up at https://paymob.com (choose **Accept payments**).
2. Complete verification: national ID, a selfie, and your bank account (IBAN) for payouts. Paymob may ask for a tax card or commercial registration; their team tells you what your account type needs.
3. Wait for activation. Until then you're in **test mode**, which is fine for trying everything with test cards.

## 2. Copy four values from the Paymob dashboard

| Value | Where to find it |
|---|---|
| **Secret key** | Settings → Account info → Secret key |
| **Public key** | Settings → Account info → Public key |
| **Card integration ID** | Developers → Payment integrations → the **Online Card** integration → its ID (a number) |
| **HMAC secret** | Settings → Account info → **HMAC** |

Use the **test** values first, then swap them for the **live** values once Paymob activates you. If you add more methods later (wallets, Valu…), list their IDs separated by commas: `4567890,4567891`.

## 3. Paste them into Cloudflare

In the Cloudflare dashboard, open your site's project → **Settings → Variables and Secrets** → **Add**:

| Name | Type | Value |
|---|---|---|
| `PAYMOB_SECRET_KEY` | **Secret** | your secret key |
| `PAYMOB_PUBLIC_KEY` | Text | your public key |
| `PAYMOB_INTEGRATION_ID` | Text | your card integration ID |
| `PAYMOB_HMAC` | **Secret** | your HMAC secret |

`PAYMOB_HMAC` lets the site check that each "payment successful" message really comes from Paymob, so orders are only marked **paid** in the CRM when the signature is valid. Without it, payments still go through, but the CRM's Sales tab can't confirm them.

Save, then redeploy (Deployments → ⋯ → **Retry deployment**) so the new values are picked up.

> The repo supports both Cloudflare setups: **Workers** uses `worker/index.js` via `wrangler.jsonc`, and **Pages** uses `functions/api/[[path]].js`. Nothing to choose, it just works.

## 4. Test it

1. Add something to the cart, open the **Cart**, fill in your name and email, press **Pay deposit by card** and pay with a Paymob **test card** (listed in the Paymob docs / dashboard while in test mode).
2. You should land on the **Payment received** page, and the payment shows in your Paymob dashboard under **Transactions**.

## Good to know

- **The confirmed record of every payment is your Paymob dashboard and email.** The thank-you page is only for the client.
- **Paymob's fees** come out of each payment. Check your contract for the current rates.
- **Changing prices or the EGP rate:** edit `theviralzone/catalog.json` (used for charging) **and** the prices shown on the pages. Ask Claude to do both together so they stay in sync.
