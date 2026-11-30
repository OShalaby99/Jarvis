// Shopping cart shared by every page: "Add to cart" buttons, the Cart count in the top bar,
// and the cart contents the Get a Quote page shows and checks out. Stored in this browser only.
(function () {
  var KEY = 'tvz-cart';
  var GROUPS = { site: ['launch', 'business', 'signature'], brand: ['starter', 'full'], plan: ['spark', 'amplify', 'dominate'] };
  var groupOf = {};
  Object.keys(GROUPS).forEach(function (g) { GROUPS[g].forEach(function (k) { groupOf[k] = g; }); });

  function get() { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } }
  function set(list) {
    var seen = {}, out = [];
    list.forEach(function (k) { if (k && !seen[k]) { seen[k] = 1; out.push(k); } });
    try { localStorage.setItem(KEY, JSON.stringify(out)); } catch (e) {}
    paint();
    document.dispatchEvent(new CustomEvent('tvz:cart', { detail: out }));
    return out;
  }
  function add(k) {                      // one website / brand / plan at a time: replaces the other choice in its group
    var g = groupOf[k];
    return set(get().filter(function (x) { return !g || groupOf[x] !== g; }).concat([k]));
  }
  function remove(k) { return set(get().filter(function (x) { return x !== k; })); }
  function has(k) { return get().indexOf(k) >= 0; }

  // ---- top-bar Cart link ----
  var nav = document.querySelector('.nav .links');
  var link = null;
  if (nav) {
    link = document.createElement('a');
    link.href = 'get-a-quote.html#cart';
    link.className = 'nav-link cart-link';
    link.innerHTML = 'Cart <span class="cart-count">0</span>';
    nav.appendChild(link);
  }

  // ---- toast ----
  var toast = document.createElement('div');
  toast.className = 'cart-toast';
  toast.setAttribute('role', 'status');
  document.body.appendChild(toast);
  var toastTimer;
  function notify(html) {
    toast.innerHTML = html;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove('show'); }, 3500);
  }

  function paint() {
    var n = get().length;
    if (link) {
      link.querySelector('.cart-count').textContent = n;
      link.classList.toggle('has-items', n > 0);
    }
    document.querySelectorAll('[data-add]').forEach(function (b) {
      var inCart = has(b.dataset.add);
      b.classList.toggle('in-cart', inCart);
      b.textContent = inCart ? 'In cart ✓' : 'Add to cart';
    });
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-add]');
    if (!b) return;
    e.preventDefault();
    var k = b.dataset.add;
    if (has(k)) { remove(k); notify('Removed from cart.'); return; }
    add(k);
    if (window.TVZTrack) TVZTrack('add_to_cart', k);
    notify('Added to cart. <a href="get-a-quote.html#cart">View cart &amp; checkout →</a>');
  });

  window.TVZCart = { get: get, set: set, add: add, remove: remove, has: has };
  paint();
})();
