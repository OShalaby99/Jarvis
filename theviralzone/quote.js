// Get a Quote / Cart page: keeps the selection in sync with the cart, totals it in the chosen currency,
// and offers three ways to proceed — card (name + email), WhatsApp (name) or email (name).
// Every choice is saved to the CRM before the visitor leaves the page.
(function () {
  var form = document.querySelector('.quote-form');
  if (!form) return;
  var WA_NUMBER = '201028060467', EMAIL = 'realomarmohamed@gmail.com';
  var DEPOSIT = 0.5, EGP_RATE = 54.6;

  // A reminder link can restore a cart: get-a-quote.html?cart=business,spark#cart
  var fromLink = new URLSearchParams(location.search).get('cart');
  if (fromLink) {
    TVZCart.set(fromLink.split(',').map(function (s) { return s.trim(); }).filter(Boolean));
    history.replaceState(null, '', location.pathname + '#cart');
  }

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

  var totals = {};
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
    var t = function (x) { return window.TVZi18n ? TVZi18n.t(x) : x; };
    document.getElementById('sum-egp').textContent = !dueEgp ? '' : cur === 'EGP' ? t('Charged securely by Paymob.')
      : t('Charged securely by Paymob in Egyptian pounds:') + ' EGP ' + dueEgp.toLocaleString('en');
    document.getElementById('pay-card').disabled = !sel.length;
    totals = { cur: cur, once: once, monthly: monthly, sel: sel };
  }

  function quoteText(name, note) {
    var cur = totals.cur, sel = totals.sel;
    return 'Hi TheViralZone, I\'m ' + name + ' and I\'d like a quote for:\n' +
      (sel.length ? sel.map(function (s) { return '• ' + s.label + ' (' + TVZ.format(TVZ.convert(s.usd, cur), cur) + (s.monthly ? '/mo' : '') + ')'; }).join('\n')
                  : '• (not sure yet, let\'s talk)') +
      '\n\nEstimate: ' + TVZ.format(totals.once, cur) + ' one-time' + (totals.monthly ? ' + ' + TVZ.format(totals.monthly, cur) + '/month' : '') +
      '\nCurrency: ' + cur + (note ? '\n\nNote: ' + note : '');
  }

  // ---- proceed: card / WhatsApp / email ----
  var box = document.getElementById('pay-box'), err = document.getElementById('pay-err');
  var action = 'card';
  box.querySelectorAll('[data-action]').forEach(function (b) { b.addEventListener('click', function () { action = b.dataset.action; }); });
  function fail(msg, field) {
    err.textContent = msg; err.hidden = false;
    box.querySelectorAll('input').forEach(function (i) { i.classList.toggle('invalid', i === field); });
    if (field) field.focus();
  }
  function post(url, data) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, d: d }; }); });
  }

  box.addEventListener('submit', function (e) {
    e.preventDefault();
    err.hidden = true;
    box.querySelectorAll('input').forEach(function (i) { i.classList.remove('invalid'); });
    var f = box.elements, name = f.name.value.trim(), email = f.email.value.trim(), note = f.note.value.trim(), business = f.business.value.trim();
    var phone = f.phone.dataset.full || f.phone.value.trim();   // full international number from the country picker
    var items = selection().map(function (s) { return s.key; });
    if (!name) return fail('Please enter your name.', f.name);
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) return fail('That email doesn\'t look right.', f.email);

    if (action === 'card') {
      if (!items.length) return fail('Your cart is empty.');
      if (!email) return fail('Please enter your email to pay by card. We send your receipt there.', f.email);
      var btn = document.getElementById('pay-card');
      btn.disabled = true; btn.textContent = 'Opening secure checkout…';
      post('/api/checkout', { items: items, name: name, business: business, email: email, phone: phone, note: note, currency: TVZ.current() })
        .then(function (res) {
          if (res.ok && res.d.url) { if (window.TVZTrack) TVZTrack('pay_redirect', String(res.d.amountEgp || '')); location.href = res.d.url; return; }
          throw new Error(res.status === 503 ? 'Online payment is coming soon. Send your quote on WhatsApp or by email and we\'ll send you a payment link.'
                                             : (res.d.error || 'Something went wrong. Please try again.'));
        })
        .catch(function (ex) {
          fail(ex.message && ex.message.indexOf('Failed to fetch') < 0 ? ex.message : 'Could not reach the checkout. Please try again or message us.');
          btn.disabled = false; btn.textContent = 'Pay deposit by card';
        });
      return;
    }

    // WhatsApp / email: save the contact to the CRM, then open the app with the quote filled in.
    var text = quoteText(name + (business ? ' from ' + business : ''), note);
    var target = action === 'whatsapp'
      ? 'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(text)
      : 'mailto:' + EMAIL + '?subject=' + encodeURIComponent('Quote request from ' + name) + '&body=' + encodeURIComponent(text + (phone ? '\nPhone: ' + phone : ''));
    var win = action === 'whatsapp' ? window.open('', '_blank') : null;   // open now so pop-up blockers allow it
    var done = false;
    var go = function () { if (done) return; done = true; if (win) win.location.href = target; else location.href = target; };
    post('/api/contact', { channel: action, name: name, business: business, email: email, phone: phone, note: note, items: items })
      .catch(function () {}).then(go);
    setTimeout(go, 2500);                                                   // never block the visitor on the CRM
  });

  form.addEventListener('change', function () { toCart(); update(); });
  document.addEventListener('tvz:currency', update);
  fromCart();
  update();
})();
