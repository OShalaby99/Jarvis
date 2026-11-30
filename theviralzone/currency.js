// Shows every element with data-usd in the visitor's chosen currency.
// Rates: USD -> currency, from central bank / bank quotes on 27–30 Nov 2026. Update here when they move.
(function () {
  var RATES = { USD: 1, AED: 3.6725, EGP: 54.6, GBP: 0.764, EUR: 0.912 };
  var STEP = { USD: 1, AED: 5, EGP: 50, GBP: 5, EUR: 5 };   // round to friendly numbers
  var cur = 'USD';
  // Every visit starts in USD; a currency picked during the visit carries across pages until the tab is closed.
  try { localStorage.removeItem('tvz-cur'); var saved = sessionStorage.getItem('tvz-cur'); if (RATES[saved]) cur = saved; } catch (e) {}

  function convert(usd, c) {
    var step = usd < 100 ? 1 : STEP[c];
    return Math.round((usd * RATES[c]) / step) * step;
  }
  function format(amount, c) {
    return new Intl.NumberFormat('en', { style: 'currency', currency: c, maximumFractionDigits: 0, currencyDisplay: c === 'USD' || c === 'GBP' || c === 'EUR' ? 'symbol' : 'code' }).format(amount);
  }
  function render() {
    document.querySelectorAll('[data-usd].price').forEach(function (el) {
      el.textContent = format(convert(+el.dataset.usd, cur), cur);
    });
    document.querySelectorAll('.currency button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.cur === cur);
      b.setAttribute('aria-pressed', b.dataset.cur === cur);
    });
    document.dispatchEvent(new CustomEvent('tvz:currency', { detail: cur }));
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('.currency button');
    if (!b) return;
    cur = b.dataset.cur;
    try { sessionStorage.setItem('tvz-cur', cur); } catch (err) {}
    render();
  });
  window.TVZ = { RATES: RATES, convert: convert, format: format, current: function () { return cur; } };
  render();
})();
