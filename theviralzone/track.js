// Privacy-friendly analytics: records the page view and a few actions (no cookies, nothing personal).
(function () {
  function send(data) {
    var payload = JSON.stringify(data);
    try {
      if (navigator.sendBeacon && navigator.sendBeacon('/api/track', new Blob([payload], { type: 'application/json' }))) return;
    } catch (e) {}
    try { fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, keepalive: true }); } catch (e) {}
  }
  if (location.protocol === 'file:') { window.TVZTrack = function () {}; return; }
  var utm = new URLSearchParams(location.search).get('utm_source') || '';
  send({ type: 'pageview', path: location.pathname, ref: document.referrer, utm: utm });
  window.TVZTrack = function (name, detail) { send({ type: 'event', name: name, path: location.pathname, detail: detail || '' }); };
  // count clicks on the contact buttons (anonymous)
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    var h = a.getAttribute('href');
    if (h.indexOf('https://wa.me/') === 0) TVZTrack('whatsapp_click');
    else if (h.indexOf('mailto:') === 0) TVZTrack('email_click');
    else if (h.indexOf('https://t.me/') === 0) TVZTrack('telegram_click');
  }, true);
})();
