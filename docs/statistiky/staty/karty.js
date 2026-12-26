'use strict';

(() => {
  const {L, locale, jednotkaCs} = StatJazyk;
  const el = (id) => document.getElementById(id);
  const twoDigits = new Intl.NumberFormat(locale, {maximumFractionDigits:2});
  const threeDigits = new Intl.NumberFormat(locale, {maximumFractionDigits:3});
  // Indices between 0 and 1 (human development, gender inequality) are published to three decimals.
  // Mezera tisíců jako úzká nezlomitelná mezera: ve strojopisu by plná mezera rozdělila číslo na dvě („279 974“).
  const format = {format:(v) => (Math.abs(v) < 1 && v !== 0 ? threeDigits : twoDigits).format(v).replace(/\u00a0/g, '\u202f')};
  let store;
  let generation = 0;

  function node(tag, text) {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
  }

  function link(label, url) {
    const anchor = node('a', label);
    anchor.href = url;
    return anchor;
  }

  // ---------- Grafy vývoje v kartách ----------
  // Řady jednoho státu jsou v datovém listu tématu (už stažený). Medián EU27 potřebuje
  // srovnávací soubor ukazatele: ten se načte líně, až když je řádek vidět nebo rozbalený.
  const G = typeof StatGrafy === 'undefined' ? null : StatGrafy;
  const COLORS = G ? G.barvyRad : ['#1649cc', '#d75f1a'];
  const MIN_MEDIAN = 14;
  const svgNode = (tag, attrs = {}, text) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const percentUnit = (metric) => metric.unit?.startsWith('%');
  const zero = new Intl.NumberFormat(locale, {maximumFractionDigits:0}), one = new Intl.NumberFormat(locale, {maximumFractionDigits:1});
  const short = (v) => (Math.abs(v) >= 1000 ? zero.format(v) : Math.abs(v) >= 100 ? one.format(v) : format.format(v)).replace(/\u00a0/g, '\u202f');
  // Přesnost podle ukazatele (katalog: decimals), jinak podle velikosti čísla.
  const exact = (v, metric) => Number.isInteger(metric?.decimals) ? countryIndicators.format(metric, v).replace(/\u00a0/g, '\u202f') : short(v);
  const shown = (v, metric) => v == null ? '—' : exact(v, metric) + (percentUnit(metric) ? L(' %', '%') : '');
  const withUnit = (v, metric) => v == null ? '—' : percentUnit(metric) ? exact(v, metric) + L(' %', '%') :
    exact(v, metric) + (metric.unit && !/^(bezrozměrný|index )/.test(jednotkaCs(metric)) ? ' ' + metric.unit : '');
  const metricYears = (metric) => metric.years.map(Number).sort((a, b) => a - b);
  function seriesOf(geo, metric) {
    return metricYears(metric).map((year) => {
      const [value, flags = ''] = store.data.indicatorData[year]?.[geo]?.[metric.code] || [];
      return Number.isFinite(value) ? {year, value, flags} : null;
    }).filter(Boolean);
  }
  const joined = (points, i) => i > 0 && points[i - 1].year === points[i].year - 1 && !points[i].flags?.includes('b');
  const pathOf = (points, x, y) => points.map((p, i) => (joined(points, i) ? 'L' : 'M') + x(p.year).toFixed(1) + ' ' + y(p.value).toFixed(1)).join(' ');
  const euMembers = () => store.data.countries.filter((c) => c.eu).map((c) => c.code);
  function euValues(year, metric) {
    return euMembers().map((geo) => store.data.indicatorData[year]?.[geo]?.[metric.code]?.[0]).filter(Number.isFinite).sort((a, b) => a - b);
  }
  function medianOf(sorted) {
    const n = sorted.length;
    return n >= MIN_MEDIAN ? (sorted[Math.floor(n / 2)] + sorted[Math.floor((n - 1) / 2)]) / 2 : null;
  }
  const medianSeries = (metric) => metricYears(metric).map((year) => {
    const values = euValues(year, metric), value = medianOf(values);
    return value == null ? null : {year, value, n:values.length};
  }).filter(Boolean);
  const comparable = (topic) => topic !== 'vek';
  const medians = new Map();
  function loadMedian(metric) {
    if (!medians.has(metric.code)) {
      medians.set(metric.code, store.indicator(metric.code).catch((error) => { medians.delete(metric.code); throw error; }));
    }
    return medians.get(metric.code);
  }

  // Malý spojnicový graf: celé období ukazatele, poslední bod, minimum a maximum.
  // Vpravo je měřítko (nejvyšší a nejnižší hodnota), pod grafem první a poslední rok.
  function sparkline(points, metric, color, country) {
    const years = metricYears(metric), plotW = 136, h = 36, pad = 5, w = plotW + 56, full = h + 14;
    const box = document.createElement('div');
    box.className = 'karta-spark';
    if (points.length < 2) return box;
    const values = points.map((p) => p.value);
    const lo = Math.min(...values), hi = Math.max(...values);
    const x = (year) => pad + (year - years[0]) / Math.max(1, years.at(-1) - years[0]) * (plotW - 2 * pad);
    const y = (v) => hi === lo ? h / 2 : h - pad - (v - lo) / (hi - lo) * (h - 2 * pad);
    const last = points.at(-1);
    const min = points.reduce((a, b) => b.value < a.value ? b : a), max = points.reduce((a, b) => b.value > a.value ? b : a);
    const svg = svgNode('svg', {viewBox:'0 0 ' + w + ' ' + full, width:w, height:full, role:'img',
      'aria-label':country.name + L(' · vývoj ', ' · trend ') + points[0].year + '–' + last.year + L(': od ', ': from ') + withUnit(points[0].value, metric) + L(' do ', ' to ') + withUnit(last.value, metric) +
        ' · minimum ' + withUnit(min.value, metric) + ' (' + min.year + ') · maximum ' + withUnit(max.value, metric) + ' (' + max.year + ')'});
    const scale = svgNode('g', {class:'karta-spark-osa', 'aria-hidden':'true'});
    const levels = hi === lo ? [[hi, h / 2]] : [[hi, pad], [lo, h - pad]];
    for (const [v, at] of levels) {
      scale.append(svgNode('line', {x1:pad, x2:plotW, y1:at, y2:at}),
        svgNode('text', {x:plotW + 4, y:at + 3.5}, shown(v, metric)));
    }
    scale.append(svgNode('text', {x:x(points[0].year), y:full - 2, 'text-anchor':'start'}, points[0].year),
      svgNode('text', {x:x(last.year), y:full - 2, 'text-anchor':'end'}, last.year));
    svg.append(scale);
    svg.append(svgNode('path', {d:pathOf(points, x, y), stroke:color, class:'karta-spark-cara'}));
    for (const p of [min, max]) if (p !== last && hi !== lo) svg.append(svgNode('circle', {cx:x(p.year), cy:y(p.value), r:2.6, class:'karta-spark-extrem', stroke:color}));
    svg.append(svgNode('circle', {cx:x(last.year), cy:y(last.value), r:3.4, fill:color}));
    box.append(svg);
    return box;
  }

  // Proužek EU27: rozpětí členů, prostřední polovina, medián a hodnota státu.
  function strip(cell, metric, year, value, color, country) {
    const values = euValues(year, metric), median = medianOf(values);
    if (median == null || !Number.isFinite(value)) { cell.replaceChildren(); return; }
    const q = (p) => { const i = (values.length - 1) * p, d = Math.floor(i); return values[d] + (values[Math.ceil(i)] - values[d]) * (i - d); };
    const lo = Math.min(values[0], value), hi = Math.max(values.at(-1), value);
    const w = 132, h = 16, pad = 5;
    const x = (v) => hi === lo ? w / 2 : pad + (v - lo) / (hi - lo) * (w - 2 * pad);
    const svg = svgNode('svg', {viewBox:'0 0 ' + w + ' ' + h, width:w, height:h, role:'img',
      'aria-label':country.name + ' ' + withUnit(value, metric) + L(' · medián EU27 ', ' · EU27 median ') + withUnit(median, metric) + ' (' + values.length + L(' z 27, ', ' of 27, ') + year + L(') · rozpětí EU ', ') · EU range ') + shown(values[0], metric) + L(' až ', ' to ') + shown(values.at(-1), metric)});
    svg.append(svgNode('title', {}, L('Medián EU27 ', 'EU27 median ') + year + ': ' + withUnit(median, metric) + L(' · rozpětí ', ' · range ') + shown(values[0], metric) + L(' až ', ' to ') + shown(values.at(-1), metric)));
    svg.append(svgNode('line', {x1:x(values[0]), x2:x(values.at(-1)), y1:h / 2, y2:h / 2, class:'karta-pas-rozpeti'}));
    svg.append(svgNode('line', {x1:x(q(.25)), x2:x(q(.75)), y1:h / 2, y2:h / 2, class:'karta-pas-stred'}));
    svg.append(svgNode('line', {x1:x(median), x2:x(median), y1:2, y2:h - 2, class:'karta-pas-median'}));
    svg.append(svgNode('circle', {cx:x(value), cy:h / 2, r:4.2, fill:color, class:'karta-pas-bod'}));
    const label = node('small', L('Medián EU27 ', 'EU27 median ') + shown(median, metric));
    cell.replaceChildren(svg, label);
  }

  // Rozbalený graf vývoje s osou, mediánem EU27, nitkovým křížem a bublinou.
  function bigChart(panel, metric, countries) {
    const lines = countries.map((c, i) => ({name:c.name, color:COLORS[i], points:seriesOf(c.code, metric)}));
    const median = comparable(metric.topic) ? medianSeries(metric) : [];
    if (median.length) lines.push({name:L('Medián EU27', 'EU27 median'), color:G ? G.slovnik.median : '#46536a', dash:true, points:median, median:true});
    const used = lines.filter((l) => l.points.length);
    const plot = panel.querySelector('.karta-plocha');
    if (!used.length) { plot.replaceChildren(node('p', L('Údaje chybějí.', 'No data.'))); return; }
    const width = Math.max(260, Math.round(plot.clientWidth || 600)), compact = width < 520;
    const height = compact ? 220 : 260;
    const all = used.flatMap((l) => l.points), years = metricYears(metric);
    const y0 = Math.min(...all.map((p) => p.year)), y1 = Math.max(...all.map((p) => p.year));
    const values = all.map((p) => p.value), top = 14, bottom = height - 28;
    const y = G.linearni(Math.min(...values), Math.max(...values), [bottom, top], {pocet:compact ? 4 : 5, rezerva:.06});
    const labels = y.znacky.map((v) => G.popisOsy(v));
    const left = Math.round(Math.max(...labels.map((t) => t.length)) * 7.4 + 12), right = width - 12;
    const x = (year) => y0 === y1 ? (left + right) / 2 : left + (year - y0) / (y1 - y0) * (right - left);
    const svg = svgNode('svg', {viewBox:'0 0 ' + width + ' ' + height, width, height, class:'graf-hlavni karta-velky', tabindex:'0', role:'img',
      'aria-label':metric.name + (metric.unit ? ' (' + metric.unit + ')' : '') + ' · ' + used.map((l) => l.name).join(', ') + L('. Šipkami vlevo a vpravo procházejte roky.', '. Use the left and right arrow keys to move between years.')});
    const grid = svgNode('g', {class:'graf-mrizka', 'aria-hidden':'true'});
    y.znacky.forEach((v, i) => {
      grid.append(svgNode('line', {x1:left, x2:right, y1:y(v), y2:y(v), class:v === 0 && y.znacky[0] < 0 ? 'nula' : null}),
        svgNode('text', {x:left - 6, y:y(v) + 4, 'text-anchor':'end'}, labels[i]));
    });
    const room = (right - left) / Math.max(1, y1 - y0), step = [1, 2, 3, 5].find((s) => room * s >= 44) || 5;
    for (let year = y0; year <= y1; year++) {
      if ((year - y0) % step && year !== y1) continue;
      if (year !== y1 && year !== y0 && (y1 - year) * room < 40) continue;
      grid.append(svgNode('text', {x:x(year), y:bottom + 19, 'text-anchor':year === y0 && y1 > y0 ? 'start' : year === y1 && y1 > y0 ? 'end' : 'middle'}, year));
    }
    svg.append(grid);
    for (const l of [...used].reverse()) {
      svg.append(svgNode('path', {d:pathOf(l.points, x, y), stroke:l.color, class:'karta-cara' + (l.dash ? ' median' : ''), 'aria-hidden':'true'}));
      l.points.forEach((p, i) => {
        const next = l.points[i + 1];
        if (!joined(l.points, i) && !(next && joined(l.points, i + 1))) svg.append(svgNode('circle', {cx:x(p.year), cy:y(p.value), r:3.5, fill:l.color}));
      });
      const last = l.points.at(-1);
      if (!l.median) svg.append(svgNode('circle', {cx:x(last.year), cy:y(last.value), r:4, fill:l.color, 'aria-hidden':'true'}));
    }
    const cross = svgNode('g', {visibility:'hidden', class:'karta-kriz', 'aria-hidden':'true'});
    const crossLine = svgNode('line', {y1:top, y2:bottom});
    const dots = used.map((l) => svgNode('circle', {r:5, fill:l.color}));
    cross.append(crossLine, ...dots);
    svg.append(cross, svgNode('rect', {x:left - 6, y:top, width:right - left + 12, height:bottom - top, fill:'transparent'}));
    plot.replaceChildren(svg);
    const tip = G.bublina(plot);
    const list = [...new Set(all.map((p) => p.year))].sort((a, b) => a - b);
    let active = null;
    const show = (year) => {
      active = year;
      crossLine.setAttribute('x1', x(year)); crossLine.setAttribute('x2', x(year));
      cross.setAttribute('visibility', 'visible');
      const rows = [node('strong', String(year))];
      const ys = [];
      used.forEach((l, i) => {
        const p = l.points.find((q) => q.year === year);
        dots[i].setAttribute('visibility', p ? 'visible' : 'hidden');
        if (p) { dots[i].setAttribute('cx', x(year)); dots[i].setAttribute('cy', y(p.value)); ys.push(y(p.value)); }
        const row = node('span', '');
        row.className = 'karta-bublina-radek';
        const sw = node('i', '');
        sw.className = 'karta-vzorek' + (l.dash ? ' median' : '');
        sw.style.borderColor = l.color;
        row.append(sw, l.name + (l.median && p ? ' (' + p.n + L(' z 27)', ' of 27)') : '') + ': ', node('b', p ? withUnit(p.value, metric) : L('bez údaje', 'no data')));
        if (p?.flags?.includes('b')) row.append(L(' · zlom řady', ' · break in series'));
        rows.push(row);
      });
      tip.ukaz(rows, x(year) * plot.clientWidth / width, (ys.length ? Math.min(...ys) : top) * plot.clientWidth / width);
    };
    const hide = () => { active = null; cross.setAttribute('visibility', 'hidden'); tip.skryj(); };
    const nearest = (clientX) => {
      const b = svg.getBoundingClientRect(), px = (clientX - b.left) / b.width * width;
      return list.reduce((a, c) => Math.abs(x(c) - px) < Math.abs(x(a) - px) ? c : a);
    };
    svg.addEventListener('pointermove', (e) => show(nearest(e.clientX)));
    svg.addEventListener('pointerdown', (e) => show(nearest(e.clientX)));
    svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && document.activeElement !== svg) hide(); });
    svg.addEventListener('focus', () => show(active ?? list.at(-1)));
    svg.addEventListener('blur', hide);
    svg.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { hide(); return; }
      const i = list.indexOf(active ?? list.at(-1));
      const next = {ArrowLeft:i - 1, ArrowRight:i + 1, Home:0, End:list.length - 1}[e.key];
      if (next === undefined) return;
      e.preventDefault();
      show(list[Math.max(0, Math.min(list.length - 1, next))]);
    });
    const legend = panel.querySelector('.karta-legenda');
    legend.replaceChildren(...used.map((l) => {
      const s = node('span', ''), sw = node('i', '');
      sw.className = 'karta-vzorek' + (l.dash ? ' median' : '');
      sw.style.borderColor = l.color;
      s.append(sw, l.name);
      return s;
    }));
    legend.hidden = used.length < 2;
  }

  function detailRow(metric, countries, span) {
    const tr = document.createElement('tr');
    tr.className = 'karta-detail';
    tr.id = 'karta-detail-' + metric.code;
    const td = document.createElement('td');
    td.colSpan = span;
    const panel = node('div', '');
    panel.className = 'karta-panel';
    const legend = node('div', ''); legend.className = 'karta-legenda'; legend.hidden = true;
    const plot = node('div', ''); plot.className = 'karta-plocha';
    plot.append(node('p', L('Načítání…', 'Loading…')));
    const params = new URLSearchParams({zobrazeni:'vyvoj', ukazatel:metric.topic + '.' + metric.code, stat:countries[0].code});
    if (countries[1]) params.set('porovnat', countries[1].code);
    const foot = node('p', '');
    foot.className = 'karta-pata';
    foot.append(node('span', (metric.unit ? metric.unit + ' · ' : '') + L('Prázdné místo na čáře = chybějící údaj nebo zlom řady.', 'A gap in the line = missing data or a break in series.')), link(L('Otevřít v časových řadách', 'Open in time series'), '../finance/#' + params));
    panel.append(legend, plot, foot);
    td.append(panel);
    tr.append(td);
    return tr;
  }

  function controls(params) {
    const data = store.data;
    const country = (code) => data.countries.find((c) => c.code === code);
    // Kód státu bez ohledu na velikost písmen; bez státu v adrese naposledy zvolený stát.
    const first = StatNavigace.najdiStat(data.countries, params.get('stat')) || StatNavigace.vychoziStat(data.countries);
    const candidate = StatNavigace.najdiStat(data.countries, params.get('porovnat'));
    const second = candidate && candidate.code !== first.code ? candidate : null;
    const countries = second ? [first, second] : [first];
    const topics = Object.entries(data.indicators.topics).filter(([id]) => countries.some((c) => store.index.countries[c.code][id]));
    const validTopic = (id) => topics.some(([key]) => key === id);
    const topic = [params.get('tema'), 'ekonomika'].find(validTopic) || topics[0]?.[0];
    const year = data.years.includes(params.get('rok')) ? params.get('rok') : '';
    el('stat').value = first.code;
    el('porovnat').value = second?.code || '';
    StatVyber.pripoj(el('stat'), L('Stát', 'Country'));
    StatVyber.pripoj(el('porovnat'), L('Porovnat s', 'Compare with'));
    for (const option of el('porovnat').options) option.disabled = option.value === first.code;
    el('tema').replaceChildren(...topics.map(([id, name]) => new Option(name, id)));
    if (topic) el('tema').value = topic;
    el('rok').options[0].text = second ? L('Poslední společný rok', 'Latest common year') : L('Poslední dostupný rok', 'Latest available year');
    el('rok').value = year;
    return {countries, topic, year};
  }

  function metricRow(metric, countries, sheets, fixedYear, sharedNote) {
    const year = fixedYear || [...metric.years].reverse().find((y) =>
      sheets.every((sheet) => Number.isFinite(sheet.years[y]?.[metric.code]?.[0])));
    const params = new URLSearchParams({zobrazeni:'srovnani', ukazatel:metric.topic + '.' + metric.code,
      stat:countries[0].code, typ:'poradi'});
    if (countries[1]) params.set('porovnat', countries[1].code);
    if (year) params.set('rok', year);
    const tr = document.createElement('tr');
    tr.dataset.code = metric.code;
    const name = document.createElement('th');
    name.scope = 'row';
    name.append(node('span', metric.name));
    // Kam dál: žebříček států a časová řada tohoto ukazatele pro vybraný stát.
    const series = new URLSearchParams(params);
    series.set('zobrazeni', 'vyvoj');
    series.delete('typ');
    series.delete('rok');
    const more = node('span', '');
    more.className = 'karta-dalsi';
    const ranking = link(L('žebříček', 'ranking'), '../finance/#' + params), trend = link(L('časová řada', 'time series'), '../finance/#' + series);
    ranking.setAttribute('aria-label', L('Žebříček států · ', 'Country ranking · ') + metric.name);
    trend.setAttribute('aria-label', L('Časová řada · ', 'Time series · ') + metric.name);
    more.append(ranking, ' · ', trend);
    if (G) {
      const toggle = node('button', '');
      toggle.type = 'button';
      toggle.title = L('Ukázat graf vývoje', 'Show trend chart');
      const icon = svgNode('svg', {viewBox:'0 0 16 12', width:16, height:12, 'aria-hidden':'true'});
      icon.append(svgNode('path', {d:'M1 10.5 L5.5 6 L8.5 8.5 L15 2', fill:'none', stroke:'currentColor', 'stroke-width':1.6, 'stroke-linejoin':'round', 'stroke-linecap':'round'}));
      toggle.append(icon);
      toggle.className = 'karta-rozbalit';
      toggle.dataset.code = metric.code;
      toggle.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-controls', 'karta-detail-' + metric.code);
      toggle.setAttribute('aria-label', L('Graf vývoje · ', 'Trend chart · ') + metric.name);
      toggle.onclick = () => {
        const p = new URLSearchParams(location.hash.slice(1));
        if (p.get('karta-graf') === metric.code) p.delete('karta-graf'); else p.set('karta-graf', metric.code);
        location.hash = p.toString();
      };
      name.append(' ', toggle);
    }
    name.append(node('small', metric.unit + (metric.unitNote ? ' · ' + metric.unitNote : '')));
    if (metric.flagNote && metric.flagNote !== sharedNote) {
      const note = node('small', metric.flagNote);
      note.className = 'karta-poznamka';
      name.append(note);
    }
    name.append(more);
    tr.append(name);
    const entries = year ? countries.map((c) => countryIndicators.entry(store.data, c, year, metric, observationNote)) : [];
    if (entries.length === 2 && entries[0].period !== entries[1].period) name.append(node('small',L('Odlišná účetní období', 'Different accounting periods')));
    for (const [i] of countries.entries()) {
      const td = document.createElement('td');
      // Hodnota s rokem, malý graf vývoje a proužek EU27 stojí v řádku vedle sebe (na úzkém displeji pod sebou).
      const cell = node('div', '');
      cell.className = 'karta-bunka';
      const value = node('div', '');
      value.className = 'karta-hodnota';
      if (year) {
        const entry = entries[i];
        value.append(node('strong', entry.value == null ? '—' : countryIndicators.format(metric, entry.value)), node('small', entry.period));
        const details = [...entry.note.split(' · ').filter((s) => s !== entry.period), entry.scope].filter(Boolean);
        if (details.length) value.append(node('small', details.join(' · ')));
      } else {
        const known = metric.years.some((y) => Number.isFinite(store.data.indicatorData[y]?.[countries[i].code]?.[metric.code]?.[0]));
        value.append(node('strong','—'), node('small', known ? L('Bez společného roku', 'No common year') : L('Zdroj stát nepokrývá', 'Not covered by the source')));
      }
      cell.append(value, sparkline(seriesOf(countries[i].code, metric), metric, COLORS[i], countries[i]));
      td.append(cell);
      if (year && comparable(metric.topic) && entries[i].value != null) {
        const pas = node('div', '');
        pas.className = 'karta-pas';
        pas.dataset.year = year;
        pas.dataset.value = entries[i].value;
        pas.dataset.index = i;
        cell.append(pas);
      }
      tr.append(td);
    }
    return tr;
  }

  // Jedna legenda nad tabulkou vysvětlí značky v proužku EU27 u všech řádků.
  function stripKey(show) {
    let key = el('karta-klic');
    if (!key) {
      key = node('p', '');
      key.id = 'karta-klic';
      key.className = 'karta-klic';
      const mark = (shapes, text) => {
        const item = node('span', '');
        const svg = svgNode('svg', {viewBox:'0 0 22 12', width:22, height:12, 'aria-hidden':'true'});
        svg.append(...shapes);
        item.append(svg, text);
        return item;
      };
      key.append(node('b', L('Proužek u hodnoty srovnává s EU27:', 'The strip next to each value compares it with the EU27:')),
        mark([svgNode('circle', {cx:11, cy:6, r:4.2, fill:COLORS[0], class:'karta-pas-bod'})], L('hodnota státu', 'country value')),
        mark([svgNode('line', {x1:11, x2:11, y1:0, y2:12, class:'karta-pas-median'})], L('medián EU27', 'EU27 median')),
        mark([svgNode('line', {x1:3, x2:19, y1:6, y2:6, class:'karta-pas-stred'})], L('prostřední polovina států EU27', 'middle half of EU27 countries')),
        mark([svgNode('line', {x1:1, x2:21, y1:6, y2:6, class:'karta-pas-rozpeti'})], L('rozpětí EU27 od nejnižší po nejvyšší hodnotu', 'EU27 range from lowest to highest value')));
      el('country-sheet').querySelector('table').before(key);
    }
    key.hidden = !show;
  }

  // Roky, za které mají zvolené státy v tématu nějaký údaj. Místo prázdného roku vrátí nejbližší s údaji.
  function yearOptions(sheets, wanted) {
    const known = store.data.years.filter((y) => sheets.some((sheet) => sheet.years[y]));
    const year = !wanted || known.includes(wanted) ? wanted : StatNavigace.nejblizsiRok(known, wanted) || '';
    el('rok').replaceChildren(el('rok').options[0], ...known.reverse().map((y) => new Option(y, y)));
    el('rok').value = year;
    return year;
  }

  let rendered = null, observer = null;
  const hashParams = () => new URLSearchParams(location.hash.slice(1));
  const renderKey = () => ['stat', 'tema', 'porovnat', 'rok'].map((k) => hashParams().get(k) || '').join('|');

  function fillStrips(tr, metric, countries) {
    for (const cell of tr.querySelectorAll('.karta-pas')) {
      const i = Number(cell.dataset.index);
      strip(cell, metric, cell.dataset.year, Number(cell.dataset.value), COLORS[i], countries[i]);
    }
  }
  // Medián EU27 se dočte až pro řádky, které čtenář uvidí.
  function watchStrips(rows, countries) {
    observer?.disconnect();
    if (!('IntersectionObserver' in window)) return;
    observer = new IntersectionObserver((seen) => {
      for (const entry of seen) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        const metric = rows.find((m) => m.code === entry.target.dataset.code);
        if (!metric) continue;
        loadMedian(metric).then(() => {
          if (entry.target.isConnected) fillStrips(entry.target, metric, countries);
        }).catch(() => {});
      }
    }, {rootMargin:'150px 0px'});
    for (const tr of el('sheet-rows').querySelectorAll('tr[data-code]')) if (tr.querySelector('.karta-pas')) observer.observe(tr);
  }

  function syncExpanded() {
    if (!rendered || !G) return;
    const code = hashParams().get('karta-graf');
    for (const row of el('sheet-rows').querySelectorAll('.karta-detail')) if (row.id !== 'karta-detail-' + code) row.remove();
    for (const b of el('sheet-rows').querySelectorAll('.karta-rozbalit')) {
      b.setAttribute('aria-expanded', String(b.dataset.code === code));
      b.title = b.dataset.code === code ? L('Skrýt graf vývoje', 'Hide trend chart') : L('Ukázat graf vývoje', 'Show trend chart');
    }
    const metric = rendered.rows.find((m) => m.code === code);
    const tr = metric && el('sheet-rows').querySelector('tr[data-code="' + CSS.escape(code) + '"]');
    if (!tr || el('karta-detail-' + code)) return;
    const detail = detailRow(metric, rendered.countries, rendered.countries.length + 1);
    tr.after(detail);
    const panel = detail.querySelector('.karta-panel'), countries = rendered.countries;
    const draw = () => { if (detail.isConnected) bigChart(panel, metric, countries); };
    draw();
    if (comparable(metric.topic)) loadMedian(metric).then(() => { draw(); fillStrips(tr, metric, countries); }).catch(() => {});
  }
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const detail = document.querySelector('.karta-detail');
      const metric = detail && rendered?.rows.find((m) => 'karta-detail-' + m.code === detail.id);
      if (metric) bigChart(detail.querySelector('.karta-panel'), metric, rendered.countries);
    }, 150);
  });
  function onHash() {
    if (rendered && renderKey() === rendered.key && !el('country-sheet').hidden) syncExpanded();
    else render();
  }

  // Neplatný odkaz: neznámý stát nebo téma se nahradí výchozím, nahoře se ukáže
  // upozornění a adresa se opraví bez nového kroku v historii.
  function repairLink() {
    const warning = el('link-warning');
    StatNavigace.skryjUpozorneni(warning);
    const params = hashParams(), data = store.data, messages = [];
    let changed = false;
    for (const key of ['stat', 'porovnat']) {
      const value = params.get(key);
      if (!value) continue;
      const match = StatNavigace.najdiStat(data.countries, value);
      if (match) { if (match.code !== value) { params.set(key, match.code); changed = true; } continue; }
      params.delete(key);
      changed = true;
      messages.push(key === 'stat' ? L('Odkaz obsahuje neznámý stát „' + value + '“, proto se zobrazuje ' + StatNavigace.vychoziStat(data.countries).name + '.',
        'The link contains an unknown country “' + value + '”, so ' + StatNavigace.vychoziStat(data.countries).name + ' is shown instead.') :
        L('Odkaz obsahuje neznámý stát pro porovnání „' + value + '“, karta se proto zobrazuje bez porovnání.',
          'The link contains an unknown comparison country “' + value + '”, so the profile is shown without a comparison.'));
    }
    const topic = params.get('tema');
    if (topic && !data.indicators.topics[topic]) {
      const match = Object.keys(data.indicators.topics).find((id) => id.toLowerCase() === topic.toLowerCase());
      if (match) params.set('tema', match);
      else {
        params.delete('tema');
        messages.push(L('Odkaz obsahuje neznámé téma „' + topic + '“, proto se zobrazuje první dostupné téma.',
          'The link contains an unknown topic “' + topic + '”, so the first available topic is shown.'));
      }
      changed = true;
    }
    // Starší odkaz na graf ukazatele, který se přesunul do jiného tématu.
    const chart = params.has('tema') && data.indicators.items.find((m) => m.code === params.get('karta-graf'));
    if (chart && chart.topic !== params.get('tema')) { params.set('tema', chart.topic); changed = true; }
    if (!changed) return;
    StatNavigace.opravAdresu(params);
    if (messages.length) StatNavigace.upozorni(warning, messages);
  }

  // Název záložky, nadpis karty, zapamatovaný stát a menu se stejným výběrem.
  function describe(countries, topic, rows) {
    const topicName = store.data.indicators.topics[topic] || L('Ukazatele', 'Indicators');
    const names = countries.map((c) => c.name).join(L(' a ', ' and '));
    el('sheet-topic').textContent = names + ' · ' + topicName;
    document.title = names + ' · ' + topicName + L(' · Karty států · Statistiky · matous.space', ' · Country profiles · Statistics · matous.space');
    StatNavigace.ulozStat(countries[0].code);
    // Odkazy do grafů vedou na naposledy zobrazený ukazatel, pokud patří do tématu karty.
    const metric = rows.find((r) => topic + '.' + r.code === StatNavigace.posledniUkazatel()) || rows[0];
    for (const entry of document.querySelectorAll('#finance-nav a[data-view]')) {
      const target = entry.dataset.view;
      const params = new URLSearchParams({zobrazeni:target, stat:countries[0].code});
      if (metric && ['srovnani', 'mapa', 'vyvoj'].includes(target)) params.set('ukazatel', topic + '.' + metric.code);
      if (countries[1] && ['srovnani', 'vyvoj'].includes(target)) params.set('porovnat', countries[1].code);
      entry.href = '../finance/#' + params;
    }
  }

  async function render() {
    const ticket = ++generation;
    repairLink();
    const {countries, topic, year:wantedYear} = controls(new URLSearchParams(location.hash.slice(1)));
    // Při změně výběru zůstane dosavadní karta, dokud nedorazí nová data (stránka se nezkrátí a neposkočí).
    const first = el('country-sheet').hidden;
    el('country-sheet').setAttribute('aria-busy', 'true');
    el('card-status').hidden = !first;
    el('card-status').textContent = L('Načítání datových listů…', 'Loading data sheets…');
    el('card-status').className = 'notice stav-nacitani';
    try {
      const sheets = await Promise.all(countries.map((country) => store.profile(country.code, topic)));
      if (ticket !== generation) return;
      const release = StatNavigace.drzPosun(document.querySelector('main'));
      try {
      const rows = store.data.indicators.items.filter((metric) => metric.topic === topic);
      describe(countries, topic, rows);
      const year = yearOptions(sheets, wantedYear);
      el('sheet-year').hidden = !year || year === wantedYear;
      el('sheet-year').textContent = el('sheet-year').hidden ? '' : StatNavigace.jinyRok(countries.map((c) => c.name).join(L(' a ', ' and ')), wantedYear, year);
      const pyramid = el('card-pyramid');
      pyramid.hidden = topic !== 'vek';
      if (!pyramid.hidden) {
        const period = year || [...store.data.years].reverse().find((y) => sheets.every((sheet) => sheet.years[y]));
        renderPopulationPyramids(pyramid, countries, store.data.indicatorData[period], period, store.data.indicators.sources.WPP_AGE5);
      }
      el('sheet-columns').replaceChildren(...[L('Ukazatel', 'Indicator'), ...countries.map((c) => c.name)].map((s) => {
        const th = node('th', s); th.scope = 'col'; return th;
      }));
      const sharedNote = rows.length && rows.every((m) => m.flagNote === rows[0].flagNote) ? rows[0].flagNote : '';
      el('sheet-note').textContent = sharedNote || '';
      el('sheet-note').hidden = !sharedNote;
      el('sheet-rows').replaceChildren(...rows.map((metric) => metricRow(metric, countries, sheets, year, sharedNote)));
      // Hodnoty pod věkovou pyramidou (42 řádků) jsou sbalené, dokud si je čtenář neotevře.
      const values = el('sheet-values'), folded = topic === 'vek';
      if (values.firstElementChild.hidden === folded) values.open = !folded || hashParams().has('karta-graf');
      values.firstElementChild.hidden = !folded;
      el('country-sheet').classList.toggle('dva-staty', countries.length > 1);
      stripKey(comparable(topic) && rows.length > 0);
      rendered = {key:renderKey(), rows, countries};
      watchStrips(rows, countries);
      syncExpanded();
      const links = countries.flatMap((c) => {
        const params = new URLSearchParams({zobrazeni:'kniha', stat:c.code});
        if (year) params.set('rok', year);
        const result = [c.hasBudget === false ? node('span', c.name + L(' · historické rozpočtové souhrny nedostupné', ' · historical budget aggregates not available')) :
          link(L('Rozpočtová kniha · ', 'Budget book · ') + c.name, '../finance/#' + params)];
        const path = store.index.countries[c.code][topic];
        if (path) result.push(link(L('Stáhnout data · ', 'Download data · ') + c.name + ' (JSON)', new URL(path,store.base)));
        return result;
      });
      el('sheet-links').replaceChildren(...links);
      sheetSources(rows, countries);
      el('country-sheet').hidden = false;
      el('card-status').className = 'notice';
      el('card-status').hidden = rows.length > 0;
      if (!rows.length) el('card-status').textContent = L('Pro tento výběr chybějí tematické ukazatele.', 'There are no topic indicators for this selection.');
      el('country-sheet').removeAttribute('aria-busy');
      } finally { release(); }
      StatNavigace.vratPosun();
    } catch (error) {
      if (ticket === generation) failed(error);
    }
  }

  // Zdroje tématu s datem vydání a datum sestavení našich dat.
  function sheetSources(rows, countries) {
    let box = el('sheet-sources');
    if (!box) {
      box = node('p', '');
      box.id = 'sheet-sources';
      box.className = 'sheet-sources';
      el('sheet-links').before(box);
    }
    const sources = store.data.indicators.sources, keys = new Set();
    for (const metric of rows) for (const c of countries) for (const key of countryIndicators.sourceKeys(c, metric, () => null)) if (sources[key]) keys.add(key);
    const seen = new Set(), parts = [];
    for (const key of keys) {
      const meta = sources[key], label = (meta.provider || '') + ' · ' + (meta.shortName || key);
      if (seen.has(label)) continue;
      seen.add(label);
      const item = document.createElement('span');
      item.append(link(label, meta.url), meta.updated ? L(', vydání ', ', released ') + countryIndicators.date(meta.updated) : '');
      parts.push(item);
    }
    box.replaceChildren(...(parts.length ? [L('Zdroje: ', 'Sources: ')] : []), ...parts.flatMap((p, i) => i ? ['; ', p] : [p]),
      store.data.generated ? (parts.length ? '. ' : '') + L('Data sestavena ', 'Data compiled ') + countryIndicators.date(store.data.generated) + '.' : '');
    box.hidden = !box.childNodes.length;
  }

  function failed(error) {
    console.error(error);
    el('country-sheet').hidden = true;
    el('card-status').hidden = false;
    const retry = node('button', L('Zkusit znovu', 'Try again'));
    retry.type = 'button';
    retry.className = 'stav-tlacitko';
    retry.onclick = () => location.reload();
    el('card-status').className = 'notice stav-chyba';
    el('card-status').replaceChildren(L('Data se nepodařilo načíst. Zkontroluj připojení k internetu a zkus to znovu. ', 'The data could not be loaded. Check your internet connection and try again. '), retry);
  }

  async function init() {
    store = await CountryDataStore.open();
    const countries = [...store.data.countries].sort((a,b) => a.name.localeCompare(b.name, locale));
    for (const name of ['stat','porovnat']) {
      el(name).replaceChildren(...countries.map((c) => new Option(c.name,c.code)));
    }
    el('porovnat').prepend(new Option(L('Samostatná karta', 'No comparison'),''));
    el('rok').replaceChildren(new Option('', ''), ...[...store.data.years].reverse().map((y) => new Option(y,y)));
    el('card-controls').hidden = false;
    el('sheet-share').replaceChildren(StatNavigace.odkazTlacitko());
    el('card-controls').onchange = (e) => {
      const params = new URLSearchParams(), before = hashParams();
      for (const id of ['stat','tema','porovnat','rok']) {
        if (el(id).value && !(id === 'porovnat' && el(id).value === el('stat').value)) params.set(id,el(id).value);
      }
      // Zvolený rok platí dál, i když se místo něj zrovna ukazuje nejbližší s údaji.
      if (e.target.id !== 'rok' && before.has('rok')) params.set('rok', before.get('rok'));
      // Otevřený graf ukazatele patří k tématu, jiný stát ani rok ho nezavře.
      if (e.target.id !== 'tema' && before.has('karta-graf')) params.set('karta-graf', before.get('karta-graf'));
      location.hash = params.toString();
    };
    window.addEventListener('hashchange', onHash);
    StatNavigace.sledujPosun();
    await render();
  }
  init().catch(failed);
})();
