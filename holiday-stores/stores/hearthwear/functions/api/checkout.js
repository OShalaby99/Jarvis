// Cloudflare Pages Function: POST /api/checkout
//
// Turns the storefront's selection into a Shopify cart and returns Shopify's
// hosted checkout URL. Shopify handles payment, tax, fraud checks and the
// order; the dropshipping app (DSers / CJ / AutoDS) picks the order up from
// Shopify as usual.
//
// Environment variables (Cloudflare Pages -> Settings -> Variables):
//   SHOPIFY_STORE_DOMAIN      required, e.g. "halo-hour.myshopify.com"
//   SHOPIFY_STOREFRONT_TOKEN  recommended, the *public* Storefront API token
//                             from Shopify's "Headless" sales channel
//   SHOPIFY_API_VERSION       optional, defaults to DEFAULT_API_VERSION
//
// Request body:
//   { "items": [{ "handle": "...", "sku": "...", "quantity": 1 }],
//     "discount": "CODE" (optional),
//     "attributes": { "utm_source": "...", ... } (optional) }

const DEFAULT_API_VERSION = "2026-10";
const MAX_QTY = 10;

export async function onRequestPost(context) {
  const { request, env } = context;
  const domain = (env.SHOPIFY_STORE_DOMAIN || "").trim();
  if (!domain) {
    return json({ error: "Store is not connected to Shopify yet (SHOPIFY_STORE_DOMAIN is not set)." }, 503);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }

  const items = Array.isArray(body.items) ? body.items.slice(0, 5) : [];
  if (!items.length) return json({ error: "Your cart is empty." }, 400);

  const discount = typeof body.discount === "string" ? body.discount.trim().slice(0, 40) : "";
  const attributes = Object.entries(body.attributes || {})
    .filter(([k, v]) => typeof k === "string" && typeof v === "string" && v)
    .slice(0, 10)
    .map(([key, value]) => ({ key: key.slice(0, 40), value: value.slice(0, 200) }));

  const api = storefront(domain, env);

  // 1) Resolve each SKU to a Shopify variant ID by looking the product up by handle.
  const lines = [];
  for (const item of items) {
    const handle = String(item.handle || "");
    const sku = String(item.sku || "");
    const quantity = Math.max(1, Math.min(MAX_QTY, parseInt(item.quantity, 10) || 1));
    if (!/^[a-z0-9-]{1,100}$/.test(handle)) return json({ error: "Unknown product." }, 400);

    const data = await api(
      `query Product($handle: String!) {
        product(handle: $handle) {
          variants(first: 50) { nodes { id sku availableForSale } }
        }
      }`,
      { handle }
    );
    if (data.error) return json({ error: data.error }, 502);
    const variants = data.product?.variants?.nodes || [];
    const variant = variants.find((v) => v.sku === sku) || (variants.length === 1 ? variants[0] : null);
    if (!variant) return json({ error: "That option is not available right now." }, 404);
    if (!variant.availableForSale) return json({ error: "That option just sold out. Please pick another." }, 409);
    lines.push({ merchandiseId: variant.id, quantity });
  }

  // 2) Create the cart and return Shopify's checkout URL.
  const created = await api(
    `mutation CartCreate($input: CartInput!) {
      cartCreate(input: $input) {
        cart { checkoutUrl }
        userErrors { field message }
      }
    }`,
    {
      input: {
        lines,
        ...(discount ? { discountCodes: [discount] } : {}),
        ...(attributes.length ? { attributes } : {}),
      },
    }
  );

  const checkoutUrl = created.cartCreate?.cart?.checkoutUrl;
  if (checkoutUrl) return json({ checkoutUrl });

  // 3) Fallback: a cart permalink works on every Shopify store with only variant IDs.
  const permalink =
    `https://${domain}/cart/` +
    lines.map((l) => `${l.merchandiseId.split("/").pop()}:${l.quantity}`).join(",") +
    (discount ? `?discount=${encodeURIComponent(discount)}` : "");
  return json({ checkoutUrl: permalink, fallback: true });
}

export function onRequest() {
  return json({ error: "Method not allowed." }, 405);
}

function storefront(domain, env) {
  const version = env.SHOPIFY_API_VERSION || DEFAULT_API_VERSION;
  const url = `https://${domain}/api/${version}/graphql.json`;
  const headers = { "Content-Type": "application/json", Accept: "application/json" };
  if (env.SHOPIFY_STOREFRONT_TOKEN) headers["X-Shopify-Storefront-Access-Token"] = env.SHOPIFY_STOREFRONT_TOKEN;

  return async (query, variables) => {
    try {
      const res = await fetch(url, { method: "POST", headers, body: JSON.stringify({ query, variables }) });
      if (!res.ok) return { error: `Shopify returned ${res.status}. Check SHOPIFY_STORE_DOMAIN and the Storefront token.` };
      const payload = await res.json();
      if (payload.errors?.length) return { error: payload.errors[0].message || "Shopify error." };
      return payload.data || {};
    } catch {
      return { error: "Could not reach Shopify. Please try again." };
    }
  };
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
