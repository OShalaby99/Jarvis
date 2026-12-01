// Language switcher: English (original), Arabic, Russian, Italian, Spanish.
// Translations live in i18n/<lang>.json as { "English text or inline HTML": "translation" }.
// Blocks of text with inline formatting (<em>, <b>, <a>…) are translated as one unit so word order stays natural;
// everything else is translated text node by text node. Content added later (cart, chat, toasts) is caught by a MutationObserver.
(function () {
  // Arabic is switched off for now (i18n/ar.json is kept). To bring it back, add ['ar', 'العربية', 'AR'] after English.
  var LANGS = [['en', 'English', 'EN'], ['ru', 'Русский', 'RU'], ['it', 'Italiano', 'IT'], ['es', 'Español', 'ES']];
  var KEY = 'tvz-lang';
  var lang = 'en';
  try { lang = localStorage.getItem(KEY) || 'en'; } catch (e) {}
  if (!LANGS.some(function (l) { return l[0] === lang; })) lang = 'en';
  var root = document.documentElement;
  var dict = null;

  // Only plain formatting tags (no class or id, so no script holds a reference to them) can sit inside a translated unit.
  var INLINE = { EM: 1, B: 1, STRONG: 1, I: 1, A: 1, BR: 1, SMALL: 1, SUP: 1, SUB: 1, U: 1, MARK: 1 };
  var SKIP = 'script,style,noscript,svg,iframe,textarea,code,.logo,.price,.typer,[data-noi18n]';
  var ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];
  var norm = function (s) { return String(s).replace(/\s+/g, ' ').trim(); };
  var done = new WeakMap();     // node -> the translated value we wrote (so our own writes don't loop)

  function skip(el) { return el.closest && el.closest(SKIP); }
  // An element whose content is only text + inline tags (no prices, inputs or skipped bits) is translated as one HTML unit.
  function inlineOnly(el) {            // every element inside is an inline tag (em, b, a, span…) with nothing skipped
    for (var n = el.firstChild; n; n = n.nextSibling)
      if (n.nodeType === 1 && (!INLINE[n.tagName] || n.id || n.className || n.matches(SKIP) || !inlineOnly(n))) return false;
    return true;
  }
  function isUnit(el) {
    if (!el.firstChild || skip(el) || !el.children.length || !/[A-Za-z]/.test(el.textContent)) return false;
    return inlineOnly(el);
  }

  // Walk the page and hand every translatable string to fn(kind, key, node).
  function walk(start, fn) {
    if (start.nodeType === 3) { var t = norm(start.nodeValue); if (t && /[A-Za-z]/.test(t) && !skip(start.parentNode)) fn('text', t, start); return; }
    if (start.nodeType !== 1) return;
    if (start.matches(SKIP) && start.tagName !== 'TEXTAREA') return;
    ATTRS.forEach(function (a) { var v = start.getAttribute(a); if (v && /[A-Za-z]/.test(v)) fn('attr:' + a, norm(v), start); });
    if (start.tagName === 'TEXTAREA') return;            // its placeholder only, never what the visitor typed
    if ((start.tagName === 'INPUT' && /^(submit|button)$/.test(start.type)) && start.value) fn('attr:value', norm(start.value), start);
    if (isUnit(start)) { fn('html', norm(start.innerHTML), start); return; }
    for (var n = start.firstChild; n; n = n.nextSibling) walk(n, fn);
  }

  function apply(node) {
    walk(node, function (kind, key, n) {
      var tr = dict[key];
      if (!tr || done.get(n) === tr + kind) return;
      if (kind === 'text') { var v = n.nodeValue; n.nodeValue = v.match(/^\s*/)[0] + tr + v.match(/\s*$/)[0]; }
      else if (kind === 'html') n.innerHTML = tr;
      else n.setAttribute(kind.slice(5), tr);
      done.set(n, tr + kind);
    });
  }
  function translateHead() {
    var t = dict[norm(document.title)]; if (t) document.title = t;
    var m = document.querySelector('meta[name=description]'); if (m && dict[norm(m.content)]) m.content = dict[norm(m.content)];
  }

  // ---- the switcher button, placed in the header (or floating if a page has none)
  function button() {
    var cur = LANGS.filter(function (l) { return l[0] === lang; })[0];
    var box = document.createElement('div');
    box.className = 'lang';
    box.setAttribute('data-noi18n', '');
    box.innerHTML = '<button type="button" class="lang-btn" aria-haspopup="true" aria-expanded="false" aria-label="Language"><span aria-hidden="true">🌐</span> <b></b></button><ul class="lang-menu" hidden></ul>';
    box.querySelector('b').textContent = cur[2];
    var ul = box.querySelector('ul'), btn = box.querySelector('button');
    LANGS.forEach(function (l) {
      var li = document.createElement('li'), a = document.createElement('button');
      a.type = 'button'; a.lang = l[0]; a.textContent = l[1];
      if (l[0] === lang) a.className = 'on';
      a.onclick = function () { try { localStorage.setItem(KEY, l[0]); } catch (e) {} location.reload(); };
      li.appendChild(a); ul.appendChild(li);
    });
    btn.onclick = function (e) { e.stopPropagation(); ul.hidden = !ul.hidden; btn.setAttribute('aria-expanded', !ul.hidden); };
    document.addEventListener('click', function () { ul.hidden = true; btn.setAttribute('aria-expanded', 'false'); });
    var host = document.querySelector('.nav-inner') || document.querySelector('header');
    if (host) host.appendChild(box); else { box.classList.add('lang-float'); document.body.appendChild(box); }
  }

  window.TVZi18n = {
    lang: lang,
    t: function (s) { return (dict && dict[norm(s)]) || s; },
    // used by the build script to list every string on a page
    collect: function () { var out = {}; walk(document.body, function (k, key) { out[key] = 1; }); out[norm(document.title)] = 1;
      var m = document.querySelector('meta[name=description]'); if (m) out[norm(m.content)] = 1; return Object.keys(out); }
  };

  function ready(fn) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn); else fn(); }
  ready(button);
  if (lang === 'en') return;

  root.lang = lang;
  if (lang === 'ar') root.dir = 'rtl';
  root.classList.add('i18n-wait');                      // hide the English text for a moment instead of flashing it
  var reveal = function () { root.classList.remove('i18n-wait'); };
  setTimeout(reveal, 1500);
  fetch('i18n/' + lang + '.json').then(function (r) { return r.json(); }).then(function (d) {
    dict = {};
    for (var k in d) dict[norm(k)] = d[k];
    ready(function () {
      translateHead();
      apply(document.body);
      reveal();
      document.dispatchEvent(new CustomEvent('tvz:i18n', { detail: lang }));
      new MutationObserver(function (list) {
        list.forEach(function (m) {
          if (m.type === 'characterData') apply(m.target);
          else if (m.type === 'attributes') apply(m.target);
          else m.addedNodes.forEach(function (n) { apply(n.nodeType === 3 && n.parentNode ? n.parentNode : n); });
        });
      }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    });
  }).catch(reveal);
})();
