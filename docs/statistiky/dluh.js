'use strict';

// Velký graf na přehledu statistik: vývoj jednoho klíčového ukazatele pro zvolený stát,
// volitelně proti mediánu EU27 nebo druhému státu. Stav žije v hashi stránky (klíče pr-…).
// Data: data/v1/index.json → jediný srovnávací soubor zvoleného ukazatele (všechny státy a roky).
(() => {
  const G = typeof StatGrafy === 'undefined' ? null : StatGrafy;
  const chart = document.getElementById('debt-chart');
  if (!chart || !G) return;
  const $ = (id) => document.getElementById(id);
  const {L, locale, procento} = StatJazyk;
  const base = new URL('data/v1/', StatJazyk.koren);
  const EU = StatVyber.eu;
  const MIN_MEDIAN = 14; // medián EU27 kreslíme, jen když známe údaj většiny členů
  const NAMES = Object.fromEntries(('BE:Belgie|BG:Bulharsko|CZ:Česko|DK:Dánsko|EE:Estonsko|FI:Finsko|FR:Francie|HR:Chorvatsko|IE:Irsko|IT:Itálie|CY:Kypr|LT:Litva|LV:Lotyšsko|LU:Lucembursko|HU:Maďarsko|MT:Malta|DE:Německo|NL:Nizozemsko|PL:Polsko|PT:Portugalsko|AT:Rakousko|RO:Rumunsko|EL:Řecko|SK:Slovensko|SI:Slovinsko|ES:Španělsko|SE:Švédsko|IS:Island|NO:Norsko|CH:Švýcarsko|GB:Spojené království|US:USA|JP:Japonsko|CA:Kanada|AU:Austrálie|KR:Jižní Korea|MX:Mexiko|NZ:Nový Zéland|IL:Izrael|CL:Chile|CO:Kolumbie|CR:Kostarika|TR:Turecko|ZA:Jihoafrická republika|TH:Thajsko|AE:Spojené arabské emiráty|AL:Albánie|CN:Čína|ID:Indonésie|PH:Filipíny|UZ:Uzbekistán|SA:Saúdská Arábie|IN:Indie|PK:Pákistán|VN:Vietnam|MY:Malajsie|AF:Afghánistán|AO:Angola|AD:Andorra|AR:Argentina|AM:Arménie|AZ:Ázerbájdžán|BI:Burundi|BJ:Benin|BF:Burkina Faso|BD:Bangladéš|BA:Bosna a Hercegovina|BY:Bělorusko|BZ:Belize|BO:Bolívie|BR:Brazílie|BT:Bhútán|BW:Botswana|CF:Středoafrická republika|CI:Pobřeží slonoviny|CM:Kamerun|CD:Demokratická republika Kongo|CG:Konžská republika|DJ:Džibutsko|DZ:Alžírsko|EC:Ekvádor|EG:Egypt|ER:Eritrea|ET:Etiopie|GA:Gabon|GE:Gruzie|GH:Ghana|GN:Guinea|GM:Gambie|GW:Guinea-Bissau|GQ:Rovníková Guinea|GT:Guatemala|GY:Guyana|HN:Honduras|IR:Írán|IQ:Irák|JO:Jordánsko|KZ:Kazachstán|KE:Keňa|KG:Kyrgyzstán|KH:Kambodža|KW:Kuvajt|LA:Laos|LB:Libanon|LR:Libérie|LY:Libye|LI:Lichtenštejnsko|LS:Lesotho|MA:Maroko|MC:Monako|MD:Moldavsko|MK:Severní Makedonie|ML:Mali|MM:Myanmar|ME:Černá Hora|MN:Mongolsko|MZ:Mosambik|MR:Mauritánie|MW:Malawi|NA:Namibie|NE:Niger|NG:Nigérie|NI:Nikaragua|NP:Nepál|OM:Omán|PA:Panama|PE:Peru|KP:Severní Korea|PY:Paraguay|QA:Katar|RU:Rusko|RW:Rwanda|SD:Súdán|SN:Senegal|SL:Sierra Leone|SV:Salvador|SM:San Marino|SO:Somálsko|RS:Srbsko|SS:Jižní Súdán|SR:Surinam|SZ:Eswatini|SY:Sýrie|TD:Čad|TG:Togo|TJ:Tádžikistán|TM:Turkmenistán|TN:Tunisko|TZ:Tanzanie|UG:Uganda|UA:Ukrajina|UY:Uruguay|VE:Venezuela|YE:Jemen|ZM:Zambie|ZW:Zimbabwe')
    .split('|').map((pair) => pair.split(':')).map(([code, name]) => [code, StatJazyk.stat(code, name)]));
  const WDI = (code) => ({provider:L('Světová banka', 'World Bank'), url:'https://data.worldbank.org/indicator/' + code});
  const EDP = {provider:'Eurostat', url:'https://ec.europa.eu/eurostat/databrowser/view/gov_10dd_edpt1/default/table?lang=en'};
  const WEO = {provider:L('MMF', 'IMF'), url:'https://data.imf.org/en/datasets/IMF.RES:WEO'};
  // Klíčové ukazatele (názvy, jednotky a definice podle katalogu dat).
  const ITEMS = [
    {code:'dluh-hdp', topic:'dluh', name:L('Hrubý veřejný dluh', 'Gross public debt'), unit:L('% HDP', '% of GDP'), source:(eu) => eu ? EDP : WEO,
      lead:L('Dluh vládních institucí na konci roku v procentech HDP.', 'General government debt at the end of the year as a percentage of GDP.')},
    {code:'saldo-hdp', topic:'dluh', name:L('Saldo veřejných financí', 'General government balance'), unit:L('% HDP', '% of GDP'), source:(eu) => eu ? EDP : WEO,
      lead:L('Přebytek nebo schodek vládních institucí za rok v procentech HDP.', 'General government surplus or deficit for the year as a percentage of GDP.')},
    {code:'hdp-obyvatele', topic:'ekonomika', name:L('HDP na obyvatele v paritě kupní síly', 'GDP per capita, PPP'), unit:L('mezinárodní $', 'international $'), source:() => WDI('NY.GDP.PCAP.PP.KD'),
      lead:L('Produkce na jednoho obyvatele ve stálých mezinárodních dolarech roku 2021.', 'Output per person in constant 2021 international dollars.')},
    {code:'rust-hdp', topic:'ekonomika', name:L('Reálný růst HDP', 'Real GDP growth'), unit:'%', source:() => WDI('NY.GDP.MKTP.KD.ZG'),
      lead:L('Meziroční změna objemu hrubého domácího produktu ve stálých cenách.', 'Annual change in the volume of gross domestic product at constant prices.')},
    {code:'inflace', topic:'ekonomika', name:L('Inflace', 'Inflation'), unit:'%', source:() => WDI('FP.CPI.TOTL.ZG'),
      lead:L('Roční změna cen spotřebního koše v procentech.', 'Annual change in consumer prices in per cent.')},
    {code:'nezamestnanost', topic:'prace', name:L('Míra nezaměstnanosti', 'Unemployment rate'), unit:L('% pracovní síly', '% of the labour force'), source:() => WDI('SL.UEM.TOTL.ZS'),
      lead:L('Podíl pracovní síly bez zaměstnání, která práci hledá a může nastoupit.', 'Share of the labour force that is without work, looking for a job and available to start.')},
    {code:'doziti', topic:'zdravi', name:L('Naděje dožití při narození', 'Life expectancy at birth'), unit:L('let', 'years'), source:() => WDI('SP.DYN.LE00.IN'),
      lead:L('Počet let, kterých by se v průměru dožil novorozenec při úmrtnosti daného roku.', 'Average number of years a newborn would live if mortality stayed as it was in that year.')},
    {code:'seniori', topic:'demografie', name:L('Obyvatelé ve věku 65 a více let', 'Population aged 65 and over'), unit:L('% obyvatel', '% of the population'), source:() => WDI('SP.POP.65UP.TO.ZS'),
      lead:L('Podíl lidí ve věku nejméně 65 let na celkovém počtu obyvatel.', 'Share of the total population aged 65 or over.')},
    {code:'plodnost', topic:'demografie', name:L('Počet dětí na ženu', 'Children per woman'), unit:L('dětí na ženu', 'children per woman'), source:() => WDI('SP.DYN.TFRT.IN'),
      lead:L('Průměrný počet dětí na ženu při zachování měr plodnosti podle věku z daného roku.', 'Average number of children per woman if age-specific fertility rates stayed as they were in that year.')},
    {code:'co2', topic:'prostredi', name:L('Emise CO₂ na obyvatele', 'CO₂ emissions per capita'), unit:'t CO₂', source:() => WDI('EN.GHG.CO2.PC.CE.AR5'),
      lead:L('Roční emise oxidu uhličitého na území země na jednoho obyvatele, v tunách.', 'Annual carbon dioxide emissions within the country per person, in tonnes.')},
    {code:'hdi', topic:'spolecnost', name:L('Index lidského rozvoje', 'Human Development Index'), unit:'', source:() => ({provider:L('OSN (UNDP)', 'UN (UNDP)'), url:'https://hdr.undp.org/data-center'}),
      lead:L('Souhrnný index dlouhého a zdravého života, vzdělání a životní úrovně (0–1).', 'Composite index of a long and healthy life, education and standard of living (0–1).')}
  ];
  const DEFAULT = {ukazatel:'dluh-hdp', stat:'CZ'};
  const COLORS = {primary:'#88e9ff', peer:'#ffb27a', median:'#dce8ff'};

  // ---------- Formátování ----------
  const fmt = [0, 1, 2, 3].map((d) => new Intl.NumberFormat(locale, {minimumFractionDigits:0, maximumFractionDigits:d}));
  const digits = (v) => { const a = Math.abs(v); return a === 0 ? 0 : a < 1 ? 3 : a < 10 ? 2 : a < 1000 ? 1 : 0; };
  const percentUnit = (item) => item.unit.startsWith('%');
  const number = (v) => fmt[digits(v)].format(v);
  const value = (v, item) => v == null ? '—' : percentUnit(item) ? number(v) + L(' %', '%') : item.unit ? number(v) + ' ' + item.unit : number(v);
  const diff = (d, item) => (d > 0 ? '+' : d < 0 ? '−' : '') + number(Math.abs(d)) + (percentUnit(item) ? L(' p. b.', ' pp') : item.unit ? ' ' + item.unit : '');
  const tick = (v, item) => G.popisOsy(v) + (percentUnit(item) ? L(' %', '%') : '');

  // ---------- Stav v adrese ----------
  const params = () => new URLSearchParams(location.hash.slice(1));
  // Stát z adresy; adresa bez voleb grafu ukáže stát naposledy zvolený na webu, jinak Česko.
  function state(p = params()) {
    const custom = [...p.keys()].some((k) => k.startsWith('pr-'));
    const posledni = window.StatNavigace?.posledniStat();
    const item = ITEMS.find((i) => i.code === p.get('pr-ukazatel')) || ITEMS[0];
    const stat = NAMES[p.get('pr-stat')] ? p.get('pr-stat') : !custom && NAMES[posledni] ? posledni : DEFAULT.stat;
    const raw = p.get('pr-porovnat');
    const peer = raw === 'nic' ? 'nic' : NAMES[raw] && raw !== stat ? raw : 'eu';
    return {item, stat, peer, zero:p.get('pr-osa') === 'nula', custom};
  }
  // Adresa nese stát, jen když by z ní bez něj vyšel jiný.
  function hashFor(p, stat) {
    p.delete('pr-stat');
    if (state(p).stat !== stat) p.set('pr-stat', stat);
    return p.toString();
  }
  function setState(changes) {
    const p = params(), stat = changes['pr-stat'] || state().stat;
    for (const [key, v] of Object.entries(changes)) {
      if (v == null || v === '') p.delete(key); else p.set(key, v);
    }
    const hash = hashFor(p, stat);
    if (hash) location.hash = hash;
    else { history.pushState(null, '', location.pathname + location.search); render(); }
  }

  // ---------- Data ----------
  let indexRequest;
  const files = new Map();
  async function json(url, options) {
    const response = await fetch(url, options);
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return response.json();
  }
  function load(code) {
    if (!files.has(code)) {
      // Úvodní stránka čte stejný index (uvod.js), proto se sdílí jedna žádost.
      indexRequest ||= (window.statistikyIndex ||= json(new URL('index.json', base), {cache:'no-cache'}))
        .catch((e) => { indexRequest = window.statistikyIndex = null; throw e; });
      files.set(code, indexRequest.then((index) => {
        if (!index.indicators?.[code]) throw new Error('Chybí ukazatel ' + code);
        return json(new URL(index.indicators[code], base));
      }).catch((e) => { files.delete(code); throw e; }));
    }
    return files.get(code);
  }
  const years = (file) => Object.keys(file.years).filter((y) => /^\d{4}$/.test(y)).sort();
  function series(file, geo) {
    return years(file).map((y) => {
      const [v, flags = ''] = file.years[y][geo] || [];
      return Number.isFinite(v) ? {year:Number(y), value:v, flags} : null;
    }).filter(Boolean);
  }
  function medianSeries(file) {
    return years(file).map((y) => {
      const values = EU.map((geo) => file.years[y][geo]?.[0]).filter(Number.isFinite).sort((a, b) => a - b);
      const n = values.length;
      if (n < MIN_MEDIAN) return null;
      return {year:Number(y), value:(values[Math.floor(n / 2)] + values[Math.floor((n - 1) / 2)]) / 2, n};
    }).filter(Boolean);
  }
  const hasData = (file, geo) => years(file).some((y) => Number.isFinite(file.years[y][geo]?.[0]));

  // ---------- Ovládání ----------
  const countries = Object.entries(NAMES).sort((a, b) => a[1].localeCompare(b[1], locale));
  function select(id, label, options, current) {
    const wrap = document.createElement('label');
    wrap.className = 'pr-pole';
    const s = document.createElement('select');
    s.id = id;
    for (const o of options) s.append(o);
    s.value = current;
    wrap.append(label, s);
    return wrap;
  }
  function countryOptions(file, exclude) {
    const groups = [[L('Evropská unie', 'European Union'), countries.filter(([c]) => EU.includes(c))], [L('Další státy', 'Other countries'), countries.filter(([c]) => !EU.includes(c))]];
    return groups.map(([label, list]) => {
      const g = document.createElement('optgroup');
      g.label = label;
      for (const [code, name] of list) {
        const empty = file && !hasData(file, code);
        const o = new Option(name + (empty ? L(' · bez údajů', ' · no data') : ''), code);
        o.disabled = code === exclude || empty;
        g.append(o);
      }
      return g;
    });
  }
  let built = false;
  function controls(s, file) {
    const box = $('pr-ovladani');
    if (!built) {
      built = true;
      const axis = document.createElement('div');
      axis.className = 'pr-pole pr-osa';
      axis.setAttribute('role', 'group');
      axis.setAttribute('aria-label', L('Svislá osa', 'Vertical axis'));
      axis.append(Object.assign(document.createElement('span'), {textContent:L('Osa', 'Axis')}));
      for (const [v, label, title] of [[null, L('Podle dat', 'Fit to data'), L('Osa podle rozsahu hodnot', 'Axis fitted to the range of values')], ['nula', L('Od nuly', 'From zero'), L('Osa vždy zahrne nulu', 'Axis always includes zero')]]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.title = title;
        b.dataset.osa = v || '';
        b.onclick = () => setState({'pr-osa':v});
        axis.append(b);
      }
      box.replaceChildren(select('pr-ukazatel', L('Ukazatel', 'Indicator'), ITEMS.map((i) => new Option(i.name, i.code)), s.item.code),
        select('pr-stat', L('Stát', 'Country'), [], s.stat), select('pr-porovnat', L('Porovnat s', 'Compare with'), [], s.peer), axis);
      $('pr-ukazatel').onchange = (e) => setState({'pr-ukazatel':e.target.value === DEFAULT.ukazatel ? null : e.target.value});
      $('pr-stat').onchange = (e) => {
        const code = e.target.value, peer = state().peer;
        setState({'pr-stat':code, 'pr-porovnat':peer === code ? null : params().get('pr-porovnat')});
      };
      $('pr-porovnat').onchange = (e) => setState({'pr-porovnat':e.target.value === 'eu' ? null : e.target.value});
      box.hidden = false;
    }
    $('pr-ukazatel').value = s.item.code;
    $('pr-stat').replaceChildren(...countryOptions(file));
    $('pr-stat').value = s.stat;
    $('pr-porovnat').replaceChildren(new Option(L('Medián EU27', 'EU27 median'), 'eu'), new Option(L('Bez porovnání', 'No comparison'), 'nic'), ...countryOptions(file, s.stat));
    $('pr-porovnat').value = s.peer;
    StatVyber.pripoj($('pr-stat'), L('Stát', 'Country'));
    StatVyber.pripoj($('pr-porovnat'), L('Porovnat s', 'Compare with'));
    for (const b of box.querySelectorAll('[data-osa]')) b.setAttribute('aria-pressed', String((b.dataset.osa === 'nula') === s.zero));
  }

  // ---------- Kreslení ----------
  let current = null; // poslední vykreslený model (pro překreslení při změně šířky)
  const svg = G.svg;

  function path(points, x, y) {
    return points.map((p, i) => {
      const joined = i > 0 && points[i - 1].year === p.year - 1 && !p.flags?.includes('b');
      return (joined ? 'L' : 'M') + x(p.year).toFixed(1) + ' ' + y(p.value).toFixed(1);
    }).join(' ');
  }

  function draw(model) {
    current = model;
    const {item, lines} = model;
    const width = Math.max(260, Math.round(chart.clientWidth || 320));
    const compact = width < 560;
    const height = compact ? Math.round(Math.max(230, Math.min(300, width * .68))) : Math.round(Math.max(280, Math.min(400, width * .33)));
    const all = lines.flatMap((l) => l.points);
    const yearsAll = all.map((p) => p.year);
    const y0 = Math.min(...yearsAll), y1 = Math.max(...yearsAll);
    const values = all.map((p) => p.value);
    const top = 26, bottom = height - 32;
    const y = G.linearni(Math.min(...values), Math.max(...values), [bottom, top], {pocet:compact ? 4 : 5, nula:model.zero, rezerva:.06});
    const labels = y.znacky.map((v) => tick(v, item));
    const left = Math.round(Math.max(...labels.map((t) => t.length)) * 7.9 + 14);
    const right = width - (compact ? 10 : 18);
    const x = (year) => y0 === y1 ? (left + right) / 2 : left + (year - y0) / (y1 - y0) * (right - left);

    const root = svg('svg', {viewBox:'0 0 ' + width + ' ' + height, width, height, class:'pr-graf', tabindex:'0', role:'img',
      'aria-roledescription':L('interaktivní graf', 'interactive chart'),
      'aria-label':item.name + ' · ' + lines.map((l) => l.name).join(', ') + L('. Šipkami vlevo a vpravo procházejte roky.', '. Use the left and right arrow keys to move between years.')});
    root.append(svg('desc', {}, lines.map((l) => l.name + ': ' + l.points.map((p) => p.year + ' ' + value(p.value, item)).join(', ')).join('. ')));
    const grid = svg('g', {class:'grid-y', 'aria-hidden':'true'});
    y.znacky.forEach((v, i) => {
      const cy = y(v);
      grid.append(svg('line', {class:v === 0 && y.znacky[0] < 0 ? 'grid zero' : 'grid', x1:left, x2:right, y1:cy, y2:cy}),
        svg('text', {x:left - 8, y:cy + 4.5, 'text-anchor':'end'}, labels[i]));
    });
    const span = y1 - y0, room = (right - left) / Math.max(1, span);
    const step = [1, 2, 3, 5].find((s) => room * s >= (compact ? 44 : 52)) || 5;
    for (let year = y0; year <= y1; year++) {
      if ((year - y0) % step && year !== y1) continue;
      if (year !== y1 && year !== y0 && y1 - year < step && (y1 - year) * room < 40) continue;
      const cx = x(year);
      grid.append(svg('line', {class:'grid', x1:cx, x2:cx, y1:top, y2:bottom}),
        svg('text', {x:cx, y:bottom + 22, 'text-anchor':year === y0 && span ? 'start' : year === y1 && span ? 'end' : 'middle'}, year));
    }
    root.append(grid);

    // Řady: srovnání pod hlavní řadou.
    for (const line of [...lines].reverse()) {
      const g = svg('g', {class:'pr-rada ' + line.kind, 'aria-hidden':'true'});
      g.append(svg('path', {d:path(line.points, x, y)}));
      line.points.forEach((p, i) => {
        const prev = line.points[i - 1], next = line.points[i + 1];
        const isolated = !(prev && prev.year === p.year - 1 && !p.flags?.includes('b')) && !(next && next.year === p.year + 1 && !next.flags?.includes('b'));
        if (isolated) g.append(svg('circle', {cx:x(p.year), cy:y(p.value), r:3.5}));
      });
      root.append(g);
    }

    // Popisky: poslední hodnota hlavní řady, minimum a maximum, pokud nekolidují.
    const main = lines[0].points, last = main.at(-1);
    const marks = svg('g', {class:'pr-znacky', 'aria-hidden':'true'});
    const placed = [];
    const label = (p, cls, anchorEnd, above) => {
      let lx = x(p.year), ly = y(p.value) + (above ? -11 : 21), anchor = anchorEnd ? 'end' : lx - left < 40 ? 'start' : 'middle';
      if (ly > bottom - 6 || ly < 14) { // u okraje grafu popisek vedle bodu
        ly = y(p.value) + 5;
        anchor = lx > right - 80 ? 'end' : 'start';
        lx += anchor === 'end' ? -9 : 9;
      } else if (anchorEnd) lx -= 3;
      if (placed.some((q) => Math.abs(q[0] - lx) < 90 && Math.abs(q[1] - ly) < 22)) return;
      placed.push([lx, ly]);
      marks.append(svg('text', {class:cls, x:lx, y:ly, 'text-anchor':anchor}, percentUnit(item) ? number(p.value) + L(' %', '%') : number(p.value)));
    };
    marks.append(svg('circle', {class:'pr-posledni', cx:x(last.year), cy:y(last.value), r:4.6}));
    label(last, 'value', true, true);
    if (main.length > 2) {
      const min = main.reduce((a, b) => b.value < a.value ? b : a), max = main.reduce((a, b) => b.value > a.value ? b : a);
      for (const [p, above] of [[max, true], [min, false]]) {
        if (p === last) continue;
        marks.append(svg('circle', {class:'pr-extrem', cx:x(p.year), cy:y(p.value), r:3.6}));
        label(p, 'value small', false, above);
      }
    }
    root.append(marks);

    // Nitkový kříž a zásahová plocha.
    const cross = svg('g', {class:'pr-kriz', visibility:'hidden', 'aria-hidden':'true'});
    const crossLine = svg('line', {y1:top, y2:bottom});
    cross.append(crossLine);
    const dots = lines.map((l) => { const c = svg('circle', {r:5.5, class:l.kind}); cross.append(c); return c; });
    root.append(cross);
    const hit = svg('rect', {x:left - 6, y:top - 10, width:right - left + 12, height:bottom - top + 20, fill:'transparent'});
    root.append(hit);

    let tip;
    const yearsList = [...new Set(yearsAll)].sort((a, b) => a - b);
    let active = null;
    function show(year) {
      active = year;
      const cx = x(year);
      crossLine.setAttribute('x1', cx); crossLine.setAttribute('x2', cx);
      cross.setAttribute('visibility', 'visible');
      const rows = [];
      lines.forEach((l, i) => {
        const p = l.points.find((q) => q.year === year);
        dots[i].setAttribute('visibility', p ? 'visible' : 'hidden');
        if (p) { dots[i].setAttribute('cx', cx); dots[i].setAttribute('cy', y(p.value)); }
        const row = document.createElement('span');
        row.className = 'pr-bublina-radek';
        const sw = document.createElement('i');
        sw.className = 'pr-vzorek ' + l.kind;
        row.append(sw, l.name + (l.kind === 'median' && p ? ' (' + p.n + L(' z 27)', ' of 27)') : '') + ': ', Object.assign(document.createElement('b'), {textContent:p ? value(p.value, item) : L('bez údaje', 'no data')}));
        if (p?.flags?.includes('b')) row.append(L(' · zlom řady', ' · break in series'));
        rows.push(row);
      });
      const a = lines[0].points.find((q) => q.year === year), b = lines[1]?.points.find((q) => q.year === year);
      const head = Object.assign(document.createElement('strong'), {textContent:String(year)});
      const content = [head, ...rows];
      if (a && b) content.push(Object.assign(document.createElement('small'), {textContent:L('Rozdíl ', 'Difference ') + diff(a.value - b.value, item)}));
      const ys = lines.map((l) => l.points.find((q) => q.year === year)).filter(Boolean).map((p) => y(p.value));
      const scale = chart.clientWidth / width || 1;
      tip.ukaz(content, cx * scale, (ys.length ? Math.min(...ys) : top) * scale);
    }
    function hide() { active = null; cross.setAttribute('visibility', 'hidden'); tip.skryj(); }
    const nearest = (clientX) => {
      const box = root.getBoundingClientRect();
      const px = (clientX - box.left) / box.width * width;
      return yearsList.reduce((a, b) => Math.abs(x(b) - px) < Math.abs(x(a) - px) ? b : a);
    };
    root.addEventListener('pointermove', (e) => show(nearest(e.clientX)));
    root.addEventListener('pointerdown', (e) => show(nearest(e.clientX)));
    root.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && document.activeElement !== root) hide(); });
    root.addEventListener('focus', () => show(active ?? yearsList.at(-1)));
    root.addEventListener('blur', hide);
    root.addEventListener('keydown', (e) => {
      const i = yearsList.indexOf(active ?? yearsList.at(-1));
      const next = {ArrowLeft:i - 1, ArrowRight:i + 1, Home:0, End:yearsList.length - 1}[e.key];
      if (e.key === 'Escape') { hide(); return; }
      if (next === undefined) return;
      e.preventDefault();
      show(yearsList[Math.max(0, Math.min(yearsList.length - 1, next))]);
    });
    chart.replaceChildren(root);
    tip = G.bublina(chart);
  }

  function legend(lines) {
    const box = $('pr-legenda');
    box.replaceChildren(...lines.map((l) => {
      const s = document.createElement('span');
      const sw = document.createElement('i');
      sw.className = 'pr-vzorek ' + l.kind;
      s.append(sw, l.name);
      return s;
    }));
    box.hidden = lines.length < 2;
  }

  function table(model) {
    const {item, lines} = model;
    const t = document.createElement('table');
    const head = t.createTHead().insertRow();
    for (const h of [L('Rok', 'Year'), ...lines.map((l) => l.name)]) head.append(Object.assign(document.createElement('th'), {textContent:h, scope:'col'}));
    const body = t.createTBody();
    const yearsAll = [...new Set(lines.flatMap((l) => l.points.map((p) => p.year)))].sort((a, b) => b - a);
    for (const year of yearsAll) {
      const tr = body.insertRow();
      tr.append(Object.assign(document.createElement('th'), {textContent:year, scope:'row'}));
      for (const l of lines) tr.insertCell().textContent = value(l.points.find((p) => p.year === year)?.value, item);
    }
    $('pr-tabulka').querySelector('.pr-tabulka-obal').replaceChildren(t);
    $('pr-tabulka').hidden = false;
  }

  function texts(s, model) {
    const {item} = s;
    const name = NAMES[s.stat];
    $('debt-title').textContent = item.name + ' · ' + name;
    $('debt-lead').textContent = item.lead;
    const main = model?.lines[0].points || [];
    document.querySelector('.debt-period').textContent = main.length ? (main[0].year === main.at(-1).year ? main[0].year : main[0].year + '–' + main.at(-1).year) : '';
    const eu = EU.includes(s.stat);
    const def = $('pr-definice-text');
    const nodes = [Object.assign(document.createElement('p'), {textContent:item.lead})];
    if (item.code === 'dluh-hdp') {
      if (eu) nodes[0].textContent = L('Eurostat sčítá půjčky, dluhové cenné papíry a závazky z oběživa a vkladů v jejich jmenovité hodnotě k 31. prosinci. Zahrnuje také obce a další instituce vládního sektoru. Jejich vzájemné dluhy se při součtu vyloučí.', 'Eurostat adds up loans, debt securities, and currency and deposits at face value as of 31 December. It includes municipalities and other general government bodies. Debts they owe each other are excluded from the total.');
      else nodes[0].textContent = L('Mimo EU používáme historické řady MMF. Rozsah institucí, zahrnuté závazky a ocenění se mohou mezi státy lišit.', 'Outside the EU we use historical IMF series. The institutions covered, the liabilities included and their valuation may differ between countries.');
      const last = main.at(-1);
      const p = Object.assign(document.createElement('p'), {textContent:L('Dluh na konci roku se vydělí hrubým domácím produktem za celý rok v běžných cenách.', 'Debt at the end of the year is divided by gross domestic product for the whole year at current prices.')});
      if (last) {
        const span = Object.assign(document.createElement('span'), {id:'debt-example'});
        span.textContent = s.stat === 'CZ' ? L('V roce ' + last.year + ' připadlo na každých 100 Kč ročního HDP ' + number(last.value) + ' Kč dluhu.',
          'In ' + last.year + ' there was CZK ' + number(last.value) + ' of debt for every CZK 100 of annual GDP.')
          : L('V roce ' + last.year + ' připadlo na každých 100 jednotek ročního HDP ' + number(last.value) + ' jednotek dluhu.',
            'In ' + last.year + ' there were ' + number(last.value) + ' units of debt for every 100 units of annual GDP.');
        p.append(' ', span);
      }
      nodes.push(p);
      if (eu) nodes.push(Object.assign(document.createElement('a'), {href:'https://ec.europa.eu/eurostat/cache/metadata/en/gov_10dd_esms.htm', textContent:L('Metodika dluhu · Eurostat', 'Debt methodology · Eurostat')}));
    }
    if (s.peer === 'eu') nodes.push(Object.assign(document.createElement('p'), {textContent:L('Medián EU27 je prostřední hodnota současných členů EU, za které v daném roce známe údaj (každý stát má stejnou váhu). Kreslíme ho, jen když známe údaj aspoň 14 členů.', 'The EU27 median is the middle value among current EU members with data for that year (each country has equal weight). It is shown only when at least 14 members have data.')}));
    def.replaceChildren(...nodes);
    const src = item.source(eu);
    $('pr-zdroj').href = src.url;
    $('pr-zdroj').textContent = L('Zdroj dat · ', 'Data source · ') + src.provider;
    const p = new URLSearchParams({zobrazeni:'vyvoj', ukazatel:item.topic + '.' + item.code, stat:s.stat});
    if (s.peer !== 'eu' && s.peer !== 'nic') p.set('porovnat', s.peer);
    $('pr-rady').href = 'finance/#' + p;
  }

  function message(text, retry) {
    const p = document.createElement('p');
    p.className = 'pr-zprava';
    p.textContent = text;
    if (retry) {
      const b = Object.assign(document.createElement('button'), {type:'button', textContent:L('Zkusit znovu', 'Try again')});
      b.onclick = render;
      p.append(' ', b);
    }
    chart.replaceChildren(p);
  }

  function offline(on) {
    $('pr-ovladani').hidden = on;
    $('pr-legenda').hidden ||= on;
    let note = $('pr-offline');
    if (!on) { note?.remove(); return; }
    if (note) return;
    note = Object.assign(document.createElement('p'), {id:'pr-offline', className:'pr-offline',
      textContent:L('Aktuální data se nepodařilo načíst, proto vidíš uložený obrázek výchozího grafu. Plná čára je Česko, čárkovaná medián EU27. ', 'The latest data could not be loaded, so you are seeing a saved image of the default chart. The solid line is Czechia, the dashed line is the EU27 median. ')});
    const b = Object.assign(document.createElement('button'), {type:'button', textContent:L('Zkusit znovu', 'Try again')});
    b.onclick = render;
    note.append(b);
    chart.after(note);
  }

  let ticket = 0;
  async function render() {
    const mine = ++ticket;
    const s = state();
    texts(s, null);
    controls(s, null);
    if ((s.custom || s.stat !== DEFAULT.stat) && chart.querySelector('picture')) message(L('Načítání dat…', 'Loading data…'));
    let file;
    try {
      file = await load(s.item.code);
    } catch (error) {
      if (mine !== ticket) return;
      // Bez dat zůstane statický obrázek výchozího grafu. Volby by v něm nic nezměnily, proto se skryjí.
      if (!chart.querySelector('picture')) message(L('Data se nepodařilo načíst.', 'The data could not be loaded.'), true);
      else offline(true);
      return;
    }
    if (mine !== ticket) return;
    offline(false);
    controls(s, file);
    const lines = [{kind:'primary', name:NAMES[s.stat], points:series(file, s.stat)}];
    if (s.peer === 'eu') lines.push({kind:'median', name:L('Medián EU27', 'EU27 median'), points:medianSeries(file)});
    else if (s.peer !== 'nic') lines.push({kind:'peer', name:NAMES[s.peer], points:series(file, s.peer)});
    const shown = lines.filter((l, i) => i === 0 || l.points.length);
    const model = {item:s.item, zero:s.zero, lines:shown};
    texts(s, model);
    legend(shown);
    if (!shown[0].points.length) {
      current = null;
      message(L('Pro stát ' + NAMES[s.stat] + ' tento ukazatel v datech chybí.', 'There is no data on this indicator for ' + NAMES[s.stat] + '.'));
      $('pr-tabulka').hidden = true;
      return;
    }
    draw(model);
    table(model);
  }

  let lastWidth = 0;
  new ResizeObserver(() => {
    const w = Math.round(chart.clientWidth);
    if (current && Math.abs(w - lastWidth) > 2) { lastWidth = w; draw(current); }
  }).observe(chart);
  window.addEventListener('hashchange', render);
  // Výběr státu nahoře (uvod.js) převezme i graf.
  window.addEventListener('statistiky:stat', (e) => {
    const hash = hashFor(params(), e.detail);
    history.replaceState(history.state, '', hash ? '#' + hash : location.pathname + location.search);
    render();
  });
  render();
})();
