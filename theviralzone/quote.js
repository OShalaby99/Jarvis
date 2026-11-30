// Get a Quote: totals the selected services in the chosen currency and builds a WhatsApp message.
(function () {
  var form = document.querySelector('.quote-form');
  if (!form) return;
  var WA = 'https://wa.me/201028060467?text=';

  function update() {
    var cur = TVZ.current(), once = 0, monthly = 0, lines = [];
    form.querySelectorAll('input:checked').forEach(function (i) {
      var usd = +i.dataset.usd;
      if (!usd) return;
      var amount = TVZ.convert(usd, cur);
      var isMonthly = i.dataset.type === 'monthly';
      if (isMonthly) monthly += amount; else once += amount;
      lines.push({ label: i.dataset.label, text: TVZ.format(amount, cur) + (isMonthly ? '/mo' : '') });
    });
    document.getElementById('sum-once').textContent = TVZ.format(once, cur);
    document.getElementById('sum-month').textContent = TVZ.format(monthly, cur) + (monthly ? '/mo' : '');
    var ul = document.getElementById('sum-items');
    ul.innerHTML = lines.length ? '' : '<li class="muted">Pick at least one service.</li>';
    lines.forEach(function (l) {
      var li = document.createElement('li');
      li.innerHTML = '<span></span><b></b>';
      li.firstChild.textContent = l.label;
      li.lastChild.textContent = l.text;
      ul.appendChild(li);
    });
    var msg = 'Hi TheViralZone, I\'d like a quote for:\n' +
      (lines.length ? lines.map(function (l) { return '• ' + l.label + ' (' + l.text + ')'; }).join('\n') : '• (not sure yet, let\'s talk)') +
      '\n\nEstimate: ' + TVZ.format(once, cur) + ' one-time' + (monthly ? ' + ' + TVZ.format(monthly, cur) + '/month' : '') +
      '\nCurrency: ' + cur;
    document.getElementById('send-quote').href = WA + encodeURIComponent(msg);
  }
  form.addEventListener('change', update);
  document.addEventListener('tvz:currency', update);
  update();
})();
