// Get a Quote / Cart page: keeps the selection in sync with the cart, totals it in the chosen currency,
// sends it on WhatsApp, or checks out with Paymob (50% deposit on projects + first month of plans).
(function () {
  var form = document.querySelector('.quote-form');
  if (!form) return;
  var WA = 'https://wa.me/201028060467?text=';
  var DEPOSIT = 0.5, EGP_RATE = 54.6;

  // ---- cart <-> form ----
  function fromCart() {
    var keys = TVZCart.get();
    if (!keys.length) return;
    form.querySelectorAll('input').forEach(function (i) {
      if (i.type === 'radio') {
        var inGroup = Array.prototype.some.call(form.querySelectorAll('input[name="' + i.name + '"]'),
          function (r) { return keys.indexOf(r.value) >= 0; });
        i.checked = keys.indexOf(i.value) >= 0 || (!inGroup && i.value === 'none');
      } else {
        i.checked = keys.indexOf(i.value) >= 0;
      }
    });
  }
  function toCart() {
    var keys = [];
    form.querySelectorAll('input:checked').forEach(function (i) { if (i.value !== 'none' && +i.dataset.usd) keys.push(i.value); });
    TVZCart.set(keys);
  }

  function selection() {
    var out = [];
    form.querySelectorAll('input:checked').forEach(function (i) {
      if (+i.dataset.usd) out.push({ key: i.value, label: i.dataset.label, usd: +i.dataset.usd, monthly: i.dataset.type === 'monthly' });
    });
    return out;
  }

  function update() {
    var cur = TVZ.current(), once = 0, monthly = 0, dueUsd = 0, dueEgp = 0, sel = selection();
    var ul = document.getElementById('sum-items');
    ul.innerHTML = sel.length ? '' : '<li class="muted">Your cart is empty. Pick at least one service.</li>';
    sel.forEach(function (s) {
      var amount = TVZ.convert(s.usd, cur);
      if (s.monthly) monthly += amount; else once += amount;
      var part = s.monthly ? s.usd : s.usd * DEPOSIT;
      dueUsd += part;
      dueEgp += Math.round(part * EGP_RATE);
      var li = document.createElement('li');
      li.innerHTML = '<span></span><b></b><button type="button" class="sum-x" aria-label="Remove">×</button>';
      li.children[0].textContent = s.label;
      li.children[1].textContent = TVZ.format(amount, cur) + (s.monthly ? '/mo' : '');
      li.children[2].onclick = function () { TVZCart.remove(s.key); fromCart(); update(); };
      ul.appendChild(li);
    });
    document.getElementById('sum-once').textContent = TVZ.format(once, cur);
    document.getElementById('sum-month').textContent = TVZ.format(monthly, cur) + (monthly ? '/mo' : '');
    // in EGP show the exact amount the card is charged; other currencies show a rounded conversion
    document.getElementById('sum-due').textContent = cur === 'EGP' ? TVZ.format(dueEgp, 'EGP') : TVZ.format(TVZ.convert(dueUsd, cur), cur);
    var egpNote = document.getElementById('sum-egp');
    egpNote.textContent = !dueEgp ? '' : cur === 'EGP' ? 'Charged securely by Paymob.'
      : 'Charged securely by Paymob in Egyptian pounds: EGP ' + dueEgp.toLocaleString('en');
    document.getElementById('pay-open').disabled = !sel.length;

    var msg = 'Hi TheViralZone, I\'d like a quote for:\n' +
      (sel.length ? sel.map(function (s) { return '• ' + s.label + ' (' + TVZ.format(TVZ.convert(s.usd, cur), cur) + (s.monthly ? '/mo' : '') + ')'; }).join('\n')
                  : '• (not sure yet, let\'s talk)') +
      '\n\nEstimate: ' + TVZ.format(once, cur) + ' one-time' + (monthly ? ' + ' + TVZ.format(monthly, cur) + '/month' : '') +
      '\nCurrency: ' + cur;
    document.getElementById('send-quote').href = WA + encodeURIComponent(msg);
  }

  // ---- checkout ----
  var box = document.getElementById('pay-box');
  document.getElementById('pay-open').addEventListener('click', function () {
    box.hidden = false;
    this.hidden = true;
    box.querySelector('input').focus();
  });
  box.addEventListener('submit', function (e) {
    e.preventDefault();
    var btn = box.querySelector('button[type=submit]'), err = document.getElementById('pay-err');
    err.hidden = true;
    btn.disabled = true;
    btn.textContent = 'Opening secure checkout…';
    fetch('/api/checkout', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: selection().map(function (s) { return s.key; }),
        name: box.elements.name.value, email: box.elements.email.value, phone: box.elements.phone.value,
        note: box.elements.note.value, currency: TVZ.current()
      })
    }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, status: r.status, d: d }; }); })
      .then(function (res) {
        if (res.ok && res.d.url) { if (window.TVZTrack) TVZTrack('pay_redirect', String(res.d.amountEgp || '')); location.href = res.d.url; return; }
        throw new Error(res.status === 503 ? 'Online payment is coming soon. Send your quote on WhatsApp and we\'ll send you a payment link.'
                                           : (res.d.error || 'Something went wrong. Please try again.'));
      })
      .catch(function (ex) {
        err.textContent = ex.message && ex.message.indexOf('Failed to fetch') < 0 ? ex.message : 'Could not reach the checkout. Please try again or message us on WhatsApp.';
        err.hidden = false;
        btn.disabled = false;
        btn.textContent = 'Pay securely with card';
      });
  });

  document.getElementById('send-quote').addEventListener('click', function () { if (window.TVZTrack) TVZTrack('whatsapp_quote'); });
  form.addEventListener('change', function () { toCart(); update(); });
  document.addEventListener('tvz:currency', update);
  fromCart();
  update();
})();
