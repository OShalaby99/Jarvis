// Creates a Paymob payment for the visitor's cart and returns the Paymob checkout URL.
// Prices are always recomputed here from catalog.json, never taken from the browser.
// Every checkout is saved as an order (pending → paid / failed) so the CRM can show sales and abandoned carts.
//
// Cloudflare environment variables (Settings → Variables and Secrets):
//   PAYMOB_SECRET_KEY      secret  (Paymob dashboard → Settings → Account info → Secret key)
//   PAYMOB_PUBLIC_KEY      text    (same page → Public key)
//   PAYMOB_INTEGRATION_ID  text    (Developers → Payment integrations → your Card integration ID; comma-separate several)
//   PAYMOB_HMAC            secret  (Settings → Account info → HMAC) — confirms payments are genuine
//   PAYMOB_BASE_URL        text    optional, default https://accept.paymob.com (Egypt)
import catalog from "../theviralzone/catalog.json";
import { json } from "./http.js";

export function priceCart(keys) {
  const seen = new Set();
  const groupOf = {};
  for (const [g, list] of Object.entries(catalog.groups)) for (const k of list) groupOf[k] = g;
  const usedGroups = new Set();
  const lines = [];
  for (const key of keys || []) {
    const item = catalog.items[key];
    if (!item || seen.has(key)) continue;
    const g = groupOf[key];
    if (g && usedGroups.has(g)) continue;          // only one website / brand / plan
    if (g) usedGroups.add(g);
    seen.add(key);
    lines.push({ key, ...item });
  }
  const egp = (usd) => Math.round(usd * catalog.usd_to_egp);
  let dueUsd = 0;
  const charged = lines.map((l) => {
    const part = l.type === "monthly" ? l.usd : l.usd * catalog.deposit_rate;   // 50% of projects + first month
    dueUsd += part;
    return { ...l, dueUsd: part, dueEgp: egp(part) };
  });
  return {
    lines: charged,
    dueUsd,
    dueEgp: charged.reduce((s, l) => s + l.dueEgp, 0),
    totalOnceUsd: lines.filter((l) => l.type === "once").reduce((s, l) => s + l.usd, 0),
    monthlyUsd: lines.filter((l) => l.type === "monthly").reduce((s, l) => s + l.usd, 0),
  };
}

const clean = (s, max = 80) => String(s || "").replace(/[<>]/g, "").trim().slice(0, max);
export const validEmail = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(e);

async function saveOrder(env, order) {
  if (!env.DB) return;                                   // CRM not connected: nothing to record
  try {
    const { getDB, run } = await import("./db.js");
    const db = await getDB(env);
    const t = Date.now(), d = new Date(t).toISOString().slice(0, 10);
    await run(db, `INSERT INTO orders(ref, ts, name, email, phone, business, items, due_egp, status, note) VALUES(?,?,?,?,?,?,?,?,?,?)`,
      order.ref, t, order.name, order.email, order.phone, order.business, JSON.stringify(order.items), order.dueEgp, order.status, order.note);
    await run(db, "INSERT INTO leads(ts, source, name, email, phone, business, detail, amount_egp) VALUES(?, 'checkout', ?, ?, ?, ?, ?, ?)",
      t, order.name, order.email, order.phone, order.business,
      (order.items.map((i) => i.name).join(", ") + (order.note ? " | Note: " + order.note : "") + " | Order " + order.ref).slice(0, 600), order.dueEgp);
    await run(db, "INSERT INTO events(ts, day, name, path, detail) VALUES(?, ?, 'checkout_start', '/get-a-quote.html', ?)", t, d, String(order.dueEgp));
  } catch (e) { console.log("order not saved", e && e.message); }
}

async function linkPaymobOrder(env, ref, paymobOrder) {
  if (!env.DB || !paymobOrder) return;
  try {
    const { getDB, run } = await import("./db.js");
    await run(await getDB(env), "UPDATE orders SET paymob_order=? WHERE ref=?", String(paymobOrder), ref);
  } catch {}
}

export async function handleCheckout(request, env) {
  if (request.method !== "POST") return json({ error: "Use POST" }, 405);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Bad request" }, 400); }

  const cart = priceCart(body.items);
  if (!cart.lines.length || cart.dueEgp < 10) return json({ error: "Your cart is empty." }, 400);

  const name = clean(body.name, 80);
  const email = clean(body.email, 120);
  const phone = clean(body.phone, 30).replace(/[^\d+]/g, "");
  if (!name) return json({ error: "Please enter your name." }, 400);
  if (!validEmail(email)) return json({ error: "Please enter a valid email address." }, 400);
  const note = clean(body.note, 300);
  const ref = "TVZ-" + Date.now().toString(36).toUpperCase() + "-" + Math.random().toString(36).slice(2, 6).toUpperCase();
  const business = clean(body.business, 100);
  const order = { ref, name, email, phone, business, note, dueEgp: cart.dueEgp,
    items: cart.lines.map((l) => ({ key: l.key, name: l.name, type: l.type, egp: l.dueEgp })) };

  const configured = env.PAYMOB_SECRET_KEY && env.PAYMOB_PUBLIC_KEY && env.PAYMOB_INTEGRATION_ID;
  await saveOrder(env, { ...order, status: "pending", note: configured ? note : (note ? note + " | " : "") + "Online payment not set up yet" });
  if (!configured) return json({ error: "not_configured", message: "Online payment isn't set up yet." }, 503);

  const [first, ...rest] = name.split(/\s+/);
  const origin = new URL(request.url).origin;
  const payload = {
    amount: cart.dueEgp * 100,                       // piasters
    currency: "EGP",
    payment_methods: String(env.PAYMOB_INTEGRATION_ID).split(",").map((s) => Number(s.trim())).filter(Boolean),
    items: cart.lines.map((l) => ({
      name: l.name.slice(0, 50), amount: l.dueEgp * 100,
      description: l.type === "monthly" ? "First month" : "50% deposit", quantity: 1,
    })),
    billing_data: {
      first_name: first || "Client", last_name: rest.join(" ") || "-", email, phone_number: phone || "NA",
      apartment: "NA", floor: "NA", street: "NA", building: "NA", city: "NA", country: "EG", state: "NA",
    },
    customer: { first_name: first || "Client", last_name: rest.join(" ") || "-", email },
    special_reference: ref,
    extras: { currency_shown: clean(body.currency, 3), note },
    notification_url: `${origin}/api/payment/webhook`,
    redirection_url: `${origin}/payment-result.html`,
  };

  const base = (env.PAYMOB_BASE_URL || "https://accept.paymob.com").replace(/\/$/, "");
  const r = await fetch(`${base}/v1/intention/`, {
    method: "POST",
    headers: { Authorization: `Token ${env.PAYMOB_SECRET_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.client_secret) {
    console.log("Paymob error", r.status, JSON.stringify(data).slice(0, 500));
    return json({ error: "The payment provider didn't accept the request. Please try again or message us." }, 502);
  }
  await linkPaymobOrder(env, ref, data.intention_order_id);
  return json({
    url: `${base}/unifiedcheckout/?publicKey=${encodeURIComponent(env.PAYMOB_PUBLIC_KEY)}&clientSecret=${encodeURIComponent(data.client_secret)}`,
    reference: ref,
    amountEgp: cart.dueEgp,
  });
}
