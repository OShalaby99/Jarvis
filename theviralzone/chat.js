// Live chat widget: visitors message TheViralZone; replies from the CRM appear here within seconds.
(function () {
  if (location.protocol === 'file:') return;
  var KEY = 'tvz-chat';
  var state = {};
  try { state = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) {}
  var save = function () { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} };
  var lastId = 0, timer = null, open = false, unread = 0;

  var root = document.createElement('div');
  root.className = 'chatw';
  root.innerHTML =
    '<button type="button" class="chatw-bubble" aria-label="Chat with us"><span class="chatw-ico" aria-hidden="true">💬</span><span class="chatw-label">Chat with us</span><span class="chatw-dot" hidden></span></button>' +
    '<section class="chatw-panel" role="dialog" aria-label="Chat with TheViralZone" hidden>' +
      '<header><div><b>TheViralZone</b><span>We usually reply within a few hours</span></div><button type="button" class="chatw-close" aria-label="Close chat">×</button></header>' +
      '<div class="chatw-log" aria-live="polite"></div>' +
      '<form class="chatw-start">' +
        '<p>Hi! Tell us what you\'re working on and we\'ll get back to you here.</p>' +
        '<input name="name" placeholder="Your name" maxlength="60" autocomplete="name">' +
        '<input name="business" placeholder="Company name (optional)" maxlength="100" autocomplete="organization">' +
        '<input name="email" type="email" placeholder="Email (so we can reply if you leave)" maxlength="120" autocomplete="email">' +
        '<textarea name="message" placeholder="Your message" rows="3" maxlength="2000" required></textarea>' +
        '<button class="btn" type="submit">Start chat</button>' +
      '</form>' +
      '<form class="chatw-send" hidden><textarea name="message" placeholder="Write a message…" rows="1" maxlength="2000" required></textarea><button class="btn" type="submit" aria-label="Send">➤</button></form>' +
      '<p class="chatw-err" hidden></p>' +
    '</section>';
  document.body.appendChild(root);
  var $ = function (s) { return root.querySelector(s); };
  var log = $('.chatw-log'), err = $('.chatw-err');

  function showErr(msg) { err.textContent = msg; err.hidden = !msg; }
  function fmt(ts) { return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }
  function add(m) {
    if (m.id <= lastId) return;
    lastId = m.id;
    var div = document.createElement('div');
    div.className = 'chatw-msg ' + (m.from === 'staff' ? 'them' : 'me');
    var p = document.createElement('p'); p.textContent = m.body;
    var meta = document.createElement('small'); meta.textContent = (m.from === 'staff' ? (m.name || 'TheViralZone') + ' · ' : '') + fmt(m.ts);
    div.appendChild(p); div.appendChild(meta);
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
    if (m.from === 'staff' && !open) { unread++; $('.chatw-dot').hidden = false; }
  }
  function api(path, opts) {
    return fetch(path, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) { var e = new Error(d.error || 'Something went wrong.'); e.code = d.code; e.status = r.status; throw e; }
        return d;
      });
    });
  }
  function poll() {
    if (!state.chat_id) return;
    api('/api/chat/poll?chat_id=' + encodeURIComponent(state.chat_id) + '&token=' + encodeURIComponent(state.token) + '&after=' + lastId)
      .then(function (d) { d.messages.forEach(add); })
      .catch(function (e) { if (e.status === 404) { state = {}; save(); reset(); } });
  }
  function startPolling() {
    clearInterval(timer);
    poll();
    timer = setInterval(poll, open ? 4000 : 20000);
  }
  function reset() { log.innerHTML = ''; lastId = 0; $('.chatw-start').hidden = false; $('.chatw-send').hidden = true; }
  function active() { $('.chatw-start').hidden = true; $('.chatw-send').hidden = false; }

  function toggle(on) {
    open = on;
    $('.chatw-panel').hidden = !on;
    root.classList.toggle('is-open', on);
    if (on) { unread = 0; $('.chatw-dot').hidden = true; (state.chat_id ? $('.chatw-send textarea') : $('.chatw-start [name=message]')).focus(); }
    if (state.chat_id) startPolling();
  }
  $('.chatw-bubble').onclick = function () { toggle(!open); };
  $('.chatw-close').onclick = function () { toggle(false); };

  $('.chatw-start').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, btn = f.querySelector('button');
    btn.disabled = true; showErr('');
    api('/api/chat/start', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: f.name.value, business: f.business.value, email: f.email.value, message: f.message.value, page: location.pathname }) })
      .then(function (d) {
        state = { chat_id: d.chat_id, token: d.token }; save();
        f.reset(); active(); startPolling();
      })
      .catch(function (ex) { showErr(ex.code === 'database_not_connected' ? 'Chat is coming soon. Please message us on WhatsApp for now.' : ex.message); })
      .then(function () { btn.disabled = false; });
  });
  $('.chatw-send').addEventListener('submit', function (e) {
    e.preventDefault();
    var t = e.target.message, text = t.value.trim();
    if (!text) return;
    showErr('');
    t.value = '';
    api('/api/chat/send', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: state.chat_id, token: state.token, message: text }) })
      .then(poll)
      .catch(function (ex) { t.value = text; showErr(ex.message); });
  });
  $('.chatw-send textarea').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.form.requestSubmit(); }
  });

  if (state.chat_id) { active(); startPolling(); }
})();
