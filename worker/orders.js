// Payment confirmation (Paymob HMAC-signed), contact capture (WhatsApp / email), and the CRM's
// Sales and Abandoned-cart data.
import { currentUser } from "./auth.js";
import { priceCart, validEmail } from "./checkout.js";
import { all, first, getDB, run } from "./db.js";
import { HttpError, body, clean, day, json, now } from "./http.js";

const ABANDON_AFTER_MIN = 30;     // a checkout not paid within 30 minutes counts as abandoned

// ---- Paymob HMAC (SHA-512 over these fields, in this order) ----
const HMAC_FIELDS = ["amount_cents", "created_at", "currency", "error_occured", "has_parent_transaction", "id",
  "integration_id", "is_3d_secure", "is_auth", "is_capture", "is_refunded", "is_standalone_payment", "is_voided",
  "order", "owner", "pending", "source_data.pan", "source_data.sub_type", "source_data.type", "success"];

async function hmacHex(secret, text) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function sameHex(a, b) {
  a = String(a || "").toLowerCase(); b = String(b || "").toLowerCase();
  if (!a || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const str = (v) => (v === true ? "true" : v === false ? "false" : v == null ? "" : String(v));

// flat = the transaction as name -> value with "order" = order id and "source_data.x" keys
async function verify(env, flat, given) {
  if (!env.PAYMOB_HMAC) throw new HttpError(503, "Payment confirmation isn't set up (PAYMOB_HMAC missing).");
  return sameHex(await hmacHex(env.PAYMOB_HMAC, HMAC_FIELDS.map((f) => str(flat[f])).join("")), given);
}

async function applyTransaction(db, flat, merchantRef) {
  const success = str(flat.success) === "true", pending = str(flat.pending) === "true";
  const voided = str(flat.is_voided) === "true", refunded = str(flat.is_refunded) === "true";
  const status = refunded ? "refunded" : voided ? "voided" : success ? "paid" : pending ? "pending" : "failed";
  const o = (merchantRef && await first(db, "SELECT * FROM orders WHERE ref=?", merchantRef))
    || await first(db, "SELECT * FROM orders WHERE paymob_order=?", str(flat.order));
  if (!o) return { status, order: null };
  if (o.status !== "paid" || status === "refunded" || status === "voided") {
    await run(db, "UPDATE orders SET status=?, paymob_txn=?, paymob_order=COALESCE(paymob_order, ?), paid_ts=CASE WHEN ?='paid' THEN ? ELSE paid_ts END WHERE id=?",
      status, str(flat.id), str(flat.order), status, now(), o.id);
    if (status === "paid" && o.status !== "paid") {
      await run(db, "INSERT INTO events(ts, day, name, path, detail) VALUES(?, ?, 'payment_success', '/payment-result.html', ?)", now(), day(), String(o.due_egp));
    }
  }
  return { status, order: o.ref };
}

// Paymob server-to-server notification (POST JSON, hmac in the query string)
export async function handleWebhook(request, env) {
  if (request.method !== "POST") throw new HttpError(405, "Use POST");
  const db = await getDB(env);
  const payload = await body(request, 100000);
  const obj = payload.obj || {};
  if (payload.type && payload.type !== "TRANSACTION") return json({ ok: true, ignored: payload.type });
  const flat = { ...obj, order: obj.order && typeof obj.order === "object" ? obj.order.id : obj.order };
  for (const k of ["pan", "sub_type", "type"]) flat["source_data." + k] = obj.source_data ? obj.source_data[k] : "";
  const given = new URL(request.url).searchParams.get("hmac") || payload.hmac;
  if (!await verify(env, flat, given)) throw new HttpError(401, "Bad signature");
  const merchantRef = obj.order && typeof obj.order === "object" ? obj.order.merchant_order_id : null;
  return json({ ok: true, ...(await applyTransaction(db, flat, merchantRef)) });
}

// The customer's browser comes back with the result in the address; we verify the signature before trusting it.
export async function handleConfirm(request, env) {
  const db = await getDB(env);
  const q = new URL(request.url).searchParams;
  const flat = {};
  for (const f of HMAC_FIELDS) flat[f] = q.get(f);
  if (!await verify(env, flat, q.get("hmac"))) throw new HttpError(400, "We couldn't verify this payment.");
  const result = await applyTransaction(db, flat, q.get("merchant_order_id"));
  return json(result);
}

// ---- WhatsApp / email quotes sent from the cart (name required) ----
export async function handleContact(request, env) {
  if (request.method !== "POST") throw new HttpError(405, "Use POST");
  const db = await getDB(env);
  const b = await body(request);
  const channel = b.channel === "email" ? "email" : "whatsapp";
  const name = clean(b.name, 80);
  if (!name) throw new HttpError(400, "Please enter your name.");
  const email = clean(b.email, 120);
  if (email && !validEmail(email)) throw new HttpError(400, "That email doesn't look right.");
  const recent = await first(db, "SELECT COUNT(*) n FROM leads WHERE source IN ('whatsapp','email') AND ts>?", now() - 600000);
  if (recent.n > 60) throw new HttpError(429, "Too many requests. Please try again in a few minutes.");
  const cart = priceCart(b.items);
  const detail = `Sent quote via ${channel === "email" ? "email" : "WhatsApp"}: ` +
    (cart.lines.map((l) => l.name).join(", ") || "no items") + (b.note ? " | Note: " + clean(b.note, 300) : "");
  await run(db, "INSERT INTO leads(ts, source, name, email, phone, business, detail, amount_egp) VALUES(?,?,?,?,?,?,?,?)",
    now(), channel, name, email, clean(b.phone, 30), clean(b.business, 100), detail.slice(0, 600), cart.dueEgp || null);
  await run(db, "INSERT INTO events(ts, day, name, path) VALUES(?, ?, ?, '/get-a-quote.html')", now(), day(), channel === "email" ? "email_quote" : "whatsapp_quote");
  return json({ ok: true });
}

// ---- CRM: sales analytics + orders + abandoned carts (administrator) ----
export async function handleSales(request, env) {
  const { db } = await currentUser(request, env, "admin");
  const days = Math.min(365, Math.max(1, Number(new URL(request.url).searchParams.get("days") || 30)));
  const from = now() - days * 86400000;
  const [paid, started, daily, top, abandoned] = await Promise.all([
    first(db, "SELECT COUNT(*) n, COALESCE(SUM(due_egp),0) revenue FROM orders WHERE status='paid' AND paid_ts>=?", from),
    first(db, "SELECT COUNT(*) n FROM orders WHERE ts>=?", from),
    all(db, "SELECT date(paid_ts/1000,'unixepoch') day, COUNT(*) n, SUM(due_egp) revenue FROM orders WHERE status='paid' AND paid_ts>=? GROUP BY day ORDER BY day", from),
    all(db, "SELECT items FROM orders WHERE status='paid' AND paid_ts>=?", from),
    first(db, "SELECT COUNT(*) n, COALESCE(SUM(due_egp),0) value FROM orders WHERE status IN ('pending','failed') AND ts>=? AND ts<?", from, now() - ABANDON_AFTER_MIN * 60000),
  ]);
  const counts = {};
  for (const r of top) for (const i of JSON.parse(r.items || "[]")) counts[i.name] = (counts[i.name] || 0) + 1;
  return json({
    days, paid: paid.n, revenue: paid.revenue, avg: paid.n ? Math.round(paid.revenue / paid.n) : 0,
    started: started.n, conversion: started.n ? Math.round(paid.n / started.n * 100) : 0,
    abandoned: abandoned.n, abandonedValue: abandoned.value, daily,
    topItems: Object.entries(counts).map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n).slice(0, 10),
  });
}

export async function handleOrders(request, env, path) {
  const { db } = await currentUser(request, env, "admin");
  const parts = path.split("/");                 // /api/crm/orders[/:id/(reminded|dismiss)]
  const id = Number(parts[4]), action = parts[5];
  if (!id && request.method === "GET") {
    const view = new URL(request.url).searchParams.get("view") || "all";
    const cutoff = now() - ABANDON_AFTER_MIN * 60000;
    const sql = view === "abandoned"
      ? "SELECT * FROM orders WHERE status IN ('pending','failed') AND ts<? ORDER BY ts DESC LIMIT 500"
      : view === "paid" ? "SELECT * FROM orders WHERE status='paid' AND ?>0 ORDER BY paid_ts DESC LIMIT 500"
      : "SELECT * FROM orders WHERE ?>0 ORDER BY ts DESC LIMIT 500";
    const rows = await all(db, sql, view === "abandoned" ? cutoff : 1);
    return json({ orders: rows.map((o) => ({ ...o, items: JSON.parse(o.items || "[]") })) });
  }
  const o = await first(db, "SELECT * FROM orders WHERE id=?", id);
  if (!o) throw new HttpError(404, "Order not found.");
  if (action === "reminded" && request.method === "POST") {
    await run(db, "UPDATE orders SET reminded_ts=?, reminders=reminders+1 WHERE id=?", now(), id);
    return json({ ok: true });
  }
  if (action === "dismiss" && request.method === "POST") {
    await run(db, "UPDATE orders SET status='dismissed' WHERE id=? AND status<>'paid'", id);
    return json({ ok: true });
  }
  throw new HttpError(405, "Method not allowed");
}
