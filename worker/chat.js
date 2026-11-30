// Live chat: visitors on the website <-> you and your moderators in the CRM inbox.
import { currentUser } from "./auth.js";
import { all, first, getDB, run } from "./db.js";
import { HttpError, body, clean, ip, json, now, randomToken } from "./http.js";

const MAX_MSG = 2000;

async function limit(db, request, kind, max, minutes) {
  const since = now() - minutes * 60000;
  const sql = kind === "chats"
    ? "SELECT COUNT(*) n FROM chats WHERE ip=? AND created>?"
    : "SELECT COUNT(*) n FROM messages m JOIN chats c ON c.id=m.chat_id WHERE c.ip=? AND m.sender='visitor' AND m.ts>?";
  const row = await first(db, sql, ip(request), since);
  if (row.n >= max) throw new HttpError(429, "You're sending messages too fast. Please wait a moment.");
}

async function visitorChat(db, chatId, token) {
  const c = await first(db, "SELECT * FROM chats WHERE id=?", clean(chatId, 40));
  if (!c || c.visitor_token !== token) throw new HttpError(404, "Chat not found.");
  return c;
}

const msgOut = (m) => ({ id: m.id, from: m.sender, name: m.sender === "staff" ? (m.staff_name || "TheViralZone") : null, body: m.body, ts: m.ts });

// ---- public (website visitors) ----
export async function handleChatPublic(request, env, path) {
  const db = await getDB(env);
  if (path === "/api/chat/start" && request.method === "POST") {
    await limit(db, request, "chats", 5, 60);
    const b = await body(request);
    const message = clean(b.message, MAX_MSG);
    if (!message) throw new HttpError(400, "Type a message first.");
    const email = clean(b.email, 120);
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, "That email doesn't look right.");
    const id = "c_" + randomToken(9), token = randomToken(24), t = now();
    const name = clean(b.name, 60);
    const business = clean(b.business, 100);
    await run(db, `INSERT INTO chats(id, visitor_token, name, email, business, status, created, updated, last_from, unread_staff, page, country, ip)
                   VALUES(?,?,?,?,?, 'open', ?, ?, 'visitor', 1, ?, ?, ?)`,
      id, token, name, email, business, t, t, clean(b.page, 120), request.cf?.country || "", ip(request));
    await run(db, "INSERT INTO messages(chat_id, sender, body, ts) VALUES(?, 'visitor', ?, ?)", id, message, t);
    if (email) await run(db, "INSERT INTO leads(ts, source, name, email, business, detail) VALUES(?, 'chat', ?, ?, ?, ?)", t, name, email, business, message.slice(0, 300));
    await run(db, "INSERT INTO events(ts, day, name, path) VALUES(?, ?, 'chat_start', ?)", t, new Date(t).toISOString().slice(0, 10), clean(b.page, 120));
    return json({ chat_id: id, token }, 201);
  }
  if (path === "/api/chat/send" && request.method === "POST") {
    await limit(db, request, "messages", 30, 10);
    const b = await body(request);
    const c = await visitorChat(db, b.chat_id, String(b.token || ""));
    const message = clean(b.message, MAX_MSG);
    if (!message) throw new HttpError(400, "Type a message first.");
    const t = now();
    const r = await run(db, "INSERT INTO messages(chat_id, sender, body, ts) VALUES(?, 'visitor', ?, ?)", c.id, message, t);
    await run(db, "UPDATE chats SET updated=?, last_from='visitor', unread_staff=unread_staff+1, status='open' WHERE id=?", t, c.id);
    return json({ id: r.meta.last_row_id });
  }
  if (path === "/api/chat/poll" && request.method === "GET") {
    const u = new URL(request.url);
    const c = await visitorChat(db, u.searchParams.get("chat_id"), u.searchParams.get("token") || "");
    const after = Number(u.searchParams.get("after") || 0);
    const msgs = await all(db, "SELECT * FROM messages WHERE chat_id=? AND id>? ORDER BY id LIMIT 100", c.id, after);
    if (c.unread_visitor) await run(db, "UPDATE chats SET unread_visitor=0 WHERE id=?", c.id);
    return json({ messages: msgs.map(msgOut), status: c.status });
  }
  throw new HttpError(404, "Not found");
}

// ---- staff (CRM inbox): administrator and moderators ----
export async function handleChatStaff(request, env, path) {
  const { db, user } = await currentUser(request, env);
  const parts = path.split("/");                 // /api/crm/chats[/:id[/reply|/status]]
  const id = parts[4], action = parts[5];
  if (!id && request.method === "GET") {
    const status = new URL(request.url).searchParams.get("status") || "open";
    const rows = await all(db, `SELECT c.id, c.name, c.email, c.business, c.status, c.updated, c.created, c.unread_staff, c.page, c.country, c.last_from,
        (SELECT body FROM messages m WHERE m.chat_id=c.id ORDER BY id DESC LIMIT 1) AS preview
      FROM chats c WHERE (?='all' OR c.status=?) ORDER BY c.updated DESC LIMIT 200`, status, status);
    const unread = await first(db, "SELECT COALESCE(SUM(unread_staff),0) n FROM chats WHERE status='open'");
    return json({ chats: rows, unread: unread.n });
  }
  const c = await first(db, "SELECT * FROM chats WHERE id=?", clean(id, 40));
  if (!c) throw new HttpError(404, "Chat not found.");
  if (!action && request.method === "GET") {
    const msgs = await all(db, "SELECT * FROM messages WHERE chat_id=? ORDER BY id LIMIT 500", c.id);
    await run(db, "UPDATE chats SET unread_staff=0 WHERE id=?", c.id);
    const { visitor_token, ip: _ip, ...chat } = c;
    return json({ chat, messages: msgs.map(msgOut) });
  }
  if (action === "reply" && request.method === "POST") {
    const message = clean((await body(request)).message, MAX_MSG);
    if (!message) throw new HttpError(400, "Type a reply first.");
    const t = now();
    const r = await run(db, "INSERT INTO messages(chat_id, sender, staff_id, staff_name, body, ts) VALUES(?, 'staff', ?, ?, ?, ?)",
      c.id, user.id, user.display_name || user.username, message, t);
    await run(db, "UPDATE chats SET updated=?, last_from='staff', unread_visitor=unread_visitor+1, unread_staff=0, status='open' WHERE id=?", t, c.id);
    return json({ id: r.meta.last_row_id });
  }
  if (action === "status" && request.method === "POST") {
    const status = (await body(request)).status === "closed" ? "closed" : "open";
    await run(db, "UPDATE chats SET status=? WHERE id=?", status, c.id);
    return json({ ok: true });
  }
  if (!action && request.method === "DELETE") {
    if (user.role !== "admin") throw new HttpError(403, "Only the administrator can delete chats.");
    await run(db, "DELETE FROM messages WHERE chat_id=?", c.id);
    await run(db, "DELETE FROM chats WHERE id=?", c.id);
    return json({ ok: true });
  }
  throw new HttpError(405, "Method not allowed");
}
