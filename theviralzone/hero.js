// Animated hero scene: keeps the 2100×900 stage fully visible at any width, and runs the small
// live details (order cards cycling, hearts, like counter, visitor count). CSS does the rest.
(function () {
  var hs = document.querySelector('.hs');
  if (!hs) return;
  var stage = hs.querySelector('.hs-stage');
  var W = 2100, H = 900;

  function fit() {
    var s = hs.clientWidth / W;
    stage.style.transform = 'scale(' + s + ')';
    hs.style.height = (H * s) + 'px';
  }
  fit();
  if ('ResizeObserver' in window) new ResizeObserver(fit).observe(hs); else window.addEventListener('resize', fit);

  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) { hs.classList.add('hs-still'); return; }

  // start when the scene is on screen
  var started = false;
  function start() {
    if (started) return; started = true;
    hs.classList.add('hs-play');

    // count visitors up
    var c = hs.querySelector('.hs-count'), to = +c.dataset.to, t0 = performance.now();
    (function step(t) {
      var p = Math.min(1, (t - t0) / 1800), e = 1 - Math.pow(1 - p, 3);
      c.textContent = Math.round(to * e).toLocaleString('en');
      if (p < 1) requestAnimationFrame(step);
    })(t0);

    // cycle new orders
    var orders = hs.querySelectorAll('.hs-order'), k = 0;
    setInterval(function () {
      orders[k].classList.remove('on'); orders[k].classList.add('out');
      var prev = orders[k];
      setTimeout(function () { prev.classList.remove('out'); }, 600);
      k = (k + 1) % orders.length;
      orders[k].classList.add('on');
    }, 3200);

    // hearts + like counter
    var hearts = hs.querySelector('.hs-hearts'), likes = hs.querySelector('.hs-likes'), n = 48.2;
    setInterval(function () {
      var h = document.createElement('i');
      h.style.left = (Math.random() * 40) + 'px';
      h.style.animationDuration = (1.6 + Math.random()) + 's';
      hearts.appendChild(h);
      setTimeout(function () { h.remove(); }, 2800);
      n += 0.1; likes.textContent = n.toFixed(1) + 'K';
    }, 650);
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es, o) { if (es[0].isIntersecting) { start(); o.disconnect(); } }, { threshold: 0.2 }).observe(hs);
  } else start();
})();
