// Cloudflare Pages Function: POST /api/subscribe
//
// Stores newsletter sign-ups from the "unlock your code" popup.
//   - Always: saves to the Workers KV namespace bound as SUBSCRIBERS (if bound).
//   - Optionally: forwards to a webhook (Klaviyo / Zapier / Make / Shopify Flow)
//     set in SUBSCRIBE_WEBHOOK_URL.
// The code shown to the shopper comes from the page itself; this endpoint only records consent.

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request." }, 400);
  }

  const email = String(body.email || "").trim().toLowerCase();
  if (!/^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/.test(email)) {
    return json({ ok: false, error: "Please enter a valid email address." }, 400);
  }

  const record = {
    email,
    consent: body.consent === true,
    source: String(body.source || "popup").slice(0, 40),
    page: String(body.page || "").slice(0, 200),
    at: new Date().toISOString(),
    country: request.cf?.country || null,
  };

  const jobs = [];
  if (env.SUBSCRIBERS) jobs.push(env.SUBSCRIBERS.put(`sub:${email}`, JSON.stringify(record)));
  if (env.SUBSCRIBE_WEBHOOK_URL) {
    jobs.push(
      fetch(env.SUBSCRIBE_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(record),
      }).catch(() => null)
    );
  }
  await Promise.all(jobs);

  return json({ ok: true, stored: Boolean(env.SUBSCRIBERS || env.SUBSCRIBE_WEBHOOK_URL) });
}

export function onRequest() {
  return json({ ok: false, error: "Method not allowed." }, 405);
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
