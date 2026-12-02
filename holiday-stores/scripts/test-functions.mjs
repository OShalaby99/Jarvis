// Tests the Cloudflare Pages Functions against a mocked Shopify API.  Usage: node scripts/test-functions.mjs
import assert from "node:assert/strict";
const base = new URL("../_shared/functions/api/", import.meta.url).href;
const { onRequestPost: checkout } = await import(base + "checkout.js");
const { onRequestPost: subscribe } = await import(base + "subscribe.js");
const req = (body) => new Request("https://x/api", { method: "POST", body: JSON.stringify(body) });
const calls = [];
let cartMode = "ok";
globalThis.fetch = async (url, init) => {
  const b = JSON.parse(init.body); calls.push({ url, headers: init.headers, b });
  if (b.query.includes("product(handle")) {
    return Response.json({ data: { product: { variants: { nodes: [
      { id: "gid://shopify/ProductVariant/111", sku: "PE-WARM-GRA-1", availableForSale: true },
      { id: "gid://shopify/ProductVariant/222", sku: "PE-WARM-GRA-2", availableForSale: true },
      { id: "gid://shopify/ProductVariant/333", sku: "PE-WARM-EMB-2", availableForSale: false } ] } } } });
  }
  if (cartMode === "ok") return Response.json({ data: { cartCreate: { cart: { checkoutUrl: "https://shop.example/checkouts/abc" }, userErrors: [] } } });
  return Response.json({ data: { cartCreate: { cart: null, userErrors: [{ message: "x" }] } } });
};
const env = { SHOPIFY_STORE_DOMAIN: "pe.myshopify.com", SHOPIFY_STOREFRONT_TOKEN: "tok" };
const item = { handle: "pocket-ember-rechargeable-hand-warmer", sku: "PE-WARM-GRA-2", quantity: 1 };

let r = await checkout({ request: req({ items: [item], discount: "WARM10", attributes: { utm_source: "tiktok" } }), env });
let j = await r.json();
assert.equal(r.status, 200); assert.equal(j.checkoutUrl, "https://shop.example/checkouts/abc");
const cart = calls.at(-1);
assert.equal(cart.url, "https://pe.myshopify.com/api/2026-10/graphql.json");
assert.equal(cart.headers["X-Shopify-Storefront-Access-Token"], "tok");
assert.deepEqual(cart.b.variables.input.lines, [{ merchandiseId: "gid://shopify/ProductVariant/222", quantity: 1 }]);
assert.deepEqual(cart.b.variables.input.discountCodes, ["WARM10"]);
assert.deepEqual(cart.b.variables.input.attributes, [{ key: "utm_source", value: "tiktok" }]);

cartMode = "fail";
r = await checkout({ request: req({ items: [item], discount: "WARM10" }), env }); j = await r.json();
assert.equal(j.checkoutUrl, "https://pe.myshopify.com/cart/222:1?discount=WARM10"); assert.equal(j.fallback, true);

r = await checkout({ request: req({ items: [{ ...item, sku: "PE-WARM-EMB-2" }] }), env }); assert.equal(r.status, 409);
r = await checkout({ request: req({ items: [{ ...item, sku: "NOPE" }] }), env }); assert.equal(r.status, 404);
r = await checkout({ request: req({ items: [{ ...item, handle: "../evil" }] }), env }); assert.equal(r.status, 400);
r = await checkout({ request: req({ items: [] }), env }); assert.equal(r.status, 400);
r = await checkout({ request: req({ items: [item] }), env: {} }); assert.equal(r.status, 503);

const kv = new Map();
r = await subscribe({ request: req({ email: "A@B.co", consent: true }), env: { SUBSCRIBERS: { put: async (k, v) => kv.set(k, v) } } });
j = await r.json(); assert.equal(j.ok, true); assert.ok(kv.has("sub:a@b.co"));
r = await subscribe({ request: req({ email: "bad" }), env: {} }); assert.equal(r.status, 400);
console.log("all function tests passed");
