// Owner's Lounge: decrypts the clip feed in the browser (the password is never stored in the page
// or remembered by the browser), then auto-plays the video in view and stops the rest.
(function () {
  var data = JSON.parse(document.getElementById('vault-data').textContent);
  var b64 = function (s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); };
  try { sessionStorage.removeItem('tvz-lounge'); } catch (e) {}  // clear the old "remember me" value

  async function unlock(pw) {
    var base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    var key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(data.salt), iterations: data.iter, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    var plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(data.iv) }, key, b64(data.ct));
    return new TextDecoder().decode(plain);
  }

  // --- Clip feed playback ---
  // The video in view is loaded with the player's autoplay setting; a video that leaves the view is
  // reloaded without it, which always stops it. Play/mute messages to the player are a backup.
  function send(frame, type) {
    if (frame && frame.contentWindow) frame.contentWindow.postMessage({ 'x-tiktok-player': true, type: type }, '*');
  }
  function withAutoplay(url, on) {
    url = url.replace(/([?&])autoplay=\d/, '$1').replace(/[?&]$/, '').replace('?&', '?');
    return url + (url.indexOf('?') < 0 ? '?' : '&') + 'autoplay=' + (on ? 1 : 0);
  }

  function setupReel() {
    var reel = document.querySelector('#vault .reel');
    if (!reel) return;
    var frames = Array.prototype.slice.call(reel.querySelectorAll('iframe'));
    var playing = new Map();
    var current = null, retry = null;

    frames.forEach(function (f, i) {
      f.removeAttribute('loading');
      f.dataset.base = f.getAttribute('data-src');
      f.setAttribute('allow', 'autoplay; encrypted-media; fullscreen; picture-in-picture');
      f.src = withAutoplay(f.dataset.base, i === 0);
      playing.set(f, false);
    });

    function nudge(f) {                       // backup: ask the player to play, muted if sound is blocked
      clearInterval(retry);
      var tries = 0;
      retry = setInterval(function () {
        if (current !== f || playing.get(f) || ++tries > 8) { clearInterval(retry); return; }
        if (tries > 2) send(f, 'mute');
        send(f, 'play');
      }, 700);
    }

    function activate(target) {
      if (target === current) return;
      var prev = current;
      current = target;
      if (prev) {
        send(prev, 'pause');
        prev.src = withAutoplay(prev.dataset.base, false);   // reload stopped
        playing.set(prev, false);
      }
      target.src = withAutoplay(target.dataset.base, true);  // reload playing
      nudge(target);
    }

    window.addEventListener('message', function (e) {
      var msg = e.data;
      if (typeof msg === 'string') { try { msg = JSON.parse(msg); } catch (err) { return; } }
      if (!msg || !msg['x-tiktok-player']) return;
      var frame = frames.find(function (f) { return f.contentWindow === e.source; });
      if (!frame) return;
      if (msg.type === 'onStateChange') {
        playing.set(frame, msg.value === 1);
        if (msg.value === 1 && frame !== current) send(frame, 'pause');
      }
    });

    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting && en.intersectionRatio >= 0.6) activate(en.target);
      });
    }, { root: reel, threshold: [0.6] });

    current = frames[0];
    nudge(frames[0]);
    frames.forEach(function (f) { io.observe(f); });
  }

  // One box, two passwords: the clips password unlocks the feed here; the owner's CRM password signs in to the CRM.
  document.getElementById('gate-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    var input = document.getElementById('gate-pw'), err = document.getElementById('gate-err');
    var btn = this.querySelector('button');
    btn.disabled = true;
    try {
      var html = (await unlock(input.value)).replace(/<iframe([^>]*?) src="/g, '<iframe$1 data-src="');
      input.value = '';
      document.getElementById('vault').innerHTML = html;
      document.getElementById('gate').hidden = true;
      err.hidden = true;
      setupReel();
    } catch (notClips) {
      try {
        var r = await fetch('/api/auth/lounge', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: input.value }), credentials: 'omit' });
        var d = await r.json().catch(function () { return {}; });
        if (r.ok && d.token) {                       // hand the sign-in to the CRM page once; it isn't kept
          try { sessionStorage.setItem('tvz-handoff', d.token); } catch (x) {}
          input.value = '';
          location.href = 'crm.html';
          return;
        }
        err.textContent = r.status === 429 ? d.error : d.code === 'database_not_connected' ? 'The CRM isn\'t connected yet.' : 'Wrong password. Try again.';
      } catch (net) {
        err.textContent = 'Wrong password. Try again.';
      }
      err.hidden = false;
    }
    btn.disabled = false;
  });
})();
