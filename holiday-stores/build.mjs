#!/usr/bin/env node
// Builds every store in ./stores from its store.json (single source of truth):
//   stores/<slug>/public/            static site for Cloudflare Pages
//   stores/<slug>/functions/api/     Pages Functions (checkout + subscribe)
//   stores/<slug>/wrangler.toml      Cloudflare Pages project config
//   stores/<slug>/shopify/products.csv  Shopify product import file
//
// Usage: node build.mjs            (all stores)
//        node build.mjs halo-hour  (one store)
// No dependencies; Node 18+.

import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, copyFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));
const SHARED = join(ROOT, "_shared");
const STORES = join(ROOT, "stores");
const POLICIES = JSON.parse(readFileSync(join(SHARED, "policies.json"), "utf8"));
const ICONS = JSON.parse(readFileSync(join(SHARED, "icons.json"), "utf8"));

const only = process.argv[2];
const slugs = readdirSync(STORES).filter((s) => existsSync(join(STORES, s, "store.json")) && (!only || s === only));
if (!slugs.length) {
  console.error(only ? `No store named "${only}".` : "No stores found.");
  process.exit(1);
}

// ---------------------------------------------------------------------------

function build(slug) {
  const dir = join(STORES, slug);
  const S = JSON.parse(readFileSync(join(dir, "store.json"), "utf8"));
  validate(S, slug);
  const art = readFileSync(join(dir, "art", "hero.svg"), "utf8");
  const logo = readFileSync(join(dir, "art", "logo.svg"), "utf8");

  const pub = join(dir, "public");
  rmSync(pub, { recursive: true, force: true });
  mkdirSync(join(pub, "assets"), { recursive: true });
  mkdirSync(join(pub, "policies"), { recursive: true });
  mkdirSync(join(dir, "functions", "api"), { recursive: true });
  mkdirSync(join(dir, "shopify"), { recursive: true });

  copyFileSync(join(SHARED, "assets", "base.css"), join(pub, "assets", "base.css"));
  copyFileSync(join(SHARED, "assets", "app.js"), join(pub, "assets", "app.js"));
  for (const f of ["checkout.js", "subscribe.js"]) {
    copyFileSync(join(SHARED, "functions", "api", f), join(dir, "functions", "api", f));
  }
  writeFileSync(join(pub, "assets", "theme.css"), themeCss(S.theme));
  writeFileSync(join(pub, "favicon.svg"), logo);
  writeFileSync(join(pub, "index.html"), indexHtml(S, art, logo));
  for (const [key, policy] of Object.entries(POLICIES)) {
    writeFileSync(join(pub, "policies", `${key}.html`), policyHtml(S, logo, key, policy));
  }
  writeFileSync(join(pub, "404.html"), notFoundHtml(S, logo));
  writeFileSync(join(pub, "_headers"), headers());
  writeFileSync(join(pub, "_redirects"), "/products/* / 301\n/collections/* / 301\n/shop / 301\n");
  writeFileSync(join(pub, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: https://${S.domain}/sitemap.xml\n`);
  writeFileSync(join(pub, "sitemap.xml"), sitemap(S));
  writeFileSync(join(dir, "wrangler.toml"), wrangler(S));
  writeFileSync(join(dir, "shopify", "products.csv"), productsCsv(S));
  writeFileSync(
    join(dir, "shopify", "policies.json"),
    JSON.stringify(
      Object.fromEntries(
        Object.entries(POLICIES).map(([key, policy]) => [
          key,
          policy.sections.map(([h, paras]) => `<h2>${esc(h)}</h2>${paras.map((x) => `<p>${sub(x, S)}</p>`).join("")}`).join("\n"),
        ])
      ),
      null,
      2
    ) + "\n"
  );

  const todo = unfilled(S);
  console.log(`✓ ${S.brand.padEnd(14)} → stores/${slug}/public  (${S.product.bundles.length} bundles${S.product.colors ? `, ${S.product.colors.length} colors` : ""})`);
  if (todo.length) console.log(`  needs filling before launch: ${todo.join(", ")}`);
}

function validate(S, slug) {
  const need = ["slug", "brand", "domain", "theme", "product", "cutoff", "emailCode", "business"];
  for (const k of need) if (!(k in S)) throw new Error(`${slug}/store.json is missing "${k}"`);
  if (S.slug !== slug) throw new Error(`${slug}/store.json has slug "${S.slug}"`);
  const b = S.product.bundles;
  if (!b?.length || b[0].qty !== 1) throw new Error(`${slug}: first bundle must be qty 1 (it sets the unit price)`);
  for (const x of b) if (x.price > b[0].price * x.qty) throw new Error(`${slug}: bundle "${x.label}" costs more than buying singles`);
  if (Number.isNaN(Date.parse(S.cutoff))) throw new Error(`${slug}: cutoff is not a valid date`);
}

function unfilled(S) {
  const out = [];
  for (const [k, v] of Object.entries(S.business)) if (String(v).startsWith("[FILL")) out.push(`business.${k}`);
  return out;
}

// ---------------------------------------------------------------------------
// Helpers

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const money = (n) => `$${Number(n).toFixed(2).replace(/\.00$/, "")}`;
const icon = (name) => ICONS[name] || ICONS.check;
const fillMarks = (html) => html.replace(/\[FILL:[^\]]*\]/g, (m) => `<span class="fill">${m}</span>`);

function sub(text, S) {
  const b = S.business;
  const map = {
    BRAND: S.brand,
    DOMAIN: S.domain,
    LEGAL_NAME: b.legalName,
    EMAIL: b.email,
    ADDRESS: b.address,
    PHONE: b.phone,
    RETURN_DAYS: S.returnDays,
    HOLIDAY_RETURN_DATE: S.holidayReturnDate,
    PROCESSING: S.shipping.processing,
    TRANSIT: S.shipping.transit,
    CUTOFF_HUMAN: S.cutoffHuman,
    UPDATED: S.policyUpdated,
  };
  return String(text).replace(/\{\{(\w+)\}\}/g, (_, k) => (k in map ? esc(map[k]) : `{{${k}}}`));
}

function themeCss(t) {
  const vars = Object.entries(t.vars).map(([k, v]) => `  --${k}: ${v};`).join("\n");
  return `:root {\n${vars}\n}\n${t.extraCss || ""}\n`;
}

function fontsLink(t) {
  return `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${t.googleFonts}&display=swap">`;
}

function pixels(S) {
  let out = "";
  if (S.pixels?.meta) {
    out += `<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${esc(S.pixels.meta)}');fbq('track','PageView');</script>\n`;
  }
  if (S.pixels?.tiktok) {
    out += `<script>!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie"];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.load=function(e){var i="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{};ttq._i[e]=[];ttq._i[e]._u=i;ttq._t=ttq._t||{};ttq._t[e]=+new Date;var o=d.createElement("script");o.type="text/javascript";o.async=!0;o.src=i+"?sdkid="+e+"&lib="+t;var a=d.getElementsByTagName("script")[0];a.parentNode.insertBefore(o,a)};ttq.load('${esc(S.pixels.tiktok)}');ttq.page();}(window,document,'ttq');</script>\n`;
  }
  if (S.pixels?.cloudflareBeacon) {
    out += `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"${esc(S.pixels.cloudflareBeacon)}"}'></script>\n`;
  }
  return out;
}

function head(S, { title, description, path = "/" }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="https://${esc(S.domain)}${path}">
<meta name="theme-color" content="${esc(S.theme.vars.bg)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(S.brand)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="https://${esc(S.domain)}${path}">
${S.ogImage ? `<meta property="og:image" content="${esc(S.ogImage)}">` : ""}
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
${fontsLink(S.theme)}
<link rel="stylesheet" href="/assets/base.css">
<link rel="stylesheet" href="/assets/theme.css">
${pixels(S)}</head>`;
}

function header(S, logo, cta = true) {
  return `<header class="header"><div class="wrap">
  <a class="logo" href="/" aria-label="${esc(S.brand)} home">${logo}<span>${esc(S.brand)}</span></a>
  <nav class="nav" aria-label="Main">
    <a href="/#how">How it works</a><a href="/#details">Details</a><a href="/#faq">FAQ</a>
    ${cta ? `<a class="btn btn-sm" href="/#buy">Shop now</a>` : ""}
  </nav>
</div></header>`;
}

function footer(S, logo) {
  const year = new Date(S.cutoff).getFullYear();
  return `<footer class="footer"><div class="wrap">
  <div>
    <a class="logo" href="/">${logo}<span>${esc(S.brand)}</span></a>
    <p>${esc(S.footerBlurb)}</p>
    <p>Questions? <a href="mailto:${esc(S.business.email)}">${fillMarks(esc(S.business.email))}</a></p>
  </div>
  <div><h4>Help</h4><ul>
    <li><a href="/policies/shipping.html">Shipping</a></li>
    <li><a href="/policies/returns.html">Returns &amp; refunds</a></li>
    <li><a href="/policies/contact.html">Contact</a></li>
    <li><a href="/#faq">FAQ</a></li>
  </ul></div>
  <div><h4>Legal</h4><ul>
    <li><a href="/policies/privacy.html">Privacy policy</a></li>
    <li><a href="/policies/terms.html">Terms of service</a></li>
  </ul></div>
</div>
<div class="wrap" style="display:block;margin-top:28px;font-size:.8rem">© ${year} ${fillMarks(esc(S.business.legalName))}. Payments are processed securely by Shopify.</div>
</footer>`;
}

// ---------------------------------------------------------------------------
// Pages

function indexHtml(S, art, logo) {
  const P = S.product;
  const b0 = P.bundles[0];
  const def = P.defaultBundle || 0;
  const clientData = {
    slug: S.slug,
    currency: S.currency || "USD",
    cutoff: S.cutoff,
    beforeCutoffNote: S.beforeCutoffNote,
    afterCutoffNote: S.afterCutoffNote,
    emailCode: S.emailCode,
    product: {
      handle: P.handle,
      title: P.title,
      skuPrefix: P.skuPrefix,
      defaultBundle: def,
      colors: P.colors || null,
      bundles: P.bundles.map(({ qty, label, price }) => ({ qty, label, price })),
    },
  };

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: P.title,
    description: S.seo.description,
    brand: { "@type": "Brand", name: S.brand },
    sku: `${P.skuPrefix}${P.colors ? "-" + P.colors[0].code : ""}-1`,
    offers: {
      "@type": "AggregateOffer",
      priceCurrency: S.currency || "USD",
      lowPrice: b0.price,
      highPrice: P.bundles[P.bundles.length - 1].price,
      offerCount: P.bundles.length * (P.colors?.length || 1),
      availability: "https://schema.org/InStock",
    },
  };

  const swatches = P.colors
    ? `<div class="field"><div class="field-label">${esc(P.colorLabel || "Color")} <span data-color-name>${esc(P.colors[0].name)}</span></div>
    <div class="swatches" role="radiogroup" aria-label="${esc(P.colorLabel || "Color")}">
      ${P.colors.map((c, i) => `<button type="button" class="swatch${i === 0 ? " is-active" : ""}" role="radio" aria-checked="${i === 0}" aria-label="${esc(c.name)}" data-color="${esc(c.code)}" style="background:${esc(c.swatch)}"></button>`).join("")}
    </div></div>`
    : "";

  const bundles = P.bundles
    .map((b, i) => {
      const full = b0.price * b.qty;
      const save = full - b.price;
      return `<button type="button" class="bundle${i === def ? " is-active" : ""}" role="radio" aria-checked="${i === def}">
        ${b.badge ? `<span class="badge">${esc(b.badge)}</span>` : ""}
        <span class="dot" aria-hidden="true"></span>
        <span><b>${esc(b.label)}</b><small>${esc(b.note || "")}${save > 0 ? `${b.note ? " · " : ""}Save ${Math.round((save / full) * 100)}%` : ""}</small></span>
        <span class="amt">${money(b.price)}${save > 0 ? `<s>${money(full)}</s>` : ""}</span>
      </button>`;
    })
    .join("\n");

  const thumbs = P.highlights.map((h) => `<figure><b>${esc(h.title)}</b>${esc(h.text)}</figure>`).join("");

  const benefits = S.benefits
    .map((x) => `<div class="card"><div class="ico">${icon(x.icon)}</div><h3>${esc(x.title)}</h3><p>${esc(x.text)}</p></div>`)
    .join("");
  const steps = S.how.map((x) => `<div class="step"><h3>${esc(x.title)}</h3><p>${esc(x.text)}</p></div>`).join("");
  const specs = P.specs.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join("");
  const inBox = P.inBox.map((x) => `<li>${esc(x)}</li>`).join("");
  const faq = S.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("");
  const comparison = S.comparison
    ? `<section class="section" id="compare"><div class="wrap">
  <div class="section-head"><p class="eyebrow">${esc(S.comparison.eyebrow)}</p><h2>${esc(S.comparison.title)}</h2></div>
  <div class="scroll-x"><table class="compare-table"><thead><tr>${S.comparison.columns.map((c, i) => `<th scope="col"${i === 1 ? ' class="us"' : ""}>${esc(c)}</th>`).join("")}</tr></thead>
  <tbody>${S.comparison.rows.map((r) => `<tr>${r.map((c, i) => (i === 0 ? `<th scope="row">${esc(c)}</th>` : `<td${i === 1 ? ' class="us"' : ""}>${esc(c)}</td>`)).join("")}</tr>`).join("")}</tbody></table></div>
  ${S.comparison.note ? `<p class="disclaimer" style="margin-top:14px">${esc(S.comparison.note)}</p>` : ""}
</div></section>`
    : "";

  return `${head(S, { title: S.seo.title, description: S.seo.description })}
<body>
<div class="announce"><strong>${esc(S.announcement)}</strong><span class="cd"> · <span data-countdown>${esc(S.cutoffHuman)}</span></span></div>
${header(S, logo)}
<main>
<section class="hero"><div class="wrap">
  <div>
    <div class="stage" data-tint style="--tint:${esc(P.colors ? P.colors[0].swatch : S.theme.vars.accent)}">
      <span class="stage-tag">${esc(S.stageTag)}</span>
      ${art}
    </div>
    <div class="thumbs">${thumbs}</div>
  </div>
  <div class="buy" id="buy">
    <p class="eyebrow">${esc(S.eyebrow)}</p>
    <h1>${esc(S.headline)}</h1>
    <p class="sub">${esc(S.subhead)}</p>
    <div class="priceline"><span class="price" data-price>${money(P.bundles[def].price)}</span><s class="compare" data-compare></s><span class="save" data-save></span></div>
    <p class="muted" data-per-unit style="margin:0;font-size:.9rem"></p>
    <ul class="bullets">${P.bullets.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
    ${swatches}
    <div class="field"><div class="field-label">${esc(P.bundleLabel || "Choose your bundle")}</div>
      <div class="bundles" role="radiogroup" aria-label="${esc(P.bundleLabel || "Bundle")}">${bundles}</div>
    </div>
    <p class="code-applied" data-active-code hidden>Code <b data-active-code-text></b> will be applied at checkout.</p>
    <div class="cta"><button class="btn btn-block" data-checkout>${esc(S.ctaLabel)} — <span data-price>${money(P.bundles[def].price)}</span></button></div>
    <p class="checkout-msg" id="checkout-msg" role="alert" hidden></p>
    <div class="ship">${icon("truck")}<span><b>${esc(S.shipping.headline)}</b><br><span data-countdown>${esc(S.cutoffHuman)}</span></span></div>
    <div class="trust">
      <div><b>Free shipping</b>US, tracked</div>
      <div><b>${esc(S.returnDays)}-day returns</b>Gifts until ${esc(S.holidayReturnShort)}</div>
      <div><b>Secure checkout</b>Powered by Shopify</div>
    </div>
  </div>
</div></section>

<section class="section alt"><div class="wrap">
  <div class="section-head"><p class="eyebrow">${esc(S.benefitsEyebrow)}</p><h2>${esc(S.benefitsTitle)}</h2></div>
  <div class="grid-3">${benefits}</div>
</div></section>

<section class="section" id="how"><div class="wrap">
  <div class="section-head"><p class="eyebrow">How it works</p><h2>${esc(S.howTitle)}</h2></div>
  <div class="steps">${steps}</div>
</div></section>

${comparison}

<section class="section alt" id="details"><div class="wrap grid-2" style="align-items:start">
  <div><p class="eyebrow">The details</p><h2>${esc(S.detailsTitle)}</h2><p class="muted">${esc(S.detailsText)}</p>
    <table class="specs"><tbody>${specs}</tbody></table></div>
  <div><h3 style="margin-top:8px">What's in the box</h3><ul class="inbox">${inBox}</ul></div>
</div></section>

<section class="section"><div class="wrap">
  <div class="gift">
    <div><p class="eyebrow">Gifting, sorted</p><h2>${esc(S.gift.title)}</h2><p>${esc(S.gift.text)}</p></div>
    <ul>${S.gift.points.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
  </div>
</div></section>

<section class="section alt" id="faq"><div class="wrap">
  <div class="section-head"><p class="eyebrow">FAQ</p><h2>Good questions</h2></div>
  <div class="faq">${faq}</div>
</div></section>

<section class="section"><div class="wrap">
  <div class="guarantee">${icon("shield")}<div><h2>${esc(S.guarantee.title)}</h2><p class="muted">${esc(S.guarantee.text)}</p></div></div>
</div></section>

<section class="section alt final"><div class="wrap">
  <h2>${esc(S.finalTitle)}</h2>
  <p class="muted">${esc(S.finalText)}</p>
  <a class="btn" href="#buy">${esc(S.ctaLabel)}</a>
  ${S.disclaimer ? `<p class="disclaimer" style="margin:40px auto 0">${esc(S.disclaimer)}</p>` : ""}
</div></section>
</main>
${footer(S, logo)}

<div class="sticky" id="sticky" aria-hidden="false">
  <div class="meta"><b data-price>${money(P.bundles[def].price)}</b><span data-bundle-label>${esc(P.bundles[def].label)}</span></div>
  <button class="btn" data-checkout>${esc(S.stickyCta || "Checkout")}</button>
</div>

<dialog class="popup" id="popup" aria-labelledby="popup-title">
  <button class="x" data-close aria-label="Close">×</button>
  <div class="popup-inner">
    <div class="popup-form">
      <p class="eyebrow">${esc(S.popup.eyebrow)}</p>
      <h2 id="popup-title">${esc(S.popup.title)}</h2>
      <p class="muted">${esc(S.popup.text)}</p>
      <form novalidate>
        <label class="sr" for="pop-email">Email</label>
        <input id="pop-email" name="email" type="email" autocomplete="email" placeholder="you@example.com" required>
        <label class="consent"><input type="checkbox" name="consent" checked> <span>Email me offers and order tips from ${esc(S.brand)}. Unsubscribe any time. See our <a href="/policies/privacy.html">privacy policy</a>.</span></label>
        <button class="btn btn-block" type="submit">Unlock ${esc(S.emailOffer)}</button>
        <p class="popup-error" hidden></p>
      </form>
      <button class="btn-link muted" data-close style="background:none;border:0;margin-top:12px;font-size:.85rem;text-decoration:underline">No thanks</button>
    </div>
    <div class="popup-done" hidden>
      <p class="eyebrow">You're in</p>
      <h2>Here's your code</h2>
      <div class="codebox"><span>${esc(S.emailCode)}</span><button type="button" data-copy="${esc(S.emailCode)}">Copy</button></div>
      <p class="muted">It's saved — we'll apply it automatically at checkout.</p>
      <button class="btn btn-block" data-close>Back to shopping</button>
    </div>
  </div>
</dialog>

<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
<script>window.STORE=${JSON.stringify(clientData)};</script>
<script src="/assets/app.js" defer></script>
</body>
</html>
`;
}

function policyHtml(S, logo, key, policy) {
  const body = policy.sections
    .map(([h, paras]) => `<h2>${esc(h)}</h2>${paras.map((p) => `<p>${fillMarks(sub(p, S))}</p>`).join("")}`)
    .join("\n");
  return `${head(S, { title: `${policy.title} — ${S.brand}`, description: `${policy.title} for ${S.brand}.`, path: `/policies/${key}.html` })}
<body>
${header(S, logo)}
<main class="doc">
  <h1>${esc(policy.title)}</h1>
  <p class="updated">Last updated ${esc(S.policyUpdated)}</p>
  ${body}
</main>
${footer(S, logo)}
</body>
</html>
`;
}

function notFoundHtml(S, logo) {
  return `${head(S, { title: `Page not found — ${S.brand}`, description: S.seo.description })}
<body>${header(S, logo)}
<main class="doc" style="text-align:center"><h1>That page wandered off</h1><p class="muted">Let's get you back to the good stuff.</p><a class="btn" href="/">Back to ${esc(S.brand)}</a></main>
${footer(S, logo)}</body></html>
`;
}

function headers() {
  return `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: SAMEORIGIN
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Strict-Transport-Security: max-age=31536000; includeSubDomains

/assets/*
  Cache-Control: public, max-age=3600, stale-while-revalidate=86400

/*.html
  Cache-Control: public, max-age=300, stale-while-revalidate=3600
`;
}

function sitemap(S) {
  const urls = ["/", ...Object.keys(POLICIES).map((k) => `/policies/${k}.html`)];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>https://${S.domain}${u}</loc></url>`).join("\n")}
</urlset>
`;
}

function wrangler(S) {
  return `# Cloudflare Pages project for ${S.brand}
# Deploy:  npx wrangler pages deploy   (run from this folder)
# Or connect the Git repo in the Cloudflare dashboard with
#   Root directory: holiday-stores/stores/${S.slug}
#   Build command:  (none)    Build output: public
name = "${S.slug}"
pages_build_output_dir = "public"
compatibility_date = "2026-11-01"

[vars]
SHOPIFY_STORE_DOMAIN = ""          # e.g. "${S.slug}.myshopify.com"
SHOPIFY_API_VERSION = "2026-10"
# SHOPIFY_STOREFRONT_TOKEN: set as a variable in the Pages dashboard (public token, but keep it out of Git)
# SUBSCRIBE_WEBHOOK_URL:   optional Klaviyo / Zapier / Make webhook for email sign-ups

# Email sign-ups (optional). Create once with:
#   npx wrangler kv namespace create ${S.slug}-subscribers
# then uncomment and paste the id:
# [[kv_namespaces]]
# binding = "SUBSCRIBERS"
# id = ""
`;
}

// ---------------------------------------------------------------------------
// Shopify product CSV (Shopify's standard product import format)

function productsCsv(S) {
  const P = S.product;
  const cols = [
    "Handle", "Title", "Body (HTML)", "Vendor", "Product Category", "Type", "Tags", "Published",
    "Option1 Name", "Option1 Value", "Option2 Name", "Option2 Value", "Option3 Name", "Option3 Value",
    "Variant SKU", "Variant Grams", "Variant Inventory Tracker", "Variant Inventory Policy",
    "Variant Fulfillment Service", "Variant Price", "Variant Compare At Price", "Variant Requires Shipping",
    "Variant Taxable", "Variant Barcode", "Image Src", "Image Position", "Image Alt Text", "Gift Card",
    "SEO Title", "SEO Description", "Variant Weight Unit", "Cost per item", "Status",
  ];
  const rows = [];
  const colors = P.colors || [null];
  let first = true;
  for (const c of colors) {
    for (const b of P.bundles) {
      const full = P.bundles[0].price * b.qty;
      const r = Object.fromEntries(cols.map((k) => [k, ""]));
      r.Handle = P.handle;
      if (first) {
        Object.assign(r, {
          Title: P.title,
          "Body (HTML)": P.descriptionHtml,
          Vendor: S.brand,
          "Product Category": "", // set in Shopify admin (must match Shopify's taxonomy)
          Type: P.type,
          Tags: P.tags.join(", "),
          Published: "TRUE",
          "Gift Card": "FALSE",
          "SEO Title": S.seo.title,
          "SEO Description": S.seo.description,
          Status: "active",
        });
      }
      if (c) {
        r["Option1 Name"] = first ? P.colorLabel || "Color" : "";
        r["Option1 Value"] = c.name;
        r["Option2 Name"] = first ? "Bundle" : "";
        r["Option2 Value"] = b.label;
      } else {
        r["Option1 Name"] = first ? "Bundle" : "";
        r["Option1 Value"] = b.label;
      }
      Object.assign(r, {
        "Variant SKU": `${P.skuPrefix}${c ? "-" + c.code : ""}-${b.qty}`,
        "Variant Grams": String(P.grams * b.qty),
        "Variant Inventory Tracker": "",
        "Variant Inventory Policy": "deny",
        "Variant Fulfillment Service": "manual",
        "Variant Price": b.price.toFixed(2),
        "Variant Compare At Price": b.qty > 1 ? full.toFixed(2) : "",
        "Variant Requires Shipping": "TRUE",
        "Variant Taxable": "TRUE",
        "Variant Weight Unit": "g",
        "Cost per item": (P.unitCost * b.qty).toFixed(2),
      });
      rows.push(r);
      first = false;
    }
  }
  const cell = (v) => (/[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v);
  return [cols.join(","), ...rows.map((r) => cols.map((k) => cell(r[k])).join(","))].join("\n") + "\n";
}

for (const slug of slugs) build(slug);
