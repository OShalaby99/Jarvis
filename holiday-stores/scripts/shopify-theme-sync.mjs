#!/usr/bin/env node
// Pushes changed theme files from themes/<slug>/ into an existing Shopify theme.
// Skips config/settings_data.json and templates/*.json by default so edits made in the
// Shopify theme editor are not overwritten (pass --all to include them).
//
// Usage:
//   SHOPIFY_STORE_DOMAIN=... SHOPIFY_ADMIN_TOKEN=... \
//   node scripts/shopify-theme-sync.mjs <slug> <themeId> [--all] [file ...]

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const [slug, themeId, ...rest] = process.argv.slice(2);
const all = rest.includes("--all");
const only = rest.filter((a) => !a.startsWith("--"));
const domain = process.env.SHOPIFY_STORE_DOMAIN;
const token = process.env.SHOPIFY_ADMIN_TOKEN;
const version = process.env.SHOPIFY_API_VERSION || "2026-10";
if (!slug || !themeId || !domain || !token) {
  console.error("Usage: SHOPIFY_STORE_DOMAIN=... SHOPIFY_ADMIN_TOKEN=... node scripts/shopify-theme-sync.mjs <slug> <themeId> [--all] [file ...]");
  process.exit(1);
}
const dir = join(ROOT, "themes", slug);
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
let files = walk(dir).map((f) => relative(dir, f));
if (only.length) files = files.filter((f) => only.includes(f));
else if (!all) files = files.filter((f) => f !== "config/settings_data.json" && !/^templates\/.*\.json$/.test(f));

const gid = themeId.startsWith("gid://") ? themeId : `gid://shopify/OnlineStoreTheme/${themeId}`;
for (let i = 0; i < files.length; i += 50) {
  const batch = files.slice(i, i + 50).map((f) => ({ filename: f, body: { type: "TEXT", value: readFileSync(join(dir, f), "utf8") } }));
  const res = await fetch(`https://${domain}/admin/api/${version}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
    body: JSON.stringify({
      query: `mutation($id: ID!, $files: [OnlineStoreThemeFilesUpsertFileInput!]!) {
        themeFilesUpsert(themeId: $id, files: $files) { upsertedThemeFiles { filename } userErrors { filename message } }
      }`,
      variables: { id: gid, files: batch },
    }),
  });
  const body = await res.json();
  if (!res.ok || body.errors) throw new Error(`Shopify ${res.status}: ${JSON.stringify(body.errors || body)}`);
  const r = body.data.themeFilesUpsert;
  for (const e of r.userErrors) console.log(`! ${e.filename}: ${e.message}`);
  console.log(`✓ ${r.upsertedThemeFiles.length} files synced`);
}
