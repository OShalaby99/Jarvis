// Cloudflare Workers entry: /api/checkout goes to the Paymob checkout, everything else is the static site.
import { handleCheckout } from "./checkout.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/checkout") return handleCheckout(request, env);
    return env.ASSETS.fetch(request);
  },
};
