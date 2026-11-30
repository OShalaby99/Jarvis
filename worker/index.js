// Cloudflare entry point. /api/* is handled here; everything else is the static website.
import { handleAnalytics, handleLeads, handleTrack } from "./analytics.js";
import { handleAuth, handleUsers } from "./auth.js";
import { handleChatPublic, handleChatStaff } from "./chat.js";
import { handleCheckout } from "./checkout.js";
import { handleConfirm, handleContact, handleOrders, handleSales, handleWebhook } from "./orders.js";
import { HttpError, json } from "./http.js";
import { handleAsk, handleQuestions } from "./questions.js";

export async function handleApi(request, env) {
  const path = new URL(request.url).pathname.replace(/\/+$/, "");
  try {
    // state-changing calls must come from this site (blocks cross-site form posts)
    if (request.method !== "GET" && request.method !== "HEAD") {
      const origin = request.headers.get("origin");
      if (origin && origin !== new URL(request.url).origin) throw new HttpError(403, "Forbidden");
    }
    if (path === "/api/checkout") return await handleCheckout(request, env);
    if (path === "/api/track") return await handleTrack(request, env);
    if (path === "/api/contact") return await handleContact(request, env);
    if (path === "/api/ask") return await handleAsk(request, env);
    if (path.startsWith("/api/crm/questions")) return await handleQuestions(request, env, path);
    if (path === "/api/payment/webhook") return await handleWebhook(request, env);
    if (path === "/api/payment/confirm") return await handleConfirm(request, env);
    if (path === "/api/crm/sales") return await handleSales(request, env);
    if (path.startsWith("/api/crm/orders")) return await handleOrders(request, env, path);
    if (path.startsWith("/api/auth/")) return await handleAuth(request, env, path);
    if (path.startsWith("/api/chat/")) return await handleChatPublic(request, env, path);
    if (path.startsWith("/api/crm/chats")) return await handleChatStaff(request, env, path);
    if (path.startsWith("/api/crm/users")) return await handleUsers(request, env, path);
    if (path === "/api/crm/analytics") return await handleAnalytics(request, env);
    if (path.startsWith("/api/crm/leads")) return await handleLeads(request, env);
    throw new HttpError(404, "Not found");
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message, code: e.code }, e.status);
    console.log("API error", path, e && e.stack);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) return handleApi(request, env);
    return env.ASSETS.fetch(request);
  },
};
