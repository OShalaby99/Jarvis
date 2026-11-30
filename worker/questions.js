// "Ask a question" on the website → Questions tab in the CRM (owner and moderators).
import { currentUser } from "./auth.js";
import { validEmail } from "./checkout.js";
import { all, first, getDB, run } from "./db.js";
import { HttpError, body, clean, day, ip, json, now } from "./http.js";

export async function handleAsk(request, env) {
  if (request.method !== "POST") throw new HttpError(405, "Use POST");
  const db = await getDB(env);
  const b = await body(request);
  const name = clean(b.name, 80), email = clean(b.email, 120), business = clean(b.business, 100), question = clean(b.question, 1500);
  if (!name) throw new HttpError(400, "Please enter your name.");
  if (!validEmail(email)) throw new HttpError(400, "Please enter a valid email so we can answer you.");
  if (question.length < 5) throw new HttpError(400, "Please type your question.");
  const recent = await first(db, "SELECT COUNT(*) n FROM questions WHERE ip=? AND ts>?", ip(request), now() - 600000);
  if (recent.n >= 5) throw new HttpError(429, "You've sent several questions already. Please wait a few minutes.");
  const t = now();
  await run(db, "INSERT INTO questions(ts, name, email, business, question, page, ip) VALUES(?,?,?,?,?,?,?)",
    t, name, email, business, question, clean(b.page, 120), ip(request));
  await run(db, "INSERT INTO leads(ts, source, name, email, business, detail) VALUES(?, 'question', ?, ?, ?, ?)",
    t, name, email, business, ("Asked: " + question).slice(0, 600));
  await run(db, "INSERT INTO events(ts, day, name, path) VALUES(?, ?, 'question_asked', ?)", t, day(t), clean(b.page, 120));
  return json({ ok: true }, 201);
}

export async function handleQuestions(request, env, path) {
  const { db, user } = await currentUser(request, env);          // owner and moderators
  const parts = path.split("/");                                  // /api/crm/questions[/:id/(answered|new|delete)]
  const id = Number(parts[4]), action = parts[5];
  if (!id && request.method === "GET") {
    const status = new URL(request.url).searchParams.get("status") || "new";
    const rows = await all(db, `SELECT id, ts, name, email, business, question, page, status, answered_by, answered_ts FROM questions
      WHERE (?='all' OR status=?) ORDER BY ts DESC LIMIT 500`, status, status);
    const unread = await first(db, "SELECT COUNT(*) n FROM questions WHERE status='new'");
    return json({ questions: rows, new: unread.n });
  }
  const q = await first(db, "SELECT * FROM questions WHERE id=?", id);
  if (!q) throw new HttpError(404, "Question not found.");
  if (request.method === "POST" && action === "answered") {
    await run(db, "UPDATE questions SET status='answered', answered_by=?, answered_ts=? WHERE id=?", user.display_name || user.username, now(), id);
    return json({ ok: true });
  }
  if (request.method === "POST" && action === "new") {
    await run(db, "UPDATE questions SET status='new', answered_by=NULL, answered_ts=NULL WHERE id=?", id);
    return json({ ok: true });
  }
  if (request.method === "DELETE") {
    if (user.role !== "admin") throw new HttpError(403, "Only the administrator can delete questions.");
    await run(db, "DELETE FROM questions WHERE id=?", id);
    return json({ ok: true });
  }
  throw new HttpError(405, "Method not allowed");
}
