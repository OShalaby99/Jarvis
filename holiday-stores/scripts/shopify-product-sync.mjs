#!/usr/bin/env node
// Syncs an existing Shopify product with store.json: description, SEO, per-variant cost and
// weight, and (if the product has no photos yet) the photos listed in store.json -> supplier.images.
// Usage: SHOPIFY_STORE_DOMAIN=... SHOPIFY_ADMIN_TOKEN=... node scripts/shopify-product-sync.mjs <slug>
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const slug = process.argv[2];
const domain = process.env.SHOPIFY_STORE_DOMAIN;
const token = process.env.SHOPIFY_ADMIN_TOKEN;
const version = process.env.SHOPIFY_API_VERSION || "2026-10";
if (!slug || !domain || !token) {
  console.error("Usage: SHOPIFY_STORE_DOMAIN=... SHOPIFY_ADMIN_TOKEN=... node scripts/shopify-product-sync.mjs <slug>");
  process.exit(1);
}
const S = JSON.parse(readFileSync(join(ROOT, "stores", slug, "store.json"), "utf8"));
const P = S.product;

async function gql(query, variables) {
  const res = await fetch(`https://${domain}/admin/api/${version}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.errors) throw new Error(`Shopify ${res.status}: ${JSON.stringify(body.errors || body)}`);
  return body.data;
}
const check = (o, what) => {
  if (o?.userErrors?.length) throw new Error(`${what}: ${o.userErrors.map((e) => e.message).join("; ")}`);
};

const { productByIdentifier: prod } = await gql(
  `query($h: String!) { productByIdentifier(identifier: { handle: $h }) {
     id media(first: 50) { nodes { id } }
     variants(first: 50) { nodes { id sku inventoryItem { id } } } } }`,
  { h: P.handle }
);
if (!prod) throw new Error(`Product ${P.handle} not found; run shopify-setup.mjs first`);

const up = await gql(
  `mutation($p: ProductUpdateInput!) { productUpdate(product: $p) { product { id } userErrors { field message } } }`,
  { p: { id: prod.id, descriptionHtml: P.descriptionHtml, seo: { title: S.seo.title, description: S.seo.description } } }
);
check(up.productUpdate, "productUpdate");
console.log("✓ description + SEO updated");

// Cost and weight via productVariantsBulkUpdate (needs only write_products, not write_inventory)
const variantsInput = prod.variants.nodes.map((v) => {
  const qty = parseInt(v.sku.split("-").pop(), 10) || 1;
  return { id: v.id, inventoryItem: { cost: (P.unitCost * qty).toFixed(2), measurement: { weight: { value: P.grams * qty, unit: "GRAMS" } } } };
});
const vr = await gql(
  `mutation($pid: ID!, $v: [ProductVariantsBulkInput!]!) { productVariantsBulkUpdate(productId: $pid, variants: $v) { productVariants { sku inventoryItem { unitCost { amount } } } userErrors { field message } } }`,
  { pid: prod.id, v: variantsInput }
);
check(vr.productVariantsBulkUpdate, "variant costs");
for (const v of vr.productVariantsBulkUpdate.productVariants) console.log(`✓ ${v.sku}: cost $${v.inventoryItem.unitCost.amount}`);

const images = S.supplier?.images || [];
if (images.length && prod.media.nodes.length === 0) {
  const r = await gql(
    `mutation($id: ID!, $media: [CreateMediaInput!]!) { productCreateMedia(productId: $id, media: $media) { media { id status } mediaUserErrors { field message } } }`,
    { id: prod.id, media: images.map((i) => ({ originalSource: i.src, alt: i.alt, mediaContentType: "IMAGE" })) }
  );
  if (r.productCreateMedia.mediaUserErrors.length) throw new Error(JSON.stringify(r.productCreateMedia.mediaUserErrors));
  console.log(`✓ added ${r.productCreateMedia.media.length} photos (Shopify copies them to its own CDN)`);
} else {
  console.log(`• photos: product already has ${prod.media.nodes.length}; left unchanged`);
}
