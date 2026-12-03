// Privacy-friendly analytics: no cookies, no IP stored. Visitors are counted with a daily
// anonymous hash (salt + day + IP + browser), so the same person can't be followed across days.
import { currentUser } from "./auth.js";
import { all, analyticsSalt, first, getDB, run } from "./db.js";
import { HttpError, body, clean, day, ip, json, now, sha256hex } from "./http.js";

const EVENTS = new Set(["add_to_cart", "pay_redirect", "whatsapp_click", "email_click", "telegram_click"]);
const BOT = /bot|crawl|spider|slurp|preview|monitor|headless|lighthouse|pingdom|curl|wget|python|axios/i;

function device(ua) {
  if (/ipad|tablet/i.test(ua)) return "tablet";
  if (/mobi|iphone|android/i.test(ua)) return "mobile";
  return "desktop";
}

export async function handleTrack(request, env) {
  if (request.method !== "POST") throw new HttpError(405, "Use POST");
  const ua = request.headers.get("user-agent") || "";
  if (BOT.test(ua)) return new Response(null, { status: 204 });
  const db = await getDB(env);
  const b = await body(request, 4000);
  const t = now(), d = day(t);
  const visitor = (await sha256hex(`${await analyticsSalt(db)}|${d}|${ip(request)}|${ua}`)).slice(0, 16);
  const path = clean(b.path, 120).split("?")[0] || "/";
  if (b.type === "event") {
    const name = clean(b.name, 40);
    if (!EVENTS.has(name)) throw new HttpError(400, "Unknown event");
    await run(db, "INSERT INTO events(ts, day, name, path, visitor, detail) VALUES(?,?,?,?,?,?)", t, d, name, path, visitor, clean(b.detail, 120));
  } else {
    let refHost = "";
    try { refHost = b.ref ? new URL(b.ref).hostname.replace(/^www\./, "") : ""; } catch {}
    if (refHost && refHost === new URL(request.url).hostname.replace(/^www\./, "")) refHost = "";
    await run(db, "INSERT INTO pageviews(ts, day, path, ref_host, country, device, visitor, utm_source) VALUES(?,?,?,?,?,?,?,?)",
      t, d, path, clean(refHost, 80), request.cf?.country || "", device(ua), visitor, clean(b.utm, 40));
    if (Math.random() < 0.01) {          // keep about 13 months of raw data
      const cutoff = day(t - 400 * 86400000);
      await run(db, "DELETE FROM pageviews WHERE day<?", cutoff);
      await run(db, "DELETE FROM events WHERE day<?", cutoff);
    }
  }
  return new Response(null, { status: 204 });
}

export async function handleAnalytics(request, env) {
  const { db } = await currentUser(request, env, "admin");
  const days = Math.min(365, Math.max(1, Number(new URL(request.url).searchParams.get("days") || 30)));
  const from = day(now() - (days - 1) * 86400000);
  const q = (sql) => all(db, sql, from);
  const [totals, daily, pages, refs, countries, devices, events, chats, leads] = await Promise.all([
    first(db, "SELECT COUNT(*) views, COUNT(DISTINCT visitor || day) visitors FROM pageviews WHERE day>=?", from),
    q("SELECT day, COUNT(*) views, COUNT(DISTINCT visitor) visitors FROM pageviews WHERE day>=? GROUP BY day ORDER BY day"),
    q("SELECT path, COUNT(*) views FROM pageviews WHERE day>=? GROUP BY path ORDER BY views DESC LIMIT 10"),
    q("SELECT CASE WHEN ref_host='' THEN 'Direct / none' ELSE ref_host END AS source, COUNT(DISTINCT visitor || day) visitors FROM pageviews WHERE day>=? GROUP BY source ORDER BY visitors DESC LIMIT 10"),
    q("SELECT CASE WHEN country='' THEN '??' ELSE country END AS country, COUNT(DISTINCT visitor || day) visitors FROM pageviews WHERE day>=? GROUP BY country ORDER BY visitors DESC LIMIT 10"),
    q("SELECT device, COUNT(DISTINCT visitor || day) visitors FROM pageviews WHERE day>=? GROUP BY device ORDER BY visitors DESC"),
    q("SELECT name, COUNT(*) n FROM events WHERE day>=? GROUP BY name"),
    first(db, "SELECT COUNT(*) n FROM chats WHERE created>=?", Date.parse(from)),
    first(db, "SELECT COUNT(*) n FROM leads WHERE ts>=?", Date.parse(from)),
  ]);
  const ev = Object.fromEntries(events.map((e) => [e.name, e.n]));
  return json({ days, from, totals: { ...totals, chats: chats.n, leads: leads.n }, daily, pages, refs, countries, devices, events: ev });
}

export async function handleLeads(request, env) {
  const { db } = await currentUser(request, env, "admin");
  const u = new URL(request.url);
  if (request.method === "DELETE") {
    await run(db, "DELETE FROM leads WHERE id=?", Number(u.pathname.split("/")[4]));
    return json({ ok: true });
  }
  const leads = await all(db, "SELECT * FROM leads ORDER BY ts DESC LIMIT 1000");
  if (u.pathname.endsWith(".csv")) {
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [["date", "source", "name", "business", "email", "phone", "amount_egp", "detail"],
      ...leads.map((l) => [new Date(l.ts).toISOString(), l.source, l.name, l.business, l.email, l.phone, l.amount_egp, l.detail])];
    return new Response(rows.map((r) => r.map(esc).join(",")).join("\n"), {
      headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="theviralzone-leads.csv"', "cache-control": "no-store" },
    });
  }
  return json({ leads });
}
