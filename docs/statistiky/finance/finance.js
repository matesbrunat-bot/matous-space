'use strict';

(() => {
  const el = (id) => document.getElementById(id);
  const main = 'gov_10a_main';
  const edp = 'gov_10dd_edpt1';
  const medianName = 'Medián EU27';
  const sourceNames = {gov_10a_main:'Národní účty', gov_10dd_edpt1:'Saldo EDP',
    gov_10a_taxag:'Daně', gov_10a_exp:'COFOG', DF_TABLE12_REV:'Příjmy', DF_TABLE12_EXP:'Výdaje',
    DF_TABLE12_BAL:'Saldo', DF_TABLE10:'Daně', DF_TABLE11:'COFOG', statcan_10100005:'CCOFOG',
    GFS_SOO:'Vládní operace', GFS_COFOG:'COFOG', GFS_SSUC:'Hotovostní výkaz', WEO:'World Economic Outlook'};
  const coverageSection = {id:'kryti', name:'Rozpočtová bilance', source:main, root:'TE', chartOnly:true,
    rows:[{code:'TE', parent:null, name:'Výdaje celkem'}, {code:'TR', parent:'TE', name:'Krytí veřejných výdajů příjmy'}]};
  const money = new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 2 });
  const share = new Intl.NumberFormat('cs-CZ', { style: 'percent', maximumFractionDigits: 2 });
  const tenths = new Intl.NumberFormat('cs-CZ', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const narrowScale = window.matchMedia('(max-width: 40rem)');
  const descriptions = {
    prijmy: 'Příjmy vládních institucí podle druhu transakce. Základem podílu jsou celkové veřejné příjmy.',
    vydaje: 'Výdaje podle druhu transakce, například mzdy, nákupy, úroky nebo investice. Základem podílu jsou celkové veřejné výdaje v hlavních účtech.',
    dane: 'Daňové příjmy a sociální příspěvky. Základ zahrnuje i imputované příspěvky a odečítá předepsané, pravděpodobně nedobytné částky.',
    ucel: 'Účel veřejných výdajů podle klasifikace COFOG. Podíly vycházejí z celku ve stejném vydání tabulky COFOG.',
  };
  const socialDefinition = 'Dávky a služby podle ESSPROS zahrnují i některé nestátní systémy. Základem podílu jsou všechny dávky dané oblasti ve stejné zemi a roce.';
  let db;
  let store;
  let requestNumber = 0;
  let exportRows = [];
  let exportName = '';
  let nextFocus;
  let trend;
  let activeView;
  const rankList = new FinanceTable({id:'rank', prefix:'poradi', order:'poradi', availability:['S dostupným údajem', 'Bez údaje']}, changeList);
  const summaryList = new FinanceTable({id:'summary', prefix:'souhrn', order:'nazev', availability:['Úplné souhrny', 'Neúplné souhrny']}, changeList);
  const detailList = new FinanceTable({id:'detail', prefix:'rozpis', items:true, availability:['S dostupnou částkou', 'Bez částky ve zvolené měně']}, changeList);

  function changeList(changes, replace) {
    const hash = href(changes);
    if (hash === location.hash) return;
    if (replace) history.replaceState(history.state, '', hash);
    else history.pushState(null, '', hash);
    render();
  }

  function node(tag, text) {
    const item = document.createElement(tag);
    if (text !== undefined) item.textContent = text;
    return item;
  }

  function styled(tag, className, text) {
    const element = node(tag, text);
    element.className = className;
    return element;
  }

  function option(value, text) {
    return new Option(text, value);
  }

  function header(id, names) {
    const row = node('tr');
    names.forEach((name) => {
      const th = node('th');
      th.append(name);
      th.scope = 'col';
      row.append(th);
    });
    el(id).replaceChildren(row);
  }

  function number(value, divisor = 1) {
    return value == null ? '—' : money.format(value / divisor);
  }

  function ratio(value, denominator) {
    return value == null || denominator == null || denominator === 0 ? null : value / denominator;
  }

  function nationalRatio(part, total) {
    return ratio(part?.[1], total?.[1]);
  }

  function percentage(value) {
    if (value == null) return '—';
    if (value > 0 && value < 0.0001) return '< 0,01 %';
    if (value < 0 && value > -0.0001) return '> −0,01 %';
    return share.format(value);
  }

  const flag = observationNote;

  function link(href, label) {
    const a = node('a', label);
    a.href = href;
    return a;
  }

  function route() {
    const fragment = location.hash.slice(1);
    const params = new URLSearchParams(fragment.includes('=') ? fragment : '');
    let view = financeViews.has(fragment) ? fragment : params.get('zobrazeni');
    // Older graph links selected a chart within the book; older table links only specified filters.
    const oldChart = params.get('graf');
    if ((!view || view === 'kniha') && ['srovnani', 'vyvoj'].includes(oldChart)) view = oldChart;
    if (!financeViews.has(view)) {
      const tableLink = ['rok', 'stat', 'mena', 'cleneni', 'skupina'].some((key) => params.has(key));
      view = tableLink || el('snapshot') ? 'tabulky' : 'kniha';
    }
    return {view, params};
  }

  function href(changes) {
    const {view, params} = route();
    const destination = changes.zobrazeni || view;
    if (db && (params.has('rozpis-od') || params.has('rozpis-do')) && (params.get('rozpis-sloupec') || 'castka') === 'castka') {
      const currency = (code) => db.countries.find((c) => c.code === code)?.currency;
      const unit = params.get('mena') || 'national';
      const newUnit = changes.mena || unit;
      if (newUnit !== unit || ('stat' in changes && newUnit === 'national' && currency(changes.stat) !== currency(params.get('stat')))) {
        params.delete('rozpis-od');
        params.delete('rozpis-do');
      }
    }
    if (['srovnani', 'vyvoj'].includes(view) && ['srovnani', 'vyvoj'].includes(destination) && !params.has('ukazatel')) {
      const section = el('compare-section').value, item = el('compare-item').value;
      if (section && item) params.set('ukazatel', section + '.' + item);
    }
    for (const key of ['graf', 'zobrazeni', 'prijmy-strana', 'vydaje-strana']) params.delete(key);
    for (const [key, val] of Object.entries(changes)) {
      if (key === 'zobrazeni') continue;
      if (val) params.set(key, val);
      else params.delete(key);
    }
    if (destination !== 'tabulky') params.delete('tabulka');
    return params.size ? '#zobrazeni=' + destination + '&' + params : '#' + destination;
  }

  function sourceKey(country, section) {
    if (section.id === 'bilance') return country?.balanceSource || edp;
    const override = country?.sourceOverrides?.[section.bookSide || section.id];
    if (override && (!section.profile || section.profile === country.profile)) return override;
    if (section.profile) return section.profile === country?.profile ? section.source : undefined;
    if (section.country || !country?.profile) return section.source;
    return db.sourceProfiles[country.profile][section.id];
  }

  function accounts(year, country, section) {
    if (section.id === 'kryti') {
      return {TR:accounts(year, country, {id:'prijmy',source:main}).TR, TE:accounts(year, country, {id:'vydaje',source:main}).TE};
    }
    return db.data[year]?.[country.code]?.[sourceKey(country, section)] || {};
  }

  function bookSection(country, side) {
    return db.sections.find((s) => s.bookSide === side && s.profile === country?.profile) ||
      db.sections.find((s) => s.id === side);
  }

  // GFSM-specific categories have no national-accounts counterpart. Only mapped
  // indicators such as VAT can use another provider's amounts and denominator.
  function comparableSection(country, section, code) {
    if (section.bookSide && section.profile !== country?.profile) {
      const standard = db.sections.find((s) => s.id === section.bookSide);
      if (standard.rows.some((r) => r.code === code)) return standard;
    }
    return section;
  }

  function sourcesFor(country, section, code) {
    if (section.indicatorTopic) return countryIndicators.sourceKeys(country, indicator(section, code), sourceKey);
    if (section.id === 'kryti' || code === 'KRYTI') {
      return ['prijmy','vydaje'].map((id) => sourceKey(country, {id, source:main}));
    }
    if (country?.profile === 'weo' && !['TR','TE','B9'].includes(code)) return [];
    return [sourceKey(country, comparableSection(country, section, code))];
  }

  function periodName(country, year) {
    return countryIndicators.period(country.fiscalPeriod, year);
  }

  const basisNames = {AC:'akruálně', CA:'hotovostně'};
  function reportingNotes(year, countries) {
    const box = el('gfs-note');
    box.replaceChildren();
    for (const country of countries.filter((c) => ['gfs','weo'].includes(c?.profile))) {
      if (box.childNodes.length) box.append(node('br'));
      if (country.profile === 'weo') {
        if (country.hasBudget === false) {
          box.append(node('span', country.name + ' · MMF pro tento stát dosud nezveřejnil historické rozpočtové souhrny. '),
            link(db.sources.WEO.url, 'MMF · WEO'));
          continue;
        }
        const line = node('span', country.name + ' · ' + periodName(country, year) + ' · ' + country.scope + '. ');
        if (country.code === 'IN') line.append('Souhrn sestavuje MMF odhadem z účtů ústřední vlády a indických států. ');
        if (activeView === 'kniha' || activeView === 'tabulky') line.append('WEO zveřejňuje souhrny bez položkového rozpisu. ');
        line.append(link(db.sources.WEO.url, 'MMF · WEO'));
        box.append(line);
        continue;
      }
      const basis = country.accountingBasis?.[year] || {};
      const parts = [['TR', 'Příjmy'], ['TE', 'Výdaje'], ['TOTAL', 'COFOG']]
        .filter(([code]) => basisNames[basis[code]]);
      const entries = parts.map(([code, name]) => name + ' ' + basisNames[basis[code]]);
      const line = node('span', country.name + ' · ' + year + ' · GFSM 2014' + (entries.length ? ' · ' + entries.join(', ') : ''));
      if (country.coverageNote) line.append('. ', country.coverageNote, ' ', link(country.coverageUrl, 'Rozsah vykazování'));
      box.append(line);
    }
    box.hidden = !box.childNodes.length;
  }

  function sourceLinks(container, keys) {
    const sources = [...new Set(keys)].filter((key) => db.sources[key]);
    container.replaceChildren();
    for (const key of sources) {
      if (container.childNodes.length) container.append(' · ');
      const meta = db.sources[key];
      container.append(link(meta.url, (meta.provider || 'Eurostat') + ' · ' + (meta.shortName || sourceNames[key] || 'ESSPROS')));
    }
  }

  function sourceLine(section, country) {
    const meta = db.sources[sourceKey(country, section)];
    const box = el('source');
    box.replaceChildren();
    if (!meta) return;
    if (meta.updated) box.append('Aktualizace zdroje ' + meta.updated.slice(0, 10).split('-').reverse().join('. ') + ' · ');
    box.append(link(meta.url, meta.provider || 'Eurostat'), ' · ', link(meta.metadata, 'Metodika'), ' · ', link(meta.query, 'Zdrojová data'));
  }

  const shortNames = { TR:'Příjmy', TE:'Výdaje', P2:'Mezispotřeba', P11_P12_P131:'Produkce a platby za netržní produkci' };
  const shortName = (row) => shortNames[row.code] || row.name;
  const decimal = (n) => n == null ? '—' : tenths.format(n).replace('-', '−');
  const billions = (n) => n == null ? '—' : decimal(n / 1000);

  function viewLink(changes, label, focus) {
    const a = link(href(changes), label);
    if (focus) a.dataset.focus = focus;
    return a;
  }

  const defaultIndicators = { prijmy:'D211REC', vydaje:'D1PAY', gfs_prijmy:'G11_T', gfs_vydaje:'G27_T', ucel:'GF07', dane:'D211' };
  const chartBases = {
    kryti:'Příjmy v procentech celkových výdajů',
    prijmy:'Podíl na celkových veřejných příjmech',
    vydaje:'Podíl na celkových veřejných výdajích',
    ucel:'Podíl na celkových veřejných výdajích podle COFOG',
    dane:'Podíl na daních a čistých sociálních příspěvcích po odpočtu nedobytných částek'
  };
  const chartPercent = (value) => value == null ? '—' : percentage(value / 100);
  const percentUnit = (row) => !row.unit || row.unit.startsWith('%');
  const gapUnit = (row) => percentUnit(row) ? 'p. b.' : row.unit;
  const chartValue = (value, row) => value == null ? '—' : percentUnit(row) ? chartPercent(value) : number(value) + ' ' + row.unit;
  const axisValue = (value, row) => scaleNumber.format(value) + (percentUnit(row) ? ' %' : '');
  const smallDifference = new Intl.NumberFormat('cs-CZ', { maximumSignificantDigits: 2 });
  const scaleNumber = new Intl.NumberFormat('cs-CZ', { maximumSignificantDigits: 5 });
  const charts = createFinanceCharts({el,node,styled,svgNode,link,href,chartValue,chartPercent,number,tickStep,download:downloadRows});

  function indicator(section, code) {
    return section.rows.find((row) => row.parent && row.code === code) ||
      section.rows.find((row) => row.code === defaultIndicators[section.id]) ||
      section.rows.find((row) => row.parent);
  }

  function chartKey(section, code) {
    return section.id + '.' + indicator(section, code).code;
  }

  function indicatorName(section, row) {
    if (!section.rows.some((other) => other.code !== row.code && other.name === row.name)) return row.name;
    return row.name + ' · ' + section.rows.find((other) => other.code === row.parent).name + ' (' + row.code + ')';
  }

  function itemOptions(select, section) {
    if (select.dataset.section === section.id) return;
    const groups = new Map(), options = document.createDocumentFragment();
    const parents = new Set(section.rows.map((row) => row.parent));
    for (const row of section.rows.filter((row) => row.parent)) {
      if (row.parent === section.root && parents.has(row.code)) {
        const group = node('optgroup');
        group.label = row.name;
        groups.set(row.code, group);
        options.append(group);
      } else {
        groups.set(row.code, groups.get(row.parent) || options);
      }
      groups.get(row.code).append(option(row.code, indicatorName(section, row)));
    }
    select.replaceChildren(options);
    select.dataset.section = section.id;
  }

  function countryShares(year, section, item) {
    return db.countries.map((country) => {
      if (section.indicatorTopic) return countryIndicators.entry(db, country, year, item, flag);
      const cells = accounts(year, country, comparableSection(country, section, item.code));
      const part = cells[item.code], total = cells[section.root];
      const fraction = nationalRatio(part, total);
      const reason = part?.[1] == null ? 'Chybí částka položky' : total?.[1] == null ? 'Chybí celková částka' : total[1] === 0 ? 'Nulový základ' : '';
      const basis = country.accountingBasis?.[year]?.[section.root];
      const notes = new Set([reason, flag(part?.[3]), flag(total?.[3]), basisNames[basis]].filter(Boolean));
      const breakBefore = [part?.[3], total?.[3]].some((s) => s?.includes('b'));
      return { country, value:fraction == null ? null : fraction * 100, note:[...notes].join(' · '), breakBefore };
    }).sort((a, b) => {
      if (a.value == null) return b.value == null ? 0 : 1;
      return b.value == null ? -1 : b.value - a.value;
    });
  }

  function annualComparison(year, section, item, country, peer) {
    const rows = countryShares(year, section, item);
    const available = rows.filter((entry) => entry.value != null);
    const members = available.filter((entry) => entry.country.eu !== false);
    const n = members.length;
    const median = n ? (members[Math.floor(n / 2)].value + members[Math.floor((n - 1) / 2)].value) / 2 : null;
    const primary = rows.find((entry) => entry.country.code === country.code);
    const reference = peer ? rows.find((entry) => entry.country.code === peer.code) :
      {value:median, note:n + ' z 27 států EU'};
    return { year, rows, available, members, median, memberCount:n, primary, reference };
  }

  function comparedEntries(point, peer) {
    return [point.primary, ...(peer ? [point.reference] : point.members)].filter((entry) => entry.value != null);
  }

  function difference(first, second) {
    if (first == null || second == null) return null;
    const delta = first - second, absolute = Math.abs(delta);
    const digits = absolute > 0 && absolute < .01 ? smallDifference.format(absolute) : money.format(absolute);
    return (delta > 0 ? '+' : delta < 0 ? '−' : '') + digits;
  }

  function tickStep(roughStep) {
    const magnitude = 10 ** Math.floor(Math.log10(roughStep));
    return [1, 2, 5, 10].find((n) => n * magnitude >= roughStep) * magnitude;
  }

  // Both bars and the country marks use the same zero-based scale.
  function drawScale(rows, first, reference, peerCode, median, visible, item) {
    const minimum = Math.min(0, rows[rows.length - 1].value);
    const maximum = Math.max(0, rows[0].value);
    const roughStep = (maximum - minimum || 1) / (narrowScale.matches ? 3 : 6);
    const step = tickStep(roughStep);
    const lowTick = Math.floor(minimum / step);
    const highTick = Math.max(lowTick + 1, Math.ceil(maximum / step));
    const count = highTick - lowTick;
    const position = (value) => 100 * (value / step - lowTick) / count;
    const scale = el('compare-scale');
    scale.style.setProperty('--step', 100 / count + '%');
    scale.classList.toggle('no-median', median == null);
    if (median != null) scale.style.setProperty('--median', position(median) + '%');
    for (const [id, value] of [['compare-primary-mark', first.value], ['compare-peer-mark', reference]]) {
      const mark = el(id);
      mark.classList.toggle('unavailable', value == null);
      if (value == null) continue;
      const x = position(value), zero = position(0);
      mark.style.setProperty('--from', Math.min(x, zero) + '%');
      mark.style.setProperty('--length', Math.abs(x - zero) + '%');
      mark.style.setProperty('--point', x + '%');
    }
    const ticks = document.createDocumentFragment();
    const ordered = rows.filter((entry) => visible.has(entry.country.code)).reverse();
    const entry = ordered.find((entry) => entry.country.code === peerCode) ||
      ordered.find((entry) => entry.country.code !== first.country.code);
    for (const {country, value, note} of ordered) {
      const current = country.code === first.country.code;
      const id = 'compare-spot-' + country.code;
      const tick = current ? node('span') : viewLink({ porovnat:country.code }, '', id);
      tick.className = 'country-tick';
      tick.id = id;
      tick.classList.toggle('primary-tick', current);
      tick.classList.toggle('peer-tick', country.code === peerCode);
      const x = position(value);
      tick.style.left = x + '%';
      if (current) tick.setAttribute('aria-hidden', 'true');
      else {
        tick.tabIndex = country.code === entry?.country.code ? 0 : -1;
        tick.classList.toggle('tip-start', x < 30);
        tick.classList.toggle('tip-end', x > 70);
        tick.setAttribute('aria-label', [country.name, chartValue(value, item), note].filter(Boolean).join(' · '));
      }
      ticks.append(tick);
    }
    el('compare-distribution').replaceChildren(ticks);
    const labels = document.createDocumentFragment();
    for (let i = lowTick; i <= highTick; i++) {
      const label = node('span', axisValue(i * step, item));
      label.style.left = (i - lowTick) * 100 / count + '%';
      labels.append(label);
    }
    el('compare-axis').replaceChildren(labels);
  }

  function ranking(rows, primaryCode, peerCode, params, year, section, item) {
    const body = document.createDocumentFragment();
    let place = 0;
    const records = rows.map(({country, value, note}, index) => {
      if (index === 0 || value !== rows[index - 1].value) place = index + 1;
      return {country, code:country.code, nazev:country.name, eu:country.eu !== false, poradi:value == null ? null : place,
        podil:value, stav:note, hasData:value != null};
    });
    const selected = rankList.select(records, params, [
      {key:'poradi', label:'Celkové pořadí', numeric:true, first:'asc'}, {key:'nazev', label:'Stát'},
      {key:'podil', label:item.unit ? 'Hodnota' : 'Podíl', numeric:true, range:item.unit ? 'Hodnota (' + item.unit + ')' : 'Podíl (%)'}, {key:'stav', label:'Stav údajů'}
    ]);
    exportName = ['srovnani', section.id, item.code, year].join('-');
    exportRows = [['Rok','Kód státu','Stát','Pořadí','Ukazatel','Hodnota','Jednotka','Stav','Zdroj'],
      ...selected.map((r) => [year,r.code,r.nazev,r.poradi,item.name,r.podil,item.unit || '%',r.stav,
        sourcesFor(r.country, section, item.code).filter(Boolean).join(' + ')])];
    el('chart-csv').disabled = !selected.length;
    for (const {country, podil, poradi, stav} of selected) {
      const tr = node('tr');
      const isPrimary = country.code === primaryCode;
      if (isPrimary) tr.className = 'rank-primary';
      if (country.code === peerCode) tr.className = 'rank-peer';
      const state = node('th');
      state.scope = 'row';
      if (isPrimary || podil == null) {
        state.textContent = country.name;
      } else {
        const id = 'rank-' + country.code;
        const compare = viewLink({ porovnat:country.code }, country.name, id);
        compare.id = id;
        compare.setAttribute('aria-label', 'Porovnat s vybraným státem · ' + country.name);
        state.append(compare);
      }
      tr.append(node('td', poradi == null ? '—' : poradi + '.'), state, node('td', chartValue(podil, item)), node('td', stav));
      body.append(tr);
    }
    rankList.showRows(el('compare-ranking'), body, 4);
    return new Set(selected.map((r) => r.code));
  }

  function svgNode(tag, attributes, text) {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    if (text !== undefined) element.textContent = text;
    return element;
  }

  // ---------- Vývoj v čase ----------
  // Volby grafu v adrese: cas-staty (až 2 další státy), cas-pozadi (ostatní státy šedě),
  // cas-pasmo (rozptyl EU27 / světa), cas-meritko (nula / log), cas-prepocet (index / změna od vybraného roku).
  const trendKeys = {staty:'cas-staty', pozadi:'cas-pozadi', pasmo:'cas-pasmo', meritko:'cas-meritko', prepocet:'cas-prepocet'};
  const trendScopes = {eu:'EU27', svet:'světa'};
  const trendUi = {pointer:false, hover:null, tap:null, bound:false, bubble:null};
  const indexNumber = new Intl.NumberFormat('cs-CZ', {minimumFractionDigits:1, maximumFractionDigits:1});
  const trendEmpty = {value:null, note:'', breakBefore:false};

  function trendOptions(params, country, peer) {
    const taken = new Set([country.code, peer?.code]);
    const extras = [];
    for (const code of (params.get(trendKeys.staty) || '').split(',')) {
      const found = db.countries.find((c) => c.code === code);
      if (found && !taken.has(code) && extras.length < 2) {
        extras.push(found);
        taken.add(code);
      }
    }
    const pick = (key, allowed) => allowed.includes(params.get(key)) ? params.get(key) : null;
    return {extras, pozadi:pick(trendKeys.pozadi, ['eu', 'svet']), pasmo:pick(trendKeys.pasmo, ['eu', 'svet']),
      meritko:pick(trendKeys.meritko, ['nula', 'log']), prepocet:pick(trendKeys.prepocet, ['index', 'zmena'])};
  }

  // Hodnota pojmenované řady v jednom roce (stát nebo medián EU27).
  function trendEntry(series, point) {
    if (series.kind === 'median') return {value:point.median, note:point.memberCount + ' z 27 států EU', breakBefore:false};
    return point.byCode.get(series.code) || trendEmpty;
  }

  // Přepočet na index (vybraný rok = 100) nebo na změnu oproti vybranému roku.
  function trendTransform(mode, base) {
    if (!mode) return (v) => v;
    if (base == null || (mode === 'index' && !(base > 0))) return () => null;
    return mode === 'index' ? (v) => v == null ? null : v / base * 100 : (v) => v == null ? null : v - base;
  }

  function trendFormat(value) {
    if (value == null) return '—';
    if (trend.opts.prepocet === 'index') return indexNumber.format(value).replace('-', '−');
    if (trend.opts.prepocet === 'zmena') return difference(value, 0) + ' ' + gapUnit(trend.row);
    return chartValue(value, trend.row);
  }

  function trendAxis(value) {
    if (trend.opts.prepocet === 'index') return StatGrafy.popisOsy(value);
    if (trend.opts.prepocet === 'zmena') return (value > 0 ? '+' : '') + StatGrafy.popisOsy(value).replace('-', '−');
    return axisValue(value, trend.row);
  }

  // Řada jednoho státu přepočtená podle zvolených hodnot: Map rok → {value, raw, note, breakBefore}.
  function trendTrack(series) {
    const base = trendEntry(series, trend.selected).value;
    const transform = trendTransform(trend.opts.prepocet, base);
    const track = new Map();
    for (const point of trend.points) {
      const entry = trendEntry(series, point);
      let value = transform(entry.value);
      if (trend.logScale && !(value > 0)) value = null;
      track.set(point.year, {value, raw:entry.value, note:entry.note, breakBefore:entry.breakBefore});
    }
    track.base = base;
    return track;
  }

  function trendPath(track, x, y) {
    const parts = [], isolated = [];
    let previous;
    const years = [...track.keys()];
    years.forEach((year, i) => {
      const {value, breakBefore} = track.get(year);
      if (value == null) return;
      const joined = previous === Number(year) - 1 && !breakBefore;
      const next = track.get(years[i + 1]);
      if (!joined && (next?.value == null || next.breakBefore)) isolated.push([year, value]);
      parts.push((joined ? 'L' : 'M') + x(year).toFixed(1) + ' ' + y(value).toFixed(1));
      previous = Number(year);
    });
    return {d:parts.join(' '), isolated};
  }

  // Plocha pásma po souvislých úsecích let.
  function trendBand(x, y, low, high) {
    const shapes = [];
    let run = [];
    const flush = () => {
      if (!run.length) return;
      if (run.length === 1) {
        const [year, s] = run[0], cx = x(year);
        shapes.push(`M${cx - 3} ${y(s[high])} H${cx + 3} V${y(s[low])} H${cx - 3} Z`);
      } else {
        const top = run.map(([year, s]) => x(year).toFixed(1) + ' ' + y(s[high]).toFixed(1));
        const under = run.reverse().map(([year, s]) => x(year).toFixed(1) + ' ' + y(s[low]).toFixed(1));
        shapes.push('M' + top.join(' L') + ' L' + under.join(' L') + ' Z');
      }
      run = [];
    };
    for (const point of trend.points) {
      const summary = trend.band.get(point.year);
      if (summary) run.push([point.year, summary]);
      else flush();
    }
    flush();
    return shapes.join(' ');
  }

  function trendBubble(point) {
    const rows = [styled('strong', '', point.year + (trend.opts.prepocet && point === trend.selected ? ' · základ' : ''))];
    const row = (color, name, value, kind) => {
      const line = styled('span', 'trend-tip-row');
      const key = styled('i', 'trend-swatch');
      key.style.setProperty('--c', color);
      if (kind) key.dataset.kind = kind;
      line.append(key, styled('span', 'trend-tip-name', name), styled('b', 'mono', value));
      return line;
    };
    const hovered = trendUi.hover && trend.context.find((c) => c.country.code === trendUi.hover);
    if (hovered) rows.push(row('#415a7d', hovered.country.name, trendFormat(hovered.track.get(point.year)?.value), 'context'));
    for (const s of trend.series) rows.push(row(s.color, s.name, trendFormat(s.track.get(point.year).value), s.kind));
    const band = trend.band.get(point.year);
    if (band) rows.push(styled('small', '', (trend.opts.pasmo === 'eu' ? 'EU27' : 'Svět') + ' · Q1–Q3 ' + trendFormat(band.q1) + ' až ' +
      trendFormat(band.q3) + ' · ' + band.n + ' států'));
    if (hovered && trend.opts.extras.length < 2) rows.push(styled('small', '', 'Klepnutím přidáš stát do grafu'));
    return rows;
  }

  function placeTrendBubble(point) {
    const plot = el('trend-plot'), frame = el('trend-frame');
    const show = trendUi.pointer || document.activeElement === plot || trendUi.tap === point.year;
    if (!show || !trend.layout) return trendUi.bubble.skryj();
    const content = trendBubble(point);
    trendUi.bubble.ukaz(content, 0, 0);
    const box = frame.querySelector('.graf-bublina'), w = box.offsetWidth, h = box.offsetHeight;
    const p = plot.getBoundingClientRect(), f = frame.getBoundingClientRect();
    const {x, y, top, bottom} = trend.layout;
    const at = p.left - f.left + x(point.year);
    const marks = trend.series.map((s) => s.track.get(point.year).value).filter((v) => v != null).map(y);
    const middle = p.top - f.top + (marks.length ? (Math.min(...marks) + Math.max(...marks)) / 2 : (top + bottom) / 2);
    const side = at + 16 + w < f.width ? at + 16 + w / 2 : at - 16 - w / 2;
    trendUi.bubble.ukaz(content, side, Math.max(h + 12, middle + h / 2 + 12));
  }

  function inspectYear(point) {
    trend.active = point;
    if (trend.notedYear !== point.year) {
      comparisonNotes(point.year, [trend.country, trend.peer, ...trend.opts.extras], trend.section, trend.row);
      trend.notedYear = point.year;
    }
    el('trend-year').value = point.year;
    for (const s of trend.series) {
      const {value, raw, note} = s.track.get(point.year);
      s.readout.textContent = trendFormat(value);
      s.readout.title = [trend.opts.prepocet ? chartValue(raw, trend.row) : '', note].filter(Boolean).join(' · ');
      if (s.kind === 'median') s.label.replaceChildren(termButton(s.name + ' (' + point.memberCount + '/27)', 'graf', 'MEDIAN'));
    }
    const gap = difference(trendEntry(trend.series[0], point).value, trendEntry(trend.series[1], point).value);
    el('trend-gap-value').textContent = gap == null ? '—' : gap + ' ' + gapUnit(trend.row);
    el('trend-rows').querySelector('[aria-current]')?.removeAttribute('aria-current');
    el('trend-row-' + point.year)?.setAttribute('aria-current', 'true');
    if (!trend.layout) return;
    const {x, y, top, bottom} = trend.layout;
    const at = x(point.year);
    const marks = [svgNode('line', {class:'trend-guide', x1:at, x2:at, y1:top, y2:bottom})];
    const hovered = trendUi.hover && trend.contextPaths.get(trendUi.hover);
    if (hovered) marks.push(svgNode('path', {class:'trend-context-hover', d:hovered}));
    if (!trend.columns) {
      if (hovered) {
        const value = trend.context.find((c) => c.country.code === trendUi.hover)?.track.get(point.year)?.value;
        if (value != null) marks.push(svgNode('circle', {class:'trend-context-dot', cx:at, cy:y(value), r:3.5}));
      }
      for (const s of [...trend.series].reverse()) {
        const {value} = s.track.get(point.year);
        if (value == null) continue;
        const mark = svgNode('circle', {class:'trend-marker', cx:at, cy:y(value), r:s.kind === 'primary' ? 5 : 4.2});
        mark.style.stroke = s.color;
        marks.push(mark);
      }
    }
    el('trend-cursor').replaceChildren(...marks);
    placeTrendBubble(point);
  }

  function drawTrend() {
    const plot = el('trend-plot');
    if (!trend || plot.hasAttribute('hidden') || !plot.clientWidth) return;
    const {points, series, context, band, columns, opts} = trend;
    const width = plot.clientWidth, height = plot.clientHeight, narrow = width < 560;
    const values = [...series, ...context].flatMap((s) => [...s.track.values()].map((e) => e.value));
    for (const s of band.values()) if (s) values.push(s.min, s.max);
    if (opts.prepocet === 'index') values.push(100);
    const shown = values.filter((v) => v != null);
    if (!shown.length) return;
    let min = Math.min(...shown), max = Math.max(...shown);
    const pad = (max - min) * .04;
    const nula = columns || opts.meritko === 'nula' || (min >= 0 && min - pad < 0) || (max <= 0 && max + pad > 0);
    const top = 14, bottom = height - 31;
    const y = StatGrafy.meritko(trend.logScale, min, max, [bottom, top], {nula, rezerva:.04, pocet:height < 300 ? 4 : 5});
    const ticks = y.znacky;
    const left = Math.max(40, ...ticks.map((v) => trendAxis(v).length * 7.4 + 12));
    const labelText = (s) => narrow ? s.short : s.name;
    const labelWidth = columns ? 0 : Math.max(...series.map((s) => labelText(s).length * 7.3)) + 24;
    const right = width - (columns ? 14 : Math.min(labelWidth, width * .32));
    const firstYear = Number(points[0].year), span = Number(points.at(-1).year) - firstYear;
    const slot = (right - left) / (span + 1);
    const x = (year) => columns ? left + (year - firstYear + .5) * slot :
      span ? left + (year - firstYear) / span * (right - left) : (left + right) / 2;
    trend.layout = {x, y, left, right, top, bottom};
    plot.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    const drawing = document.createDocumentFragment();
    for (const v of ticks) {
      const cy = y(v);
      if (cy < top - 1 || cy > bottom + 1) continue;
      drawing.append(svgNode('line', {class:v === 0 ? 'trend-grid trend-zero' : 'trend-grid', x1:left, x2:right, y1:cy, y2:cy}),
        svgNode('text', {x:left - 9, y:cy + 4, 'text-anchor':'end'}, trendAxis(v)));
    }
    if (opts.prepocet === 'index') {
      const cy = y(100);
      drawing.append(svgNode('line', {class:'trend-grid trend-zero', x1:left, x2:right, y1:cy, y2:cy}));
    }
    const intervals = Math.min(span, Math.max(1, Math.floor((right - left) / 59)));
    for (let i = 0; i <= intervals; i++) {
      const year = firstYear + (intervals ? Math.round(i * span / intervals) : 0);
      const cx = x(year);
      drawing.append(svgNode('line', {class:'trend-tick', x1:cx, x2:cx, y1:bottom, y2:bottom + 4}),
        svgNode('text', {x:cx, y:bottom + 20, 'text-anchor':'middle'}, year));
    }
    if (opts.prepocet) {
      const cx = x(trend.selected.year);
      drawing.append(svgNode('line', {class:'trend-base', x1:cx, x2:cx, y1:top, y2:bottom}));
    }
    if (band.size) {
      drawing.append(svgNode('path', {class:'trend-band outer', d:trendBand(x, y, 'min', 'max')}),
        svgNode('path', {class:'trend-band inner', d:trendBand(x, y, 'q1', 'q3')}));
    }
    trend.contextPaths = new Map();
    if (context.length) {
      const lines = svgNode('g', {class:'trend-context'}), hits = svgNode('g', {class:'trend-context-hits'});
      for (const c of context) {
        const {d, isolated} = trendPath(c.track, x, y);
        trend.contextPaths.set(c.country.code, d + isolated.map(([year, v]) => ` M${x(year) - 2} ${y(v)} h4`).join(''));
        lines.append(svgNode('path', {d}));
        const hit = svgNode('path', {d:trend.contextPaths.get(c.country.code), 'data-code':c.country.code});
        hit.append(svgNode('title', {}, c.country.name));
        hits.append(hit);
      }
      hits.addEventListener('pointerover', (event) => {
        const code = event.target.dataset?.code;
        if (!code || trendUi.hover === code) return;
        trendUi.hover = code;
        inspectYear(trend.active);
      });
      hits.addEventListener('pointerout', (event) => {
        if (event.relatedTarget?.dataset?.code) return;
        trendUi.hover = null;
        inspectYear(trend.active);
      });
      hits.addEventListener('click', (event) => {
        const code = event.target.dataset?.code;
        if (!code || opts.extras.length >= 2) return;
        location.hash = href({[trendKeys.staty]:[...opts.extras.map((c) => c.code), code].join(',')});
      });
      drawing.append(lines, hits);
    }
    if (columns) {
      const zero = y(Math.max(y.domena[0], Math.min(y.domena[1], 0)));
      const group = Math.min(slot * .82, series.length * 22), barWidth = group / series.length;
      for (const point of points) {
        const cx = x(point.year);
        series.forEach((s, i) => {
          const {value, note} = s.track.get(point.year);
          if (value == null) return;
          const cy = y(value);
          const bar = svgNode('rect', {class:'trend-bar', 'data-kind':s.kind, x:cx - group / 2 + i * barWidth + .5, y:Math.min(cy, zero),
            width:Math.max(1, barWidth - 1), height:Math.max(1, Math.abs(zero - cy))});
          bar.style.setProperty('--c', s.color);
          bar.append(svgNode('title', {}, [s.name, point.year, trendFormat(value), note].filter(Boolean).join(' · ')));
          drawing.append(bar);
        });
      }
    } else {
      const dots = points.length <= 16;
      const labels = [];
      for (const s of [...series].reverse()) {
        const {d, isolated} = trendPath(s.track, x, y);
        const line = svgNode('path', {class:'trend-line', 'data-kind':s.kind, d});
        line.style.stroke = s.color;
        drawing.append(line);
        const marks = dots ? [...s.track].filter(([, e]) => e.value != null).map(([year, e]) => [year, e.value]) : isolated;
        for (const [year, value] of marks) {
          const dot = svgNode('circle', {class:'trend-point', cx:x(year), cy:y(value), r:s.kind === 'primary' ? 3.3 : 2.8});
          dot.style.fill = s.color;
          drawing.append(dot);
        }
        const last = [...s.track].reverse().find(([, e]) => e.value != null);
        if (last) labels.push({s, x:x(last[0]) + 6, y:y(last[1].value) + 4});
      }
      labels.sort((a, b) => a.y - b.y);
      for (let i = 1; i < labels.length; i++) labels[i].y = Math.max(labels[i].y, labels[i - 1].y + 14);
      const overflow = labels.length ? labels.at(-1).y - (bottom + 4) : 0;
      if (overflow > 0) labels.forEach((l) => { l.y -= overflow; });
      for (const label of labels) {
        const key = svgNode('line', {class:'trend-label-key', x1:label.x, x2:label.x + 8, y1:label.y - 4, y2:label.y - 4});
        key.style.stroke = label.s.color;
        drawing.append(key, svgNode('text', {class:'trend-end-label', x:label.x + 11, y:label.y}, labelText(label.s)));
      }
    }
    el('trend-drawing').replaceChildren(drawing);
    inspectYear(trend.active);
  }

  function trendRange(params, years = db.years) {
    const from = years.includes(params.get('od')) ? params.get('od') : years[0];
    const to = years.includes(params.get('do')) ? params.get('do') : years.at(-1);
    return from <= to ? [from, to] : [to, from];
  }

  // Ovládání klávesnicí a dotykem; přidá se jednou k pevnému <svg id="trend-plot">.
  function bindTrend() {
    if (trendUi.bound) return;
    trendUi.bound = true;
    const plot = el('trend-plot');
    trendUi.bubble = StatGrafy.bublina(el('trend-frame'));
    plot.addEventListener('pointerenter', (event) => { if (event.pointerType !== 'touch') trendUi.pointer = true; });
    plot.addEventListener('pointerleave', () => {
      trendUi.pointer = false;
      trendUi.hover = null;
      if (trend?.layout) inspectYear(trend.selected);
    });
    plot.addEventListener('click', (event) => {
      if (!trend?.layout || event.pointerType === 'mouse') return;
      trendUi.tap = pointAtPointer(event).year;
      clearTimeout(trendUi.tapTimer);
      trendUi.tapTimer = setTimeout(() => {
        trendUi.tap = null;
        if (trend?.layout) inspectYear(trend.active);
      }, 5000);
      if (trend.selected.year === trendUi.tap) inspectYear(trend.selected);
    });
    plot.addEventListener('keydown', (event) => {
      if (!trend?.layout) return;
      const i = trend.points.indexOf(trend.active), last = trend.points.length - 1;
      const target = {ArrowLeft:i - 1, ArrowRight:i + 1, Home:0, End:last, PageUp:i - 5, PageDown:i + 5}[event.key];
      if (target != null) {
        event.preventDefault();
        inspectYear(trend.points[Math.max(0, Math.min(last, target))]);
      } else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        location.hash = href({rok:trend.active.year});
      } else if (event.key === 'Escape') {
        inspectYear(trend.selected);
      }
    });
    plot.addEventListener('focus', () => { if (trend?.layout) inspectYear(trend.active); });
    plot.addEventListener('blur', () => { if (trend?.layout) inspectYear(trend.selected); });
  }

  function trendControls(opts, country, peer, columns) {
    const picker = styled('div', 'trend-picker');
    picker.append(styled('span', 'graf-prepinac-nazev', 'Další státy'));
    const codes = opts.extras.map((c) => c.code);
    opts.extras.forEach((c, i) => {
      const chip = link(href({[trendKeys.staty]:codes.filter((code) => code !== c.code).join(',') || null}), '');
      chip.className = 'trend-chip';
      chip.setAttribute('aria-label', 'Odebrat stát ' + c.name);
      const key = styled('i', 'trend-swatch');
      key.style.setProperty('--c', StatGrafy.barvyRad[2 + i]);
      if (columns) key.dataset.kind = 'bar';
      const cross = styled('span', 'trend-chip-x', '×');
      cross.setAttribute('aria-hidden', 'true');
      chip.append(key, c.name, cross);
      picker.append(chip);
    });
    if (opts.extras.length < 2) {
      const select = styled('select', 'trend-add');
      select.setAttribute('aria-label', 'Přidat stát do grafu');
      select.append(option('', 'Přidat stát…'));
      const taken = new Set([country.code, peer?.code, ...codes]);
      for (const [label, eu] of [['EU27', true], ['Ostatní státy', false]]) {
        const group = node('optgroup');
        group.label = label;
        group.append(...db.countries.filter((c) => (c.eu !== false) === eu && !taken.has(c.code))
          .sort((a, b) => a.name.localeCompare(b.name, 'cs')).map((c) => option(c.code, c.name)));
        select.append(group);
      }
      select.onchange = () => {
        if (select.value) location.hash = href({[trendKeys.staty]:[...codes, select.value].join(',')});
      };
      const pick = styled('span', 'pick');
      pick.append(select);
      picker.append(pick);
    }
    const base = trend.selected.year;
    return StatGrafy.lista(picker,
      columns ? null : StatGrafy.prepinac('Ostatní státy', trendKeys.pozadi, [[null, 'Skrýt'], ['eu', 'EU27'], ['svet', 'Svět']], opts.pozadi, href),
      columns ? null : StatGrafy.prepinac('Pásmo rozptylu', trendKeys.pasmo, [[null, 'Žádné'], ['eu', 'EU27'], ['svet', 'Svět']], opts.pasmo, href),
      columns ? null : StatGrafy.prepinac('Měřítko', trendKeys.meritko, [[null, 'Přizpůsobit'], ['nula', 'Od nuly'], ['log', 'Logaritmické']], opts.meritko, href),
      StatGrafy.prepinac('Hodnoty', trendKeys.prepocet, [[null, 'Skutečné'], ['index', 'Index (' + base + ' = 100)'], ['zmena', 'Změna od ' + base]], opts.prepocet, href));
  }

  function trendLegend() {
    const items = [];
    const item = (kind, text) => {
      const entry = styled('span', 'trend-legend-item');
      entry.append(styled('i', 'trend-legend-key ' + kind), text);
      items.push(entry);
    };
    if (trend.band.size) {
      const scope = trendScopes[trend.opts.pasmo];
      item('inner', 'Prostřední polovina států ' + scope + ' (Q1–Q3)');
      item('outer', 'Rozpětí min–max ' + scope);
    }
    if (trend.context.length) item('context', 'Ostatní státy ' + (trend.opts.pozadi === 'eu' ? 'EU27' : 'světa') + ' · ' +
      (trend.opts.extras.length < 2 ? 'najetím zobrazíš název, klepnutím stát přidáš' : 'najetím zobrazíš název'));
    el('trend-legend').replaceChildren(...items);
    el('trend-legend').hidden = !items.length;
  }

  function trendTable(row, section, columns) {
    const {series, band, context, opts, points} = trend;
    const scope = trendScopes[opts.pasmo];
    const reference = series[1];
    header('trend-columns', ['Rok', ...series.map((s) => s.name), 'Rozdíl (' + gapUnit(row) + ')',
      ...(band.size ? ['Pásmo ' + scope + ' · Q1–Q3', 'Min–max ' + scope] : [])]);
    const mode = opts.prepocet === 'index' ? ' · index (' + trend.selected.year + ' = 100)' : opts.prepocet === 'zmena' ? ' · změna od ' + trend.selected.year : '';
    const head = ['Rok', 'Ukazatel', 'Jednotka'];
    for (const s of series) head.push(s.name, ...(mode ? [s.name + mode] : []), s.name + ' · stav', s.name + ' · zdroj');
    head.push('Rozdíl ' + series[0].name + ' − ' + reference.name, 'Jednotka rozdílu');
    if (band.size) head.push(...['min', 'Q1', 'medián', 'Q3', 'max', 'počet států'].map((k) => 'Pásmo ' + scope + mode + ' · ' + k));
    head.push(...context.map((c) => c.country.name + mode));
    exportRows = [head];
    const body = document.createDocumentFragment();
    const sources = (codes) => [...new Set(codes.flatMap((c) => sourcesFor(c, section, row.code)))].filter(Boolean).join(' + ');
    for (const point of points) {
      const tr = node('tr'), label = node('th', point.year);
      tr.id = 'trend-row-' + point.year;
      label.scope = 'row';
      tr.append(label);
      const line = [point.year, row.name, row.unit || '%'];
      for (const s of series) {
        const {value, raw, note} = s.track.get(point.year);
        const cell = node('td', trendFormat(value));
        if (mode && raw != null) cell.append(node('small', chartValue(raw, row)));
        if (note) cell.append(node('small', note));
        tr.append(cell);
        line.push(raw, ...(mode ? [value] : []), note, sources(s.kind === 'median' ? point.members.map((m) => m.country) : [point.byCode.get(s.code)?.country].filter(Boolean)));
      }
      const first = trendEntry(series[0], point).value, second = trendEntry(reference, point).value;
      tr.append(node('td', difference(first, second) ?? '—'));
      line.push(first == null || second == null ? null : first - second, gapUnit(row));
      const summary = band.get(point.year);
      if (band.size) {
        tr.append(node('td', summary ? trendFormat(summary.q1) + ' až ' + trendFormat(summary.q3) : '—'),
          node('td', summary ? trendFormat(summary.min) + ' až ' + trendFormat(summary.max) : '—'));
        line.push(...(summary ? [summary.min, summary.q1, summary.median, summary.q3, summary.max, summary.n] : [null, null, null, null, null, 0]));
      }
      line.push(...context.map((c) => c.track.get(point.year)?.value ?? null));
      exportRows.push(line);
      body.append(tr);
    }
    el('trend-rows').replaceChildren(body);
    el('trend-table-note').textContent = context.length ? 'Hodnoty šedých čar ostatních států obsahuje soubor CSV.' : '';
    el('trend-table-note').hidden = !context.length;
  }

  function renderTrend(year, country, peer, section, row, params, type) {
    bindTrend();
    const years = row.unit ? countryIndicators.years(row) : db.years;
    const [start, end] = trendRange(params, years);
    const period = years.filter((y) => y >= start && y <= end);
    el('trend-from').value = start;
    el('trend-to').value = end;
    for (const o of el('trend-from').options) o.disabled = o.value > end;
    for (const o of el('trend-to').options) o.disabled = o.value < start;
    el('trend-year').replaceChildren(...period.map((y) => option(y, y)));
    const points = period.map((y) => annualComparison(y, section, row, country, peer));
    for (const point of points) point.byCode = new Map(point.rows.map((entry) => [entry.country.code, entry]));
    const selected = points.find((p) => p.year >= year) || points.at(-1);
    const opts = trendOptions(params, country, peer);
    const columns = type === 'sloupce';
    const colors = StatGrafy.barvyRad;
    const series = [{code:country.code, name:country.name, short:country.code, color:colors[0], kind:'primary'},
      peer ? {code:peer.code, name:peer.name, short:peer.code, color:colors[1], kind:'peer'} :
        {code:null, name:medianName, short:'EU27', color:colors[1], kind:'median'},
      ...opts.extras.map((c, i) => ({code:c.code, name:c.name, short:c.code, color:colors[2 + i], kind:'extra'}))];
    const peerName = series[1].name;
    trend = {points, active:selected, selected, country, peer, peerName, row, section, years, isMedian:!peer, columns, opts, series,
      context:[], band:new Map(), contextPaths:new Map(), logScale:false};
    const notes = [];
    // Logaritmické měřítko jen pro kladné hodnoty (ne pro změnu oproti roku a ne pro sloupce).
    if (opts.meritko === 'log' && !columns) {
      if (opts.prepocet === 'zmena') notes.push('Logaritmické měřítko nelze použít pro změnu oproti roku, graf má lineární osu.');
      else {
        const scope = [opts.pozadi, opts.pasmo].includes('svet') ? db.countries : opts.pozadi || opts.pasmo ? db.countries.filter((c) => c.eu !== false) : [];
        const all = [...series.flatMap((s) => points.map((p) => trendEntry(s, p).value)),
          ...scope.flatMap((c) => points.map((p) => p.byCode.get(c.code)?.value))].filter((v) => v != null);
        trend.logScale = all.length > 0 && all.every((v) => v > 0);
        if (!trend.logScale) notes.push('Logaritmické měřítko vyžaduje jen kladné hodnoty, graf má proto lineární osu.');
      }
    }
    for (const s of series) s.track = trendTrack(s);
    if (opts.prepocet) {
      const missing = series.filter((s) => s.track.base == null || (opts.prepocet === 'index' && !(s.track.base > 0)));
      if (missing.length) notes.push((opts.prepocet === 'index' ? 'Index' : 'Změnu') + ' nelze spočítat pro ' + missing.map((s) => s.name).join(', ') +
        ' · ' + (opts.prepocet === 'index' ? 'v roce ' + selected.year + ' chybí kladná hodnota.' : 'v roce ' + selected.year + ' chybí údaj.') + ' Zvol jiný rok.');
    }
    const named = new Set(series.map((s) => s.code));
    const inScope = (scope) => (c) => scope === 'svet' || c.eu !== false;
    const tracks = new Map();
    const countryTrack = (c) => {
      if (!tracks.has(c.code)) tracks.set(c.code, trendTrack({code:c.code, kind:'context'}));
      return tracks.get(c.code);
    };
    if (opts.pozadi && !columns) {
      trend.context = db.countries.filter((c) => inScope(opts.pozadi)(c) && !named.has(c.code))
        .map((c) => ({country:c, track:countryTrack(c)})).filter((c) => [...c.track.values()].some((e) => e.value != null));
    }
    if (opts.pasmo && !columns) {
      const members = db.countries.filter(inScope(opts.pasmo)).map(countryTrack);
      for (const point of points) {
        const summary = StatGrafy.souhrn(members.map((t) => t.get(point.year).value).filter((v) => v != null));
        if (summary && summary.n >= 4) trend.band.set(point.year, summary);
      }
    }
    const contributors = new Set([...series.flatMap((s) => s.kind === 'median' ? points.flatMap((p) => p.members.map((m) => m.country)) : [db.countries.find((c) => c.code === s.code)]),
      ...trend.context.map((c) => c.country),
      ...(trend.band.size ? db.countries.filter(inScope(opts.pasmo)) : [])]);
    sourceLinks(el('compare-source'), [...contributors].filter(Boolean).flatMap((c) => sourcesFor(c, section, row.code)));

    el('trend-controls').replaceChildren(trendControls(opts, country, peer, columns));
    const stats = el('trend-stats');
    stats.replaceChildren(...series.map((s) => {
      const box = styled('div', 'trend-stat'), labelBox = styled('span', 'trend-label');
      const key = styled('i', 'trend-swatch');
      key.style.setProperty('--c', s.color);
      key.dataset.kind = columns ? 'bar' : s.kind;
      key.setAttribute('aria-hidden', 'true');
      s.label = node('span', s.name);
      s.readout = node('strong');
      labelBox.append(key, s.label);
      box.append(labelBox, s.readout);
      return box;
    }));
    const gapBox = styled('div', 'trend-stat trend-gap'), gapLabel = styled('span', 'trend-label');
    gapLabel.id = 'trend-gap-label';
    gapLabel.append(termButton('Rozdíl', 'graf', 'ROZDIL'));
    const gapValue = node('strong');
    gapValue.id = 'trend-gap-value';
    gapBox.title = series[0].name + ' − ' + peerName;
    gapBox.append(gapLabel, gapValue);
    stats.append(gapBox);
    el('trend-title').textContent = [indicatorName(section, row), series.map((s) => s.name).join(', '), start === end ? start : start + '–' + end].join(' · ');
    exportName = ['vyvoj', section.id, row.code, country.code, peer?.code || 'EU27-median', ...opts.extras.map((c) => c.code), start, end].join('-');
    el('chart-csv').disabled = false;
    trendTable(row, section, columns);
    trendLegend();
    const shown = series.some((s) => [...s.track.values()].some((e) => e.value != null));
    el('trend-empty').hidden = shown;
    el('trend-note').textContent = notes.join(' ');
    el('trend-note').hidden = !notes.length;
    el('method-trend').textContent = (columns ?
      'Skupina sloupců patří jednomu roku, každý stát má vlastní barvu a všechny sloupce mají společnou nulovou základnu.' :
      'Každá barevná čára je jeden stát nebo medián EU27, popisek je na jejím konci. Šedé čáry ukazují ostatní státy, modré pásmo prostřední polovinu států (Q1–Q3) a světlejší pásmo rozpětí od minima po maximum.') +
      ' Ukázáním na graf zobrazíš hodnoty všech řad v daném roce, kliknutím nebo klávesou Enter rok vybereš. Na klávesnici mění rok šipky, Home a End. ' +
      'Index přepočítá každou řadu tak, aby vybraný rok měl hodnotu 100. Změna ukazuje rozdíl oproti vybranému roku. Logaritmické měřítko zobrazí stejné relativní změny stejně velké. ' +
      'Čára se přeruší při chybějícím údaji a u státu také při zlomu řady označeném zdrojem.';
    const base = narrowScale.matches ? 270 : Math.min(500, Math.max(290, innerHeight * .42));
    el('trend-plot').style.height = StatGrafy.vyska(base, el('trend-plot')) + 'px';
    StatGrafy.nastroje(el('trend-panel'), {nazev:el('trend-title').textContent, soubor:exportName});
    el('trend-plot').toggleAttribute('hidden', !shown);
    el('trend-drawing').replaceChildren();
    el('trend-cursor').replaceChildren();
    trend.layout = null;
    inspectYear(selected);
    drawTrend();
  }

  function scatterPair(row, params, country) {
    const catalog = db.indicators.items;
    const defaults = {dluh:'dluh-hdp', ekonomika:'doziti', demografie:'plodnost', zdravi:'hdp-obyvatele',
      podminky:'hdp-obyvatele', prace:'hdp-obyvatele', vek:'obyvatele', vzdelavani:'hdp-obyvatele',
      prostredi:'hdp-obyvatele', spolecnost:'hdp-obyvatele'};
    const preferred = row.code === 'dluh-hdp' ? 'uroky-prijmy' : defaults[row.topic];
    const other = (code) => catalog.find((item) => item.code === code && item.code !== row.code);
    const yMetric = other(params.get('osa-y')) || other(preferred) || other('doziti');
    const debtPair = [row.code,yMetric.code].sort().join('/') === 'dluh-hdp/uroky-prijmy';
    const scope = params.get('body') || (debtPair && country.eu ? 'eu' : 'svet');
    return {xMetric:row,yMetric,debtPair,worldwide:scope === 'svet'};
  }

  function pairedYear(axes, country, peer, fallback) {
    const {xMetric,yMetric,worldwide} = axes;
    const years = [...xMetric.years].reverse().filter((y) => yMetric.years.includes(y));
    const members = db.countries.filter((c) => worldwide || c.eu);
    const has = (y,c) => {
      const cells = db.indicatorData[y]?.[c.code];
      return cells?.[xMetric.code] && cells?.[yMetric.code];
    };
    return years.find((y) => members.includes(country) && has(y,country) && (!peer || has(y,peer))) ||
      years.find((y) => members.includes(country) && has(y,country)) || years.find((y) => members.some((c) => has(y,c))) || fallback;
  }

  function renderScatter(year, country, visible, axes) {
    const {xMetric,yMetric,debtPair,worldwide} = axes;
    const catalog = db.indicators.items, hasBudget = [xMetric,yMetric].some((item) => item.topic === 'dluh');
    const field = el('scatter-item');
    field.replaceChildren();
    for (const [topic,name] of Object.entries(db.indicators.topics)) {
      const group = node('optgroup');
      group.label = name;
      group.append(...catalog.filter((m) => m.topic === topic && m.code !== xMetric.code).map((m) => option(m.code,m.name)));
      field.append(group);
    }
    field.value = yMetric.code;
    field.onchange = () => { location.hash = href({typ:'body','osa-y':field.value}); };
    const selector = el('scatter-scope');
    selector.value = worldwide ? 'svet' : 'eu';
    selector.onchange = () => { location.hash = href({body:selector.value}); };
    el('scatter-scope-note').hidden = !worldwide || !hasBudget;
    el('scatter-scope-note').textContent = 'U veřejných financí mimo EU se může lišit vykazované období i rozsah institucí. Bod spojuje hodnoty označené stejným rokem.';
    el('scatter-heading').textContent = debtPair ? 'Dluh a úrokové výdaje' : 'Vztah dvou ukazatelů';
    el('scatter-title').textContent = xMetric.name + ' × ' + yMetric.name;
    for (const [id,metric] of [['scatter-x-name',xMetric],['scatter-y-name',yMetric]]) {
      el(id).replaceChildren(termButton(metric.name,metric.topic,metric.code),' · '+metric.unit);
    }
    el('scatter-method').textContent = xMetric.definition + ' ' + yMetric.definition;
    function pair(geo, period) {
      const cells = db.indicatorData[period]?.[geo];
      const a = cells?.[xMetric.code], b = cells?.[yMetric.code];
      return a && b ? {year:period, x:a[0], y:b[0], breakBefore:[a,b].some((c) => c[1]?.includes('b'))} : null;
    }
    const members = db.countries.filter((c) => (worldwide || c.eu) && visible.has(c.code));
    const points = members.map((c) => ({country:c, point:pair(c.code, year)})).filter((p) => p.point);
    const trail = members.includes(country) ? Object.keys(db.indicatorData).sort().filter((y) => y <= year).map((y) => pair(country.code,y)).filter(Boolean) : [];
    const active = points.find((p) => p.country === country);
    const describe = (c, p) => [c.name,p.year,xMetric.name+' '+chartValue(p.x,xMetric),yMetric.name+' '+chartValue(p.y,yMetric)].join(' · ');
    const defaultText = active ? describe(country, active.point) :
      country.name + ' · ' + year + ' · bez bodu ve zvoleném výběru';
    const readout = el('scatter-readout');
    readout.textContent = defaultText;
    el('scatter-count').textContent = year + ' · státy s oběma údaji ve výběru ' + points.length + ' / ' + members.length +
      (trail.length > 1 ? ' · ' + country.name + ' ' + trail[0].year + '–' + trail.at(-1).year : '');
    const captions = ['Stát',xMetric.name+' ('+xMetric.unit+')',yMetric.name+' ('+yMetric.unit+')'];
    header('scatter-columns',captions);
    const table = el('scatter-rows');
    table.replaceChildren();
    for (const {country:c,point} of points) {
      const tr = node('tr');
      tr.append(node('th',c.name),node('td',chartValue(point.x,xMetric)),node('td',chartValue(point.y,yMetric)));
      table.append(tr);
    }
    el('scatter-csv').disabled = !points.length;
    el('scatter-csv').onclick = () => downloadRows([['Rok',...captions],...points.map((p) => [year,p.country.name,p.point.x,p.point.y])],
      'body-'+xMetric.code+'-'+yMetric.code+'-'+year);
    const credits = el('scatter-sources');
    credits.replaceChildren();
    for (const [label,metric] of [['Vodorovná osa',xMetric],['Svislá osa',yMetric]]) {
      const axisSection = db.sections.find((s) => s.id === metric.topic), sources = node('span');
      sourceLinks(sources,points.map((p) => p.country).concat(trail.length ? [country] : []).flatMap((c) => sourcesFor(c,axisSection,metric.code)));
      credits.append(label+' · ',sources,node('br'));
    }
    const plot = el('scatter-plot'), drawing = el('scatter-drawing');
    drawing.replaceChildren();
    const values = [...points.map((p) => p.point), ...trail];
    plot.toggleAttribute('hidden', !values.length);
    if (!values.length) return;
    const width = Math.max(200,plot.clientWidth), height = StatGrafy.vyska(narrowScale.matches ? 220 : Math.min(340,width*.42), plot);
    plot.style.height = height + 'px';
    StatGrafy.nastroje(el('debt-scatter'), {nazev:xMetric.name + ' × ' + yMetric.name + ' · ' + year, soubor:'body-'+xMetric.code+'-'+yMetric.code+'-'+year});
    const yWidth = Math.max(...values.map((p) => scaleNumber.format(Math.trunc(p.y)).length));
    const left = Math.max(34,Math.min(83,yWidth*7.5+16)), right = width-29, top = 14, bottom = height-27;
    plot.setAttribute('viewBox','0 0 ' + width + ' ' + height);
    function axis(key, length, start, horizontal) {
      const min = Math.min(...values.map((p) => p[key])), max = Math.max(...values.map((p) => p[key]));
      const count = horizontal ? Math.max(2,Math.min(6,Math.floor((right-left)/72))) : 5;
      const step = tickStep((max-min || Math.abs(min)*.1 || 1) / count);
      const low = Math.floor(min / step), high = Math.max(low + 1, Math.ceil(max / step));
      const coordinate = (value) => start + (value / step - low) / (high - low) * length;
      for (let i = low; i <= high; i++) {
        const pos = coordinate(i * step);
        drawing.append(svgNode('line', horizontal ? {class:'trend-grid',x1:pos,x2:pos,y1:top,y2:bottom} :
          {class:'trend-grid',x1:left,x2:right,y1:pos,y2:pos}),
        svgNode('text', horizontal ? {x:pos,y:bottom+19,'text-anchor':'middle'} :
          {x:left-7,y:pos+4,'text-anchor':'end'}, scaleNumber.format(i * step)));
      }
      return coordinate;
    }
    const x = axis('x',right - left,left,true), y = axis('y',top - bottom,bottom,false);
    const path = trail.map((p, i) => (i && +trail[i-1].year === +p.year - 1 && !p.breakBefore ? 'L' : 'M') + x(p.x) + ' ' + y(p.y));
    drawing.append(svgNode('path', {class:'scatter-trail',d:path.join(' ')}));
    for (const point of trail) {
      const dot = svgNode('circle', {class:'scatter-history',cx:x(point.x),cy:y(point.y),r:2.5});
      dot.append(svgNode('title', {}, describe(country, point)));
      drawing.append(dot);
    }
    for (const {country:c, point} of [...points.filter((p) => p !== active), ...(active ? [active] : [])]) {
      const label = describe(c, point);
      const changes = {stat:c.code,rok:year,body:selector.value};
      if (c.code === el('compare-peer').value) changes.porovnat = null;
      const mark = svgNode('a', {href:href(changes),'data-geo':c.code,'aria-label':label,class:c === country ? 'scatter-current' : 'scatter-country'});
      mark.append(svgNode('title',{},label),
        svgNode('circle',{class:'scatter-hit',cx:x(point.x),cy:y(point.y),r:7}),
        svgNode('circle',{class:'scatter-mark',cx:x(point.x),cy:y(point.y),r:c === country ? 6 : 4.1}));
      for (const name of ['focus','pointerenter']) mark.addEventListener(name, () => { readout.textContent = label; });
      for (const name of ['blur','pointerleave']) mark.addEventListener(name, () => { readout.textContent = defaultText; });
      mark.id = 'scatter-' + c.code;
      mark.dataset.focus = mark.id;
      drawing.append(mark);
    }
  }

  function comparisonNotes(year, countries, section, row) {
    if (!section.indicatorTopic) return reportingNotes(year, countries);
    const box = el('gfs-note');
    const notes = [];
    for (const country of countries.filter(Boolean)) {
      const observation = countryIndicators.entry(db, country, year, row, flag);
      if (observation.scope) notes.push([country.name, observation.period, observation.scope].join(' · '));
      else if (row.code === 'uroky-prijmy' && country.coverageNote) notes.push(country.name + ' · ' + country.coverageNote);
    }
    box.replaceChildren(...notes.map((note) => node('div', note)));
    box.hidden = !notes.length;
  }

  function selectYears(id, years) {
    const select = el(id), key = years.join(',');
    if (select.dataset.years !== key) {
      select.replaceChildren(...years.map((y) => option(y, y)));
      select.dataset.years = key;
    }
  }

  function renderComparison(year, country, params, timeSeries, tableMode) {
    const [requestedSection, requestedItem] = (params.get('ukazatel') || '').split('.');
    const activeSide = params.get('strana') === 'TE' ? 'vydaje' : 'prijmy';
    const peer = db.countries.find((c) => c.code !== country.code && c.code === params.get('porovnat'));
    let defaultSide = params.has('vydaje') && !params.has('prijmy') ? 'vydaje' : activeSide;
    if (country.profile === 'gfs') defaultSide = accounts(year, country, {id:'ucel'}).TOTAL ? 'ucel' : 'kryti';
    if (country.profile === 'weo' || peer?.profile === 'weo') defaultSide = 'kryti';
    if (tableMode) defaultSide = 'dluh';
    const section = db.sections.find((s) => s.id === requestedSection && !s.country && (!tableMode || s.indicatorTopic)) ||
      db.sections.find((s) => s.id === defaultSide);
    const selectedCode = requestedSection === section.id ? requestedItem : params.get(section.id);
    let row = indicator(section, selectedCode);
    if (!section.indicatorTopic && !selectedCode && (country.profile || peer?.profile)) {
      const present = (item) => [country, peer].filter(Boolean).every((c) => accounts(year, c, section)[item.code]?.[1] != null);
      if (!present(row)) row = section.rows.find((item) => item.parent === section.root && present(item)) || row;
    }
    for (const id of ['year-gap', 'year-edition', 'compare-scale', 'compare-note', 'year-ranking', 'method-year']) el(id).hidden = timeSeries;
    for (const id of ['trend-period', 'trend-panel', 'trend-table', 'method-trend']) el(id).hidden = !timeSeries;
    const selector = el('compare-peer');
    for (const o of selector.options) o.disabled = o.value === country.code;
    selector.value = peer?.code || '';
    const years = row.unit ? countryIndicators.years(row) : db.years;
    if (row.unit) year = years.includes(params.get('rok')) ? params.get('rok') : countryIndicators.defaultYear(db, row, country, peer);
    const type = charts.choose(section,row,params,timeSeries,tableMode);
    el('filter-chart').hidden = tableMode || timeSeries || ['prstenec','pyramida'].includes(type) || (charts.isExtra(type) && !StatGrafy.typ(type).filtr);
    const axes = type === 'body' && scatterPair(row,params,country);
    if (axes && !years.includes(params.get('rok'))) year = pairedYear(axes,country,peer,year);
    selectYears('compare-year', [...years].reverse());
    for (const id of ['trend-from','trend-to']) selectYears(id, years);
    el('comparison').classList.toggle('has-indicator', Boolean(row.unit));
    el('indicator-table-mode').hidden = !row.unit;
    el('return-budget').hidden = !tableMode;
    el('return-budget').firstElementChild.href = href({zobrazeni:'tabulky',tabulka:null,ukazatel:null});
    const modes = {srovnani:'annual-mode', vyvoj:'trend-mode', tabulky:'indicator-table-mode'};
    for (const [view, id] of Object.entries(modes)) {
      el(id).href = href({zobrazeni:view, tabulka:view === 'tabulky' ? 'ukazatele' : null, ukazatel:chartKey(section, row.code)});
      if (view === activeView) el(id).setAttribute('aria-current', 'page');
      else el(id).removeAttribute('aria-current');
    }
    el('compare-year').value = year;
    el('compare-country').value = country.code;
    const select = el('compare-section'), group = tableMode ? 'indicators' : 'all';
    if (select.dataset.group !== group) {
      sectionOptions(select, null, tableMode);
      select.dataset.group = group;
    }
    select.value = section.id;
    itemOptions(el('compare-item'), section);
    el('compare-item').value = row.code;
    el('compare-metric').replaceChildren(termButton(indicatorName(section, row), section.id, row.code));
    el('compare-meaning').textContent = explanation(section, row.code)[0];
    el('compare-unit').textContent = row.unit ? 'Jednotka · ' + row.unit : chartBases[section.bookSide || section.id] || 'Podíl na všech dávkách a službách v oblasti „' + section.name + '“ (ESSPROS)';
    el('method-metric').textContent = row.unit ? row.detail :
      'Podíl se počítá z částek v národní měně za stejné období. U rozpisů je základem celek ze stejné tabulky. U krytí výdajů dělíme příjmy země jejími výdaji.';
    const standard = section.indicatorTopic ? section.name : section.id === 'ucel' ? 'COFOG' : section.profile === 'gfs' ? 'GFSM 2014' :
      section.source.startsWith('spr_') ? 'ESSPROS' : 'Veřejné finance';
    const [start, end] = timeSeries ? trendRange(params, years) : [year, year];
    el('edition').textContent = standard + ' · ' + (start === end ? start : start + '–' + end);
    el('debt-scatter').hidden = type !== 'body';
    el('compare-scale').classList.toggle('compact-readout',type !== 'osa');
    el('annual-visual').hidden = true;
    if (timeSeries) el('method-trend').textContent = charts.method(type);
    else if (!tableMode) el('method-year').textContent = charts.method(type);
    if (timeSeries && charts.isExtra(type)) {
      // Další grafy časových řad kreslí do společného panelu a dostanou data všech let.
      trend = null;
      el('trend-panel').hidden = el('trend-table').hidden = true;
      el('chart-csv').disabled = true;
      const [from, to] = trendRange(params, years);
      const period = years.filter((y) => y >= from && y <= to);
      const series = new Map(period.map((y) => [y, annualComparison(y, section, row, country, peer)]));
      const current = series.get(period.includes(year) ? year : period.at(-1)) || annualComparison(year, section, row, country, peer);
      sourceLinks(el('compare-source'), [...series.values()].flatMap((c) => c.available).flatMap((entry) => sourcesFor(entry.country, section, row.code)));
      const visible = new Set(db.countries.map((c) => c.code));
      charts.render(type,{db,params,year:period.at(-1) || year,section,item:row,primary:current.primary,peer,rows:current.rows,
        available:current.available,visible,accounts,period,series,country,timeSeries:true});
      return;
    }
    if (timeSeries) {
      renderTrend(year, country, peer, section, row, params,type);
      return;
    }
    trend = null;
    comparisonNotes(year, [country, peer], section, row);
    const {rows, available, median, primary, reference} = annualComparison(year, section, row, country, peer);
    sourceLinks(el('compare-source'), available.flatMap((entry) => sourcesFor(entry.country, section, row.code)));
    const n = available.length, referenceName = peer?.name || medianName;
    el('compare-coverage').textContent = 'Údaje za ' + n + ' z ' + rows.length + ' států';
    el('compare-primary-name').textContent = country.name;
    el('compare-peer-name').replaceChildren(peer ? referenceName : termButton(referenceName, 'graf', 'MEDIAN'));
    el('compare-primary-value').textContent = chartValue(primary.value, row);
    el('compare-peer-value').textContent = chartValue(reference.value, row);
    el('compare-primary-value').title = primary.note;
    el('compare-peer-value').title = reference.note;
    el('compare-difference-label').replaceChildren(termButton(country.name + ' − ' + (peer ? referenceName : 'medián EU27'), 'graf', 'ROZDIL'));
    const gap = el('compare-difference');
    const delta = difference(primary.value, reference.value);
    if (delta == null) {
      gap.textContent = '—';
    } else {
      gap.replaceChildren(delta + ' ', node('small', gapUnit(row)));
    }
    el('compare-scale').hidden = tableMode || n === 0;
    const visible = ranking(rows, country.code, peer?.code, params, year, section, row);
    charts.render(type,{db,params,year,section,item:row,primary,peer,rows,available,visible,accounts,country,
      years, series:charts.needsAllYears(type) ? new Map(years.map((y) => [y, annualComparison(y, section, row, country, peer)])) : null});
    el('distribution-label').textContent = rankList.filtered ? 'Státy ve výběru' : 'Všechny státy';
    if (axes) renderScatter(year, country, visible,axes);
    if (n && type === 'osa') drawScale(available, primary, reference.value, peer?.code, median, visible, row);
    else {
      el('compare-distribution').replaceChildren();
      el('compare-axis').replaceChildren();
    }
    const note = el('compare-note');
    const missing = [primary, reference].filter((entry) => entry.country && entry.value == null);
    note.textContent = n ? missing.map((entry) => entry.country.name + ' · ' + entry.note).join(' / ') :
      'Pro tuto položku v roce ' + year + ' chybějí údaje.';
    note.hidden = tableMode || !note.textContent;
    if (tableMode) {
      el('year-gap').hidden = el('method-year').hidden = true;
      el('year-ranking').open = true;
    }
  }

  function formatShare(fraction) {
    if (fraction == null) return '—';
    if (fraction > 0 && fraction < .001) return '< 0,1 %';
    if (fraction < 0 && fraction > -.001) return '> −0,1 %';
    return decimal(100 * fraction) + ' %';
  }

  function reportAmount(obs, currency) {
    const amount = obs?.[1] == null ? 'Údaj nedostupný' : number(obs[1]) + ' mil. ' + currency;
    return [amount, flag(obs?.[3])].filter(Boolean).join(' · ');
  }

  function sortedChildren(section, parent, accounts) {
    return section.rows.filter((row) => row.parent === parent).sort((a, b) => {
      const left = accounts[a.code]?.[1], right = accounts[b.code]?.[1];
      if (left == null) return right == null ? 0 : 1;
      return right == null ? -1 : right - left;
    });
  }

  function fact(list, label, text) {
    const pair = styled('div', 'fact');
    pair.append(node('dt', label), styled('dd', 'mono', text));
    list.append(pair);
  }

  function termButton(label, section, code, geo) {
    const button = styled('button', 'term-trigger', label);
    button.type = 'button';
    button.dataset.termSection = section;
    button.dataset.termCode = code;
    if (geo) button.dataset.geo = geo;
    button.title = 'Vysvětlit ukazatel · ' + label;
    button.setAttribute('aria-haspopup', 'dialog');
    const mark = styled('span', 'term-mark', 'i');
    mark.setAttribute('aria-hidden', 'true');
    button.append(mark);
    return button;
  }

  function explanation(section, code) {
    if (section.indicatorTopic) {
      const row = indicator(section, code);
      return [row.definition, row.detail];
    }
    if (section.id === 'kryti') return financeGlossary.get('bilance', 'KRYTI');
    if (section.profile === 'gfs') {
      const row = section.rows.find((item) => item.code === code);
      return [row.definition, 'MMF vykazuje tuto položku v členění GFSM 2014 pod kódem ' + row.sourceCode +
        '. Podíl z celku používá ' + (section.root === 'TR' ? 'celkové příjmy' : 'celkové výdaje') + ' téže země a roku.'];
    }
    if (section.id === 'ca_ucel') {
      const name = section.rows.find((row) => row.code === code)?.name || section.name;
      return [name + ' v kanadském členění výdajů vládních institucí.', section.description];
    }
    return financeGlossary.get(section.id, code) || [
      'Položka v členění „' + section.name + '“.',
      'Vymezení této položky najdeš v přiložené metodice.'
    ];
  }

  function countryFacts(country, year, unit, section, code) {
    section = comparableSection(country, section, code);
    const box = styled('section', 'term-example');
    box.append(node('h3', country.name + ' · ' + year));
    const list = node('dl');
    if (section.indicatorTopic) {
      const row = indicator(section, code);
      const obs = countryIndicators.entry(db, country, year, row, flag);
      fact(list, row.name, chartValue(obs.value, row));
      fact(list, 'Jednotka', row.unit);
      fact(list, 'Referenční období', obs.period);
      if (obs.scope) fact(list, 'Zahrnuté instituce', obs.scope);
      if (row.code === 'uroky-prijmy' && country.coverageNote) fact(list, 'Rozsah vykazování', country.coverageNote);
      if (obs.note && obs.note !== obs.period) fact(list, 'Poznámka k údaji', obs.note);
      box.append(list);
      return box;
    }
    const cells = accounts(year, country, code === 'KRYTI' ? coverageSection : section);
    const currency = unit === 0 ? 'EUR' : country.currency === 'CZK' ? 'Kč' : country.currency;
    function amount(key) {
      const obs = cells[key];
      const value = obs?.[unit] == null ? 'Údaj nedostupný' : number(obs[unit]) + ' mil.\u00a0' + currency;
      return [value, flag(obs?.[unit + 2])].filter(Boolean).join(' · ');
    }
    if (code === 'KRYTI' || section.id === 'kryti') {
      const coverage = nationalRatio(cells.TR, cells.TE);
      fact(list, 'Příjmy celkem', amount('TR'));
      fact(list, 'Výdaje celkem', amount('TE'));
      fact(list, 'Příjmy na 100 ' + currency + ' výdajů', coverage == null ? '—' : number(100 * coverage) + ' ' + currency);
    } else {
      fact(list, code === 'B9' ? balanceName(country) : 'Částka položky', amount(code));
      const row = section.rows.find((item) => item.code === code);
      if (row?.parent) {
        function addBase(baseCode, label) {
          const base = section.rows.find((item) => item.code === baseCode);
          fact(list, label + ' · ' + base.name, amount(baseCode));
          const denominator = cells[baseCode]?.[1];
          const fraction = nationalRatio(cells[code], cells[baseCode]);
          fact(list, label === 'Celek' ? 'Podíl z celku' : 'Podíl z nadřazené položky',
            denominator === 0 ? 'Nelze určit při nulovém základu' : percentage(fraction));
        }
        addBase(section.root, 'Celek');
        if (row.parent !== section.root) addBase(row.parent, 'Nadřazená položka');
      }
    }
    box.append(list);
    return box;
  }

  const graphTerms = {
    MEDIAN: [medianName, 'Prostřední hodnota mezi současnými členy EU, za které v daném roce známe údaj.', 'Seřadíme dostupné hodnoty členů EU. Při lichém počtu vezmeme prostřední hodnotu, při sudém průměr dvou prostředních. Každý stát má stejnou váhu. Počet dostupných údajů se může mezi roky měnit.'],
    ROZDIL: ['Rozdíl hodnot', 'Od hodnoty prvního státu odečteme hodnotu druhého státu nebo medián EU27.', 'U procent vyjadřujeme rozdíl v procentních bodech. Například 12 % a 9 % se liší o 3 procentní body. U ostatních ukazatelů zachováváme jejich jednotku.']
  };

  function graphFacts(code, point, row, country, peer) {
    const box = styled('section', 'term-example');
    box.append(node('h3', row.name + ' · ' + point.year));
    const list = node('dl');
    if (code === 'MEDIAN') {
      fact(list, 'Členové EU s dostupným údajem', point.memberCount + ' z 27');
      fact(list, medianName, chartValue(point.median, row));
    } else {
      fact(list, country.name, chartValue(point.primary.value, row));
      fact(list, peer?.name || medianName, chartValue(point.reference.value, row));
      const gap = difference(point.primary.value, point.reference.value);
      fact(list, 'Rozdíl', gap == null ? '—' : gap + ' ' + gapUnit(row));
    }
    box.append(list);
    return box;
  }

  function balanceName(country) {
    if (!country) return 'Saldo vládních institucí';
    if (country.balanceSource === 'GFS_SSUC') return 'Saldo hotovostního výkazu';
    if (country.profile === 'weo') return 'Saldo podle WEO';
    if (country.profile === 'gfs') return 'Saldo podle GFSM';
    return (country.balanceSource || edp) === edp ? 'Saldo EDP' : 'Saldo národních účtů';
  }

  function openDefinition(button) {
    const code = button.dataset.termCode;
    const group = button.dataset.termSection;
    const comparison = Boolean(button.closest('#comparison'));
    const year = comparison ? trend?.active.year || el('compare-year').value : el('year').value;
    const unit = el('unit').value === 'national' ? 1 : 0;
    const country = db.countries.find((c) => c.code === (button.dataset.geo || el('country').value));
    const peer = comparison && db.countries.find((c) => c.code === el('compare-peer').value);
    const calculated = group === 'graf';
    let section = group === 'bilance' ? {id:group, name:'Bilance vládních institucí', rows:[], source:code === 'B9' ? edp : main} :
      db.sections.find((s) => s.id === (calculated ? el('compare-section').value : group));
    if (!calculated && country?.profile === 'gfs' && ['prijmy','vydaje'].includes(group)) {
      const native = bookSection(country, group);
      if (native.rows.some((r) => r.code === code)) section = native;
    }
    const row = section.rows.find((item) => item.code === (calculated ? el('compare-item').value : code));
    const [title, brief, detail] = calculated ? graphTerms[code] :
      [row?.name || (code === 'B9' ? balanceName(country) : 'Krytí veřejných výdajů příjmy'), ...explanation(section, code)];
    el('term-section').textContent = section.name;
    el('term-title').textContent = title;
    el('term-brief').textContent = brief;
    let meaning = detail;
    if (code === 'B9' && country?.balanceSource === 'GFS_SSUC') {
      meaning = 'Od hotovostních příjmů odečítáme hotovostní výdaje v čínském výkazu MMF za tentýž rok. Kladné saldo znamená přebytek.';
    } else if (country?.profile === 'weo' && ['prijmy','vydaje','bilance'].includes(group) && ['TR','TE','B9'].includes(code)) {
      meaning = 'MMF uvádí částku za období ' + periodName(country, year) + '. Zahrnuté instituce jsou ' + country.scope +
        '. ' + (country.code === 'IN' ? 'Indický souhrn obsahuje odhady MMF z údajů ústřední vlády a indických států.' :
        'V tabulce jsou historická období určená zdrojem.');
    }
    el('term-detail').textContent = meaning;
    const wages = ['D1PAY', 'D11PAY', 'D12PAY'].includes(code) && [country, peer].some((c) => c?.profile === 'gfs');
    const scope = wages ? 'U zemí s údaji MMF tato částka vynechává práci na investicích vytvářených vlastní činností. Národní účty ji zahrnují.' :
      section.source.startsWith('spr_') ? socialDefinition : '';
    el('term-scope').textContent = scope;
    el('term-scope').hidden = !scope;
    const facts = el('term-values');
    facts.replaceChildren();
    let participants = country ? [country, peer].filter(Boolean) : db.countries;
    if (calculated) {
      const point = annualComparison(year, section, row, country, peer);
      facts.append(graphFacts(code, point, row, country, peer));
      participants = (code === 'MEDIAN' ? point.members : comparedEntries(point, peer)).map((entry) => entry.country);
    } else {
      if (country) facts.append(countryFacts(country, year, unit, section, code));
      if (peer) facts.append(countryFacts(peer, year, unit, section, code));
    }
    const sourceKeys = participants.flatMap((c) => sourcesFor(c, section, row?.code || code));
    sourceLinks(el('term-source'), sourceKeys);
    el('term-code').textContent = code === 'KRYTI' || (!calculated && section.id === 'kryti') ? 'Výpočet z TR a TE' :
      code === 'B9' && country?.balanceSource === 'GFS_SSUC' ? 'Výpočet z hotovostních příjmů a výdajů' : calculated ? 'Výpočet z položky ' + row.code :
      section.indicatorTopic ? 'Řada · ' + (row.topic === 'dluh' && country?.eu && row.code !== 'uroky-prijmy' ?
        ({'dluh-hdp':'GD','saldo-hdp':'B9','prijmy-hdp':'TR','vydaje-hdp':'TE'})[row.code] + ' / PC_GDP' : row.sourceCode) :
      row?.sourceCode ? 'Kód MMF · ' + row.sourceCode : 'Kód v knize · ' + code;
    const meta = db.sources[sourceKeys.find((key) => db.sources[key])] || db.sources[section.source];
    const provider = meta?.provider || 'Eurostat';
    const useSourceGuide = meta && (section.indicatorTopic || provider !== 'Eurostat' || (code === 'B9' && sourceKeys[0] !== edp));
    const [label, url] = useSourceGuide ? ['Metodika · ' + provider, meta.metadata] : financeGlossary.guide(section.id, row?.code || code);
    el('term-guide').textContent = label;
    el('term-guide').href = url;
    el('term-dialog').showModal();
    el('term-dialog').scrollTop = 0;
  }

  function renderLeaf(section, params, accounts, currency, sideRoot, totalsOnly) {
    const key = section.id;
    const current = section.rows.find((row) => row.code === (totalsOnly ? section.root : params.get(key))) ||
      section.rows.find((row) => row.code === section.root);
    const obs = accounts[current.code], amount = obs?.[1];
    const children = sortedChildren(section, current.code, accounts);
    const leaf = el(sideRoot);
    const heading = styled('div', 'leaf-heading');
    const title = node('h2');
    title.append(termButton(current.parent ? shortName(current) : current.name, key, current.code));
    heading.append(title, styled('span', 'mono account-code', current.code));
    const total = styled('div', 'amount');
    total.append(node('strong', billions(amount)), styled('small', 'mono', 'mld. ' + currency));
    total.title = reportAmount(obs, currency);
    if (obs?.[3] && amount != null) total.append(styled('small', 'flag', flag(obs[3])));
    if (totalsOnly) {
      const facts = styled('dl', 'facts');
      fact(facts, 'Podíl na HDP za stejné období', percentage(ratio(amount, accounts.GDP_FY?.[1])));
      leaf.replaceChildren(heading, total, facts);
      return;
    }
    const head = styled('div', 'branch-head');
    if (current.parent) {
      const parent = section.rows.find((row) => row.code === current.parent);
      const back = viewLink({ [key]:parent.code === section.root ? null : parent.code, ukazatel:chartKey(section, parent.code) },
        'Zpět · ' + shortName(parent), 'item-' + current.code);
      back.id = 'back-' + sideRoot;
      head.append(back);
    } else {
      head.append(node('span', 'Položka · podíl z celku'));
    }
    head.append(node('span', children.length ? 'mld. ' + currency : 'Detail položky'));
    const rows = styled('div', 'book-rows');
    const signed = children.some((r) => ratio(accounts[r.code]?.[1], amount) < 0);
    rows.classList.toggle('signed', signed);
    for (const child of children) {
      const childObs = accounts[child.code], childAmount = childObs?.[1];
      const fraction = ratio(childAmount, amount);
      const row = viewLink({ [key]:child.code, ukazatel:chartKey(section, child.code) }, '', 'back-' + sideRoot);
      row.className = 'ledger-row';
      row.id = 'item-' + child.code;
      row.title = child.name + ' · ' + reportAmount(childObs, currency);
      const left = styled('span', 'row-main');
      const part = styled('span', 'row-share');
      const track = styled('span', 'mini-rule');
      track.setAttribute('aria-hidden', 'true');
      const bar = node('i');
      bar.style.width = Math.min(1, Math.abs(fraction || 0)) * (signed ? 50 : 100) + '%';
      if (fraction < 0) bar.className = 'negative';
      track.append(bar);
      part.append(track, formatShare(fraction));
      left.append(styled('span', 'row-name', shortName(child)), part);
      row.append(left, styled('span', 'row-value mono', billions(childAmount)));
      row.setAttribute('aria-label', child.name + ' · ' + reportAmount(childObs, currency) + ' · podíl ' + formatShare(fraction));
      rows.append(row);
    }
    if (!children.length) {
      const facts = styled('dl', 'facts');
      if (current.name !== shortName(current)) fact(facts, 'Položka', current.name);
      fact(facts, 'Vykázaná částka', reportAmount(obs, currency));
      fact(facts, 'Podíl z nadřazené položky', percentage(ratio(amount, accounts[current.parent]?.[1])));
      fact(facts, section.root === 'TR' ? 'Podíl ze všech příjmů' : 'Podíl ze všech výdajů', percentage(ratio(amount, accounts[section.root]?.[1])));
      rows.append(facts);
    }
    leaf.replaceChildren(heading, total);
    if (current.parent) {
      const [brief, detail] = explanation(section, current.code);
      const meaning = styled('div', 'leaf-definition');
      meaning.append(node('p', brief), node('p', detail));
      leaf.append(meaning);
    }
    leaf.append(head, rows);
  }

  function bookView(year, country, params) {
    const currency = country.currency === 'CZK' ? 'Kč' : country.currency;
    const purposeSection = db.sections.find((s) => s.id === 'ucel');
    const chart = el('book-chart');
    chart.hidden = !purposeSection || !charts.spendingParts(purposeSection,accounts(year,country,purposeSection));
    if (!chart.hidden) chart.href = href({zobrazeni:'srovnani',typ:'prstenec',ukazatel:'ucel.GF07',stat:country.code,rok:year});
    const side = params.get('strana') === 'TE' ? 'TE' : 'TR';
    el('ledger').dataset.side = side;
    for (const [id, root] of [['prijmy','TR'], ['vydaje','TE']]) {
      let section = bookSection(country, id);
      if (root === 'TE' && country.bookExpense && accounts(year, country, {id:country.bookExpense}).TOTAL?.[1] != null) {
        section = db.sections.find((s) => s.id === country.bookExpense);
      }
      const tab = el('side-' + root);
      const metric = country.profile === 'weo' ? 'kryti.TR' : chartKey(section, params.get(section.id));
      tab.href = href({ zobrazeni:'kniha', strana:root === 'TR' ? null : 'TE', ukazatel:metric });
      if (side === root) tab.setAttribute('aria-current', 'true');
      else tab.removeAttribute('aria-current');
      renderLeaf(section, params, accounts(year, country, section), currency, root, country.profile === 'weo');
    }
    const balanceObs = accounts(year, country, {id:'bilance'}).B9, balance = balanceObs?.[1];
    const name = balanceName(country);
    const prefix = balance > 0 ? 'Přebytek' : balance < 0 ? 'Schodek' : '';
    const balanceLabel = prefix ? prefix + ' · s' + name.slice(1) : name;
    el('balance-label').replaceChildren(termButton(balanceLabel, 'bilance', 'B9'));
    el('balance-amount').textContent = (balance > 0 ? '+' : '') + billions(balance);
    el('balance-amount').title = reportAmount(balanceObs, currency);
    el('balance-unit').textContent = 'mld. ' + currency;
    const coverage = ratio(accounts(year, country, {id:'prijmy',source:main}).TR?.[1],
                           accounts(year, country, {id:'vydaje',source:main}).TE?.[1]);
    el('coverage-label').replaceChildren(termButton('Příjmy na 100 ' + currency + ' výdajů', 'bilance', 'KRYTI'));
    el('coverage-amount').textContent = coverage == null ? 'Údaj nedostupný' : decimal(coverage * 100) + ' ' + currency;
    el('gauge').hidden = el('gauge-labels').hidden = coverage == null;
    if (coverage != null) {
      const value = coverage * 100;
      const lo = Math.min(80, Math.floor(value / 10) * 10), hi = Math.max(120, Math.ceil(value / 10) * 10);
      el('coverage').style.setProperty('--marker', (value - lo) * 100 / (hi - lo) + '%');
      el('coverage').style.setProperty('--hundred', (100 - lo) * 100 / (hi - lo) + '%');
      el('gauge-min').textContent = lo;
      el('gauge-max').textContent = hi;
    }
  }

  function summary(year, country, unit, params) {
    const countries = country ? [country] : db.countries;
    const currency = country && unit === 1 ? country.currency : 'EUR';
    el('heading').textContent = (country ? country.name : 'Přehled ' + db.countries.length + ' států') + ' · ' + year;
    const population = db.populationCoverage?.years[year], popNote = el('population-coverage');
    popNote.hidden = !!country || !population;
    if (!popNote.hidden) {
      popNote.replaceChildren('V ' + db.countries.length + ' sledovaných státech žilo v roce ' + year + ' celkem ' +
        number(population.catalogue, 1e9) + ' mld. lidí (' + percentage(population.catalogue / population.world) +
        ' světové populace). Příjmy, výdaje i saldo v národní měně za tento rok mají státy s ' +
        percentage(population.reporting / population.world) + ' světové populace. ', link(db.populationCoverage.url, 'Světová banka'));
    }
    const columns = [['Příjmy', 'prijmy', 'TR'], ['Výdaje', 'vydaje', 'TE'], [balanceName(country), 'bilance', 'B9']];
    const records = countries.map((c) => {
      const record = db.data[year][c.code];
      const sources = columns.map(([,id]) => sourceKey(c, {id, source:main}));
      const observations = columns.map(([, , code], i) => record[sources[i]]?.[code]);
      const values = observations.map((obs) => obs?.[unit] == null ? null : obs[unit] / 1000);
      return {country:c, code:c.code, nazev:c.name, eu:c.eu !== false, sources, observations,
        prijmy:values[0], vydaje:values[1], saldo:values[2], hasData:values.every((v) => v != null)};
    });
    let selected = records;
    summaryList.tools.hidden = !!country;
    if (country) {
      header('summary-head', ['Stát', ...columns.map(([label, section, code]) => termButton(label + ' (mld. ' + currency + ')', section, code))]);
    } else {
      const metrics = columns.map(([label, section, code]) => {
        const info = termButton('', section, code);
        info.title = 'Vysvětlit ukazatel · ' + label;
        info.setAttribute('aria-label', info.title);
        const name = code === 'B9' ? 'Saldo' : label;
        const unitLabel = 'mld. ' + currency;
        return {key:code === 'B9' ? 'saldo' : section, label:name, numeric:true, range:name + ' (' + unitLabel + ')', unit:unitLabel, info};
      });
      selected = summaryList.select(records, params, [{key:'nazev', label:'Stát'}, ...metrics]);
    }
    const body = document.createDocumentFragment();
    exportRows = [['Stát', 'Kód státu', 'Rok', 'Měna', 'Příjmy (mil.)', 'Výdaje (mil.)', 'Saldo (mil.)', 'Stav příjmů', 'Stav výdajů', 'Stav salda', 'Zdroj příjmů', 'Zdroj výdajů', 'Zdroj salda']];
    for (const {country:c, sources, observations} of selected) {
      const row = node('tr');
      const th = node('th');
      th.scope = 'row';
      th.append(country ? c.name : link(href({ rok: year, stat: c.code, skupina: null }), c.name));
      row.append(th);
      for (const [index, obs] of observations.entries()) {
        const value = obs?.[unit];
        const [label, section, code] = columns[index];
        const valueButton = termButton(number(value, 1000), section, code, c.code);
        valueButton.classList.add('term-value');
        valueButton.setAttribute('aria-label', [c.name, label, value == null ? 'Údaj nedostupný' : number(value, 1000) + ' mld. ' + currency].join(' · '));
        valueButton.title = 'Vysvětlit ukazatel · ' + c.name + ' · ' + label;
        const td = node('td');
        td.append(valueButton);
        if (value != null && obs?.[unit + 2]) {
          td.append(node('small', ' (' + flag(obs[unit + 2]) + ')'));
        }
        row.append(td);
      }
      body.append(row);
      exportRows.push([c.name, c.code, year, currency, ...observations.map((v) => v?.[unit]),
        ...observations.map((v) => v?.[unit + 2]), ...sources]);
    }
    summaryList.showRows(el('summary-body'), body, 4);
    exportName = ['verejne-finance', country?.code, year].filter(Boolean).join('-');
    el('csv').textContent = 'Stáhnout souhrn (CSV)';
  }

  function sourceNotes(year, country, unit) {
    reportingNotes(year, [country]);
    el('denmark').hidden = !((!country || country.code === 'DK') && ['2024', '2025'].includes(year) && db.data[year].DK?.[main]?.TR?.[unit] == null);
    const expenses = country && db.data[year][country.code]?.[main]?.TE;
    el('fixed-euro').hidden = !(country?.currency === 'EUR' && unit === 1 && expenses?.[0] != null &&
      expenses[1] != null && Math.abs(expenses[0] - expenses[1]) > 0.11);
  }

  function detail(year, country, unit, section, params) {
    const cells = accounts(year, country, section);
    const rows = section.rows;
    const groups = rows.filter((r) => r.parent === section.root);
    const group = groups.find((r) => r.code === params.get('skupina'))?.code || '';
    el('group').replaceChildren(option('', 'Všechny skupiny'), ...groups.map((r) => option(r.code, r.name)));
    el('group').value = group;
    el('group-label').hidden = groups.length < 2;
    el('detail-heading').textContent = section.name;
    el('definition').textContent = (section.description || descriptions[section.id] || socialDefinition) + ' Nadřazená položka už obsahuje své podpoložky.';
    sourceLine(section, country);
    const currency = unit === 1 ? country.currency : 'EUR';
    const detailRows = [['Stát', 'Země (kód)', 'Rok', 'Datová sada', 'Položka (kód)', 'Nadřazený kód', 'Položka', 'Měna', 'Částka (mil.)', 'Podíl z celku (%)', 'Podíl ze skupiny (%)', 'Stav částky', 'Stav celku v národní měně', 'Stav nadřazené položky v národní měně', 'Stav položky v národní měně']];
    const attrs = new Map(rows.map((r) => [r.code, r]));
    const parents = new Set(rows.map((r) => r.parent));
    const denom = cells[section.root];
    const records = [];
    for (const r of rows) {
      const ancestry = [];
      for (let k = r.parent; k; k = attrs.get(k).parent) ancestry.push(k);
      if (group && r.code !== group && !ancestry.includes(group)) continue;
      const obs = cells[r.code];
      const v = obs?.[unit];
      const parentObs = cells[r.parent];
      const ofTotal = nationalRatio(obs, denom);
      const ofParent = nationalRatio(obs, parentObs);
      const flags = new Set([obs?.[unit + 2], obs?.[3], ofTotal != null && denom?.[3], ofParent != null && parentObs?.[3]].filter(Boolean));
      const notes = [...flags].map(flag);
      if (v == null) notes.unshift(obs?.[1] != null ? 'částka v ' + currency + ' nedostupná' : 'údaj nedostupný');
      records.push({r, code:r.code, nazev:r.name, castka:v, obs, parentObs, ofTotal, ofParent,
        celkem:ofTotal == null ? null : ofTotal * 100, rodic:ofParent == null ? null : ofParent * 100,
        stav:[...new Set(notes)].join(' · '), hasData:v != null, depth:ancestry.length - (group ? 1 : 0),
        path:ancestry.reverse().map((k) => attrs.get(k).name).join(' › ')});
    }
    const amountLabel = 'Částka (mil. ' + currency + ')';
    const selected = detailList.select(records, params, [
      {key:'nazev', label:'Položka'}, {key:'castka', label:amountLabel, numeric:true, range:amountLabel},
      {key:'celkem', label:'Podíl z celku', numeric:true, range:'Podíl z celku (%)'},
      {key:'rodic', label:'Podíl z nadřazené položky', numeric:true, range:'Podíl z nadřazené položky (%)'},
      {key:'stav', label:'Stav údajů'}
    ]);
    const body = document.createDocumentFragment();
    for (const entry of selected) {
      const {r, obs, parentObs, castka, ofTotal, ofParent} = entry;
      const tr = node('tr');
      const th = node('th');
      th.append(termButton(r.name, section.id, r.code));
      th.scope = 'row';
      th.className = parents.has(r.code) ? 'item subtotal' : 'item';
      th.style.setProperty('--level', detailList.flat ? 0 : entry.depth);
      const code = node('span', r.code);
      code.className = 'code';
      if (detailList.flat && entry.path) code.append(' · ' + entry.path);
      th.append(code);
      const status = node('td', entry.stav);
      status.className = 'flags';
      tr.append(th, node('td', number(castka)), node('td', percentage(ofTotal)), node('td', percentage(ofParent)), status);
      body.append(tr);
      detailRows.push([country.name, country.code, year, sourceKey(country, section), r.code, r.parent, r.name, currency, castka,
        entry.celkem, entry.rodic,
        obs?.[unit + 2], denom?.[3], parentObs?.[3], obs?.[3]]);
    }
    detailList.showRows(el('detail-body'), body, 5);
    const hasAmount = (period, index) => records.some((r) => period[r.code]?.[index] != null);
    const available = hasAmount(cells, unit);
    const nationalAvailable = unit === 0 && hasAmount(cells, 1);
    const notice = el('unavailable');
    notice.hidden = available;
    if (available || nationalAvailable || detailList.filtered) {
      exportRows = detailRows;
      exportName = [country.code, year, section.id, group].filter(Boolean).join('-');
      el('csv').textContent = 'Stáhnout rozpis (CSV)';
    }
    if (!available) {
      if (nationalAvailable) {
        notice.replaceChildren('Částky v eurech chybí. ', viewLink({mena:'national'}, 'Zobrazit částky v ' + country.currency));
      } else {
        notice.replaceChildren('Pro tento stát, rok a výběr položek nejsou dostupné částky.');
        const previous = [...db.years].reverse().find((y) => y < year && hasAmount(accounts(y, country, section), unit));
        if (previous) notice.append(' ', viewLink({rok:previous}, 'Otevřít rok ' + previous));
        if (country.code === 'CA' && section.id === 'ucel') {
          notice.append(' ', viewLink({cleneni:'ca_ucel', skupina:null}, 'Otevřít kanadské členění CCOFOG'));
        }
      }
    }
  }

  function showView(view) {
    activeView = view;
    const [first, last] = financeViews.get(view);
    el('title-first').textContent = first;
    el('title-last').textContent = last;
    document.title = first + ' ' + last + ' · Statistiky · matous.space';
    el('workspace').dataset.page = view;
    for (const entry of el('finance-nav').querySelectorAll('[data-view]')) {
      if (entry.dataset.view === view) entry.setAttribute('aria-current', 'page');
      else entry.removeAttribute('aria-current');
    }
  }

  function budgetYear(view, params, country) {
    const [firstYear, lastYear] = trendRange(params);
    let year = db.years.includes(params.get('rok')) ? params.get('rok') : db.defaultYear;
    if (country && !params.has('rok') && accounts(year, country, {id:'prijmy',source:main}).TR?.[1] == null &&
        accounts(year, country, {id:'vydaje',source:main}).TE?.[1] == null) {
      year = [...db.years].reverse().find((y) => accounts(y, country, {id:'prijmy',source:main}).TR?.[1] != null ||
        accounts(y, country, {id:'vydaje',source:main}).TE?.[1] != null) || year;
    }
    if (view === 'vyvoj') year = year < firstYear ? firstYear : year > lastYear ? lastYear : year;
    return year;
  }

  async function fetchView(source, {view, params, country, inChart, topicTable}) {
    if (inChart) {
      const [id, code] = (params.get('ukazatel') || '').split('.');
      const topic = db.sections.find((s) => s.indicatorTopic && s.id === id) ||
        (topicTable && db.sections.find((s) => s.id === 'dluh'));
      if (topic) {
        const row = indicator(topic, topic.id === id ? code : params.get(topic.id));
        const keys = new Set([row.code]);
        const type = !topicTable && charts.selection(topic, row, params, view === 'vyvoj').selected;
        if (type === 'body') keys.add(scatterPair(row, params, country).yMetric.code);
        if (type === 'skladba') charts.ageKeys.forEach((key) => keys.add(key));
        for (const key of charts.extraKeys(type, params, row)) if (db.indicators.items.some((i) => i.code === key)) keys.add(key);
        const files = [...keys].map((key) => source.indicator(key));
        if (type === 'pyramida') {
          const peer = db.countries.find((c) => c.code === params.get('porovnat') && c.code !== country.code);
          for (const c of [country, peer].filter(Boolean)) files.push(source.profile(c.code, topic.id));
        }
        await Promise.all(files);
        return;
      }
    }
    if (country) await source.profile(country.code, 'rozpocet');
    const chartType = inChart && !topicTable && params.get(view === 'vyvoj' ? 'rada' : 'typ');
    if (view === 'vyvoj' || (chartType && charts.needsAllYears(chartType))) await Promise.all(db.years.map((year) => source.budgetYear(year)));
    else if (inChart || !country) await source.budgetYear(budgetYear(view, params, country));
  }

  async function render() {
    const ticket = ++requestNumber;
    const {view, params} = route();
    const topicTable = view === 'tabulky' && params.get('tabulka') === 'ukazatele' && Boolean(db.indicators);
    const inBook = view === 'kniha', inTables = view === 'tabulky' && !topicTable;
    const inChart = view === 'srovnani' || view === 'vyvoj' || topicTable;
    const selected = db.countries.find((c) => c.code === params.get('stat'));
    const country = selected || (inTables ? null : db.countries.find((c) => c.code === 'CZ') || db.countries[0]);
    const page = {view, params, topicTable, inBook, inTables, inChart, country};
    try {
      if (store) {
        el('workspace').setAttribute('aria-busy','true');
        await fetchView(store, page);
      }
      if (ticket !== requestNumber) return;
      drawPage(page);
      el('view').hidden = false;
      el('status').hidden = el('local-file').hidden = true;
    } catch (error) {
      if (ticket === requestNumber) loadFailed(error);
    } finally {
      if (ticket === requestNumber) el('workspace').removeAttribute('aria-busy');
    }
  }

  function drawPage({view, params, topicTable, inBook, inTables, inChart, country}) {
    const [firstYear, lastYear] = trendRange(params);
    const year = budgetYear(view, params, country);
    const requested = params.get('cleneni');
    const expenseRequested = ['vydaje','gfs_vydaje'].includes(requested);
    const section = db.sections.find((s) => s.id === requested && tableSection(country, s)) ||
      (expenseRequested && country?.bookExpense && db.sections.find((s) => s.id === country.bookExpense)) ||
      bookSection(country, expenseRequested ? 'vydaje' : 'prijmy');
    const unit = country && (!inTables || params.get('mena') !== 'eur') ? 1 : 0;
    showView(view);
    el('filters').hidden = inChart;
    el('country').options[0].hidden = el('country').options[0].disabled = !inTables;
    el('year').value = year;
    el('country').value = country?.code || '';
    if (inTables) {
      sectionOptions(el('section'), country);
      el('section').value = section.id;
    }
    el('unit').value = unit === 1 ? 'national' : 'eur';
    el('ledger').hidden = !inBook;
    el('tables').hidden = !inTables;
    el('comparison').hidden = !inChart;
    el('comparison').classList.toggle('table-mode', topicTable);
    el('unit-label').hidden = !inTables || !country;
    el('detail').hidden = !inTables || !country || country.profile === 'weo';
    el('book-foot').hidden = inChart;
    if (inChart) {
      el('denmark').hidden = el('fixed-euro').hidden = true;
      renderComparison(year, country, params, view === 'vyvoj', topicTable);
    } else {
      trend = null;
      sourceNotes(year, country, unit);
    }
    const activeTopic = inChart && el('compare-section').value;
    for (const entry of el('finance-nav').querySelectorAll('[data-topic]')) {
      const category = db.sections.find((s) => s.indicatorTopic && s.id === entry.dataset.topic);
      if (!category) continue;
      entry.href = href({zobrazeni:view === 'vyvoj' || topicTable ? view : 'srovnani', ukazatel:chartKey(category), rok:null, od:null, do:null,
        typ:category.id === 'vek' ? 'pyramida' : params.get('typ'), 'poradi-od':null,'poradi-do':null});
      if (activeTopic === category.id) entry.setAttribute('aria-current','page');
      else entry.removeAttribute('aria-current');
    }
    for (const entry of el('finance-nav').querySelectorAll('[data-view]')) {
      const target = entry.dataset.view;
      const changes = {zobrazeni:target};
      const isTopic = db.indicators?.topics[activeTopic];
      if (isTopic) entry.removeAttribute('aria-current');
      if (target === 'tabulky' && isTopic) {
        changes.tabulka = 'ukazatele';
        changes.ukazatel = activeTopic + '.' + el('compare-item').value;
      }
      if (target === 'tabulky' && country) changes.stat = country.code;
      if (!isTopic && (params.has('rok') || year !== db.defaultYear)) changes.rok = year;
      if (target === 'vyvoj' && year < firstYear) changes.od = year;
      if (target === 'vyvoj' && year > lastYear) changes.do = year;
      entry.href = href(changes);
    }
    if (inBook) {
      const standard = {oecd:'OECD / SNA', gfs:'MMF / GFSM 2014', weo:'MMF / WEO'}[country.profile] || 'ESA 2010';
      el('edition').textContent = 'Vládní instituce · ' + standard;
      el('unit-explanation').textContent = 'Procento u řádku knihy udává jeho podíl na právě otevřené položce. Pomlčka označuje chybějící údaj.';
      bookView(year, country, params);
    } else if (inTables) {
      el('table-topics').firstElementChild.href = href({tabulka:'ukazatele',ukazatel:'dluh.dluh-hdp'});
      el('edition').textContent = 'Vládní instituce · Běžné ceny';
      el('unit-explanation').textContent = 'Podíly se počítají z částek v národní měně. Základem je celek vybraného členění nebo nejbližší nadřazená položka. Pomlčka u podílu znamená chybějící údaj nebo nulový základ.';
      summary(year, country, unit, params);
      if (!el('detail').hidden) detail(year, country, unit, section, params);
      el('csv').disabled = exportRows.length < 2;
    }
    if (!inChart) {
      const selectedCountries = country ? [country] : db.countries;
      sourceLinks(el('book-sources'), selectedCountries.flatMap((c) => [
        sourceKey(c, {id:'prijmy',source:main}), sourceKey(c, {id:'vydaje',source:main}), sourceKey(c, {id:'bilance'}),
        c.bookExpense && sourceKey(c, {id:c.bookExpense})]));
      el('fx-note').hidden = !inTables || unit !== 0 || (country && !country.profile) || !db.exchangeRates;
    }
    if (nextFocus) {
      const target = el(nextFocus);
      target?.focus({ preventScroll:true });
      if (nextFocus.startsWith('back-')) target?.closest('.leaf')?.scrollIntoView({block:'nearest'});
      else target?.scrollIntoView({block:'nearest'});
      nextFocus = null;
    }
  }

  function downloadRows(rows, name) {
    const csvCell = (v) => {
      if (v == null) return '';
      if (typeof v === 'number') return String(Math.round(v * 1e8) / 1e8).replace('.', ',');
      return '"' + String(v).replaceAll('"', '""') + '"';
    };
    const text = '\uFEFF' + rows.map((row) => row.map(csvCell).join(';')).join('\r\n') + '\r\n';
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    const a = link(url, '');
    a.download = name + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function tableSection(country, section) {
    if (section.chartOnly || country?.profile === 'weo') return false;
    if (country?.bookExpense && section.bookSide === 'vydaje') return false;
    if (section.profile) return section.profile === country?.profile;
    if (country?.profile === 'gfs') return section.id === 'ucel';
    return !section.country || section.country === country?.code;
  }

  function sectionOptions(select, country, topicsOnly = false) {
    const benefits = node('optgroup');
    const topics = node('optgroup');
    topics.label = 'Ukazatele států';
    benefits.label = 'Sociální dávky a služby (ESSPROS)';
    select.replaceChildren();
    for (const section of db.sections) {
      if (select.id === 'compare-section' ? section.country : !tableSection(country, section)) continue;
      if (topicsOnly && !section.indicatorTopic) continue;
      (section.indicatorTopic ? topics : section.source.startsWith('spr_') ? benefits : select).append(option(section.id, section.name));
    }
    if (benefits.children.length) select.append(benefits);
    if (topics.children.length) select.prepend(topics);
  }

  function focusTitle() {
    el('view-title').focus({preventScroll:true});
    window.scrollTo(0, 0);
  }

  function init(data, dataStore = null) {
    if (data.schemaVersion !== 1 || !data.data?.[data.defaultYear]) throw new Error('Neplatný soubor dat');
    const topics = countryIndicators.sections(data);
    store = dataStore;
    db = {...data, sections:[...data.sections, coverageSection, ...topics], sources:{...data.sources,...data.indicators?.sources}};
    document.querySelector('[data-topic-nav]').hidden = el('table-topics').hidden = !topics.length;
    db.countries.sort((a, b) => a.name.localeCompare(b.name, 'cs'));
    el('year').replaceChildren(...[...db.years].reverse().map((y) => option(y, y)));
    el('country').replaceChildren(option('', 'Všechny státy'), ...db.countries.map((c) => option(c.code, c.name)));
    delete el('compare-section').dataset.group;
    delete el('compare-item').dataset.section;
    el('compare-country').replaceChildren(...db.countries.map((c) => option(c.code, c.name)));
    el('compare-peer').replaceChildren(option('', medianName), ...db.countries.map((c) => option(c.code, c.name)));
    for (const id of ['compare-section', 'compare-item']) {
      el(id).onchange = () => {
        const section = db.sections.find((s) => s.id === el('compare-section').value);
        const item = indicator(section, id === 'compare-item' ? el(id).value : null);
        const changes = {ukazatel:chartKey(section, item.code), 'poradi-od':null, 'poradi-do':null};
        location.hash = href(changes);
      };
    }
    const fields = { year:'rok', country:'stat', unit:'mena', section:'cleneni', group:'skupina',
      'compare-year':'rok', 'compare-country':'stat', 'compare-peer':'porovnat', 'trend-year':'rok' };
    for (const [id, key] of Object.entries(fields)) {
      el(id).onchange = () => {
        const changes = { [key]:el(id).value };
        if (key === 'stat' && el(id).value === el('compare-peer').value) changes.porovnat = null;
        if (id === 'section') changes.skupina = null;
        location.hash = href(changes);
      };
    }
    for (const id of ['trend-from', 'trend-to']) {
      el(id).onchange = () => {
        const from = el('trend-from').value, to = el('trend-to').value;
        const selected = trend.selected.year;
        const rok = selected < from ? from : selected > to ? to : selected;
        location.hash = href({ od:from === trend.years[0] ? null : from,
          do:to === trend.years.at(-1) ? null : to, rok });
      };
    }
    el('csv').onclick = el('chart-csv').onclick = () => downloadRows(exportRows,exportName);
    render();
  }

  showView(route().view);
  window.addEventListener('hashchange', () => {
    const view = route().view, changed = activeView !== view;
    if (el('term-dialog').open) el('term-dialog').close();
    if (db) render();
    else showView(view);
    if (changed) focusTitle();
  });
  el('finance-nav').addEventListener('click', (event) => {
    const entry = event.target.closest('a[data-view]');
    if (!entry || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (entry.dataset.view === activeView) focusTitle();
  });
  el('filter-chart').onclick = () => {
    el('year-ranking').open = true;
    rankList.fields.hledat.focus();
  };
  el('view').addEventListener('click', (event) => {
    const trigger = event.target.closest('button[data-term-code]');
    if (trigger) openDefinition(trigger);
    const row = event.target.closest('a[data-focus]');
    if (row && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) nextFocus = row.dataset.focus;
  });
  el('term-dialog').addEventListener('click', (event) => {
    const dialog = event.currentTarget;
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  });
  el('compare-distribution').addEventListener('keydown', (event) => {
    const anchors = [...event.currentTarget.querySelectorAll('a')];
    const index = anchors.indexOf(event.target);
    if (index < 0) return;
    const destinations = { ArrowLeft:index - 1, ArrowRight:index + 1, Home:0, End:anchors.length - 1 };
    if (!(event.key in destinations)) return;
    event.preventDefault();
    const next = anchors[Math.max(0, Math.min(anchors.length - 1, destinations[event.key]))];
    event.target.tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  });
  function pointAtPointer(event) {
    const offset = event.clientX - el('trend-plot').getBoundingClientRect().left;
    const distance = (point) => Math.abs(trend.layout.x(point.year) - offset);
    return trend.points.reduce((best, point) => distance(point) < distance(best) ? point : best);
  }
  el('trend-plot').addEventListener('pointermove', (event) => {
    if (!trend?.layout || event.pointerType === 'touch') return;
    const point = pointAtPointer(event);
    if (point !== trend.active) inspectYear(point);
  });
  el('trend-plot').addEventListener('pointerleave', () => {
    if (trend && trend.active !== trend.selected) inspectYear(trend.selected);
  });
  el('trend-plot').addEventListener('click', (event) => {
    if (trend?.layout) location.hash = href({ rok:pointAtPointer(event).year });
  });
  new ResizeObserver(drawTrend).observe(el('trend-plot'));
  window.addEventListener('statgrafy:prekresli', () => { if (db && (activeView === 'srovnani' || activeView === 'vyvoj')) render(); });
  narrowScale.addEventListener('change', () => { if (db && activeView === 'srovnani') render(); });

  async function load() {
    const embedded = el('snapshot');
    if (embedded) {
      el('brand').href = 'https://matous.space/';
      el('home').href = 'https://matous.space/statistiky/';
      el('overview-link').href = el('home').href;
      el('cards-link').href = 'https://matous.space/statistiky/staty/';
      el('raw').href = URL.createObjectURL(new Blob([embedded.textContent], { type:'application/json' }));
      init(JSON.parse(embedded.textContent));
      return;
    }
    const dataStore = await CountryDataStore.open();
    init(dataStore.data, dataStore);
  }

  function loadFailed(error) {
    console.error(error);
    el('view').hidden = true;
    el('status').hidden = false;
    el('status').textContent = 'Datový soubor se nepodařilo načíst. Stránku lze znovu načíst nebo otevřít místní kopii dat.';
    el('local-file').hidden = false;
    el('file').onchange = async (e) => {
      try {
        const text = await e.target.files[0].text();
        el('raw').href = URL.createObjectURL(new Blob([text], { type:'application/json' }));
        init(JSON.parse(text));
      } catch {
        el('status').textContent = 'Vybraný soubor nemá očekávaný formát dat.';
      }
    };
  }
  el('status').hidden = false;
  load().catch(loadFailed);
})();
