// Cloudflare Pages Function: every /api/* request goes to the shared API router.
import { handleApi } from "../../worker/index.js";

export const onRequest = ({ request, env }) => handleApi(request, env);
