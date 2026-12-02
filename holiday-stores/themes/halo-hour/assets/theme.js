/* Holiday Landing theme: variant picker, one-click checkout, countdown, popup. No dependencies. */
(function () {
  "use strict";
  var S = window.STORE_SETTINGS || {};
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var store = {
    get: function (k) { try { return localStorage.getItem(S.slug + ":" + k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(S.slug + ":" + k, v); } catch (e) { /* private mode */ } },
  };

  function money(cents) {
    var fmt = S.moneyFormat || "${{amount}}";
    var n = cents / 100;
    var two = n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return fmt.replace(/\{\{\s*(\w+)\s*\}\}/, function (_, k) {
      if (k === "amount_no_decimals") return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
      if (k === "amount_with_comma_separator") return n.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
      return two;
    });
  }

  // ---------- Discount code from links (?code= / ?discount=) ----------
  var params = new URLSearchParams(location.search);
  var urlCode = params.get("code") || params.get("discount");
  if (urlCode) store.set("code", urlCode.toUpperCase());
  function activeCode() { return store.get("code") || ""; }
  function showCode() {
    var code = activeCode();
    $$("[data-active-code]").forEach(function (el) {
      el.hidden = !code;
      var t = $("[data-active-code-text]", el);
      if (t) t.textContent = code;
    });
  }

  // ---------- Product landing ----------
  var landing = $("[data-landing]");
  if (landing) {
    var P = JSON.parse($("[data-product-json]", landing).textContent);
    var colorIdx = P.options.indexOf(P.colorOption);
    var bundleIdx = P.options.indexOf("Bundle");
    var tiles = $$(".bundle", landing);
    var activeTile = tiles.filter(function (t) { return t.classList.contains("is-active"); })[0] || tiles[0];
    var firstSwatch = $(".swatch.is-active", landing);
    var state = {
      color: colorIdx > -1 && firstSwatch ? firstSwatch.getAttribute("data-color") : null,
      bundle: activeTile ? activeTile.getAttribute("data-bundle") : null,
    };

    var findVariant = function (color, bundle) {
      return P.variants.filter(function (v) {
        return (colorIdx < 0 || v.options[colorIdx] === color) && (bundleIdx < 0 || v.options[bundleIdx] === bundle);
      })[0];
    };
    var singleTile = tiles.filter(function (t) { return t.getAttribute("data-qty") === "1"; })[0];

    // Tier mode: one variant per color; a bundle is a quantity, and its price comes from an automatic discount.
    var tierMode = bundleIdx < 0 && !!$("[data-tier-mode]", landing);
    state.qty = 1;

    var render = function () {
      var v = findVariant(state.color, state.bundle) || P.variants[0];
      var tile = tiles.filter(function (t) { return t.getAttribute("data-bundle") === state.bundle; })[0];
      var qty = tile ? parseInt(tile.getAttribute("data-qty"), 10) || 1 : 1;
      var single = tierMode ? v : singleTile ? findVariant(state.color, singleTile.getAttribute("data-bundle")) : null;
      var price = tierMode && tile ? parseInt(tile.getAttribute("data-tier-price"), 10) || v.price * qty : v.price;
      var full = single ? single.price * qty : price;
      var save = full - price;
      state.qty = tierMode ? qty : 1;

      $$("[data-price]").forEach(function (el) { el.textContent = money(price); });
      $$("[data-compare]").forEach(function (el) { el.textContent = save > 0 ? money(full) : ""; el.hidden = !(save > 0); });
      $$("[data-save]").forEach(function (el) {
        el.textContent = save > 0 ? "You save " + money(save) + " (" + Math.round((save / full) * 100) + "%)" : "Free shipping included";
      });
      $$("[data-per-unit]").forEach(function (el) { el.textContent = qty > 1 ? money(Math.round(price / qty)) + " each" : ""; });
      $$("[data-bundle-label]").forEach(function (el) { el.textContent = state.bundle || ""; });
      $$("[data-variant-id]").forEach(function (el) { el.value = v.id; });
      $$("[data-qty-input]").forEach(function (el) { el.value = state.qty; });

      tiles.forEach(function (t) {
        var on = t.getAttribute("data-bundle") === state.bundle;
        t.classList.toggle("is-active", on);
        t.setAttribute("aria-checked", on ? "true" : "false");
        var tq = parseInt(t.getAttribute("data-qty"), 10) || 1;
        if (tierMode) {
          var tp = parseInt(t.getAttribute("data-tier-price"), 10) || v.price * tq;
          $("[data-bundle-price]", t).textContent = money(tp);
          $("[data-bundle-compare]", t).textContent = v.price * tq > tp ? money(v.price * tq) : "";
          t.disabled = !v.available;
          return;
        }
        var tv = findVariant(state.color, t.getAttribute("data-bundle"));
        if (tv) {
          $("[data-bundle-price]", t).textContent = money(tv.price);
          var tFull = single ? single.price * tq : tv.price;
          $("[data-bundle-compare]", t).textContent = tFull > tv.price ? money(tFull) : "";
          t.disabled = !tv.available;
        }
      });
      $$(".swatch", landing).forEach(function (s) {
        var on = s.getAttribute("data-color") === state.color;
        s.classList.toggle("is-active", on);
        s.setAttribute("aria-checked", on ? "true" : "false");
      });
      $$("[data-color-name]").forEach(function (el) { el.textContent = state.color || ""; });
      var sw = $(".swatch.is-active", landing);
      if (sw) $$("[data-tint]").forEach(function (el) { el.style.setProperty("--tint", sw.style.background); });

      $$("[data-checkout]").forEach(function (b) {
        b.disabled = !v.available;
        if (!v.available) b.textContent = "Sold out — pick another option";
      });
      return v;
    };

    tiles.forEach(function (t) { t.addEventListener("click", function () { state.bundle = t.getAttribute("data-bundle"); render(); }); });
    $$(".swatch", landing).forEach(function (s) { s.addEventListener("click", function () { state.color = s.getAttribute("data-color"); render(); }); });
    var labelHtml = ($("[data-checkout]") || {}).innerHTML;
    render();

    // One-click checkout: replace the cart with this selection, then go to Shopify checkout.
    var form = $("[data-buy-form]", landing);
    var busy = false;
    var buy = function (e) {
      if (e) e.preventDefault();
      if (busy) return;
      var v = render();
      if (!v.available) return;
      busy = true;
      var btn = $("[data-checkout]", form);
      btn.setAttribute("aria-busy", "true");
      btn.textContent = "Opening secure checkout…";
      var code = activeCode();
      var dest = code ? "/discount/" + encodeURIComponent(code) + "?redirect=%2Fcheckout" : "/checkout";
      fetch("/cart/clear.js", { method: "POST", headers: { Accept: "application/json" } })
        .then(function () {
          return fetch("/cart/add.js", {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({ items: [{ id: v.id, quantity: state.qty || 1 }] }),
          });
        })
        .then(function (r) { if (!r.ok) throw new Error("add"); location.href = dest; })
        .catch(function () { form.submit(); }); // plain form post still adds and redirects to checkout
      setTimeout(function () { busy = false; btn.removeAttribute("aria-busy"); btn.innerHTML = labelHtml; render(); }, 8000);
    };
    if (form) form.addEventListener("submit", buy);
    var stickyBtn = $("[data-sticky-buy]");
    if (stickyBtn) stickyBtn.addEventListener("click", function () { buy(); });

    var buyBox = $("#buy");
    var bar = $("#sticky");
    if (buyBox && bar && "IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        bar.classList.toggle("is-visible", !entries[0].isIntersecting && entries[0].boundingClientRect.top < 0);
      }).observe(buyBox);
    }
  }

  // ---------- Countdown to the real Christmas cutoff ----------
  var cutoff = Date.parse(S.cutoff);
  function tick() {
    if (isNaN(cutoff)) return;
    var left = cutoff - Date.now();
    $$("[data-countdown]").forEach(function (el) {
      if (left <= 0) { el.textContent = S.afterCutoffNote; return; }
      var d = Math.floor(left / 864e5), h = Math.floor((left % 864e5) / 36e5), m = Math.floor((left % 36e5) / 6e4);
      el.textContent = (S.beforeCutoffNote || "").replace("{time}", (d ? d + "d " : "") + h + "h " + m + "m");
    });
  }
  tick();
  setInterval(tick, 30000);

  // ---------- Photo gallery ----------
  var stageImg = $("[data-stage-img]");
  $$("[data-gallery-src]").forEach(function (b) {
    b.addEventListener("click", function () {
      if (!stageImg) return;
      stageImg.srcset = "";
      stageImg.src = b.getAttribute("data-gallery-src");
      $$(".gallery-thumb").forEach(function (x) { x.classList.toggle("is-active", x === b); });
    });
  });

  // ---------- Email popup (Shopify customer form) ----------
  var pop = $("#popup");
  var openPop = function () { if (pop && !pop.open) { if (pop.showModal) pop.showModal(); else pop.setAttribute("open", ""); } };
  if (pop) {
    if ($("[data-popup-success]", pop)) {
      store.set("code", S.emailCode);
      store.set("popup", "1");
      openPop();
    } else if ($("[data-popup-error]", pop)) {
      openPop();
    } else if (!store.get("popup") && !activeCode()) {
      var auto = function () { if (!store.get("popup")) { store.set("popup", "1"); openPop(); } };
      setTimeout(auto, 15000);
      document.addEventListener("mouseout", function (e) { if (performance.now() > 5000 && !e.relatedTarget && e.clientY < 10) auto(); });
    }
    $$("[data-close]", pop).forEach(function (b) { b.addEventListener("click", function () { pop.close ? pop.close() : pop.removeAttribute("open"); }); });
  }
  showCode();

  $$("[data-copy]").forEach(function (b) {
    b.addEventListener("click", function () {
      var v = b.getAttribute("data-copy");
      if (navigator.clipboard) navigator.clipboard.writeText(v).then(function () { b.textContent = "Copied"; });
    });
  });
})();
