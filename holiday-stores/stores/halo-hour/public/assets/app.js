/* Storefront behaviour shared by all three stores.
   Reads window.STORE (written into the page by build.mjs). No dependencies. */
(function () {
  "use strict";
  var S = window.STORE;
  if (!S) return;
  var P = S.product;
  var state = { color: P.colors ? P.colors[0].code : null, bundle: P.defaultBundle || 0 };

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var money = function (n) {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: S.currency || "USD" }).format(n);
  };

  // ---------- Tracking (only fires if pixel IDs were configured) ----------
  function track(event, data) {
    try {
      if (window.fbq) window.fbq("track", event, data || {});
      if (window.ttq) {
        var map = { ViewContent: "ViewContent", AddToCart: "AddToCart", InitiateCheckout: "InitiateCheckout", Lead: "SubmitForm" };
        if (map[event]) window.ttq.track(map[event], data || {});
      }
    } catch (e) { /* never block shopping on analytics */ }
  }
  var bundle0 = P.bundles[0];
  track("ViewContent", { content_name: P.title, value: bundle0.price, currency: S.currency || "USD" });

  // ---------- Selection ----------
  function currentSku() {
    var b = P.bundles[state.bundle];
    return P.skuPrefix + (state.color ? "-" + state.color : "") + "-" + b.qty;
  }

  function render() {
    var b = P.bundles[state.bundle];
    var full = bundle0.price * b.qty;
    var save = full - b.price;
    $$("[data-price]").forEach(function (el) { el.textContent = money(b.price); });
    $$("[data-compare]").forEach(function (el) {
      el.textContent = save > 0.009 ? money(full) : "";
      el.hidden = !(save > 0.009);
    });
    $$("[data-save]").forEach(function (el) {
      el.textContent = save > 0.009 ? "You save " + money(save) + " (" + Math.round((save / full) * 100) + "%)" : "Free shipping included";
    });
    $$("[data-per-unit]").forEach(function (el) {
      el.textContent = b.qty > 1 ? money(b.price / b.qty) + " each" : "";
    });
    $$(".bundle").forEach(function (el, i) {
      el.setAttribute("aria-checked", i === state.bundle ? "true" : "false");
      el.classList.toggle("is-active", i === state.bundle);
    });
    $$(".swatch").forEach(function (el) {
      var on = el.getAttribute("data-color") === state.color;
      el.setAttribute("aria-checked", on ? "true" : "false");
      el.classList.toggle("is-active", on);
    });
    if (P.colors) {
      var c = P.colors.filter(function (x) { return x.code === state.color; })[0];
      $$("[data-color-name]").forEach(function (el) { el.textContent = c ? c.name : ""; });
      $$("[data-tint]").forEach(function (el) { if (c) el.style.setProperty("--tint", c.swatch); });
    }
    $$("[data-bundle-label]").forEach(function (el) { el.textContent = b.label; });
  }

  $$(".bundle").forEach(function (el, i) {
    el.addEventListener("click", function () { state.bundle = i; render(); });
  });
  $$(".swatch").forEach(function (el) {
    el.addEventListener("click", function () { state.color = el.getAttribute("data-color"); render(); });
  });
  render();

  // ---------- Discount code (from ?code= / ?discount= or the popup) ----------
  var params = new URLSearchParams(location.search);
  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
  };
  var urlCode = params.get("code") || params.get("discount");
  if (urlCode) store.set(S.slug + ":code", urlCode.toUpperCase());
  function activeCode() { return store.get(S.slug + ":code") || ""; }
  function showCode() {
    var code = activeCode();
    $$("[data-active-code]").forEach(function (el) {
      el.hidden = !code;
      var t = $("[data-active-code-text]", el);
      if (t) t.textContent = code;
    });
  }
  showCode();

  // UTM / click IDs travel to Shopify as cart attributes for attribution.
  var attributes = {};
  ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid", "ttclid", "gclid"].forEach(function (k) {
    var v = params.get(k);
    if (v) store.set(S.slug + ":" + k, v);
    var saved = store.get(S.slug + ":" + k);
    if (saved) attributes[k] = saved;
  });

  // ---------- Checkout ----------
  var busy = false;
  function checkout(btn) {
    if (busy) return;
    busy = true;
    var b = P.bundles[state.bundle];
    var label = btn.innerHTML;
    btn.setAttribute("aria-busy", "true");
    btn.innerHTML = "Opening secure checkout…";
    var msg = $("#checkout-msg");
    if (msg) { msg.hidden = true; msg.textContent = ""; }
    track("AddToCart", { content_name: P.title, value: b.price, currency: S.currency || "USD" });
    track("InitiateCheckout", { value: b.price, currency: S.currency || "USD", num_items: b.qty });

    fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [{ handle: P.handle, sku: currentSku(), quantity: 1 }],
        discount: activeCode(),
        attributes: attributes,
      }),
    })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Checkout is not connected yet." }; });
      })
      .then(function (data) {
        if (data && data.checkoutUrl) { location.href = data.checkoutUrl; return; }
        throw new Error((data && data.error) || "Checkout is not available right now.");
      })
      .catch(function (err) {
        busy = false;
        btn.removeAttribute("aria-busy");
        btn.innerHTML = label;
        if (msg) { msg.textContent = err.message || String(err); msg.hidden = false; }
      });
  }
  $$("[data-checkout]").forEach(function (btn) {
    btn.addEventListener("click", function (e) { e.preventDefault(); checkout(btn); });
  });

  // ---------- Christmas delivery countdown (counts to the real cutoff) ----------
  var cutoff = new Date(S.cutoff).getTime();
  function tick() {
    var left = cutoff - Date.now();
    $$("[data-countdown]").forEach(function (el) {
      if (left <= 0) {
        el.textContent = S.afterCutoffNote;
        return;
      }
      var d = Math.floor(left / 864e5), h = Math.floor((left % 864e5) / 36e5), m = Math.floor((left % 36e5) / 6e4);
      el.textContent = S.beforeCutoffNote.replace("{time}", (d ? d + "d " : "") + h + "h " + m + "m");
    });
  }
  tick();
  setInterval(tick, 30000);

  // ---------- Sticky buy bar (mobile) ----------
  var buy = $("#buy");
  var bar = $("#sticky");
  if (buy && bar && "IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      bar.classList.toggle("is-visible", !entries[0].isIntersecting && entries[0].boundingClientRect.top < 0);
    }).observe(buy);
  }

  // ---------- Email popup ----------
  var pop = $("#popup");
  function openPop() {
    if (!pop || store.get(S.slug + ":popup") || activeCode()) return;
    store.set(S.slug + ":popup", "1");
    if (typeof pop.showModal === "function") pop.showModal(); else pop.setAttribute("open", "");
  }
  if (pop) {
    setTimeout(openPop, 15000);
    document.addEventListener("mouseout", function (e) { if (performance.now() > 5000 && !e.relatedTarget && e.clientY < 10) openPop(); });
    $$("[data-close]", pop).forEach(function (b) {
      b.addEventListener("click", function () { pop.close ? pop.close() : pop.removeAttribute("open"); });
    });
    var form = $("form", pop);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var email = form.email.value;
      var consent = form.consent.checked;
      var err = $(".popup-error", pop);
      err.hidden = true;
      fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email, consent: consent, source: "popup", page: location.pathname }),
      })
        .then(function (r) { return r.json().catch(function () { return { ok: true }; }); })
        .then(function (d) {
          if (d && d.ok === false) throw new Error(d.error);
          store.set(S.slug + ":code", S.emailCode);
          $(".popup-form", pop).hidden = true;
          $(".popup-done", pop).hidden = false;
          showCode();
          track("Lead", {});
        })
        .catch(function (ex) { err.textContent = ex.message || "Something went wrong."; err.hidden = false; });
    });
  }

  // ---------- Copy code buttons ----------
  $$("[data-copy]").forEach(function (b) {
    b.addEventListener("click", function () {
      var v = b.getAttribute("data-copy");
      if (navigator.clipboard) navigator.clipboard.writeText(v).then(function () { b.textContent = "Copied"; });
    });
  });
})();
