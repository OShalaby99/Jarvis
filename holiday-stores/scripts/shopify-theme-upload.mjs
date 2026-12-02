#!/usr/bin/env node
// Uploads themes/<slug>.zip to a Shopify store as a new (unpublished) theme.
// Uses a staged upload, so no public URL is needed. Optionally publishes it.
//
// Usage:
//   SHOPIFY_STORE_DOMAIN=x.myshopify.com SHOPIFY_ADMIN_TOKEN=shpat_... \
//   node scripts/shopify-theme-upload.mjs halo-hour [--publish]
// Needs the write_themes scope. Run `node build-theme.mjs` first.

import { readFileSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const slug = process.argv[2];
const publish = process.argv.includes("--publish");
const domain = process.env.SHOPIFY_STORE_DOMAIN;
const token = process.env.SHOPIFY_ADMIN_TOKEN;
const version = process.env.SHOPIFY_API_VERSION || "2026-10";
if (!slug || !domain || !token) {
  console.error("Usage: SHOPIFY_STORE_DOMAIN=... SHOPIFY_ADMIN_TOKEN=... node scripts/shopify-theme-upload.mjs <slug> [--publish]");
  process.exit(1);
}
const S = JSON.parse(readFileSync(join(ROOT, "stores", slug, "store.json"), "utf8"));
const zipPath = join(ROOT, "themes", `${slug}.zip`);
const zip = readFileSync(zipPath);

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
const check = (o) => {
  if (o?.userErrors?.length) throw new Error(o.userErrors.map((e) => e.message).join("; "));
};

// 1) Ask Shopify for an upload target
const staged = await gql(
  `mutation($input: [StagedUploadInput!]!) {
    stagedUploadsCreate(input: $input) {
      stagedTargets { url resourceUrl parameters { name value } }
      userErrors { field message }
    }
  }`,
  { input: [{ resource: "FILE", filename: `${slug}.zip`, mimeType: "application/zip", httpMethod: "POST", fileSize: String(statSync(zipPath).size) }] }
);
check(staged.stagedUploadsCreate);
const target = staged.stagedUploadsCreate.stagedTargets[0];

// 2) Upload the zip
const form = new FormData();
for (const p of target.parameters) form.append(p.name, p.value);
form.append("file", new Blob([zip], { type: "application/zip" }), `${slug}.zip`);
const up = await fetch(target.url, { method: "POST", body: form });
if (!up.ok) throw new Error(`Upload failed: ${up.status} ${await up.text()}`);
console.log(`✓ uploaded ${slug}.zip (${zip.length} bytes)`);

// 3) Create the theme from the upload
const created = await gql(
  `mutation($source: URL!, $name: String) {
    themeCreate(source: $source, name: $name) {
      theme { id name role processing }
      userErrors { field message }
    }
  }`,
  { source: target.resourceUrl, name: `${S.brand} (holiday landing)` }
);
check(created.themeCreate);
const theme = created.themeCreate.theme;
console.log(`✓ theme created: ${theme.name} (${theme.id}), processing...`);

// 4) Wait for Shopify to finish processing
for (let i = 0; i < 40; i++) {
  const d = await gql(`query($id: ID!) { theme(id: $id) { processing processingFailed role } }`, { id: theme.id });
  if (d.theme.processingFailed) throw new Error("Shopify could not process the theme zip.");
  if (!d.theme.processing) break;
  await new Promise((r) => setTimeout(r, 3000));
}
console.log("✓ theme processed");

if (publish) {
  const pub = await gql(`mutation($id: ID!) { themePublish(id: $id) { theme { role } userErrors { field message } } }`, { id: theme.id });
  check(pub.themePublish);
  console.log("✓ theme published (now the live theme)");
}
console.log(`Theme ID: ${theme.id.split("/").pop()}  — preview: https://${domain}/?preview_theme_id=${theme.id.split("/").pop()}`);
