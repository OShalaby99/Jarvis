// Home page motion + the "Ask us a question" form.
//  - typed headline that cycles through real questions
//  - answers that glide open (one at a time) with a rotating +/×
//  - sections that fade up as they scroll into view, and a "How we work" line that fills as you scroll
(function () {
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- typed headline ----------
  var typer = document.querySelector('.typer-text');
  if (typer) {
    // read the questions fresh each cycle so a translated page types translated questions
    var t = function (s) { return window.TVZi18n ? TVZi18n.t(s) : s; };
    var phrases = [];
    var refresh = function () {
      phrases = [t('anything.')].concat(Array.prototype.map.call(document.querySelectorAll('.faq-q span'), function (s) {
        return s.textContent.replace(/^(how|what|do|can|will)\b/i, function (w) { return w.toLowerCase(); });
      }));
    };
    refresh();
    document.addEventListener('tvz:i18n', function () { refresh(); i = 0; j = 0; deleting = false; if (reduce) typer.textContent = t('anything.'); });
    if (reduce) { typer.textContent = t('anything.'); }
    else {
      var i = 0, j = 0, deleting = false;
      (function tick() {
        if (j === 0 && !deleting) refresh();   // pick up translations as soon as they load
        var p = phrases[i];
        typer.textContent = p.slice(0, j);
        if (!deleting && j < p.length) { j++; return setTimeout(tick, 38 + Math.random() * 40); }
        if (!deleting) { deleting = true; return setTimeout(tick, i === 0 ? 1600 : 2200); }
        if (j > 0) { j--; return setTimeout(tick, 18); }
        deleting = false; i = (i + 1) % phrases.length;
        setTimeout(tick, 280);
      })();
    }
  }

  // ---------- accordion ----------
  var items = document.querySelectorAll('.faq-item');
  items.forEach(function (item) {
    var btn = item.querySelector('.faq-q');
    btn.addEventListener('click', function () {
      var open = !item.classList.contains('open');
      items.forEach(function (o) { o.classList.remove('open'); o.querySelector('.faq-q').setAttribute('aria-expanded', 'false'); });
      if (open) { item.classList.add('open'); btn.setAttribute('aria-expanded', 'true'); }
    });
  });

  // ---------- reveal on scroll (FAQ items stagger in) ----------
  var revealables = document.querySelectorAll('.reveal, .faq-item');
  document.querySelectorAll('.faq-item').forEach(function (el, k) { el.style.transitionDelay = (k * 70) + 'ms'; });
  if ('IntersectionObserver' in window && !reduce) {
    document.documentElement.classList.add('motion');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' });
    revealables.forEach(function (el) { io.observe(el); });
  }

  // ---------- "How we work" progress line ----------
  var line = document.getElementById('how-line');
  if (line) {
    var steps = line.querySelectorAll('.how-step');
    var onScroll = function () {
      var r = line.getBoundingClientRect(), vh = window.innerHeight;
      var p = Math.min(1, Math.max(0, (vh * 0.75 - r.top) / r.height));
      line.style.setProperty('--progress', p);
      steps.forEach(function (s) { var sr = s.getBoundingClientRect(); s.classList.toggle('done', sr.top < vh * 0.75); });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    onScroll();
  }

  // ---------- ask a question ----------
  var form = document.getElementById('ask-form');
  if (form) {
    var msg = form.querySelector('.ask-msg');
    var show = function (text, ok) { msg.textContent = text; msg.className = 'ask-msg ' + (ok ? 'ok' : 'err'); msg.hidden = false; };
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var f = form.elements;
      form.querySelectorAll('input,textarea').forEach(function (i) { i.classList.remove('invalid'); });
      var bad = function (el, text) { el.classList.add('invalid'); el.focus(); show(text, false); };
      if (!f.name.value.trim()) return bad(f.name, 'Please enter your name.');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(f.email.value.trim())) return bad(f.email, 'Please enter a valid email so we can answer you.');
      if (f.question.value.trim().length < 5) return bad(f.question, 'Please type your question.');
      var btn = form.querySelector('button');
      btn.disabled = true; btn.textContent = 'Sending…';
      fetch('/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: f.name.value, email: f.email.value, business: f.business.value, question: f.question.value, page: location.pathname }) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          if (res.ok) { form.reset(); show('Thanks! Your question is in. We\'ll email you within one business day.', true); }
          else if (res.d.code === 'database_not_connected') show('Questions open soon. Email us at realomarmohamed@gmail.com in the meantime.', false);
          else show(res.d.error || 'Something went wrong. Please try again.', false);
        })
        .catch(function () { show('Could not send your question. Please try again or email realomarmohamed@gmail.com.', false); })
        .then(function () { btn.disabled = false; btn.textContent = 'Send question'; });
    });
  }
})();
