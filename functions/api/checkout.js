// Cloudflare Pages Function: POST /api/checkout (same logic as the Workers entry).
import { handleCheckout } from "../../worker/checkout.js";

export const onRequestPost = ({ request, env }) => handleCheckout(request, env);
