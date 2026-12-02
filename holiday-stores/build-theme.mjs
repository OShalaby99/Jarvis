#!/usr/bin/env node
// Builds a Shopify Online Store 2.0 theme for every store from its store.json:
//   themes/<slug>/        theme source (Shopify CLI: shopify theme push --path themes/<slug>)
//   themes/<slug>.zip     upload in Shopify admin: Online Store -> Themes -> Add theme -> Upload zip
//
// Usage: node build-theme.mjs [slug]
// The theme shares its CSS with the Cloudflare site, so both versions look the same.

import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, cpSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ROOT = dirname(fileURLToPath(import.meta.url));
const SHARED = join(ROOT, "_shared");
const STORES = join(ROOT, "stores");
const OUT = join(ROOT, "themes");
const ICONS = JSON.parse(readFileSync(join(SHARED, "icons.json"), "utf8"));

const only = process.argv[2];
const slugs = readdirSync(STORES).filter((s) => existsSync(join(STORES, s, "store.json")) && (!only || s === only));
mkdirSync(OUT, { recursive: true });

const lines = (arr) => arr.join("\n");
const liquidStr = (s) => String(s).replace(/'/g, "’");

function buildTheme(slug) {
  const S = JSON.parse(readFileSync(join(STORES, slug, "store.json"), "utf8"));
  const P = S.product;
  const dir = join(OUT, slug);
  rmSync(dir, { recursive: true, force: true });
  cpSync(join(SHARED, "theme"), dir, { recursive: true });

  // Assets shared with the Cloudflare site
  cpSync(join(SHARED, "assets", "base.css"), join(dir, "assets", "base.css"));
  writeFileSync(join(dir, "assets", "theme.css"), `:root {\n${Object.entries(S.theme.vars).map(([k, v]) => `  --${k}: ${v};`).join("\n")}\n}\n.rte p{margin:0 0 1em}.rte img{border-radius:14px}\n`);
  cpSync(join(STORES, slug, "art", "logo.svg"), join(dir, "assets", "favicon.svg"));

  // Generated snippets
  const snip = (name, body) => writeFileSync(join(dir, "snippets", `${name}.liquid`), body.trim() + "\n");
  snip("logo", readFileSync(join(STORES, slug, "art", "logo.svg"), "utf8"));
  snip("hero-art", readFileSync(join(STORES, slug, "art", "hero.svg"), "utf8"));
  snip(
    "fonts",
    `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${S.theme.googleFonts}&display=swap">`
  );
  snip(
    "icon",
    `{%- case name -%}\n${Object.entries(ICONS).map(([k, svg]) => `  {%- when '${k}' -%}${svg}`).join("\n")}\n  {%- else -%}${ICONS.check}\n{%- endcase -%}`
  );
  snip(
    "swatch",
    `{%- liquid\n  case name\n${(P.colors || []).map((c) => `    when '${liquidStr(c.name)}'\n      echo '${c.swatch}'`).join("\n")}\n    else\n      echo name | handleize | remove: '-'\n  endcase\n-%}`
  );
  snip(
    "bundle-meta",
    `{%- liquid\n  case label\n${P.bundles
      .map(
        (b) =>
          `    when '${liquidStr(b.label)}'\n      if part == 'badge'\n${b.badge ? `        echo '<span class="badge">${liquidStr(b.badge)}</span>'` : "        echo ''"}\n      else\n        echo '${liquidStr(b.note || "")}'\n      endif`
      )
      .join("\n")}\n  endcase\n-%}`
  );

  // Quantity-tier bundle buttons (one variant per color; savings via automatic discounts)
  snip(
    "bundle-tiles",
    P.bundles
      .map((b, i) => {
        const cents = Math.round(b.price * 100);
        return `{%- assign active = false -%}{%- if default_bundle == ${i + 1} -%}{%- assign active = true -%}{%- endif -%}
<button type="button" class="bundle{% if active %} is-active{% endif %}" role="radio" aria-checked="{{ active }}" data-bundle="${b.label.replace(/"/g, "&quot;")}" data-qty="${b.qty}" data-tier-price="${cents}">
  ${b.badge ? `<span class="badge">${b.badge}</span>` : ""}
  <span class="dot" aria-hidden="true"></span>
  <span><b>${b.label}</b><small>${b.note || ""}</small></span>
  <span class="amt"><span data-bundle-price>{{ ${cents} | money }}</span><s data-bundle-compare>${b.qty > 1 ? `{{ unit_price | times: ${b.qty} | money }}` : ""}</s></span>
</button>`;
      })
      .join("\n")
  );

  // Templates: home page and product page share the same landing layout
  const sections = (withProduct) => {
    const s = {
      main: {
        type: "product-landing",
        settings: {
          ...(withProduct ? { product: P.handle } : {}),
          use_product_image: Boolean(S.useProductImage),
          stage_tag: S.stageTag,
          eyebrow: S.eyebrow,
          headline: S.headline,
          subhead: S.subhead,
          bullets: lines(P.bullets),
          highlights: lines(P.highlights.map((h) => `${h.title} | ${h.text}`)),
          color_option_name: P.colorLabel || "Color",
          bundle_label: P.bundleLabel || "Choose your bundle",
          default_bundle: (P.defaultBundle || 0) + 1,
          cta_label: S.ctaLabel,
          sticky_cta: S.stickyCta || S.ctaLabel,
        },
      },
      benefits: {
        type: "benefits",
        settings: { eyebrow: S.benefitsEyebrow, title: S.benefitsTitle },
        blocks: Object.fromEntries(S.benefits.map((b, i) => [`benefit-${i + 1}`, { type: "benefit", settings: { icon: b.icon, title: b.title, text: b.text } }])),
        block_order: S.benefits.map((_, i) => `benefit-${i + 1}`),
      },
      how: {
        type: "steps",
        settings: { title: S.howTitle },
        blocks: Object.fromEntries(S.how.map((b, i) => [`step-${i + 1}`, { type: "step", settings: { title: b.title, text: b.text } }])),
        block_order: S.how.map((_, i) => `step-${i + 1}`),
      },
    };
    if (S.comparison) {
      s.compare = {
        type: "comparison",
        settings: {
          eyebrow: S.comparison.eyebrow,
          title: S.comparison.title,
          columns: S.comparison.columns.join(" | "),
          rows: lines(S.comparison.rows.map((r) => r.join(" | "))),
          note: S.comparison.note || "",
        },
      };
    }
    Object.assign(s, {
      details: {
        type: "details",
        settings: { title: S.detailsTitle, text: S.detailsText, specs: lines(P.specs.map(([k, v]) => `${k} | ${v}`)), in_box: lines(P.inBox) },
      },
      gift: { type: "gift", settings: { title: S.gift.title, text: S.gift.text, points: lines(S.gift.points) } },
      faq: {
        type: "faq",
        settings: { title: "Good questions" },
        blocks: Object.fromEntries(S.faq.map(([q, a], i) => [`q-${i + 1}`, { type: "question", settings: { question: q, answer: a } }])),
        block_order: S.faq.map((_, i) => `q-${i + 1}`),
      },
      guarantee: { type: "guarantee", settings: { title: S.guarantee.title, text: S.guarantee.text } },
      final: { type: "final-cta", settings: { title: S.finalTitle, text: S.finalText, button_label: S.ctaLabel, disclaimer: S.disclaimer || "" } },
    });
    return { sections: s, order: Object.keys(s) };
  };
  writeFileSync(join(dir, "templates", "index.json"), JSON.stringify(sections(true), null, 2) + "\n");
  writeFileSync(join(dir, "templates", "product.json"), JSON.stringify(sections(false), null, 2) + "\n");

  // Theme settings (editable in Theme settings)
  const email = String(S.business.email).startsWith("[FILL") ? "" : S.business.email;
  writeFileSync(
    join(dir, "config", "settings_data.json"),
    JSON.stringify(
      {
        current: {
          store_slug: S.slug,
          brand_name: S.brand,
          announcement_text: S.announcement,
          cutoff_iso: S.cutoff,
          cutoff_human: S.cutoffHuman,
          before_cutoff_note: S.beforeCutoffNote,
          after_cutoff_note: S.afterCutoffNote,
          shipping_headline: S.shipping.headline,
          return_days: S.returnDays,
          holiday_return_short: S.holidayReturnShort,
          email_code: S.emailCode,
          email_offer: S.emailOffer,
          popup_eyebrow: S.popup.eyebrow,
          popup_title: S.popup.title,
          popup_text: S.popup.text,
          footer_blurb: S.footerBlurb,
          support_email: email,
          theme_color: S.theme.vars.bg,
        },
        presets: {},
      },
      null,
      2
    ) + "\n"
  );

  // Zip for upload (theme folders must be at the zip root)
  const zip = join(OUT, `${slug}.zip`);
  rmSync(zip, { force: true });
  execFileSync("zip", ["-qr", zip, "assets", "config", "layout", "locales", "sections", "snippets", "templates"], { cwd: dir });
  console.log(`✓ ${S.brand.padEnd(14)} → themes/${slug}/  +  themes/${slug}.zip`);
}

for (const slug of slugs) buildTheme(slug);
