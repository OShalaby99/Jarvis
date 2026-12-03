// TheViralZone CRM: analytics, live-chat inbox, leads, team accounts.
// Everything from visitors is inserted as text (never HTML), so chat messages can't inject code.
(function () {
  var me = null, tab = null, currentChat = null, chatFilter = 'open', lastMsgId = 0, days = 30;
  // The sign-in lives only in this variable: reloading or closing the page always asks for the password again.
  var TOKEN = null;
  try { TOKEN = sessionStorage.getItem('tvz-handoff'); sessionStorage.removeItem('tvz-handoff'); } catch (e) {}
  if (location.hash === '#login') history.replaceState(null, '', location.pathname);
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  function el(tag, attrs) {
    var e = document.createElement(tag);
    for (var k in attrs || {}) {
      if (k === 'text') e.textContent = attrs[k];
      else if (k === 'class') e.className = attrs[k];
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]);
      else e.setAttribute(k, attrs[k]);
    }
    for (var i = 2; i < arguments.length; i++) if (arguments[i] != null) e.appendChild(typeof arguments[i] === 'string' ? document.createTextNode(arguments[i]) : arguments[i]);
    return e;
  }
  function api(path, method, data) {
    var headers = data ? { 'Content-Type': 'application/json' } : {};
    if (TOKEN) headers.Authorization = 'Bearer ' + TOKEN;
    return fetch(path, { method: method || 'GET', credentials: 'omit', headers: headers, body: data ? JSON.stringify(data) : undefined })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (r.status === 401 && path !== '/api/auth/login') { showLogin(); }
          if (d.code === 'database_not_connected') $('#crm-offline').hidden = false;
          if (!r.ok) { var e = new Error(d.error || 'Something went wrong.'); e.status = r.status; throw e; }
          return d;
        });
      });
  }
  function msg(form, cls, text) {
    $$('.crm-err,.crm-ok', form).forEach(function (p) { p.hidden = true; });
    if (text) { var p = $('.' + cls, form); p.textContent = text; p.hidden = false; }
  }
  var fmtDate = function (ts) { return ts ? new Date(ts).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'; };
  var num = function (n) { return Number(n || 0).toLocaleString('en'); };

  // ---------------------------------------------------------------- login / session
  function showLogin() { $('#app').hidden = true; $('#login').hidden = false; me = null; TOKEN = null; }
  function showApp() {
    $('#login').hidden = true; $('#app').hidden = false;
    $('#me-name').textContent = (me.display_name || me.username) + (me.role === 'admin' ? ' · Admin' : ' · Moderator');
    $$('[data-admin]').forEach(function (b) { b.hidden = me.role !== 'admin'; });
    var want = (location.hash || '').slice(1);
    var allowed = $$('.crm-tabs button').filter(function (b) { return !b.hidden; }).map(function (b) { return b.dataset.tab; });
    go(allowed.indexOf(want) >= 0 ? want : allowed[0]);
    if (me.role === 'admin' && tab !== 'abandoned') loadAbandoned();
    if (tab !== 'questions') loadQuestions();
  }
  $('#login-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target;
    api('/api/auth/login', 'POST', { username: f.username.value, password: f.password.value })
      .then(function (d) { TOKEN = d.token; me = d.user; f.reset(); msg(f); showApp(); })
      .catch(function (ex) { msg(f, 'crm-err', ex.message); });
  });
  $('#logout').onclick = function () { api('/api/auth/logout', 'POST').catch(function () {}).then(function () { TOKEN = null; location.href = 'manage.html'; }); };
  window.addEventListener('pagehide', function () { if (TOKEN) { try { fetch('/api/auth/logout', { method: 'POST', keepalive: true, headers: { Authorization: 'Bearer ' + TOKEN } }); } catch (e) {} } });

  // ---------------------------------------------------------------- tabs
  function go(name) {
    tab = name;
    history.replaceState(null, '', '#' + name);
    $$('.crm-tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === name); });
    $$('.crm-pane').forEach(function (p) { p.hidden = p.id !== 'tab-' + name; });
    ({ overview: loadOverview, sales: loadSales, abandoned: loadAbandoned, inbox: loadChats, questions: loadQuestions, leads: loadLeads, team: loadTeam, account: function () {} })[name]();
  }
  $$('.crm-tabs button').forEach(function (b) { b.onclick = function () { go(b.dataset.tab); }; });

  // ---------------------------------------------------------------- overview
  $$('#range button').forEach(function (b) {
    b.onclick = function () { days = +b.dataset.days; $$('#range button').forEach(function (x) { x.classList.toggle('on', x === b); }); loadOverview(); };
  });
  function table(id, rows, cols) {
    var t = $(id); t.innerHTML = '';
    if (!rows.length) { t.appendChild(el('tr', {}, el('td', { class: 'muted', text: 'No data yet.' }))); return; }
    var max = Math.max.apply(null, rows.map(function (r) { return r[cols[1]]; }));
    rows.forEach(function (r) {
      var bar = el('span', { class: 'crm-bar' }); bar.style.width = Math.max(3, r[cols[1]] / max * 100) + '%';
      t.appendChild(el('tr', {}, el('td', {}, el('span', { class: 'crm-cell', text: String(r[cols[0]]) }), bar), el('td', { class: 'num', text: num(r[cols[1]]) })));
    });
  }
  function loadOverview() {
    api('/api/crm/analytics?days=' + days).then(function (d) {
      var e = d.events, tot = d.totals;
      var kpis = [['Visitors', tot.visitors], ['Page views', tot.views], ['Chats', tot.chats], ['Leads', tot.leads],
                  ['Added to cart', e.add_to_cart], ['Checkouts started', e.checkout_start]];
      var k = $('#kpis'); k.innerHTML = '';
      kpis.forEach(function (x) { k.appendChild(el('div', { class: 'crm-kpi' }, el('span', { text: x[0] }), el('b', { text: num(x[1]) }))); });

      // daily bars (fill missing days with 0)
      var map = {}; d.daily.forEach(function (r) { map[r.day] = r; });
      var series = [];
      for (var i = d.days - 1; i >= 0; i--) {
        var day = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
        series.push({ day: day, v: map[day] ? map[day].visitors : 0, pv: map[day] ? map[day].views : 0 });
      }
      var max = Math.max(1, Math.max.apply(null, series.map(function (s) { return s.v; })));
      var c = $('#chart'); c.innerHTML = '';
      series.forEach(function (s) {
        var b = el('div', { class: 'crm-col', title: s.day + ': ' + s.v + ' visitors, ' + s.pv + ' views' });
        b.appendChild(el('i')).style.height = (s.v / max * 100) + '%';
        c.appendChild(b);
      });
      c.appendChild(el('div', { class: 'crm-axis' }, el('span', { text: series[0].day }), el('span', { text: 'max ' + max + '/day' }), el('span', { text: series[series.length - 1].day })));

      var f = $('#funnel'); f.innerHTML = '';
      [['Visitors', tot.visitors], ['Added to cart', e.add_to_cart], ['Started checkout', e.checkout_start], ['Went to payment', e.pay_redirect], ['Paid', e.payment_success]]
        .forEach(function (s, i, arr) {
          var pct = arr[0][1] ? Math.round((s[1] || 0) / arr[0][1] * 100) : 0;
          var bar = el('div', { class: 'crm-funnel-bar' }); bar.style.width = Math.max(2, pct) + '%';
          f.appendChild(el('div', { class: 'crm-funnel' }, el('span', { text: s[0] }), bar, el('b', { text: num(s[1]) + (i ? ' · ' + pct + '%' : '') })));
        });
      f.appendChild(el('p', { class: 'fine', text: 'Quotes sent on WhatsApp: ' + num(e.whatsapp_quote) + ' · by email: ' + num(e.email_quote) + ' · Chats started: ' + num(e.chat_start) + ' · Contact clicks (WhatsApp / email / Telegram): ' + num(e.whatsapp_click) + ' / ' + num(e.email_click) + ' / ' + num(e.telegram_click) }));
      table('#t-pages', d.pages, ['path', 'views']);
      table('#t-refs', d.refs, ['source', 'visitors']);
      table('#t-countries', d.countries, ['country', 'visitors']);
      table('#t-devices', d.devices, ['device', 'visitors']);
    }).catch(function () {});
  }

  // ---------------------------------------------------------------- sales
  var salesDays = 30, orderView = 'paid';
  // Amounts are stored in EGP (what Paymob charges). Show them in the chosen currency, USD by default.
  function cur() { return window.TVZ ? TVZ.current() : 'EGP'; }
  function egp(n) {
    var c = cur(), R = window.TVZ && TVZ.RATES;
    if (c === 'EGP' || !R) return 'EGP ' + num(n);
    var v = Number(n || 0) / R.EGP * R[c];
    return new Intl.NumberFormat('en', { style: 'currency', currency: c, minimumFractionDigits: 0, maximumFractionDigits: v < 100 ? 2 : 0, currencyDisplay: c === 'AED' ? 'code' : 'symbol' }).format(v);
  }
  function convert() {
    var f = $('#conv'), out = $('#conv-out'), R = window.TVZ && TVZ.RATES;
    if (!f || !R) return;
    var amt = parseFloat(f.amount.value) || 0, from = f.from.value; out.innerHTML = '';
    Object.keys(R).forEach(function (c) {
      var v = amt / R[from] * R[c];
      out.appendChild(el('div', { class: 'crm-kpi' + (c === from ? ' is-from' : '') }, el('span', { text: c }),
        el('b', { text: v.toLocaleString('en', { maximumFractionDigits: v < 100 ? 2 : 0 }) })));
    });
  }
  if ($('#conv')) { $('#conv').addEventListener('input', convert); convert(); }
  document.addEventListener('tvz:currency', function () {
    $$('.cur-code').forEach(function (s) { s.textContent = cur(); });
    if (tab === 'sales') loadSales(); else if (tab === 'abandoned') loadAbandoned(); else if (tab === 'leads') loadLeads();
  });
  var STATUS = { paid: 'Paid', pending: 'Not paid', failed: 'Payment failed', refunded: 'Refunded', voided: 'Voided', dismissed: 'Dismissed' };
  $$('#sales-range button').forEach(function (b) {
    b.onclick = function () { salesDays = +b.dataset.days; $$('#sales-range button').forEach(function (x) { x.classList.toggle('on', x === b); }); loadSales(); };
  });
  $$('#order-filter button').forEach(function (b) {
    b.onclick = function () { orderView = b.dataset.view; $$('#order-filter button').forEach(function (x) { x.classList.toggle('on', x === b); }); loadOrders(); };
  });
  function itemsText(items) { return (items || []).map(function (i) { return i.name; }).join(', '); }
  function loadSales() {
    api('/api/crm/sales?days=' + salesDays).then(function (d) {
      var k = $('#sales-kpis'); k.innerHTML = '';
      [['Revenue', egp(d.revenue)], ['Paid orders', num(d.paid)], ['Average order', egp(d.avg)], ['Checkout → paid', d.conversion + '%'],
       ['Abandoned carts', num(d.abandoned)], ['Abandoned value', egp(d.abandonedValue)]]
        .forEach(function (x) { k.appendChild(el('div', { class: 'crm-kpi' }, el('span', { text: x[0] }), el('b', { text: x[1] }))); });
      var map = {}; d.daily.forEach(function (r) { map[r.day] = r; });
      var n = Math.min(d.days, 90), series = [];
      for (var i = n - 1; i >= 0; i--) { var day = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10); series.push({ day: day, v: map[day] ? map[day].revenue : 0, c: map[day] ? map[day].n : 0 }); }
      var max = Math.max(1, Math.max.apply(null, series.map(function (s) { return s.v; })));
      var c = $('#sales-chart'); c.innerHTML = '';
      series.forEach(function (s) {
        var b = el('div', { class: 'crm-col', title: s.day + ': ' + egp(s.v) + ' from ' + s.c + ' order(s)' });
        var bar = el('i'); bar.style.height = (s.v / max * 100) + '%'; if (s.v) bar.style.background = 'var(--accent)';
        b.appendChild(bar); c.appendChild(b);
      });
      c.appendChild(el('div', { class: 'crm-axis' }, el('span', { text: series[0].day }), el('span', { text: 'max ' + egp(max) + '/day' }), el('span', { text: series[series.length - 1].day })));
      table('#t-top', d.topItems, ['name', 'n']);
    }).catch(function () {});
    loadOrders();
  }
  function loadOrders() {
    api('/api/crm/orders?view=' + orderView).then(function (d) {
      var t = $('#t-orders'); t.innerHTML = '';
      t.appendChild(el('tr', {}, el('th', { text: 'Date' }), el('th', { text: 'Customer' }), el('th', { text: 'Services' }), el('th', { text: 'Deposit' }), el('th', { text: 'Status' }), el('th', { text: 'Reference' })));
      if (!d.orders.length) t.appendChild(el('tr', {}, el('td', { class: 'muted', colspan: '6', text: orderView === 'paid' ? 'No paid orders yet.' : 'No checkouts yet.' })));
      d.orders.forEach(function (o) {
        t.appendChild(el('tr', {}, el('td', { text: fmtDate(o.paid_ts || o.ts) }),
          el('td', {}, el('b', { text: o.name || '—' }), o.business ? el('small', { class: 'muted', text: ' · ' + o.business }) : null, el('br'), el('a', { href: 'mailto:' + o.email, text: o.email || '' })),
          el('td', { class: 'crm-detail', text: itemsText(o.items) }), el('td', { class: 'num', text: egp(o.due_egp) }),
          el('td', {}, el('span', { class: 'crm-tag st-' + o.status, text: STATUS[o.status] || o.status })),
          el('td', {}, el('small', { class: 'muted', text: o.ref }))));
      });
    }).catch(function () {});
  }

  // ---------------------------------------------------------------- abandoned carts
  function reminder(o) {
    var site = location.origin, keys = (o.items || []).map(function (i) { return i.key; }).join(',');
    var first = (o.name || '').split(' ')[0] || 'there';
    var subject = 'Your TheViralZone cart is waiting';
    var bodyText = 'Hi ' + first + ',\n\nThanks for your interest in TheViralZone! You started an order for:\n' +
      (o.items || []).map(function (i) { return '• ' + i.name; }).join('\n') +
      '\n\nDeposit due: ' + egp(o.due_egp) + (cur() === 'EGP' ? '' : ' (EGP ' + num(o.due_egp) + ' by card)') + '\n\nYou can pick up right where you left off here:\n' + site + '/get-a-quote.html?cart=' + keys + '#cart' +
      '\n\nIf you have any questions or would like to adjust anything, just reply to this email or message us on WhatsApp: https://wa.me/201028060467' +
      '\n\nBest,\nOmar\nTheViralZone';
    return { gmail: 'https://mail.google.com/mail/?view=cm&fs=1&to=' + encodeURIComponent(o.email) + '&su=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(bodyText),
             mailto: 'mailto:' + o.email + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(bodyText) };
  }
  function loadAbandoned() {
    api('/api/crm/orders?view=abandoned').then(function (d) {
      var c = $('#aband-count'); var fresh = d.orders.filter(function (o) { return !o.reminders; }).length; c.textContent = fresh; c.hidden = !fresh;
      if (tab !== 'abandoned') return;
      var t = $('#t-abandoned'); t.innerHTML = '';
      t.appendChild(el('tr', {}, el('th', { text: 'Started' }), el('th', { text: 'Customer' }), el('th', { text: 'Cart' }), el('th', { text: 'Deposit' }), el('th', { text: 'Reminder' }), el('th')));
      if (!d.orders.length) t.appendChild(el('tr', {}, el('td', { class: 'muted', colspan: '6', text: 'No abandoned carts. Nice!' })));
      d.orders.forEach(function (o) {
        var links = reminder(o);
        var mark = function () { api('/api/crm/orders/' + o.id + '/reminded', 'POST').then(function () { setTimeout(loadAbandoned, 400); }); };
        t.appendChild(el('tr', {}, el('td', { text: fmtDate(o.ts) }),
          el('td', {}, el('b', { text: o.name || '—' }), o.business ? el('small', { class: 'muted', text: ' · ' + o.business }) : null, el('br'), el('a', { href: 'mailto:' + o.email, text: o.email || '' }),
            o.phone ? el('br') : null, o.phone ? el('a', { href: 'https://wa.me/' + o.phone.replace(/[^\d]/g, ''), target: '_blank', rel: 'noopener', text: o.phone }) : null),
          el('td', { class: 'crm-detail', text: itemsText(o.items) + (o.status === 'failed' ? ' (card declined)' : '') }),
          el('td', { class: 'num', text: egp(o.due_egp) }),
          el('td', { text: o.reminders ? 'Sent ' + o.reminders + '× · ' + fmtDate(o.reminded_ts) : 'Not sent' }),
          el('td', {}, el('div', { class: 'crm-actions' },
            el('a', { class: 'btn btn-sm', href: links.gmail, target: '_blank', rel: 'noopener', text: 'Email reminder (Gmail)', onclick: mark }),
            el('a', { class: 'btn btn-ghost btn-sm', href: links.mailto, text: 'Mail app', onclick: mark }),
            el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: 'Dismiss', onclick: function () { api('/api/crm/orders/' + o.id + '/dismiss', 'POST').then(loadAbandoned); } })))));
      });
    }).catch(function () {});
  }

  // ---------------------------------------------------------------- questions
  var qFilter = 'new';
  $$('#q-filter button').forEach(function (b) {
    b.onclick = function () { qFilter = b.dataset.status; $$('#q-filter button').forEach(function (x) { x.classList.toggle('on', x === b); }); loadQuestions(); };
  });
  function setQCount(n) { var c = $('#q-count'); c.textContent = n; c.hidden = !n; }
  function loadQuestions() {
    return api('/api/crm/questions?status=' + qFilter).then(function (d) {
      setQCount(d.new);
      if (tab !== 'questions') return;
      var box = $('#q-list'); box.innerHTML = '';
      if (!d.questions.length) box.appendChild(el('div', { class: 'crm-empty', text: qFilter === 'new' ? 'No new questions.' : 'Nothing here yet.' }));
      d.questions.forEach(function (q) {
        var first = (q.name || '').split(' ')[0] || 'there';
        var subject = 'Re: your question to TheViralZone';
        var bodyText = 'Hi ' + first + ',\n\nThanks for your question:\n"' + q.question + '"\n\n\n\nBest,\n' + (me.display_name || 'TheViralZone') + '\nTheViralZone';
        var gmail = 'https://mail.google.com/mail/?view=cm&fs=1&to=' + encodeURIComponent(q.email) + '&su=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(bodyText);
        var mailto = 'mailto:' + q.email + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(bodyText);
        var markAnswered = function () { api('/api/crm/questions/' + q.id + '/answered', 'POST').then(function () { setTimeout(loadQuestions, 300); }); };
        var actions = el('div', { class: 'crm-actions' },
          el('a', { class: 'btn btn-sm', href: gmail, target: '_blank', rel: 'noopener', text: 'Reply (Gmail)', onclick: markAnswered }),
          el('a', { class: 'btn btn-ghost btn-sm', href: mailto, text: 'Mail app', onclick: markAnswered }),
          q.status === 'new'
            ? el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: 'Mark answered', onclick: markAnswered })
            : el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: 'Mark as new', onclick: function () { api('/api/crm/questions/' + q.id + '/new', 'POST').then(loadQuestions); } }),
          me.role === 'admin' ? el('button', { type: 'button', class: 'btn btn-ghost btn-sm crm-danger', text: 'Delete', onclick: function () { if (confirm('Delete this question?')) api('/api/crm/questions/' + q.id, 'DELETE').then(loadQuestions); } }) : null);
        box.appendChild(el('div', { class: 'crm-card q-card' + (q.status === 'new' ? ' q-new' : '') },
          el('div', { class: 'q-top' },
            el('div', {}, el('b', { text: q.name }), q.business ? el('span', { class: 'crm-tag', text: q.business }) : null,
              el('br'), el('a', { href: 'mailto:' + q.email, text: q.email })),
            el('small', { class: 'muted', text: fmtDate(q.ts) + (q.status === 'answered' ? ' · answered by ' + (q.answered_by || '—') : '') })),
          el('p', { class: 'q-text', text: q.question }), actions));
      });
    }).catch(function () {});
  }

  // ---------------------------------------------------------------- inbox
  $$('#chat-filter button').forEach(function (b) {
    b.onclick = function () { chatFilter = b.dataset.status; $$('#chat-filter button').forEach(function (x) { x.classList.toggle('on', x === b); }); loadChats(); };
  });
  function setUnread(n) { var c = $('#inbox-count'); c.textContent = n; c.hidden = !n; document.title = (n ? '(' + n + ') ' : '') + 'CRM — TheViralZone'; }
  function loadChats() {
    return api('/api/crm/chats?status=' + chatFilter).then(function (d) {
      setUnread(d.unread);
      var ul = $('#chat-list'); ul.innerHTML = '';
      if (!d.chats.length) ul.appendChild(el('li', { class: 'crm-empty', text: 'No conversations here.' }));
      d.chats.forEach(function (c) {
        var li = el('li', { class: 'crm-chat' + (c.id === currentChat ? ' on' : '') + (c.unread_staff ? ' unread' : ''), onclick: function () { openChat(c.id); } },
          el('div', { class: 'crm-chat-top' }, el('b', { text: (c.name || 'Visitor') + (c.business ? ' · ' + c.business : '') }), el('small', { text: fmtDate(c.updated) })),
          el('p', { text: (c.last_from === 'staff' ? 'You: ' : '') + (c.preview || '') }),
          el('small', { class: 'muted', text: [c.email, c.country, c.page].filter(Boolean).join(' · ') }),
          c.unread_staff ? el('span', { class: 'crm-count', text: String(c.unread_staff) }) : null);
        ul.appendChild(li);
      });
    }).catch(function () {});
  }
  function renderMsg(box, m) {
    lastMsgId = Math.max(lastMsgId, m.id);
    box.appendChild(el('div', { class: 'crm-msg ' + (m.from === 'staff' ? 'staff' : 'visitor') },
      el('p', { text: m.body }), el('small', { text: (m.from === 'staff' ? (m.name || 'Team') : 'Visitor') + ' · ' + fmtDate(m.ts) })));
  }
  function openChat(id) {
    currentChat = id; lastMsgId = 0;
    api('/api/crm/chats/' + encodeURIComponent(id)).then(function (d) {
      var c = d.chat, box = $('#convo'); box.innerHTML = '';
      var log = el('div', { class: 'crm-log', id: 'crm-log' });
      d.messages.forEach(function (m) { renderMsg(log, m); });
      var closeBtn = el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: c.status === 'open' ? 'Close chat' : 'Reopen',
        onclick: function () { api('/api/crm/chats/' + id + '/status', 'POST', { status: c.status === 'open' ? 'closed' : 'open' }).then(function () { loadChats(); openChat(id); }); } });
      var del = me.role === 'admin' ? el('button', { type: 'button', class: 'btn btn-ghost btn-sm crm-danger', text: 'Delete',
        onclick: function () { if (confirm('Delete this conversation for good?')) api('/api/crm/chats/' + id, 'DELETE').then(function () { currentChat = null; $('#convo').innerHTML = '<div class="crm-empty">Pick a conversation.</div>'; loadChats(); }); } }) : null;
      var info = el('div', { class: 'crm-convo-head' },
        el('div', {}, el('b', { text: c.name || 'Visitor' }), c.business ? el('span', { class: 'crm-tag crm-co', text: c.business }) : null,
          el('small', { class: 'muted', text: [c.email, c.country, 'started on ' + (c.page || '/'), fmtDate(c.created)].filter(Boolean).join(' · ') })),
        el('div', { class: 'crm-actions' }, c.email ? el('a', { class: 'btn btn-ghost btn-sm', href: 'mailto:' + c.email, text: 'Email' }) : null, closeBtn, del));
      var form = el('form', { class: 'crm-reply' }, el('textarea', { name: 'message', rows: '2', placeholder: 'Write a reply… (Enter to send, Shift+Enter for a new line)', required: '' }), el('button', { class: 'btn', type: 'submit', text: 'Send' }));
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var t = form.message, text = t.value.trim();
        if (!text) return;
        t.value = '';
        api('/api/crm/chats/' + id + '/reply', 'POST', { message: text }).then(function () { refreshChat(); loadChats(); }).catch(function (ex) { t.value = text; alert(ex.message); });
      });
      form.message.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
      box.appendChild(info); box.appendChild(log); box.appendChild(form);
      log.scrollTop = log.scrollHeight;
      form.message.focus();
      $$('#chat-list .crm-chat').forEach(function (li) { li.classList.remove('on'); });
      loadChats();
    });
  }
  function refreshChat() {
    if (!currentChat || tab !== 'inbox') return;
    api('/api/crm/chats/' + encodeURIComponent(currentChat)).then(function (d) {
      var log = $('#crm-log'); if (!log) return;
      var atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
      d.messages.filter(function (m) { return m.id > lastMsgId; }).forEach(function (m) { renderMsg(log, m); });
      if (atBottom) log.scrollTop = log.scrollHeight;
    }).catch(function () {});
  }
  setInterval(function () {
    if (!me) return;
    if (tab === 'inbox') { loadChats(); refreshChat(); }
    else api('/api/crm/chats?status=open').then(function (d) { setUnread(d.unread); }).catch(function () {});
    if (tab !== 'questions') api('/api/crm/questions?status=new').then(function (d) { setQCount(d.new); }).catch(function () {});
  }, 5000);

  // ---------------------------------------------------------------- leads
  document.addEventListener('click', function (e) {
    var a = e.target.closest('a[href="/api/crm/leads.csv"]');
    if (!a) return;
    e.preventDefault();
    fetch('/api/crm/leads.csv', { headers: { Authorization: 'Bearer ' + TOKEN } }).then(function (r) { return r.blob(); }).then(function (b) {
      var u = URL.createObjectURL(b), l = document.createElement('a'); l.href = u; l.download = 'theviralzone-leads.csv'; document.body.appendChild(l); l.click(); l.remove(); URL.revokeObjectURL(u);
    });
  });
  function loadLeads() {
    api('/api/crm/leads').then(function (d) {
      var t = $('#t-leads'); t.innerHTML = '';
      t.appendChild(el('tr', {}, el('th', { text: 'Date' }), el('th', { text: 'Source' }), el('th', { text: 'Name' }), el('th', { text: 'Contact' }), el('th', { text: 'Amount (' + cur() + ')' }), el('th', { text: 'Details' }), el('th')));
      if (!d.leads.length) t.appendChild(el('tr', {}, el('td', { class: 'muted', colspan: '7', text: 'No leads yet.' })));
      d.leads.forEach(function (l) {
        var contact = el('td', {});
        if (l.email) contact.appendChild(el('a', { href: 'mailto:' + l.email, text: l.email }));
        if (l.phone) { contact.appendChild(el('br')); contact.appendChild(el('a', { href: 'https://wa.me/' + l.phone.replace(/[^\d]/g, ''), target: '_blank', rel: 'noopener', text: l.phone })); }
        t.appendChild(el('tr', {}, el('td', { text: fmtDate(l.ts) }), el('td', {}, el('span', { class: 'crm-tag src-' + l.source, text: ({ checkout: 'Checkout', chat: 'Chat', whatsapp: 'WhatsApp', email: 'Email', question: 'Question' })[l.source] || l.source })), el('td', {}, el('span', { text: l.name || '—' }), l.business ? el('br') : null, l.business ? el('small', { class: 'muted', text: l.business }) : null), contact,
          el('td', { class: 'num', text: l.amount_egp ? egp(l.amount_egp) : '—' }), el('td', { class: 'crm-detail', text: l.detail || '' }),
          el('td', {}, el('button', { type: 'button', class: 'crm-x', title: 'Delete', text: '×', onclick: function () { if (confirm('Delete this lead?')) api('/api/crm/leads/' + l.id, 'DELETE').then(loadLeads); } }))));
      });
    }).catch(function () {});
  }

  // ---------------------------------------------------------------- team
  function loadTeam() {
    api('/api/crm/users').then(function (d) {
      var t = $('#t-users'); t.innerHTML = '';
      t.appendChild(el('tr', {}, el('th', { text: 'User' }), el('th', { text: 'Role' }), el('th', { text: 'Last login' }), el('th')));
      d.users.forEach(function (u) {
        var actions = el('div', { class: 'crm-actions' });
        if (u.role !== 'admin') {
          actions.appendChild(el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: 'New password', onclick: function () {
            var pw = prompt('New password for ' + u.username + ' (at least 10 characters):');
            if (pw) api('/api/crm/users/' + u.id, 'PATCH', { password: pw }).then(function () { alert('Password changed. They have been signed out.'); }).catch(function (ex) { alert(ex.message); });
          } }));
          actions.appendChild(el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: u.active ? 'Disable' : 'Enable', onclick: function () {
            api('/api/crm/users/' + u.id, 'PATCH', { active: !u.active }).then(loadTeam);
          } }));
          actions.appendChild(el('button', { type: 'button', class: 'btn btn-ghost btn-sm crm-danger', text: 'Delete', onclick: function () {
            if (confirm('Delete ' + u.username + '? They will lose access immediately.')) api('/api/crm/users/' + u.id, 'DELETE').then(loadTeam);
          } }));
        }
        t.appendChild(el('tr', { class: u.active ? '' : 'crm-off' },
          el('td', {}, el('b', { text: u.display_name || u.username }), el('br'), el('small', { class: 'muted', text: '@' + u.username + (u.active ? '' : ' · disabled') })),
          el('td', {}, el('span', { class: 'crm-tag', text: u.role })), el('td', { text: fmtDate(u.last_login) }), el('td', {}, actions)));
      });
    }).catch(function () {});
  }
  $('#add-user').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target;
    api('/api/crm/users', 'POST', { username: f.username.value, display_name: f.display_name.value, password: f.password.value })
      .then(function () { msg(f, 'crm-ok', 'Moderator created. Give them their username, password and this link: ' + location.origin + '/crm.html'); f.reset(); loadTeam(); })
      .catch(function (ex) { msg(f, 'crm-err', ex.message); });
  });

  // ---------------------------------------------------------------- account
  $('#pw-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target;
    if (f.password.value !== f.password2.value) return msg(f, 'crm-err', "The new passwords don't match.");
    api('/api/auth/password', 'POST', { current: f.current.value, password: f.password.value })
      .then(function () { f.reset(); msg(f, 'crm-ok', 'Password updated. Other devices have been signed out.'); })
      .catch(function (ex) { msg(f, 'crm-err', ex.message); });
  });

  // ---------------------------------------------------------------- start
  if (TOKEN) api('/api/auth/me').then(function (d) { me = d.user; showApp(); }).catch(function () { showLogin(); });
  else { showLogin(); fetch('/api/auth/logout', { method: 'POST' }).catch(function () {}); }   // also clears any old remembered login
})();
