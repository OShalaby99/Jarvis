// Accounts and sessions for the CRM. One administrator (you), any number of moderators.
import { all, first, getDB, run } from "./db.js";
import { HttpError, body, clean, ip, json, now, randomToken } from "./http.js";

// Salted PBKDF2 hash of the administrator's password (the password itself is not stored anywhere).
// After you change the password inside the CRM, the new hash lives in the database instead.
const ADMIN_HASH = "pbkdf2$100000$HHGzDCEuEN/0jwKpVVTasA==$TKT/5xRJhDoyyvcuL4ksG+vV8fJXf+ildrgBBEWMtsA=";
const ITER = 100000;                     // Cloudflare Workers' maximum for PBKDF2
const SESSION_HOURS = 8;                 // a sign-in lasts at most 8 hours, and only while the CRM page stays open
const OLD_COOKIE = "tvz_s";              // logins used to be remembered in this cookie; it is now always cleared
const CLEAR = { "set-cookie": `${OLD_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0` };

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function pbkdf2(password, salt, iter) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, key, 256);
}

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITER}$${b64(salt)}$${b64(await pbkdf2(password, salt, ITER))}`;
}

async function verifyPassword(password, stored) {
  const [kind, iter, salt, hash] = String(stored).split("$");
  if (kind !== "pbkdf2") return false;
  const got = new Uint8Array(await pbkdf2(password, unb64(salt), Number(iter)));
  const want = unb64(hash);
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got[i] ^ want[i];
  return diff === 0;
}

function checkStrength(pw) {
  if (String(pw).length < 10) throw new HttpError(400, "Passwords need at least 10 characters.");
}

async function adminUser(db, env) {
  let admin = await first(db, "SELECT * FROM users WHERE role='admin' ORDER BY id LIMIT 1");
  if (!admin) {
    await run(db, "INSERT OR IGNORE INTO users(username, display_name, role, pass, created) VALUES('admin','Owner','admin',?,?)",
      env.ADMIN_PASSWORD_HASH || ADMIN_HASH, now());
    admin = await first(db, "SELECT * FROM users WHERE role='admin' ORDER BY id LIMIT 1");
  }
  return admin;
}

async function throttle(db, request) {
  const since = now() - 15 * 60 * 1000;
  const row = await first(db, "SELECT COUNT(*) n FROM login_attempts WHERE ip=? AND ts>?", ip(request), since);
  if (row.n >= 8) throw new HttpError(429, "Too many attempts. Try again in 15 minutes.");
}
const failed = (db, request) => run(db, "INSERT INTO login_attempts(ip, ts) VALUES(?,?)", ip(request), now());

async function startSession(db, user) {
  // The token is handed to the page and kept in memory only, never stored by the browser,
  // so every new visit (or reload) asks for the password again.
  const token = randomToken();
  const expires = now() + SESSION_HOURS * 3600000;
  await run(db, "INSERT INTO sessions(token, user_id, created, expires) VALUES(?,?,?,?)", token, user.id, now(), expires);
  await run(db, "UPDATE users SET last_login=? WHERE id=?", now(), user.id);
  await run(db, "DELETE FROM sessions WHERE expires<? OR expires>?", now(), now() + (SESSION_HOURS + 1) * 3600000); // also old 7-day logins
  await run(db, "DELETE FROM login_attempts WHERE ts<?", now() - 86400000);
  return json({ ok: true, user: publicUser(user), token }, 200, CLEAR);
}

const publicUser = (u) => ({ id: u.id, username: u.username, display_name: u.display_name || u.username, role: u.role });

export async function currentUser(request, env, role) {
  const db = await getDB(env);
  const m = (request.headers.get("authorization") || "").match(/^Bearer\s+([A-Za-z0-9_-]{20,})$/);
  if (!m) throw new HttpError(401, "Please log in.");
  const u = await first(db, "SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>? AND u.active=1",
    m[1], now());
  if (!u) throw new HttpError(401, "Your session has ended. Please log in again.");
  if (role === "admin" && u.role !== "admin") throw new HttpError(403, "Only the administrator can do that.");
  return { db, user: u, token: m[1] };
}

export async function handleAuth(request, env, path) {
  const db = await getDB(env);
  if (path === "/api/auth/lounge" && request.method === "POST") {         // Owner's Lounge: admin password only
    await throttle(db, request);
    const { password } = await body(request);
    const admin = await adminUser(db, env);
    if (password && await verifyPassword(String(password), admin.pass) && admin.active) return startSession(db, admin);
    await failed(db, request);
    throw new HttpError(401, "Wrong password.");
  }
  if (path === "/api/auth/login" && request.method === "POST") {          // team login: username + password
    await throttle(db, request);
    await adminUser(db, env);
    const b = await body(request);
    const u = await first(db, "SELECT * FROM users WHERE username=? AND active=1", clean(b.username, 40));
    if (u && await verifyPassword(String(b.password || ""), u.pass)) return startSession(db, u);
    await failed(db, request);
    throw new HttpError(401, "Wrong username or password.");
  }
  if (path === "/api/auth/logout" && request.method === "POST") {
    try { const { token } = await currentUser(request, env); await run(db, "DELETE FROM sessions WHERE token=?", token); } catch {}
    return json({ ok: true }, 200, CLEAR);
  }
  if (path === "/api/auth/me") {
    const { user } = await currentUser(request, env);
    return json({ user: publicUser(user) }, 200, CLEAR);
  }
  if (path === "/api/auth/password" && request.method === "POST") {      // owner changes their own password
    const { user, token } = await currentUser(request, env, "admin");     // moderators can't change passwords
    const b = await body(request);
    if (!await verifyPassword(String(b.current || ""), user.pass)) throw new HttpError(400, "Your current password is wrong.");
    checkStrength(b.password);
    await run(db, "UPDATE users SET pass=? WHERE id=?", await hashPassword(String(b.password)), user.id);
    await run(db, "DELETE FROM sessions WHERE user_id=? AND token<>?", user.id, token);
    return json({ ok: true });
  }
  throw new HttpError(404, "Not found");
}

// ---- team management (administrator only) ----
export async function handleUsers(request, env, path) {
  const { db, user: me } = await currentUser(request, env, "admin");
  const id = Number(path.split("/")[4]);
  if (request.method === "GET") {
    return json({ users: await all(db, "SELECT id, username, display_name, role, active, created, last_login FROM users ORDER BY role, username") });
  }
  if (request.method === "POST" && !id) {
    const b = await body(request);
    const username = clean(b.username, 32).toLowerCase();
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) throw new HttpError(400, "Usernames: 3–32 letters, numbers, dots, dashes or underscores.");
    checkStrength(b.password);
    if (await first(db, "SELECT id FROM users WHERE username=?", username)) throw new HttpError(409, "That username is taken.");
    await run(db, "INSERT INTO users(username, display_name, role, pass, created) VALUES(?,?,'moderator',?,?)",
      username, clean(b.display_name, 40) || username, await hashPassword(String(b.password)), now());
    return json({ ok: true }, 201);
  }
  const target = id && await first(db, "SELECT * FROM users WHERE id=?", id);
  if (!target) throw new HttpError(404, "User not found.");
  if (target.role === "admin" && target.id !== me.id) throw new HttpError(403, "The administrator account can't be changed here.");
  if (request.method === "PATCH") {
    const b = await body(request);
    if (target.id === me.id && b.active === false) throw new HttpError(400, "You can't disable your own account.");
    if (b.display_name !== undefined) await run(db, "UPDATE users SET display_name=? WHERE id=?", clean(b.display_name, 40), id);
    if (b.active !== undefined) {
      await run(db, "UPDATE users SET active=? WHERE id=?", b.active ? 1 : 0, id);
      if (!b.active) await run(db, "DELETE FROM sessions WHERE user_id=?", id);
    }
    if (b.password) {
      checkStrength(b.password);
      await run(db, "UPDATE users SET pass=? WHERE id=?", await hashPassword(String(b.password)), id);
      await run(db, "DELETE FROM sessions WHERE user_id=?", id);
    }
    return json({ ok: true });
  }
  if (request.method === "DELETE") {
    if (target.id === me.id) throw new HttpError(400, "You can't delete your own account.");
    await run(db, "DELETE FROM sessions WHERE user_id=?", id);
    await run(db, "DELETE FROM users WHERE id=?", id);
    return json({ ok: true });
  }
  throw new HttpError(405, "Method not allowed");
}
