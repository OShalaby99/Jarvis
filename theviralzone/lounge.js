// Decrypts the Owner's Lounge content in the browser. The password is never stored in the page.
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
  async function open(pw, remember) {
    try {
      var html = await unlock(pw);
      document.getElementById('vault').innerHTML = html;
      document.getElementById('gate').hidden = true;
      if (remember) { try { sessionStorage.setItem('tvz-lounge', pw); } catch (e) {} }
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
