#!/usr/bin/env node
// One-command Shopify setup for a store, using the Admin GraphQL API.
// Creates (or updates) the product with every variant, creates the discount codes,
// publishes the product to all sales channels (Online Store + Headless), and fills the
// store policies (shipping, refund, privacy, terms, contact).
//
// Usage:
//   SHOPIFY_STORE_DOMAIN=halo-hour.myshopify.com \
//   SHOPIFY_ADMIN_TOKEN=shpat_xxx \
//   node scripts/shopify-setup.mjs halo-hour [--dry-run]
//
// Get an Admin token: Shopify admin -> Settings -> Apps and sales channels -> Develop apps ->
// Create an app -> Admin API scopes: write_products, write_discounts, write_publications,
// read_publications, write_legal_policies -> Install -> reveal the Admin API access token (starts with shpat_).
//
// NOTE: written against the 2026-10 Admin API but not yet run against a live store.
// If any step fails, the CSV in stores/<slug>/shopify/products.csv and the codes listed in
// stores/<slug>/LAUNCH.md are the manual fallback.

import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const slug = process.argv[2];
const dry = process.argv.includes("--dry-run");
if (!slug) {
  console.error("Usage: node scripts/shopify-setup.mjs <store-slug> [--dry-run]");
  process.exit(1);
}
const S = JSON.parse(readFileSync(join(ROOT, "stores", slug, "store.json"), "utf8"));
const P = S.product;
const domain = process.env.SHOPIFY_STORE_DOMAIN;
const token = process.env.SHOPIFY_ADMIN_TOKEN;
const version = process.env.SHOPIFY_API_VERSION || "2026-10";
if (!dry && (!domain || !token)) {
  console.error("Set SHOPIFY_STORE_DOMAIN and SHOPIFY_ADMIN_TOKEN (or pass --dry-run).");
  process.exit(1);
}

async function gql(query, variables) {
  if (dry) return null;
  const res = await fetch(`https://${domain}/admin/api/${version}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.errors) throw new Error(`Shopify ${res.status}: ${JSON.stringify(body.errors || body)}`);
  return body.data;
}
const userErrors = (o) => {
  const errs = o?.userErrors || [];
  if (errs.length) throw new Error(errs.map((e) => `${(e.field || []).join(".")}: ${e.message}`).join("; "));
};

// ---------------------------------------------------------------------------
// 1) Product + variants
const colors = P.colors || [null];
const optionNames = P.colors ? [P.colorLabel || "Color", "Bundle"] : ["Bundle"];
const productOptions = [
  ...(P.colors ? [{ name: optionNames[0], values: P.colors.map((c) => ({ name: c.name })) }] : []),
  { name: "Bundle", values: P.bundles.map((b) => ({ name: b.label })) },
];
const variants = [];
for (const c of colors) {
  for (const b of P.bundles) {
    variants.push({
      optionValues: [
        ...(c ? [{ optionName: optionNames[0], name: c.name }] : []),
        { optionName: "Bundle", name: b.label },
      ],
      price: b.price.toFixed(2),
      compareAtPrice: b.qty > 1 ? (P.bundles[0].price * b.qty).toFixed(2) : null,
      taxable: true,
      inventoryPolicy: "DENY",
      inventoryItem: {
        sku: `${P.skuPrefix}${c ? "-" + c.code : ""}-${b.qty}`,
        cost: (P.unitCost * b.qty).toFixed(2),
        tracked: false,
        requiresShipping: true,
        measurement: { weight: { value: P.grams * b.qty, unit: "GRAMS" } },
      },
    });
  }
}
const productInput = {
  handle: P.handle,
  title: P.title,
  descriptionHtml: P.descriptionHtml,
  vendor: S.brand,
  productType: P.type,
  tags: P.tags,
  status: "ACTIVE",
  seo: { title: S.seo.title, description: S.seo.description },
  productOptions,
  variants,
};

console.log(`\n${S.brand}: ${variants.length} variants, ${S.discounts.length} discount codes${dry ? " (dry run)" : ""}`);
if (dry) {
  console.log(JSON.stringify({ productInput, discounts: S.discounts }, null, 2));
  process.exit(0);
}

const existing = await gql(`query($h:String!){ productByIdentifier(identifier:{handle:$h}){ id } }`, { h: P.handle });
const set = await gql(
  `mutation($input: ProductSetInput!, $identifier: ProductSetIdentifiers) {
    productSet(input: $input, identifier: $identifier, synchronous: true) {
      product { id handle variants(first: 50) { nodes { id sku } } }
      userErrors { field message }
    }
  }`,
  { input: productInput, identifier: existing?.productByIdentifier?.id ? { id: existing.productByIdentifier.id } : null }
);
userErrors(set.productSet);
const product = set.productSet.product;
console.log(`✓ product ${existing?.productByIdentifier ? "updated" : "created"}: ${product.handle} (${product.variants.nodes.length} variants)`);

// ---------------------------------------------------------------------------
// 2) Publish to every sales channel (Online Store, Headless, Shop, etc.)
const pubs = await gql(`{ publications(first: 20) { nodes { id name } } }`);
const pubInput = pubs.publications.nodes.map((p) => ({ publicationId: p.id }));
if (pubInput.length) {
  const pub = await gql(
    `mutation($id: ID!, $input: [PublicationInput!]!) { publishablePublish(id: $id, input: $input) { userErrors { field message } } }`,
    { id: product.id, input: pubInput }
  );
  userErrors(pub.publishablePublish);
  console.log(`✓ published to: ${pubs.publications.nodes.map((p) => p.name).join(", ")}`);
}

// ---------------------------------------------------------------------------
// 3) Discount codes
for (const d of S.discounts) {
  try {
    const r = await gql(
      `mutation($input: DiscountCodeBasicInput!) {
        discountCodeBasicCreate(basicCodeDiscount: $input) {
          codeDiscountNode { id }
          userErrors { field message }
        }
      }`,
      {
        input: {
          title: `${d.code} — ${d.purpose}`,
          code: d.code,
          startsAt: d.startsAt,
          endsAt: d.endsAt,
          context: { all: "ALL" },
          customerGets: { value: { percentage: d.percent / 100 }, items: { all: true } },
          appliesOncePerCustomer: d.oncePerCustomer,
          combinesWith: { productDiscounts: false, orderDiscounts: false, shippingDiscounts: true },
        },
      }
    );
    userErrors(r.discountCodeBasicCreate);
    console.log(`✓ discount ${d.code} (${d.percent}% off, ${d.startsAt.slice(0, 10)} → ${d.endsAt.slice(0, 10)})`);
  } catch (e) {
    console.log(`! discount ${d.code} not created: ${e.message}  — create it by hand (see LAUNCH.md)`);
  }
}

// ---------------------------------------------------------------------------
// 4) Store policies (Settings -> Policies), used by the Shopify theme and checkout
const policies = JSON.parse(readFileSync(join(ROOT, "stores", slug, "shopify", "policies.json"), "utf8"));
const policyTypes = { shipping: "SHIPPING_POLICY", returns: "REFUND_POLICY", privacy: "PRIVACY_POLICY", terms: "TERMS_OF_SERVICE", contact: "CONTACT_INFORMATION" };
if (Object.values(policies).some((b) => b.includes("[FILL"))) {
  console.log("! policies still contain [FILL: ...] placeholders: fill business details in store.json, run node build.mjs, then rerun this script");
}
for (const [key, type] of Object.entries(policyTypes)) {
  try {
    const r = await gql(
      `mutation($p: ShopPolicyInput!) { shopPolicyUpdate(shopPolicy: $p) { shopPolicy { url } userErrors { field message } } }`,
      { p: { type, body: policies[key] } }
    );
    userErrors(r.shopPolicyUpdate);
    console.log(`✓ policy ${type}`);
  } catch (e) {
    console.log(`! policy ${type} not set: ${e.message}  — paste it from the Cloudflare policy page instead`);
  }
}

console.log(`\nDone. Shopify-only: upload themes/${slug}.zip (Online Store -> Themes -> Add theme -> Upload zip) and publish it.`);
console.log(`Cloudflare storefront: set SHOPIFY_STORE_DOMAIN=${domain} and SHOPIFY_STOREFRONT_TOKEN on the Pages project, then deploy.`);
