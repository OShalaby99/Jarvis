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
})();
