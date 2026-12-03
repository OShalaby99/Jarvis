// Country picker for phone fields: <input name="phone" data-intl>. Shows a flag + dialling code button,
// a searchable country list, and stores the full number (e.g. +201001234567) in input.dataset.full.
(function () {
  // ISO code, name, dialling code
  var C = ("AF|Afghanistan|93,AL|Albania|355,DZ|Algeria|213,AD|Andorra|376,AO|Angola|244,AR|Argentina|54,AM|Armenia|374," +
    "AU|Australia|61,AT|Austria|43,AZ|Azerbaijan|994,BS|Bahamas|1,BH|Bahrain|973,BD|Bangladesh|880,BB|Barbados|1,BY|Belarus|375," +
    "BE|Belgium|32,BZ|Belize|501,BJ|Benin|229,BT|Bhutan|975,BO|Bolivia|591,BA|Bosnia and Herzegovina|387,BW|Botswana|267," +
    "BR|Brazil|55,BN|Brunei|673,BG|Bulgaria|359,BF|Burkina Faso|226,BI|Burundi|257,KH|Cambodia|855,CM|Cameroon|237,CA|Canada|1," +
    "CV|Cape Verde|238,CF|Central African Republic|236,TD|Chad|235,CL|Chile|56,CN|China|86,CO|Colombia|57,KM|Comoros|269," +
    "CG|Congo|242,CD|Congo (DRC)|243,CR|Costa Rica|506,CI|Côte d'Ivoire|225,HR|Croatia|385,CU|Cuba|53,CY|Cyprus|357," +
    "CZ|Czechia|420,DK|Denmark|45,DJ|Djibouti|253,DM|Dominica|1,DO|Dominican Republic|1,EC|Ecuador|593,EG|Egypt|20," +
    "SV|El Salvador|503,GQ|Equatorial Guinea|240,ER|Eritrea|291,EE|Estonia|372,SZ|Eswatini|268,ET|Ethiopia|251,FJ|Fiji|679," +
    "FI|Finland|358,FR|France|33,GA|Gabon|241,GM|Gambia|220,GE|Georgia|995,DE|Germany|49,GH|Ghana|233,GR|Greece|30," +
    "GD|Grenada|1,GT|Guatemala|502,GN|Guinea|224,GY|Guyana|592,HT|Haiti|509,HN|Honduras|504,HK|Hong Kong|852,HU|Hungary|36," +
    "IS|Iceland|354,IN|India|91,ID|Indonesia|62,IR|Iran|98,IQ|Iraq|964,IE|Ireland|353,IL|Israel|972,IT|Italy|39,JM|Jamaica|1," +
    "JP|Japan|81,JO|Jordan|962,KZ|Kazakhstan|7,KE|Kenya|254,KW|Kuwait|965,KG|Kyrgyzstan|996,LA|Laos|856,LV|Latvia|371," +
    "LB|Lebanon|961,LS|Lesotho|266,LR|Liberia|231,LY|Libya|218,LI|Liechtenstein|423,LT|Lithuania|370,LU|Luxembourg|352," +
    "MO|Macao|853,MG|Madagascar|261,MW|Malawi|265,MY|Malaysia|60,MV|Maldives|960,ML|Mali|223,MT|Malta|356,MR|Mauritania|222," +
    "MU|Mauritius|230,MX|Mexico|52,MD|Moldova|373,MC|Monaco|377,MN|Mongolia|976,ME|Montenegro|382,MA|Morocco|212," +
    "MZ|Mozambique|258,MM|Myanmar|95,NA|Namibia|264,NP|Nepal|977,NL|Netherlands|31,NZ|New Zealand|64,NI|Nicaragua|505," +
    "NE|Niger|227,NG|Nigeria|234,MK|North Macedonia|389,NO|Norway|47,OM|Oman|968,PK|Pakistan|92,PS|Palestine|970," +
    "PA|Panama|507,PG|Papua New Guinea|675,PY|Paraguay|595,PE|Peru|51,PH|Philippines|63,PL|Poland|48,PT|Portugal|351," +
    "PR|Puerto Rico|1,QA|Qatar|974,RO|Romania|40,RU|Russia|7,RW|Rwanda|250,SA|Saudi Arabia|966,SN|Senegal|221,RS|Serbia|381," +
    "SC|Seychelles|248,SL|Sierra Leone|232,SG|Singapore|65,SK|Slovakia|421,SI|Slovenia|386,SO|Somalia|252,ZA|South Africa|27," +
    "KR|South Korea|82,SS|South Sudan|211,ES|Spain|34,LK|Sri Lanka|94,SD|Sudan|249,SR|Suriname|597,SE|Sweden|46," +
    "CH|Switzerland|41,SY|Syria|963,TW|Taiwan|886,TJ|Tajikistan|992,TZ|Tanzania|255,TH|Thailand|66,TG|Togo|228," +
    "TT|Trinidad and Tobago|1,TN|Tunisia|216,TR|Türkiye|90,TM|Turkmenistan|993,UG|Uganda|256,UA|Ukraine|380," +
    "AE|United Arab Emirates|971,GB|United Kingdom|44,US|United States|1,UY|Uruguay|598,UZ|Uzbekistan|998,VE|Venezuela|58," +
    "VN|Vietnam|84,YE|Yemen|967,ZM|Zambia|260,ZW|Zimbabwe|263").split(',').map(function (s) {
      var p = s.split('|'); return { iso: p[0], name: p[1], dial: p[2] };
    });
  var byIso = {}; C.forEach(function (c) { byIso[c.iso] = c; });
  var flag = function (iso) { return iso.replace(/./g, function (ch) { return String.fromCodePoint(127397 + ch.charCodeAt(0)); }); };

  function guess() {
    try {
      var tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      var TZ = { 'Africa/Cairo': 'EG', 'Asia/Dubai': 'AE', 'Asia/Riyadh': 'SA', 'Europe/London': 'GB', 'Asia/Qatar': 'QA', 'Asia/Kuwait': 'KW' };
      if (TZ[tz]) return TZ[tz];
      if (/^America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit)/.test(tz)) return 'US';
    } catch (e) {}
    var m = (navigator.language || '').match(/-([A-Z]{2})$/i);
    return m && byIso[m[1].toUpperCase()] ? m[1].toUpperCase() : 'US';
  }

  document.querySelectorAll('input[data-intl]').forEach(function (input) {
    var current = byIso.US;                       // always start on the United States (+1)
    var wrap = document.createElement('div');
    wrap.className = 'intl';
    input.parentNode.insertBefore(wrap, input);
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'intl-btn';
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.setAttribute('aria-label', 'Country code');
    wrap.appendChild(btn);
    wrap.appendChild(input);
    var panel = document.createElement('div');
    panel.className = 'intl-panel';
    panel.hidden = true;
    panel.innerHTML = '<input type="search" class="intl-search" placeholder="Search country or code" aria-label="Search countries"><ul role="listbox"></ul>';
    wrap.appendChild(panel);
    var search = panel.querySelector('input'), list = panel.querySelector('ul');

    function paint() {
      btn.innerHTML = '<span class="intl-flag"></span><span class="intl-dial"></span><span class="intl-caret" aria-hidden="true">▾</span>';
      btn.children[0].textContent = flag(current.iso);
      btn.children[1].textContent = '+' + current.dial;
      btn.title = current.name;
      sync();
    }
    function sync() {
      var digits = input.value.replace(/[^\d]/g, '').replace(/^0+/, '');   // drop the trunk 0 (e.g. 010… → 10…)
      input.dataset.full = digits ? '+' + current.dial + digits : '';
      input.dataset.country = current.iso;
    }
    function render(q) {
      q = (q || '').toLowerCase().replace(/^\+/, '');
      list.innerHTML = '';
      C.filter(function (c) { return !q || c.name.toLowerCase().indexOf(q) >= 0 || c.dial.indexOf(q) === 0 || c.iso.toLowerCase() === q; })
        .forEach(function (c) {
          var li = document.createElement('li');
          li.setAttribute('role', 'option');
          li.tabIndex = -1;
          if (c === current) li.className = 'on';
          li.innerHTML = '<span class="intl-flag"></span><span class="intl-name"></span><span class="intl-code"></span>';
          li.children[0].textContent = flag(c.iso);
          li.children[1].textContent = c.name;
          li.children[2].textContent = '+' + c.dial;
          li.onclick = function () { current = c; close(); paint(); input.focus(); };
          li.onkeydown = function (e) { if (e.key === 'Enter') li.onclick(); };
          list.appendChild(li);
        });
    }
    function open() { panel.hidden = false; search.value = ''; render(''); search.focus(); var on = list.querySelector('.on'); if (on) on.scrollIntoView({ block: 'center' }); }
    function close() { panel.hidden = true; }
    btn.onclick = function () { panel.hidden ? open() : close(); };
    search.oninput = function () { render(search.value); };
    search.onkeydown = function (e) {
      if (e.key === 'Escape') { close(); btn.focus(); }
      if (e.key === 'Enter') { e.preventDefault(); var first = list.querySelector('li'); if (first) first.onclick(); }
      if (e.key === 'ArrowDown') { e.preventDefault(); var f = list.querySelector('li'); if (f) f.focus(); }
    };
    document.addEventListener('click', function (e) { if (!wrap.contains(e.target)) close(); });
    input.addEventListener('input', sync);
    paint();
  });
})();
