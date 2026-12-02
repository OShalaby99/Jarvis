#!/usr/bin/env node
// Prints unit economics per bundle for every store (markdown tables).
// Usage: node scripts/economics.mjs
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "stores");
const fee = (p) => p * 0.029 + 0.3; // Shopify Payments, Basic plan, US cards

for (const slug of readdirSync(ROOT)) {
  const f = join(ROOT, slug, "store.json");
  if (!existsSync(f)) continue;
  const S = JSON.parse(readFileSync(f, "utf8"));
  const P = S.product;
  console.log(`\n### ${S.brand} (landed unit cost $${P.unitCost.toFixed(2)})\n`);
  console.log("| Bundle | Price | Landed cost | Payment fees | Gross profit | Margin | Break-even ROAS | Profit with 10% code |");
  console.log("|---|---|---|---|---|---|---|---|");
  for (const b of P.bundles) {
    const cost = P.unitCost * b.qty;
    const gp = b.price - cost - fee(b.price);
    const p2 = b.price * 0.9;
    const gp2 = p2 - cost - fee(p2);
    console.log(
      `| ${b.label} | $${b.price.toFixed(2)} | $${cost.toFixed(2)} | $${fee(b.price).toFixed(2)} | $${gp.toFixed(2)} | ${Math.round((gp / b.price) * 100)}% | ${(b.price / gp).toFixed(2)} | $${gp2.toFixed(2)} |`
    );
  }
}
