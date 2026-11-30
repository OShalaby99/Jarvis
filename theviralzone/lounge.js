// Owner's Lounge: decrypts the clip feed in the browser (the password is never stored in the page),
// then auto-plays whichever video is in view and pauses the rest.
(function () {
  var data = JSON.parse(document.getElementById('vault-data').textContent);
  var b64 = function (s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); };

  async function unlock(pw) {
    var base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    var key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(data.salt), iterations: data.iter, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    var plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(data.iv) }, key, b64(data.ct));
    return new TextDecoder().decode(plain);
  }

  // --- TikTok player control (https://developers.tiktok.com/doc/embed-player) ---
  var PLAYING = 1;
  function send(frame, type, value) {
    if (frame && frame.contentWindow) {
      frame.contentWindow.postMessage({ 'x-tiktok-player': true, type: type, value: value }, '*');
    }
  }

  function setupReel() {
    var reel = document.querySelector('#vault .reel');
    if (!reel) return;
    var frames = Array.prototype.slice.call(reel.querySelectorAll('iframe'));
    var state = new Map();      // frame -> { ready, playing }
    var current = null;

    frames.forEach(function (f) {
      f.removeAttribute('loading');           // load all players up front so swiping is instant
      state.set(f, { ready: false, playing: false });
    });

    function playOnly(target) {
      current = target;
      frames.forEach(function (f) {
        if (f === target) {
          if (state.get(f).ready) {
            send(f, 'play');
            // If the browser blocks sound, fall back to muted autoplay.
            setTimeout(function () {
              if (current === f && !state.get(f).playing) { send(f, 'mute'); send(f, 'play'); }
            }, 900);
          }
        } else {
          send(f, 'pause');
        }
      });
    }

    window.addEventListener('message', function (e) {
      var msg = e.data;
      if (typeof msg === 'string') { try { msg = JSON.parse(msg); } catch (err) { return; } }
      if (!msg || !msg['x-tiktok-player']) return;
      var frame = frames.find(function (f) { return f.contentWindow === e.source; });
      if (!frame) return;
      var s = state.get(frame);
      if (msg.type === 'onPlayerReady') {
        s.ready = true;
        if (frame === current) playOnly(frame); else send(frame, 'pause');
      } else if (msg.type === 'onStateChange') {
        s.playing = msg.value === PLAYING;
        // A video that starts playing while it is not the one in view gets paused.
        if (s.playing && frame !== current) send(frame, 'pause');
      }
    });

    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting && en.intersectionRatio >= 0.6 && en.target !== current) playOnly(en.target);
      });
    }, { root: reel, threshold: [0.6] });
    frames.forEach(function (f) { io.observe(f); });
    current = frames[0];
  }

  async function open(pw, remember) {
    try {
      var html = await unlock(pw);
      document.getElementById('vault').innerHTML = html;
      document.getElementById('gate').hidden = true;
      if (remember) { try { sessionStorage.setItem('tvz-lounge', pw); } catch (e) {} }
      setupReel();
      return true;
    } catch (e) { return false; }
  }

  document.getElementById('gate-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    var ok = await open(document.getElementById('gate-pw').value, true);
    document.getElementById('gate-err').hidden = ok;
  });
  try { var saved = sessionStorage.getItem('tvz-lounge'); if (saved) open(saved, false); } catch (e) {}
})();
