'use strict';

(() => {
  const {L, locale, jednotkaCs, english} = StatJazyk;
  // Anglický počet států („1 country“, „5 countries“); české věty mají vlastní tvary.
  const countriesEn = (n) => n + (n === 1 ? ' country' : ' countries');
  // Část názvu stahovaného souboru: česky kód, anglicky čitelný název.
  const fileSlug = (code, name) => english ? String(name || code).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : code;
  const el = (id) => document.getElementById(id);
  const main = 'gov_10a_main';
  const edp = 'gov_10dd_edpt1';
  const medianName = L('Medián EU27', 'EU27 median');
  const sourceNames = {gov_10a_main:L('Národní účty', 'National accounts'), gov_10dd_edpt1:L('Saldo EDP', 'EDP balance'),
    gov_10a_taxag:L('Daně', 'Taxes'), gov_10a_exp:'COFOG', DF_TABLE12_REV:L('Příjmy', 'Revenue'), DF_TABLE12_EXP:L('Výdaje', 'Expenditure'),
    DF_TABLE12_BAL:L('Saldo', 'Balance'), DF_TABLE10:L('Daně', 'Taxes'), DF_TABLE11:'COFOG', statcan_10100005:'CCOFOG',
    GFS_SOO:L('Vládní operace', 'Government operations'), GFS_COFOG:'COFOG', GFS_SSUC:L('Hotovostní výkaz', 'Cash statement'), WEO:'World Economic Outlook'};
  const coverageSection = {id:'kryti', name:L('Rozpočtová bilance', 'Budget balance'), source:main, root:'TE', chartOnly:true,
    rows:[{code:'TE', parent:null, name:L('Výdaje celkem', 'Total expenditure')}, {code:'TR', parent:'TE', name:L('Krytí veřejných výdajů příjmy', 'Public expenditure covered by revenue')}]};
  const money = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  // Částky v souhrnné tabulce mají vždy dvě desetinná místa, aby se sloupec dal číst pod sebou.
  const billionsFixed = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const share = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 });
  const tenths = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const narrowScale = window.matchMedia('(max-width: 40rem)');
  const descriptions = {
    prijmy: L('Příjmy vládních institucí podle druhu transakce. Základem podílu jsou celkové veřejné příjmy.', 'General government revenue by type of transaction. Shares are based on total public revenue.'),
    vydaje: L('Výdaje podle druhu transakce, například mzdy, nákupy, úroky nebo investice. Základem podílu jsou celkové veřejné výdaje v hlavních účtech.', 'Expenditure by type of transaction, such as wages, purchases, interest or investment. Shares are based on total public expenditure in the main accounts.'),
    dane: L('Daňové příjmy a sociální příspěvky. Základ zahrnuje i imputované příspěvky a odečítá předepsané, pravděpodobně nedobytné částky.', 'Tax revenue and social contributions. The base also includes imputed contributions and deducts amounts assessed but unlikely to be collected.'),
    ucel: L('Účel veřejných výdajů podle klasifikace COFOG. Podíly vycházejí z celku ve stejném vydání tabulky COFOG.', 'The purpose of public expenditure under the COFOG classification. Shares are based on the total in the same release of the COFOG table.'),
  };
  const socialDefinition = L('Dávky a služby podle ESSPROS zahrnují i některé nestátní systémy. Základem podílu jsou všechny dávky dané oblasti ve stejné zemi a roce.', 'Benefits and services under ESSPROS also include some non-government schemes. Shares are based on all benefits in the given area in the same country and year.');
  let db;
  let store;
  let requestNumber = 0;
  let exportRows = [];
  let exportName = '';
  let nextFocus;
  // Kódy položek z předchozí adresy: po kroku zpět v prohlížeči se fokus vrátí na řádek, ze kterého se přišlo.
  let historyFocus = null;
  // Mapy srovnávající roky (grafy/mapa-roky.js): roky se volí přímo u nich.
  const ownYearMaps = ['mapa-dva-roky', 'mapa-zmena', 'mapa-po-letech'];
  let trend;
  // První rok a výchozí konec zobrazené časové řady (pro výběry Od a Do).
  let trendYears = {};
  let activeView;
  const rankList = new FinanceTable({id:'rank', prefix:'poradi', order:'poradi', availability:[L('S dostupným údajem', 'With data'), L('Bez údaje', 'No data')]}, changeList);
  const summaryList = new FinanceTable({id:'summary', prefix:'souhrn', order:'nazev', availability:[L('Úplné souhrny', 'Complete totals'), L('Neúplné souhrny', 'Incomplete totals')]}, changeList);
  const detailList = new FinanceTable({id:'detail', prefix:'rozpis', items:true, availability:[L('S dostupnou částkou', 'Amount available'), L('Bez částky ve zvolené měně', 'No amount in the selected currency')]}, changeList);
  // Filtr „Jen srovnatelné“: stejný zdroj jako u vybraného státu a ne jen ústřední vláda.
  rankList.fields.uzemi.options[2].after(new Option(L('Jen srovnatelné (stejný zdroj a rozsah)', 'Comparable only (same source and coverage)'), 'srovnatelne'));
  // Doplnění chybějícího údaje poslední hodnotou nejvýše o tolik let starší (parametr doplnit=2).
  const fillLimit = 2;
  let fillBack = 0;

  function changeList(changes, replace) {
    const hash = href(changes);
    if (hash === location.hash) return;
    if (replace) history.replaceState(history.state, '', hash);
    else history.pushState(null, '', hash);
    render();
  }

  // Tlačítko CSV stojí u filtrů tabulky, kterou stahuje; bez filtrů zůstává pod obsahem.
  function placeDownload(id, tools, area) {
    const button = el(id), place = tools ? tools.querySelector('.list-options') : area.querySelector('.actions');
    if (button.parentElement !== place) place.append(button);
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
    return value == null ? '—' : money.format(value / divisor).replace('-', '−');
  }

  function ratio(value, denominator) {
    return value == null || denominator == null || denominator === 0 ? null : value / denominator;
  }

  function nationalRatio(part, total) {
    return ratio(part?.[1], total?.[1]);
  }

  function percentage(value) {
    if (value == null) return '—';
    if (value > 0 && value < 0.0001) return L('< 0,01 %', '< 0.01%');
    if (value < 0 && value > -0.0001) return L('> −0,01 %', '> −0.01%');
    return share.format(value).replace('-', '−');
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
    if (['srovnani', 'vyvoj', 'mapa'].includes(view) && ['srovnani', 'vyvoj', 'mapa'].includes(destination) && !params.has('ukazatel')) {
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

  const basisNames = {AC:L('akruálně', 'accrual basis'), CA:L('hotovostně', 'cash basis')};
  function reportingNotes(year, countries) {
    const box = el('gfs-note');
    box.replaceChildren();
    for (const country of countries.filter((c) => ['gfs','weo'].includes(c?.profile))) {
      if (box.childNodes.length) box.append(node('br'));
      if (country.profile === 'weo') {
        if (country.hasBudget === false) {
          box.append(node('span', country.name + L(' · MMF pro tento stát dosud nezveřejnil historické rozpočtové souhrny. ', ' · The IMF has not yet published historical budget totals for this country. ')),
            link(db.sources.WEO.url, L('MMF · WEO', 'IMF · WEO')));
          continue;
        }
        const line = node('span', country.name + ' · ' + periodName(country, year) + ' · ' + country.scope + '. ');
        if (country.code === 'IN') line.append(L('Souhrn sestavuje MMF odhadem z účtů ústřední vlády a indických států. ', 'The IMF estimates the total from the accounts of the central government and the Indian states. '));
        if (activeView === 'tabulky') line.append(L('WEO zveřejňuje souhrny bez položkového rozpisu. ', 'The WEO publishes totals without a breakdown by item. '));
        line.append(link(db.sources.WEO.url, L('MMF · WEO', 'IMF · WEO')));
        box.append(line);
        continue;
      }
      const basis = country.accountingBasis?.[year] || {};
      const parts = [['TR', L('Příjmy', 'Revenue')], ['TE', L('Výdaje', 'Expenditure')], ['TOTAL', 'COFOG']]
        .filter(([code]) => basisNames[basis[code]]);
      const entries = parts.map(([code, name]) => name + L(' ', ': ') + basisNames[basis[code]]);
      const line = node('span', country.name + ' · ' + year + ' · GFSM 2014' + (entries.length ? ' · ' + entries.join(', ') : ''));
      if (country.coverageNote) line.append('. ', country.coverageNote, ' ', link(country.coverageUrl, L('Rozsah vykazování', 'Reporting coverage')));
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
      if (meta.updated) container.append(L(', vydání ', ', released ') + countryIndicators.date(meta.updated));
    }
    if (db.generated && container.childNodes.length) container.append(L(' · Data sestavena ', ' · Data compiled ') + countryIndicators.date(db.generated));
  }

  function sourceLine(section, country) {
    const meta = db.sources[sourceKey(country, section)];
    const box = el('source');
    box.replaceChildren();
    if (!meta) return;
    if (meta.updated) box.append(L('Aktualizace zdroje ' + meta.updated.slice(0, 10).split('-').reverse().join('. '), 'Source updated ' + countryIndicators.date(meta.updated)) + ' · ');
    box.append(link(meta.url, meta.provider || 'Eurostat'), ' · ', link(meta.metadata, L('Metodika', 'Methodology')), ' · ', link(meta.query, L('Zdrojová data', 'Source data')));
  }

  const shortNames = { TR:L('Příjmy', 'Revenue'), TE:L('Výdaje', 'Expenditure'), P2:L('Mezispotřeba', 'Intermediate consumption'), P11_P12_P131:L('Produkce a platby za netržní produkci', 'Output and payments for non-market output') };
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
    kryti:L('Příjmy v procentech celkových výdajů', 'Revenue as a percentage of total expenditure'),
    prijmy:L('Podíl na celkových veřejných příjmech (pro velikost vůči ekonomice zvol Procento HDP)', 'Share of total public revenue (for size relative to the economy, choose % of GDP)'),
    vydaje:L('Podíl na celkových veřejných výdajích (pro velikost vůči ekonomice zvol Procento HDP)', 'Share of total public expenditure (for size relative to the economy, choose % of GDP)'),
    ucel:L('Podíl na celkových veřejných výdajích podle účelu (pro velikost vůči ekonomice zvol Procento HDP)', 'Share of total public expenditure by function (for size relative to the economy, choose % of GDP)'),
    dane:L('Podíl na všech daních a sociálních příspěvcích, nejde o daňovou zátěž (tu ukáže volba Procento HDP)', 'Share of all taxes and social contributions. This is not the tax burden, which you can see by choosing % of GDP')
  };
  const chartPercent = (value) => value == null ? '—' : percentage(value / 100);
  const percentUnit = (row) => !row.unit || row.unit.startsWith('%');
  const gapUnit = (row) => percentUnit(row) ? L('p. b.', 'pp') : row.unit;
  const chartValue = (value, row) => value == null ? '—' : Number.isInteger(row?.decimals) ? countryIndicators.withUnit(row, value) :
    percentUnit(row) ? chartPercent(value) :
    number(value) + (/^(bezrozměrný|index )/.test(jednotkaCs(row) || '') ? '' : ' ' + row.unit);
  const axisValue = (value, row) => StatGrafy.biliony(value, row.unit) ? StatGrafy.popisOsy(value, row.unit) :
    scaleNumber.format(value) + (percentUnit(row) ? L(' %', '%') : '');
  const smallDifference = new Intl.NumberFormat(locale, { maximumSignificantDigits: 2 });
  const scaleNumber = new Intl.NumberFormat(locale, { maximumSignificantDigits: 5 });
  const charts = createFinanceCharts({el,node,styled,svgNode,link,href,chartValue,chartPercent,number,tickStep,download:downloadRows,firstPlaces});

  // Kolik států se v posledním dobře pokrytém roce dělí o první místo (graf Pořadí v čase).
  function firstPlaces(row) {
    if (!row.unit) return 0;
    const counts = countryIndicators.coverage(db, row), most = Math.max(0, ...Object.values(counts));
    const year = row.years.findLast((y) => counts[y] && counts[y] >= most / 2);
    const values = db.countries.map((c) => db.indicatorData[year]?.[c.code]?.[row.code]?.[0]).filter(Number.isFinite);
    const top = Math.max(...values);
    return values.filter((v) => v === top).length;
  }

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

  // Rozpočtové položky lze místo podílu na celku tabulky vyjádřit v procentech HDP:
  // podíl na celkových výdajích (příjmech) × výdaje (příjmy) vládních institucí v % HDP.
  let shareBasis = 'celek';
  const gdpBases = {vydaje:'vydaje-hdp', ucel:'vydaje-hdp', prijmy:'prijmy-hdp', dane:'prijmy-hdp'};
  const gdpBasis = (section) => !section.indicatorTopic && gdpBases[section.bookSide || section.id];
  const gdpShare = (section) => shareBasis === 'hdp' && Boolean(gdpBasis(section));

  function gdpScale(year, country, section, total) {
    const key = gdpBasis(section);
    const level = db.indicatorData[year]?.[country.code]?.[key]?.[0];
    if (!Number.isFinite(level)) return [null, L('Chybí ' + (key === 'vydaje-hdp' ? 'výdaje' : 'příjmy') + ' v % HDP', (key === 'vydaje-hdp' ? 'Expenditure' : 'Revenue') + ' as % of GDP missing')];
    if ((section.bookSide || section.id) !== 'dane') return [level / 100, ''];
    // Daně a příspěvky se nejdřív převedou na podíl celkových příjmů stejné země a roku.
    const taxes = total?.[1];
    const revenue = accounts(year, country, {id:'prijmy', source:main}).TR?.[1];
    const toRevenue = ratio(taxes, revenue);
    return toRevenue == null ? [null, L('Chybí celkové příjmy', 'Total revenue missing')] : [toRevenue * level / 100, ''];
  }

  function countryShares(year, section, item) {
    const perGdp = gdpShare(section);
    return db.countries.map((country) => {
      if (section.indicatorTopic) {
        const entry = countryIndicators.entry(db, country, year, item, flag);
        const older = entry.value == null && fillBack ? countryIndicators.fallback(db, country, year, item, fillBack) : null;
        if (older) {
          const own = Array.from(older.flags).filter((c) => !(item.commonFlags || '').includes(c)).join('');
          Object.assign(entry, {value:older.value, fromYear:older.year, note:[L('Údaj za ' + older.year, older.year + ' value'), flag(own)].filter(Boolean).join(' · ')});
        }
        return entry;
      }
      const cells = accounts(year, country, comparableSection(country, section, item.code));
      const part = cells[item.code], total = cells[section.root];
      let fraction = nationalRatio(part, total);
      let reason = part?.[1] == null ? L('Chybí částka položky', 'Item amount missing') : total?.[1] == null ? L('Chybí celková částka', 'Total amount missing') : total[1] === 0 ? L('Nulový základ', 'Zero base') : '';
      if (perGdp && fraction != null) {
        const [scale, missing] = gdpScale(year, country, section, total);
        fraction = scale == null ? null : fraction * scale;
        reason = missing;
      }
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
      {value:median, note:L(n + ' z 27 států EU', n + ' of 27 EU countries')};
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

  // Rozdíl dvou hodnot se stejným zaokrouhlením, jaké mají hodnoty ukazatele.
  function shownDifference(row, first, second) {
    const text = Number.isInteger(row.decimals) && first != null && second != null && countryIndicators.format(row, Math.abs(first - second));
    return text ? (/[1-9]/.test(text) ? (first > second ? '+' : '−') : '') + text : difference(first, second);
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

  let rankingOpened = false, newIndicator = null;
  function ranking(rows, primaryCode, peerCode, params, year, section, item) {
    const body = document.createDocumentFragment();
    let place = 0;
    const keysOf = (country) => sourcesFor(country, section, item.code).filter(Boolean);
    const primaryKeys = keysOf(db.countries.find((c) => c.code === primaryCode)).join('+');
    const records = rows.map(({country, value, note, scope, fromYear}, index) => {
      if (index === 0 || value !== rows[index - 1].value) place = index + 1;
      const keys = keysOf(country), range = scope || (!section.indicatorTopic && country.profile && country.scope) || '';
      const providers = [...new Set(keys.map((key) => db.sources[key]?.provider).filter(Boolean))];
      const central = countryIndicators.centralOnly(range);
      return {country, code:country.code, nazev:country.name, eu:country.eu !== false, poradi:value == null ? null : place,
        podil:value, stav:note, hasData:value != null, zdroj:providers.join(' + '), rozsah:range, central, fromYear,
        srovnatelne:value != null && !central && keys.join('+') === primaryKeys};
    });
    const selected = rankList.select(records, params, [
      {key:'poradi', label:L('Celkové pořadí', 'Overall rank'), numeric:true, first:'asc'}, {key:'nazev', label:L('Stát', 'Country')},
      {key:'podil', label:item.unit ? L('Hodnota', 'Value') : gdpShare(section) ? L('Procento HDP', '% of GDP') : L('Podíl', 'Share'), numeric:true,
        range:item.unit ? L('Hodnota (', 'Value (') + item.unit + ')' : gdpShare(section) ? L('Procento HDP (%)', '% of GDP') : L('Podíl (%)', 'Share (%)')}, {key:'zdroj', label:L('Zdroj', 'Source')}, {key:'stav', label:L('Stav údajů', 'Data status')}
    ]);
    exportName = [L('srovnani', 'comparison'), fileSlug(section.id, section.name), fileSlug(item.code, item.name), year].join('-');
    exportRows = [[L('Rok', 'Year'),L('Kód státu', 'Country code'),L('Stát', 'Country'),L('Pořadí', 'Rank'),L('Ukazatel', 'Indicator'),L('Hodnota', 'Value'),L('Jednotka', 'Unit'),L('Stav', 'Status'),L('Zdroj', 'Source'),L('Rozsah vlády', 'Government coverage'),L('Rok hodnoty', 'Year of value')],
      ...selected.map((r) => [year,r.code,r.nazev,r.poradi,item.name,r.podil,item.unit || '%',r.stav,
        sourcesFor(r.country, section, item.code).filter(Boolean).join(' + '),r.rozsah,r.fromYear || (r.podil == null ? null : year)])];
    if (gdpShare(section)) for (const line of exportRows.slice(1)) line[6] = L('% HDP', '% of GDP');
    el('chart-csv').disabled = !selected.length;
    // Státy bez údaje (kromě vybraného a porovnávaného) se na konci sloučí do jednoho řádku.
    const missingRows = selected.filter((r) => r.podil == null && r.code !== primaryCode && r.code !== peerCode);
    const merged = new Set(missingRows);
    const rankSummary = el('year-ranking').querySelector('summary');
    const withData = selected.filter((r) => r.podil != null).length;
    rankSummary.textContent = L('Pořadí států (' + withData + ' s údajem' + (selected.length > withData ? ', ' + (selected.length - withData) + ' bez údaje' : '') + ')', 'Country ranking (' + withData + ' with data' + (selected.length > withData ? ', ' + (selected.length - withData) + ' without' : '') + ')');
    el('chart-csv').hidden = false;
    const flagsShown = new Set();
    for (const {country, podil, poradi, stav, zdroj, rozsah, central, fromYear} of selected.filter((r) => !merged.has(r))) {
      const tr = node('tr');
      const isPrimary = country.code === primaryCode;
      if (isPrimary) tr.className = 'rank-primary';
      if (country.code === peerCode) tr.className = 'rank-peer';
      const state = node('th');
      state.scope = 'row';
      if (activeView === 'tabulky' && podil != null) {
        // V tabulce ukazatelů vede stát na svou kartu se stejným tématem.
        const card = new URLSearchParams({stat:country.code, tema:section.id});
        if (params.has('rok')) card.set('rok', year);
        state.append(link(el('cards-link').href.split('#')[0] + '#' + card, country.name));
      } else if (isPrimary || podil == null) {
        state.textContent = country.name;
      } else {
        const id = 'rank-' + country.code;
        const compare = viewLink({ porovnat:country.code }, country.name, id);
        compare.id = id;
        compare.setAttribute('aria-label', L('Porovnat s vybraným státem · ', 'Compare with the selected country · ') + country.name);
        state.append(compare);
      }
      const valueCell = node('td', chartValue(podil, item));
      if (fromYear) {
        valueCell.append(' ', styled('small', 'rank-older', '(' + fromYear + ')'));
        valueCell.title = L('Za rok ' + year + ' údaj chybí, zobrazena hodnota za rok ' + fromYear + '.', 'No data for ' + year + ', showing the ' + fromYear + ' value.');
      }
      const sourceCell = node('td', zdroj);
      if (central) {
        const tag = styled('small', 'rank-scope', L('jen ústřední vláda', 'central government only'));
        tag.title = L('Zdroj pokrývá jen ústřední vládu (' + rozsah + '). Dluh a saldo bez krajů, obcí a fondů sociálního zabezpečení nejsou s ostatními státy plně srovnatelné.', 'The source covers central government only (' + rozsah + '). Debt and balance without regional and local government and social security funds are not fully comparable with other countries.');
        sourceCell.append(' ', tag);
      } else if (rozsah) sourceCell.title = L('Rozsah vlády: ', 'Government coverage: ') + rozsah;
      for (const [code, text] of Object.entries(observationFlags)) if (observationFlagHelp[code] && stav?.includes(text)) flagsShown.add(code);
      tr.append(node('td', poradi == null ? '—' : poradi + L('.', '')), state, valueCell, sourceCell, node('td', stav));
      body.append(tr);
    }
    if (merged.size) {
      // Jeden řádek; stav údaje bez podrobností o účetním období (ty jsou v bublině u názvu).
      const tr = node('tr'), state = node('th');
      tr.className = 'rank-missing';
      state.scope = 'row';
      state.append(node('strong', L('Bez údaje (', 'No data (') + merged.size + '): '));
      [...merged].forEach((r, i) => {
        const name = node('span', r.nazev + (i < merged.size - 1 ? ', ' : ''));
        if (r.stav) name.title = r.stav;
        state.append(name);
      });
      const states = [...new Set([...merged].map((r) => (r.stav || '').split(' · ')[0]).filter(Boolean))];
      tr.append(node('td', '—'), state, node('td', '—'), node('td', ''), node('td', states.join(' / ')));
      body.append(tr);
    }
    rankList.showRows(el('compare-ranking'), body, 5);
    rankLegend(item, flagsShown);
    // Tabulka je ve výchozím stavu sbalená; otevře se, když čtenář přijde s filtrem států.
    if (!rankingOpened) {
      rankingOpened = true;
      if (rankList.filtered) el('year-ranking').open = true;
    }
    return new Set(selected.map((r) => r.code));
  }

  // Legenda pod pořadím: společný příznak ukazatele, příznaky v řádcích a chybějící údaje.
  function rankLegend(item, flagsShown) {
    let box = el('rank-legend');
    if (!box) {
      box = styled('div', 'rank-legend');
      box.id = 'rank-legend';
      el('compare-ranking').closest('.scroll').after(box);
    }
    const lines = [...flagsShown].map((code) => observationFlagHelp[code]);
    if (fillBack) lines.push(L('Rok v závorce: za zvolený rok údaj chybí, použita je poslední hodnota nejvýše o ' + fillBack + ' roky starší.', 'Year in brackets: there is no data for the selected year, so the latest value up to ' + fillBack + ' years older is used.'));
    lines.push(L('Chybějící údaj: „Zatím nezveřejněno“ znamená, že zdroj údaj ještě nevydal. „Zdroj stát nepokrývá“ znamená, že řada pro stát neexistuje. „V tomto roce se neměřilo“ znamená, že šetření v daném roce neproběhlo.', 'Missing data: the status column says whether the source has not published the value yet, does not cover the country at all, or did not run the survey in that year.'));
    if (item.flagNote) lines.unshift(L('Všechny hodnoty ukazatele: ' + item.flagNote + ' Proto „odhad“ neopakujeme u jednotlivých států.', 'All values of this indicator: ' + item.flagNote + ' We therefore do not repeat “estimate” for each country.'));
    box.replaceChildren(...lines.map((text) => node('p', text)));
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
  const trendScopes = {eu:'EU27', svet:L('světa', 'world')};
  const trendUi = {pointer:false, hover:null, tap:null, bound:false, bubble:null};
  const indexNumber = new Intl.NumberFormat(locale, {minimumFractionDigits:1, maximumFractionDigits:1});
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
    if (series.kind === 'median') return {value:point.median, note:L(point.memberCount + ' z 27 států EU', point.memberCount + ' of 27 EU countries'), breakBefore:false};
    return point.byCode.get(series.code) || trendEmpty;
  }

  // Přepočet na index (základní rok = 100) nebo na změnu oproti základnímu roku.
  function trendTransform(mode, base) {
    if (!mode) return (v) => v;
    if (base == null || (mode === 'index' && !(base > 0))) return () => null;
    return mode === 'index' ? (v) => v == null ? null : v / base * 100 : (v) => v == null ? null : v - base;
  }

  function trendFormat(value) {
    if (value == null) return '—';
    if (trend.opts.prepocet === 'index') return indexNumber.format(value).replace('-', '−');
    if (trend.opts.prepocet === 'zmena') return shownDifference(trend.row, value, 0) + ' ' + gapUnit(trend.row);
    return chartValue(value, trend.row);
  }

  function trendAxis(value) {
    if (trend.opts.prepocet === 'index') return StatGrafy.popisOsy(value);
    if (trend.opts.prepocet === 'zmena') return (value > 0 ? '+' : '') + StatGrafy.popisOsy(value).replace('-', '−');
    return axisValue(value, trend.row);
  }

  // Řada jednoho státu přepočtená podle zvolených hodnot: Map rok → {value, raw, note, breakBefore}.
  function trendTrack(series) {
    const base = trendEntry(series, trend.base).value;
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
    const rows = [styled('strong', '', point.year + (trend.opts.prepocet && point === trend.base ? L(' · základ', ' · base year') : ''))];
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
    if (band) rows.push(styled('small', '', (trend.opts.pasmo === 'eu' ? 'EU27' : L('Svět', 'World')) + L(' · Q1–Q3 ' + trendFormat(band.q1) + ' až ' +
      trendFormat(band.q3) + ' · ' + band.n + ' států', ' · Q1–Q3 ' + trendFormat(band.q1) + ' to ' +
      trendFormat(band.q3) + ' · ' + countriesEn(band.n))));
    if (hovered && trend.opts.extras.length < 2) rows.push(styled('small', '', L('Klepnutím přidáš stát do grafu', 'Click to add the country to the chart')));
    return rows;
  }

  function placeTrendBubble(point) {
    const plot = el('trend-plot'), frame = el('trend-frame');
    const show = trendUi.pointer || plot.matches(':focus-visible') || trendUi.tap === point.year;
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
    const gap = shownDifference(trend.row, trendEntry(trend.series[0], point).value, trendEntry(trend.series[1], point).value);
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
    // Referenční hranice a cíle (Maastricht, inflační cíl, NATO …) jen u skutečných hodnot.
    const limits = !opts.prepocet && trend.row?.unit && typeof StatHranice === 'object' ?
      StatHranice.pro(trend.row.code).filter((h) => !trend.logScale || h.hodnota > 0) : [];
    if (values.some((v) => v != null)) values.push(...limits.map((h) => h.hodnota));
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
    for (const h of limits) {
      const cy = y(h.hodnota);
      if (!(cy >= top - 1 && cy <= bottom + 1)) continue;
      const line = svgNode('line', {class:'trend-limit', x1:left, x2:right, y1:cy, y2:cy});
      line.append(svgNode('title', {}, h.popis + ' · ' + h.zdroj));
      const place = limitLabelPlace(h.kratce.length * 7.1, cy, trend.layout, columns ? [] : series);
      drawing.append(line, svgNode('text', {class:'trend-limit-label', x:place.x, y:place.y}, h.kratce));
      if (place.key) drawing.append(svgNode('line', {class:'trend-limit', x1:place.x - 20, x2:place.x - 5, y1:place.y - 4, y2:place.y - 4}));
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
      const cx = x(trend.base.year);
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

  // Popisek hranice: první místo nad čarou nebo pod ní, kterým neprochází žádná řada.
  // Když u čáry místo není, dostane nejbližší volné místo v grafu a před text ukázku čáry (key).
  function limitLabelPlace(width, cy, {x, y, left, right, top, bottom}, series) {
    const segments = series.flatMap((s) => {
      const marks = [...s.track].map(([year, e]) => e.value == null ? null : [x(year), y(e.value)]);
      return marks.flatMap((mark, i) => mark ? [[mark, marks[i + 1] || mark]] : []);
    });
    const crossed = (x1, x2, y1, y2) => segments.some(([[ax, ay], [bx, by]]) => {
      const from = Math.max(x1, ax), to = Math.min(x2, bx);
      if (from > to) return false;
      const at = (px) => bx === ax ? ay : ay + (px - ax) / (bx - ax) * (by - ay);
      return Math.max(at(from), at(to)) >= y1 && Math.min(at(from), at(to)) <= y2;
    });
    const find = (bases, indent) => {
      for (const base of bases) {
        if (base - 11 < top || base + 3 > bottom) continue;
        for (let px = left + indent; px + width <= right; px += 12) {
          if (!crossed(px - indent + 2, px + width + 4, base - 13, base + 5)) return {x:px, y:base};
        }
      }
      return null;
    };
    const near = find([cy - 5, cy + 14], 6);
    if (near) return near;
    const farther = [];
    for (let d = 8; d < bottom - top; d += 8) farther.push(cy - 5 - d, cy + 14 + d);
    const free = find(farther, 26);
    if (free) return {...free, key:true};
    return {x:left + 6, y:cy - 5};
  }

  // Bez vybraného ukazatele a bez kontextu z knihy začíná srovnání veřejným dluhem v % HDP.
  function startsWithDebt(params) {
    return !params.get('ukazatel') && !['strana', 'prijmy', 'vydaje'].some((key) => params.has(key));
  }

  // Výchozí konec časové řady je poslední rok, za který má údaj aspoň čtvrtina států
  // nejlépe pokrytého roku (např. rok 2026 se třemi fiskálními roky se nenabízí jako konec).
  function denseEnd(years, section, row, params, year) {
    // Rok, který čtenář výslovně zvolil (např. ve Srovnání), zůstává v rozsahu vždy.
    const end = coveredEnd(years, section, row);
    return params?.has('rok') && years.includes(year) && year > end ? year : end;
  }

  function coveredEnd(years, section, row) {
    const counts = years.map((y) => countryShares(y, section, row).filter((e) => e.value != null).length);
    const best = Math.max(0, ...counts);
    for (let i = years.length - 1; i >= 0; i--) if (counts[i] >= best / 4) return years[i];
    return years.at(-1);
  }

  const viewLeads = {
    kniha:L('Rozpočet vládních institucí jednoho státu: vlevo příjmy, vpravo výdaje. Klepnutím na položku ji rozpadneš na části.', 'The general government budget of one country, with revenue on the left and expenditure on the right. Click an item to break it down.'),
    tabulky:L('Příjmy, výdaje a saldo všech států v jedné tabulce. Po výběru státu uvidíš rozpis všech položek.', 'Revenue, expenditure and balance of all countries in one table. Choose a country to see every item.'),
    ukazatele:L('Hodnoty vybraného ukazatele pro všechny státy v tabulce, se stažením do CSV.', 'Values of the selected indicator for all countries in a table you can download as CSV.')
  };

  function trendRange(params, years = db.years, end = years.at(-1)) {
    const from = years.includes(params.get('od')) ? params.get('od') : years[0];
    const to = years.includes(params.get('do')) ? params.get('do') : end;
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

  // Další státy vedle prvního a porovnávaného (nejvýše dva).
  function trendStates(opts, country, peer, columns) {
    const chips = styled('span', 'trend-chips');
    const codes = opts.extras.map((c) => c.code);
    opts.extras.forEach((c, i) => {
      const chip = link(href({[trendKeys.staty]:codes.filter((code) => code !== c.code).join(',') || null}), '');
      chip.className = 'trend-chip';
      chip.setAttribute('aria-label', L('Odebrat stát ', 'Remove country ') + c.name);
      const key = styled('i', 'trend-swatch');
      key.style.setProperty('--c', StatGrafy.barvyRad[2 + i]);
      if (columns) key.dataset.kind = 'bar';
      const cross = styled('span', 'trend-chip-x', '×');
      cross.setAttribute('aria-hidden', 'true');
      chip.append(key, c.name, cross);
      chips.append(chip);
    });
    const select = styled('select', 'trend-add'), full = opts.extras.length >= 2;
    select.setAttribute('aria-label', L('Přidat stát do grafu', 'Add a country to the chart'));
    select.append(option('', full ? L('Nejvýše 4 řady', 'Up to 4 series') : L('Přidat stát…', 'Add a country…')));
    select.disabled = full;
    if (!full) {
      const taken = new Set([country.code, peer?.code, ...codes]);
      for (const [label, eu] of [['EU27', true], [L('Ostatní státy', 'Other countries'), false]]) {
        const group = node('optgroup');
        group.label = label;
        group.append(...db.countries.filter((c) => (c.eu !== false) === eu && !taken.has(c.code))
          .sort((a, b) => a.name.localeCompare(b.name, locale)).map((c) => option(c.code, c.name)));
        select.append(group);
      }
      select.onchange = () => {
        if (select.value) location.hash = href({[trendKeys.staty]:[...codes, select.value].join(',')});
      };
    }
    const pick = styled('span', 'pick');
    pick.append(select);
    el('trend-states').replaceChildren(node('span', L('Další státy', 'More countries')), pick, ...(codes.length ? [chips] : []));
    StatVyber.pripoj(select, select.getAttribute('aria-label'));
  }

  function trendControls(opts, columns) {
    const base = trend.base.year;
    return StatGrafy.lista(
      columns ? null : StatGrafy.prepinac(L('Ostatní státy', 'Other countries'), trendKeys.pozadi, [[null, L('Skrýt', 'Hide')], ['eu', 'EU27'], ['svet', L('Svět', 'World')]], opts.pozadi, href),
      columns ? null : StatGrafy.prepinac(L('Pásmo rozptylu', 'Spread band'), trendKeys.pasmo, [[null, L('Žádné', 'None')], ['eu', 'EU27'], ['svet', L('Svět', 'World')]], opts.pasmo, href),
      columns ? null : StatGrafy.prepinac(L('Měřítko', 'Scale'), trendKeys.meritko, [[null, L('Přizpůsobit', 'Fit to data')], ['nula', L('Od nuly', 'From zero')], ['log', L('Logaritmické', 'Logarithmic')]], opts.meritko, href),
      StatGrafy.prepinac(L('Hodnoty', 'Values'), trendKeys.prepocet, [[null, L('Skutečné', 'Actual')], ['index', 'Index (' + base + ' = 100)'], ['zmena', L('Změna od ', 'Change since ') + base]], opts.prepocet, href));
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
      item('inner', L('Prostřední polovina států ' + scope + ' (Q1–Q3)', 'Middle half of countries, ' + scope + ' (Q1–Q3)'));
      item('outer', L('Rozpětí min–max ' + scope, 'Min–max range, ' + scope));
    }
    if (trend.context.length) item('context', L('Ostatní státy ' + (trend.opts.pozadi === 'eu' ? 'EU27' : 'světa') + ' · ' +
      (trend.opts.extras.length < 2 ? 'najetím zobrazíš název, klepnutím stát přidáš' : 'najetím zobrazíš název'), 'Other countries, ' + (trend.opts.pozadi === 'eu' ? 'EU27' : 'world') + ' · ' +
      (trend.opts.extras.length < 2 ? 'hover to see the name, click to add the country' : 'hover to see the name')));
    el('trend-legend').replaceChildren(...items);
    el('trend-legend').hidden = !items.length;
  }

  function trendTable(row, section, columns) {
    const {series, band, context, opts, points} = trend;
    const scope = trendScopes[opts.pasmo];
    const reference = series[1];
    header('trend-columns', [L('Rok', 'Year'), ...series.map((s) => s.name), L('Rozdíl (', 'Difference (') + gapUnit(row) + ')',
      ...(band.size ? [L('Pásmo ' + scope, 'Band, ' + scope) + ' · Q1–Q3', L('Min–max ', 'Min–max, ') + scope] : [])]);
    const mode = opts.prepocet === 'index' ? ' · index (' + trend.base.year + ' = 100)' : opts.prepocet === 'zmena' ? L(' · změna od ' + trend.base.year, ' · change since ' + trend.base.year) : '';
    const head = [L('Rok', 'Year'), L('Ukazatel', 'Indicator'), L('Jednotka', 'Unit')];
    for (const s of series) head.push(s.name, ...(mode ? [s.name + mode] : []), s.name + L(' · stav', ' · status'), s.name + L(' · zdroj', ' · source'));
    head.push(L('Rozdíl ', 'Difference ') + series[0].name + ' − ' + reference.name, L('Jednotka rozdílu', 'Unit of difference'));
    if (band.size) head.push(...['min', 'Q1', L('medián', 'median'), 'Q3', 'max', L('počet států', 'number of countries')].map((k) => L('Pásmo ', 'Band, ') + scope + mode + ' · ' + k));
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
      tr.append(node('td', shownDifference(row, first, second) ?? '—'));
      line.push(first == null || second == null ? null : first - second, gapUnit(row));
      const summary = band.get(point.year);
      if (band.size) {
        tr.append(node('td', summary ? trendFormat(summary.q1) + L(' až ', ' to ') + trendFormat(summary.q3) : '—'),
          node('td', summary ? trendFormat(summary.min) + L(' až ', ' to ') + trendFormat(summary.max) : '—'));
        line.push(...(summary ? [summary.min, summary.q1, summary.median, summary.q3, summary.max, summary.n] : [null, null, null, null, null, 0]));
      }
      line.push(...context.map((c) => c.track.get(point.year)?.value ?? null));
      exportRows.push(line);
      body.append(tr);
    }
    el('trend-rows').replaceChildren(body);
    el('trend-table-note').textContent = context.length ? L('Hodnoty šedých čar ostatních států obsahuje soubor CSV.', 'The CSV file contains the values behind the grey lines of other countries.') : '';
    el('trend-table-note').hidden = !context.length;
  }

  function renderTrend(year, country, peer, section, row, params, type) {
    bindTrend();
    const years = row.unit ? countryIndicators.years(row) : db.years;
    const [start, end] = trendRange(params, years, denseEnd(years, section, row, params, year));
    const period = years.filter((y) => y >= start && y <= end);
    el('trend-year').replaceChildren(...period.map((y) => option(y, y)));
    const points = period.map((y) => annualComparison(y, section, row, country, peer));
    for (const point of points) point.byCode = new Map(point.rows.map((entry) => [entry.country.code, entry]));
    // Bez roku v adrese začíná odečet nejnovějším rokem, za který mají údaj obě porovnávané řady.
    const newest = [...points].reverse();
    const selected = years.includes(params.get('rok')) ? points.find((p) => p.year >= year) || points.at(-1) :
      newest.find((p) => p.primary.value != null && p.reference.value != null) || newest.find((p) => p.primary.value != null) || newest[0];
    const opts = trendOptions(params, country, peer);
    const columns = type === 'sloupce';
    const colors = StatGrafy.barvyRad;
    const series = [{code:country.code, name:country.name, short:country.code, color:colors[0], kind:'primary'},
      peer ? {code:peer.code, name:peer.name, short:peer.code, color:colors[1], kind:'peer'} :
        {code:null, name:medianName, short:'EU27', color:StatGrafy.slovnik.median, kind:'median'},
      ...opts.extras.map((c, i) => ({code:c.code, name:c.name, short:c.code, color:colors[2 + i], kind:'extra'}))];
    const peerName = series[1].name;
    // Základ indexu a změny: první rok období, ve kterém má základní hodnotu nejvíc zobrazených řad.
    const usable = (p) => series.filter((s) => { const v = trendEntry(s, p).value; return opts.prepocet === 'index' ? v > 0 : v != null; }).length;
    const base = points.reduce((best, p) => usable(p) > usable(best) ? p : best);
    trend = {points, active:selected, selected, base, country, peer, peerName, row, section, isMedian:!peer, columns, opts, series,
      context:[], band:new Map(), contextPaths:new Map(), logScale:false};
    const notes = [];
    // Logaritmické měřítko jen pro kladné hodnoty (ne pro změnu oproti roku a ne pro sloupce).
    if (opts.meritko === 'log' && !columns) {
      if (opts.prepocet === 'zmena') notes.push(L('Logaritmické měřítko nelze použít pro změnu oproti roku, graf má lineární osu.', 'A logarithmic scale cannot be used for change since a year, so the chart has a linear axis.'));
      else {
        const scope = [opts.pozadi, opts.pasmo].includes('svet') ? db.countries : opts.pozadi || opts.pasmo ? db.countries.filter((c) => c.eu !== false) : [];
        const all = [...series.flatMap((s) => points.map((p) => trendEntry(s, p).value)),
          ...scope.flatMap((c) => points.map((p) => p.byCode.get(c.code)?.value))].filter((v) => v != null);
        trend.logScale = all.length > 0 && all.every((v) => v > 0);
        if (!trend.logScale) notes.push(L('Logaritmické měřítko vyžaduje jen kladné hodnoty, graf má proto lineární osu.', 'A logarithmic scale needs positive values only, so the chart has a linear axis.'));
      }
    }
    for (const s of series) s.track = trendTrack(s);
    if (opts.prepocet) {
      const missing = series.filter((s) => s.track.base == null || (opts.prepocet === 'index' && !(s.track.base > 0)));
      if (missing.length) notes.push(L((opts.prepocet === 'index' ? 'Index' : 'Změnu') + ' nelze spočítat pro ' + missing.map((s) => s.name).join(', ') +
        ' · ' + (opts.prepocet === 'index' ? 'v roce ' + base.year + ' chybí kladná hodnota.' : 'v roce ' + base.year + ' chybí údaj.') + ' Zvol jiný počáteční rok.', (opts.prepocet === 'index' ? 'The index' : 'The change') + ' cannot be calculated for ' + missing.map((s) => s.name).join(', ') +
        ' · ' + (opts.prepocet === 'index' ? 'there is no positive value in ' : 'there is no data in ') + base.year + '. Choose a different start year.'));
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

    trendStates(opts, country, peer, columns);
    el('trend-controls').replaceChildren(trendControls(opts, columns));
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
    gapLabel.append(termButton(L('Rozdíl', 'Difference'), 'graf', 'ROZDIL'));
    const gapValue = node('strong');
    gapValue.id = 'trend-gap-value';
    gapBox.title = series[0].name + ' − ' + peerName;
    gapBox.append(gapLabel, gapValue);
    // V indexu a změně by rozdíl v původních jednotkách neseděl s čísly vedle něj.
    gapBox.hidden = Boolean(opts.prepocet);
    stats.append(gapBox);
    el('trend-title').textContent = [indicatorName(section, row), series.map((s) => s.name).join(', '), start === end ? start : start + '–' + end].join(' · ');
    exportName = [L('vyvoj', 'time-series'), fileSlug(section.id, section.name), fileSlug(row.code, row.name), country.code, peer?.code || 'EU27-median', ...opts.extras.map((c) => c.code), start, end].join('-');
    el('chart-csv').disabled = false;
    el('chart-csv').hidden = false;
    trendTable(row, section, columns);
    trendLegend();
    const shown = series.some((s) => [...s.track.values()].some((e) => e.value != null));
    el('trend-empty').hidden = shown;
    el('trend-note').textContent = notes.join(' ');
    el('trend-note').hidden = !notes.length;
    el('method-trend').textContent = L((columns ?
      'Skupina sloupců patří jednomu roku, každý stát má vlastní barvu a všechny sloupce mají společnou nulovou základnu.' :
      'Každá barevná čára je jeden stát nebo medián EU27, popisek je na jejím konci. Šedé čáry ukazují ostatní státy, modré pásmo prostřední polovinu států (Q1–Q3) a světlejší pásmo rozpětí od minima po maximum.') +
      ' Ukázáním na graf zobrazíš hodnoty všech řad v daném roce, kliknutím nebo klávesou Enter rok vybereš. Na klávesnici mění rok šipky, Home a End. ' +
      'Index přepočítá každou řadu tak, aby první rok období měl hodnotu 100. Změna ukazuje rozdíl oproti prvnímu roku období. Logaritmické měřítko zobrazí stejné relativní změny stejně velké. ' +
      'Čára se přeruší při chybějícím údaji a u státu také při zlomu řady označeném zdrojem.', (columns ?
      'Each group of columns belongs to one year. Every country has its own colour and all columns start from the same zero line.' :
      'Each coloured line is one country or the EU27 median, labelled at its end. Grey lines show other countries, the blue band shows the middle half of countries (Q1–Q3) and the lighter band the full range from minimum to maximum.') +
      ' Point at the chart to see the values of all series in that year. Click or press Enter to select the year. On the keyboard, the arrow keys, Home and End change the year. ' +
      'The index rescales each series so that the first year of the period equals 100. Change shows the difference from the first year of the period. On a logarithmic scale, equal relative changes look equally large. ' +
      'A line is interrupted where data is missing and, for a country, also at a break in series flagged by the source.');
    const plotHeight = narrowScale.matches ? 270 : Math.min(500, Math.max(290, innerHeight * .42));
    el('trend-plot').style.height = StatGrafy.vyska(plotHeight, el('trend-plot')) + 'px';
    StatGrafy.nastroje(el('trend-panel'), {nazev:el('trend-title').textContent, soubor:exportName});
    el('trend-plot').toggleAttribute('hidden', !shown);
    el('trend-drawing').replaceChildren();
    el('trend-cursor').replaceChildren();
    trend.layout = null;
    inspectYear(selected);
    drawTrend();
  }

  // ---------- Bodový graf ----------
  // Vodorovná osa = hlavní ukazatel. Volby v adrese: osa-y (svislá osa), body (eu/svet),
  // bod-velikost (třetí ukazatel = plocha bodu), bod-barva (oblasti = kontinent, nebo kód
  // čtvrtého ukazatele = sekvenční barva), bod-log (x/y/xy), bod-oblast, bod-jen,
  // bod-popisky (nejvetsi/odlehle/zadne), bod-cary (regrese/mediany/obe), bod-drahy (ne).
  // Přiblížený výřez a běžící přehrávání se drží jen v paměti.
  const scatterState = {zoom:null, stop:null, refocus:null, tween:0};
  const scatterColors = {hlavni:StatGrafy.barvyRad[0], porovnani:StatGrafy.barvyRad[1], oblast:StatGrafy.barvyRad[2]};
  // Barvy kontinentů: barvyRad + žlutá pro Oceánii, šedá pro ostatní. Ověřeno validátorem
  // palety (všechny dvojice, povrch #f3f8ff); žlutá má nízký kontrast, proto legenda a popisky.
  const scatterContinents = {evropa:'#1649cc', asie:'#d75f1a', afrika:'#14967a', amerika:'#8f1f5c', oceanie:'#e0a100', jine:StatGrafy.kontext};

  function scatterPair(row, params, country) {
    const catalog = db.indicators.items;
    const defaults = {dluh:'dluh-hdp', ekonomika:'doziti', demografie:'plodnost', zdravi:'hdp-obyvatele',
      podminky:'hdp-obyvatele', prace:'hdp-obyvatele', vek:'obyvatele', vzdelavani:'hdp-obyvatele',
      prostredi:'hdp-obyvatele', spolecnost:'hdp-obyvatele'};
    const preferred = row.code === 'dluh-hdp' ? 'uroky-prijmy' : defaults[row.topic];
    const other = (code) => catalog.find((item) => item.code === code && item.code !== row.code);
    const yMetric = other(params.get('osa-y')) || other(preferred) || other('doziti');
    const sizeMetric = catalog.find((item) => item.code === params.get('bod-velikost')) || null;
    const colorBy = params.get('bod-barva') === 'oblasti' ? 'oblasti' : null;
    const colorMetric = !colorBy && catalog.find((item) => item.code === params.get('bod-barva')) || null;
    const debtPair = [row.code,yMetric.code].sort().join('/') === 'dluh-hdp/uroky-prijmy';
    const scope = params.get('body') || (debtPair && country?.eu ? 'eu' : 'svet');
    const worldwide = scope === 'svet';
    const pick = (key, allowed) => allowed.includes(params.get(key)) ? params.get(key) : null;
    const region = worldwide ? pick('bod-oblast', [...Object.keys(StatGrafy.oblastiNazvy), 'eu']) : null;
    const log = pick('bod-log', ['x','y','xy']) || '';
    return {xMetric:row, yMetric, sizeMetric, colorBy, colorMetric, debtPair, worldwide, region,
      only:Boolean(region) && params.get('bod-jen') === '1', logX:log.includes('x'), logY:log.includes('y'),
      labels:pick('bod-popisky', ['nejvetsi','odlehle','zadne']) || 'vybrane',
      lines:pick('bod-cary', ['regrese','mediany','obe']) || '', trails:params.get('bod-drahy') !== 'ne'};
  }

  function scatterCell(geo, year, code) {
    const cell = db.indicatorData[year]?.[geo]?.[code];
    return cell && Number.isFinite(cell[0]) ? cell : null;
  }

  function pairedYear(axes, country, peer, fallback) {
    const {xMetric,yMetric,worldwide} = axes;
    const years = [...xMetric.years].reverse().filter((y) => yMetric.years.includes(y));
    const members = db.countries.filter((c) => worldwide || c.eu);
    const has = (y,c) => scatterCell(c.code, y, xMetric.code) && scatterCell(c.code, y, yMetric.code);
    return years.find((y) => members.includes(country) && has(y,country) && (!peer || has(y,peer))) ||
      years.find((y) => members.includes(country) && has(y,country)) || years.find((y) => members.some((c) => has(y,c))) || fallback;
  }

  // Osa bodového grafu v pixelech; zoom = [od, do] v transformovaných hodnotách (log10 u logaritmické osy).
  function scatterAxis(log, min, max, r0, r1, zoom, count) {
    const t = log ? Math.log10 : (v) => v;
    // Lineární osa dostane malou rezervu, ale kladná data nepřetečou pod nulu.
    const pad = log ? 0 : (max - min) * .04;
    const lo0 = min >= 0 && min - pad < 0 ? 0 : min - pad, hi0 = max <= 0 && max + pad > 0 ? 0 : max + pad;
    const base = StatGrafy.meritko(log, lo0, hi0, [0, 1], {pocet:count});
    // Logaritmická osa se nezaokrouhluje na celé řády, aby nezůstalo prázdné místo.
    const span = Math.max(.3, Math.log10(max) - Math.log10(min)) * .04;
    const [d0, d1] = zoom || (log ? [Math.log10(min) - span, Math.log10(max) + span] : base.domena.map(t));
    const fromT = (tv) => r0 + (tv - d0) / ((d1 - d0) || 1) * (r1 - r0);
    const f = (v) => fromT(t(v));
    f.fromT = fromT; f.t = t; f.d = [d0, d1]; f.log = log;
    f.inv = (p) => d0 + (p - r0) / ((r1 - r0) || 1) * (d1 - d0);
    const lo = log ? 10 ** d0 : d0, hi = log ? 10 ** d1 : d1, eps = (d1 - d0) * 1e-6;
    const inside = (v) => (!log || v > 0) && t(v) >= d0 - eps && t(v) <= d1 + eps;
    let ticks = (zoom || log ? StatGrafy.meritko(log, lo, hi, [0, 1], {pocet:count}).znacky : base.znacky).filter(inside);
    if (log && ticks.length < 3) ticks = StatGrafy.linearni(lo, hi, [0, 1], {pocet:count}).znacky.filter(inside);
    f.ticks = ticks;
    return f;
  }

  function scatterOptions(axes, possible) {
    const box = el('scatter-options'), link = (changes) => href({typ:'body', ...changes});
    const group = (name, key, choices, current) => {
      const nav = StatGrafy.prepinac(name, key, choices, current, link);
      nav.querySelectorAll('a').forEach((a, i) => { a.id = 'scatter-' + key + '-' + i; a.dataset.focus = a.id; });
      return nav;
    };
    const parts = [];
    if (axes.worldwide) {
      parts.push(group(L('Zvýraznit', 'Highlight'), 'bod-oblast', [[null,L('Nic', 'None')], ...Object.entries(StatGrafy.oblastiNazvy), ['eu','EU27']], axes.region));
      if (axes.region) parts.push(group(L('Ostatní státy', 'Other countries'), 'bod-jen', [[null,L('Tlumeně', 'Dimmed')], ['1',L('Skrýt', 'Hide')]], axes.only ? '1' : null));
    }
    const logs = [[null,L('Lineární', 'Linear')], possible.x && ['x','Log x'], possible.y && ['y','Log y'], possible.x && possible.y && ['xy',L('Log obě', 'Log both')]].filter(Boolean);
    if (logs.length > 1) parts.push(group(L('Měřítko', 'Scale'), 'bod-log', logs, (axes.logX ? 'x' : '') + (axes.logY ? 'y' : '') || null));
    parts.push(group(L('Popisky', 'Labels'), 'bod-popisky', [[null,L('Vybrané', 'Selected')], ...(axes.sizeMetric ? [['nejvetsi',L('Největší', 'Largest')]] : []),
      ['odlehle',L('Odlehlé', 'Outliers')], ['zadne',L('Žádné', 'None')]], axes.labels === 'vybrane' ? null : axes.labels));
    parts.push(group(L('Pomocné čáry', 'Guide lines'), 'bod-cary', [[null,L('Žádné', 'None')], ['regrese',L('Regrese', 'Regression')], ['mediany',L('Mediány', 'Medians')], ['obe',L('Obojí', 'Both')]], axes.lines || null));
    parts.push(group(L('Dráhy', 'Paths'), 'bod-drahy', [[null,L('Vybrané státy', 'Selected countries')], ['ne',L('Bez drah', 'No paths')]], axes.trails ? null : 'ne'));
    box.replaceChildren(...parts);
  }

  // Popisky bez kolizí: zkusí vpravo, vlevo, nad a pod bodem; když se nikam nevejdou, vynechá se.
  function scatterLabels(layer, items, bounds) {
    const placed = [];
    const hits = (b) => placed.some((o) => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y);
    const fits = (b) => b.x >= bounds.left && b.x + b.w <= bounds.right && b.y >= bounds.top && b.y + b.h <= bounds.bottom;
    for (const item of items) {
      const w = item.text.length * 6.6 + 4, h = 13, gap = item.r + 3;
      const options = [
        {x:item.x + gap, y:item.y - h / 2, anchor:'start', tx:item.x + gap + 2},
        {x:item.x - gap - w, y:item.y - h / 2, anchor:'end', tx:item.x - gap - 2},
        {x:item.x - w / 2, y:item.y - gap - h, anchor:'middle', tx:item.x},
        {x:item.x - w / 2, y:item.y + gap, anchor:'middle', tx:item.x}
      ].map((o) => ({...o, w, h}));
      let spot = options.find((o) => fits(o) && !hits(o));
      if (!spot && item.must) spot = options.find(fits) || options[0];
      if (!spot) continue;
      placed.push(spot);
      layer.append(svgNode('text', {class:item.year ? 'scatter-draha-rok' : 'scatter-popisek', x:spot.tx, y:spot.y + 10, 'text-anchor':spot.anchor}, item.text));
    }
  }

  function renderScatter(year, country, visible, axes) {
    scatterState.stop?.();
    scatterState.stop = null;
    cancelAnimationFrame(scatterState.tween);
    const {xMetric, yMetric, sizeMetric, colorBy, colorMetric, debtPair, worldwide, region, only} = axes;
    const catalog = db.indicators.items, hasBudget = [xMetric, yMetric].some((item) => item.topic === 'dluh');
    const peer = db.countries.find((c) => c.code === el('compare-peer').value && c !== country) || null;
    const regionName = region === 'eu' ? 'EU27' : StatGrafy.oblastiNazvy[region];
    const inRegion = (c) => region === 'eu' ? c.eu : StatGrafy.oblast(c.code) === region;
    const go = (changes) => { location.hash = href({typ:'body', ...changes}); };
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Volba ukazatelů na osách a velikosti bodu.
    function metricOptions(select, current, skip, extra) {
      select.replaceChildren(...extra);
      for (const [topic, name] of Object.entries(db.indicators.topics)) {
        const group = node('optgroup');
        group.label = name;
        group.append(...catalog.filter((m) => m.topic === topic && m.code !== skip).map((m) => option(m.code, m.name)));
        select.append(group);
      }
      select.value = current;
    }
    metricOptions(el('scatter-x'), xMetric.code, null, []);
    el('scatter-x').onchange = () => {
      const metric = catalog.find((m) => m.code === el('scatter-x').value);
      go({ukazatel:metric.topic + '.' + metric.code, 'osa-y':metric.code === yMetric.code ? xMetric.code : yMetric.code});
    };
    metricOptions(el('scatter-item'), yMetric.code, xMetric.code, []);
    el('scatter-item').onchange = () => go({'osa-y':el('scatter-item').value});
    const common = node('optgroup');
    common.label = L('Časté', 'Common choices');
    common.append(...['obyvatele','hdp'].map((code) => catalog.find((m) => m.code === code)).filter(Boolean).map((m) => option(m.code, m.name)));
    metricOptions(el('scatter-size'), sizeMetric?.code || '', null, [option('', L('Bez velikosti', 'No size')), common]);
    el('scatter-size').onchange = () => go({'bod-velikost':el('scatter-size').value || null});
    metricOptions(el('scatter-color'), colorBy || colorMetric?.code || '', null, [option('', L('Bez barvy', 'No colour')), option('oblasti', L('Kontinent', 'Continent'))]);
    el('scatter-color').onchange = () => go({'bod-barva':el('scatter-color').value || null});
    const swap = el('scatter-swap');
    swap.title = L('Na vodorovnou osu dát ' + yMetric.name + ', na svislou ' + xMetric.name, 'Put ' + yMetric.name + ' on the horizontal axis and ' + xMetric.name + ' on the vertical one');
    swap.setAttribute('aria-label', L('Prohodit osy · ', 'Swap axes · ') + swap.title);
    swap.onclick = () => { scatterState.refocus = 'scatter-swap'; go({ukazatel:yMetric.topic + '.' + yMetric.code, 'osa-y':xMetric.code,
      'bod-log':axes.logX === axes.logY ? (axes.logX ? 'xy' : null) : axes.logX ? 'y' : 'x'}); };
    const selector = el('scatter-scope');
    selector.value = worldwide ? 'svet' : 'eu';
    selector.onchange = () => go({body:selector.value});
    el('scatter-scope-note').hidden = !worldwide || !hasBudget;
    el('scatter-scope-note').textContent = L('U veřejných financí mimo EU se může lišit vykazované období i rozsah institucí. Bod spojuje hodnoty označené stejným rokem.', 'For public finances outside the EU, the reporting period and the institutions covered may differ. Each point pairs values labelled with the same year.');
    el('scatter-heading').textContent = debtPair ? L('Dluh a úrokové výdaje', 'Debt and interest expenditure') : L('Vztah dvou ukazatelů', 'How two indicators relate');

    // Data všech let pro státy v rozsahu a ve výběru tabulky.
    const scopeMembers = db.countries.filter((c) => (worldwide || c.eu) && visible.has(c.code));
    const members = only ? scopeMembers.filter(inRegion) : scopeMembers;
    function pointOf(c, y) {
      const a = scatterCell(c.code, y, xMetric.code), b = scatterCell(c.code, y, yMetric.code);
      if (!a || !b) return null;
      const s = sizeMetric && scatterCell(c.code, y, sizeMetric.code), k = colorMetric && scatterCell(c.code, y, colorMetric.code);
      return {country:c, year:y, x:a[0], y:b[0], s:s && s[0] > 0 ? s[0] : null, k:k ? k[0] : null, breakBefore:[a, b].some((cell) => cell[1]?.includes('b'))};
    }
    const years = xMetric.years.filter((y) => yMetric.years.includes(y));
    const frames = new Map(years.map((y) => [y, members.map((c) => pointOf(c, y)).filter(Boolean)]));
    for (const y of years) if (!frames.get(y).length) frames.delete(y);
    const frameYears = [...frames.keys()];
    const all = [...frames.values()].flat();
    const possible = {x:all.length > 0 && all.every((p) => p.x > 0), y:all.length > 0 && all.every((p) => p.y > 0)};
    const logX = axes.logX && possible.x, logY = axes.logY && possible.y;
    const labelMode = axes.labels === 'nejvetsi' && !sizeMetric ? 'vybrane' : axes.labels;
    scatterOptions(axes, possible);
    let current = frames.has(year) ? year : frameYears.findLast((y) => y <= year) || frameYears[0];
    const unit = (m) => m.name + ' (' + m.unit + ')';
    const describe = (p) => [p.country.name, p.year, xMetric.name + ' ' + chartValue(p.x, xMetric), yMetric.name + ' ' + chartValue(p.y, yMetric),
      ...(sizeMetric ? [sizeMetric.name + ' ' + (p.s == null ? L('bez údaje', 'no data') : chartValue(p.s, sizeMetric))] : []),
      ...(colorMetric ? [colorMetric.name + ' ' + (p.k == null ? L('bez údaje', 'no data') : chartValue(p.k, colorMetric))] : [])].join(' · ');

    // Popisy, zdroje a tabulka hodnot.
    el('scatter-method').textContent = [xMetric, yMetric, sizeMetric, colorMetric].filter(Boolean).map((m) => m.definition).join(' ');
    const credits = el('scatter-sources');
    credits.replaceChildren();
    for (const [label, metric] of [[L('Vodorovná osa', 'Horizontal axis'), xMetric], [L('Svislá osa', 'Vertical axis'), yMetric], [L('Velikost bodu', 'Point size'), sizeMetric], [L('Barva bodu', 'Point colour'), colorMetric]]) {
      if (!metric) continue;
      const axisSection = db.sections.find((s) => s.id === metric.topic), sources = node('span');
      sourceLinks(sources, members.flatMap((c) => sourcesFor(c, axisSection, metric.code)));
      credits.append(label + ' · ', termButton(metric.name, metric.topic, metric.code), ' · ', sources, node('br'));
    }
    const captions = [L('Stát', 'Country'), unit(xMetric), unit(yMetric), ...(sizeMetric ? [unit(sizeMetric)] : []), ...(colorMetric ? [unit(colorMetric)] : [])];
    header('scatter-columns', captions);
    el('scatter-csv').disabled = !all.length;
    el('scatter-csv').onclick = () => downloadRows([[L('Rok', 'Year'), L('Kód', 'Code'), ...captions, L('Oblast', 'Region')], ...(frames.get(current) || []).map((p) =>
      [current, p.country.code, p.country.name, p.x, p.y, ...(sizeMetric ? [p.s] : []), ...(colorMetric ? [p.k] : []), StatGrafy.oblastiNazvy[StatGrafy.oblast(p.country.code)] || '']),
    ], [L('body', 'bubble-chart'), ...[xMetric, yMetric, sizeMetric, colorMetric].filter(Boolean).map((m) => fileSlug(m.code, m.name)), current].join('-'));

    // Ovládání času a přiblížení.
    const range = el('scatter-year-range'), play = el('scatter-play'), unzoom = el('scatter-unzoom');
    el('scatter-time').hidden = !all.length;
    range.max = Math.max(0, frameYears.length - 1);
    range.disabled = play.disabled = frameYears.length < 2;
    const zoomKey = [xMetric.code, yMetric.code, logX, logY, worldwide, region, only, [...visible].length].join('|');
    if (scatterState.zoom?.key !== zoomKey) scatterState.zoom = null;
    const zoom = scatterState.zoom;
    unzoom.hidden = !zoom;
    unzoom.onclick = () => { scatterState.zoom = null; renderScatter(current, country, visible, axes); play.focus(); };

    const stage = el('scatter-stage'), plot = el('scatter-plot'), drawing = el('scatter-drawing');
    drawing.replaceChildren();
    stage.querySelector(':scope > .graf-bublina')?.remove();
    plot.toggleAttribute('hidden', !all.length);
    StatGrafy.nastroje(el('debt-scatter'), {nazev:xMetric.name + ' × ' + yMetric.name + ' · ' + current,
      soubor:[L('body', 'bubble-chart'), fileSlug(xMetric.code, xMetric.name), fileSlug(yMetric.code, yMetric.name), current].join('-')});
    if (!all.length) {
      el('scatter-count').textContent = L(year + ' · pro zvolené státy chybějí dvojice údajů', year + ' · no pairs of values for the selected countries');
      el('scatter-readout').textContent = '';
      el('scatter-rows').replaceChildren();
      return;
    }

    // Rozvržení: název svislé osy nahoře, pod grafem popisky os a legenda.
    const width = Math.max(280, stage.clientWidth), narrow = width < 560;
    const plotHeight = StatGrafy.vyska(narrow ? 250 : Math.min(430, Math.max(300, width * .4)), plot);
    const sMax = Math.max(0, ...all.map((p) => p.s || 0));
    const rMax = sizeMetric && sMax ? Math.max(14, Math.min(30, width / 32)) : 0;
    const radius = (p) => !sizeMetric ? 5 : p.s == null ? 4 : Math.max(4, rMax * Math.sqrt(p.s / sMax));
    // Barva: kontinent, nebo sekvenční škála čtvrtého ukazatele společná pro všechny roky
    // (při velkém rozpětí kladných hodnot logaritmická). Stát bez hodnoty má jen obrys.
    const kValues = colorMetric ? all.map((p) => p.k).filter((v) => v != null) : [];
    const kLog = kValues.length > 1 && kValues.every((v) => v > 0) && Math.max(...kValues) / Math.min(...kValues) > 50;
    const kt = kLog ? Math.log10 : (v) => v;
    const k0 = kValues.length ? kt(Math.min(...kValues)) : 0, k1 = kValues.length ? kt(Math.max(...kValues)) : 1;
    const kShare = (v) => (kt(v) - k0) / ((k1 - k0) || 1);
    const shade = (t) => StatGrafy.mix(StatGrafy.sekvencni[0], StatGrafy.sekvencni[1], .15 + .85 * t);
    const colored = Boolean(colorBy || colorMetric);
    const muted = (c) => Boolean(region) && !inRegion(c) && c !== country && c !== peer;
    const fillOf = (p) => !colored ? null : muted(p.country) ? StatGrafy.kontext :
      colorBy ? scatterContinents[StatGrafy.oblast(p.country.code)] : p.k == null ? 'none' : shade(kShare(p.k));
    const top = 30, plotBottom = top + plotHeight;
    const extent = (key) => [Math.min(...all.map((p) => p[key])), Math.max(...all.map((p) => p[key]))];
    const yAxis = scatterAxis(logY, ...extent('y'), plotBottom, top, zoom?.y, narrow ? 4 : 6);
    const left = Math.max(34, Math.max(...yAxis.ticks.map((v) => StatGrafy.popisOsy(v, yMetric.unit).length)) * 7.3 + 12);
    const right = width - (narrow ? 8 : 14);
    const xAxis = scatterAxis(logX, ...extent('x'), left, right, zoom?.x, Math.max(2, Math.min(7, Math.floor((right - left) / 85))));
    const bounds = {left, right, top, bottom:plotBottom};

    const layer = (cls, attrs = {}) => { const g = svgNode('g', {class:cls, ...attrs}); drawing.append(g); return g; };
    const clipId = 'scatter-clip';
    const pad = zoom ? 0 : rMax + 6;
    const defs = svgNode('defs', {});
    const clip = svgNode('clipPath', {id:clipId});
    clip.append(svgNode('rect', {x:left - pad, y:top - pad, width:right - left + 2 * pad, height:plotHeight + 2 * pad}));
    defs.append(clip);
    drawing.append(defs);

    // Mřížka a popisky os (popisky se ředí, aby se nepřekrývaly).
    const grid = layer('graf-mrizka');
    let lastX = -Infinity;
    for (const v of xAxis.ticks) {
      const px = xAxis(v), text = StatGrafy.popisOsy(v, xMetric.unit), w = text.length * 7.3;
      grid.append(svgNode('line', {x1:px, x2:px, y1:top, y2:plotBottom, class:v === 0 && !logX ? 'nula' : ''}));
      if (px - w / 2 > lastX + 6 && px + w / 2 <= width) {
        grid.append(svgNode('text', {x:px, y:plotBottom + 17, 'text-anchor':'middle'}, text));
        lastX = px + w / 2;
      }
    }
    let lastY = Infinity;
    for (const v of yAxis.ticks) {
      const py = yAxis(v);
      grid.append(svgNode('line', {x1:left, x2:right, y1:py, y2:py, class:v === 0 && !logY ? 'nula' : ''}));
      if (py < lastY - 14) {
        grid.append(svgNode('text', {x:left - 7, y:py + 4, 'text-anchor':'end'}, StatGrafy.popisOsy(v, yMetric.unit)));
        lastY = py;
      }
    }
    const fit = (text, room) => text.length * 7.2 <= room ? text : text.slice(0, Math.max(4, Math.floor(room / 7.2) - 1)) + '…';
    drawing.append(svgNode('text', {class:'scatter-osa-nazev', x:4, y:14},
      fit('↑ ' + yMetric.name + ' · ' + yMetric.unit + (logY ? ' · log' : ''), width - 8)));
    drawing.append(svgNode('text', {class:'scatter-osa-nazev', x:right, y:plotBottom + 37, 'text-anchor':'end'},
      fit(xMetric.name + ' · ' + xMetric.unit + (logX ? ' · log' : '') + ' →', right - 4)));

    // Legenda barev a velikostí.
    const legend = layer('scatter-legenda');
    let lx = left, ly = plotBottom + 60;
    const keys = [];
    if (members.includes(country)) keys.push(['bod-hlavni', country.name]);
    if (peer && members.includes(peer)) keys.push(['bod-porovnani', peer.name]);
    if (!colorBy) {
      if (region) keys.push(['bod-oblast', regionName]);
      if (!only && (region || !colorMetric)) keys.push([region ? 'bod-tlumeny' : 'bod-ostatni', region ? L('ostatní státy', 'other countries') : L('další státy', 'other countries')]);
    }
    // Kontinenty v legendě: odkaz zvýrazní oblast (znovu = zruší), ostatní se ztlumí.
    if (colorBy) {
      const present = new Set(all.map((p) => StatGrafy.oblast(p.country.code)));
      for (const [code, name] of [...Object.entries(StatGrafy.oblastiNazvy), ['jine', L('ostatní', 'other')]]) if (present.has(code)) keys.push(['kontinent', name, code]);
    }
    if (keys.length > 1 || colorBy) {
      for (const [cls, text, code] of keys) {
        const w = 18 + text.length * 7 + 14;
        if (lx + w > right && lx > left) { lx = left; ly += 20; }
        if (code) {
          const clickable = worldwide && code !== 'jine';
          const g = svgNode(clickable ? 'a' : 'g', {class:'scatter-kontinent' + (region && region !== code ? ' ztlumeny' : '') + (region === code ? ' zvoleny' : '')});
          if (clickable) {
            g.setAttribute('href', href({typ:'body', 'bod-oblast':region === code ? null : code, 'bod-jen':null}));
            g.setAttribute('aria-label', (region === code ? L('Zrušit zvýraznění: ', 'Remove highlight: ') : L('Zvýraznit: ', 'Highlight: ')) + text);
            g.id = 'scatter-kontinent-' + code;
            g.dataset.focus = g.id;
            g.append(svgNode('rect', {class:'scatter-kontinent-zasah', x:lx - 3, y:ly - 14, width:w - 8, height:19}));
          }
          g.append(svgNode('circle', {cx:lx + 5, cy:ly - 4, r:5.5, fill:scatterContinents[code]}), svgNode('text', {x:lx + 15, y:ly}, text));
          legend.append(g);
        } else {
          const g = svgNode('g', {class:'bod ' + cls});
          const sample = svgNode('circle', {class:'bod-znacka', cx:lx + 5, cy:ly - 4, r:5});
          if (colored && (cls === 'bod-hlavni' || cls === 'bod-porovnani')) sample.style.fill = '#f3f8ff';
          g.append(sample);
          legend.append(g, svgNode('text', {x:lx + 15, y:ly}, text));
        }
        lx += w;
      }
      ly += 8;
    } else ly -= 14;
    // Sekvenční škála barvy s hodnotami na koncích a uprostřed.
    if (colorMetric && kValues.length) {
      ly += 12;
      legend.append(svgNode('text', {x:left, y:ly}, fit(L('Barva bodu · ', 'Point colour · ') + colorMetric.name + ' (' + colorMetric.unit + ')' + (kLog ? ' · log' : ''), right - left)));
      const gradient = svgNode('linearGradient', {id:'scatter-barva-skala'});
      for (const t of [0, .25, .5, .75, 1]) gradient.append(svgNode('stop', {offset:t, 'stop-color':shade(t)}));
      defs.append(gradient);
      const missing = all.some((p) => p.k == null);
      const barW = Math.min(240, right - left - (missing ? 110 : 20)), by = ly + 8;
      legend.append(svgNode('rect', {class:'scatter-skala', x:left, y:by, width:barW, height:10, fill:'url(#scatter-barva-skala)'}));
      const at = (t) => { const v = k0 + (k1 - k0) * t; return kLog ? 10 ** v : v; };
      [[0, 'start'], [.5, 'middle'], [1, 'end']].forEach(([t, anchor]) => {
        legend.append(svgNode('line', {class:'scatter-skala-znacka', x1:left + barW * t, x2:left + barW * t, y1:by + 10, y2:by + 14}),
          svgNode('text', {x:left + barW * t, y:by + 26, 'text-anchor':anchor}, StatGrafy.popisOsy(Number(at(t).toPrecision(2)), colorMetric.unit)));
      });
      if (missing) {
        const mx = left + barW + 22;
        legend.append(svgNode('circle', {class:'scatter-bez-barvy', cx:mx, cy:by + 5, r:5}), svgNode('text', {x:mx + 10, y:by + 9}, L('bez údaje', 'no data')));
      }
      ly = by + 36;
    }
    if (rMax) {
      const nice = (v) => { const e = 10 ** Math.floor(Math.log10(v)); return Math.floor(v / e) * e; };
      const values = [...new Set([nice(sMax), nice(sMax / 4), nice(sMax / 16)])].filter((v) => v > 0);
      ly += 12;
      legend.append(svgNode('text', {x:left, y:ly}, fit(L('Plocha bodu · ', 'Point area · ') + sizeMetric.name + ' (' + sizeMetric.unit + ')', right - left)));
      let sx = left;
      const cy = ly + 8 + rMax;
      for (const v of values) {
        const r = Math.max(4, rMax * Math.sqrt(v / sMax)), text = StatGrafy.popisOsy(v, sizeMetric.unit);
        legend.append(svgNode('circle', {class:'scatter-velikost', cx:sx + r, cy:cy + rMax - r, r}),
          svgNode('text', {x:sx + 2 * r + 5, y:cy + rMax - 2}, text));
        sx += 2 * r + text.length * 7.3 + 26;
      }
      ly = cy + rMax + 4;
    }
    const height = Math.round(ly + 8);
    plot.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    plot.style.height = height + 'px';
    plot.classList.toggle('ma-velikost', Boolean(rMax));
    plot.classList.toggle('ma-barvu', colored);
    el('scatter-title').textContent = xMetric.name + ' × ' + yMetric.name + (sizeMetric ? L(' · velikost ', ' · size ') + sizeMetric.name : '') +
      (colorBy ? L(' · barva kontinent', ' · colour by continent') : colorMetric ? L(' · barva ', ' · colour ') + colorMetric.name : '') + ' · ' + current;

    // Vrstvy dat.
    const background = svgNode('rect', {class:'scatter-pozadi', x:left, y:top, width:right - left, height:plotHeight});
    drawing.append(background);
    const helpers = layer('scatter-pomucky', {'clip-path':'url(#' + clipId + ')'});
    const trailsLayer = layer('scatter-drahy', {'clip-path':'url(#' + clipId + ')'});
    const hoverLayer = layer('scatter-drahy', {'clip-path':'url(#' + clipId + ')'});
    const marksLayer = layer('scatter-body', {'clip-path':'url(#' + clipId + ')'});
    const labelsLayer = layer('scatter-popisky');
    const note = layer('scatter-poznamka');
    const zoomRect = svgNode('rect', {class:'scatter-vyrez', visibility:'hidden'});
    drawing.append(zoomRect);

    const bubble = StatGrafy.bublina(stage);
    const readout = el('scatter-readout');
    const role = (c) => c === country ? 'bod-hlavni' : c === peer ? 'bod-porovnani' : region ? (inRegion(c) ? 'bod-oblast' : 'bod-tlumeny') : 'bod-ostatni';
    const position = (p) => ({x:xAxis(p.x), y:yAxis(p.y), r:radius(p), fill:fillOf(p)});
    const order = [...new Map(all.map((p) => [p.country.code, p])).values()]
      .sort((a, b) => (b.s || 0) - (a.s || 0)).map((p) => p.country)
      .sort((a, b) => (a === country) - (b === country) || (a === peer) - (b === peer));
    const marks = new Map();
    let frame = [], places = new Map();

    function trailPoints(c, upTo) {
      return frameYears.filter((y) => y <= upTo).map((y) => frames.get(y).find((p) => p.country === c)).filter(Boolean);
    }
    function drawTrail(target, c, upTo, cls) {
      const points = trailPoints(c, upTo);
      if (points.length < 2) return;
      const d = points.map((p, i) => {
        const prev = points[i - 1], joined = prev && +p.year === +prev.year + 1 && !p.breakBefore;
        return (joined ? 'L' : 'M') + xAxis(p.x).toFixed(1) + ' ' + yAxis(p.y).toFixed(1);
      }).join(' ');
      const g = svgNode('g', {class:'scatter-draha ' + cls});
      g.append(svgNode('path', {d}));
      for (const p of points.slice(0, -1)) g.append(svgNode('circle', {cx:xAxis(p.x), cy:yAxis(p.y), r:2.6}));
      target.append(g);
      return points[0];
    }
    function bubbleContent(p) {
      const lines = [node('strong', p.country.name),
        node('div', p.year + (StatGrafy.oblastiNazvy[StatGrafy.oblast(p.country.code)] ? ' · ' + StatGrafy.oblastiNazvy[StatGrafy.oblast(p.country.code)] : '') + (p.country.eu ? ' · EU' : '')),
        node('div', xMetric.name + ': ' + chartValue(p.x, xMetric)), node('div', yMetric.name + ': ' + chartValue(p.y, yMetric))];
      if (sizeMetric) lines.push(node('div', sizeMetric.name + ': ' + (p.s == null ? L('bez údaje', 'no data') : chartValue(p.s, sizeMetric))));
      if (colorMetric) lines.push(node('div', colorMetric.name + ': ' + (p.k == null ? L('bez údaje', 'no data') : chartValue(p.k, colorMetric))));
      if (p.breakBefore) lines.push(node('small', L('Zlom v řadě', 'Break in series')));
      return lines;
    }
    function linkFor(c) {
      const changes = {stat:c.code, ...(current !== year ? {rok:current} : {}), body:worldwide ? 'svet' : 'eu'};
      if (c === peer) changes.porovnat = null;
      return href(changes);
    }

    for (const c of order) {
      const a = svgNode('a', {class:'bod ' + role(c), 'data-geo':c.code, href:'#'});
      const hit = svgNode('circle', {class:'bod-zasah', r:9}), dot = svgNode('circle', {class:'bod-znacka', r:5});
      a.append(hit, dot);
      a.id = 'scatter-' + c.code;
      a.dataset.focus = a.id;
      const show = () => {
        const p = frame.find((q) => q.country === c);
        if (!p) return;
        const box = dot.getBoundingClientRect(), outer = stage.getBoundingClientRect();
        bubble.ukaz(bubbleContent(p), box.left + box.width / 2 - outer.left, box.top - outer.top);
        readout.textContent = describe(p);
        hoverLayer.replaceChildren();
        if (!(axes.trails && (c === country || c === peer))) drawTrail(hoverLayer, c, current, 'draha-najeti');
      };
      const hide = () => { bubble.skryj(); readout.textContent = defaultText(); hoverLayer.replaceChildren(); };
      a.addEventListener('pointerenter', show);
      a.addEventListener('focus', show);
      a.addEventListener('pointerleave', hide);
      a.addEventListener('blur', hide);
      a.addEventListener('click', () => { scatterState.stop?.(); });
      marks.set(c, {a, hit, dot});
      marksLayer.append(a);
    }

    // Klávesnice: šipky přecházejí na nejbližší bod v daném směru.
    marksLayer.addEventListener('keydown', (event) => {
      const geo = event.target.closest?.('a.bod')?.dataset.geo;
      const dirs = {ArrowRight:[1, 0], ArrowLeft:[-1, 0], ArrowUp:[0, -1], ArrowDown:[0, 1]};
      if (!geo || !dirs[event.key]) return;
      const [dx, dy] = dirs[event.key], me = [...places.entries()].find(([c]) => c.code === geo)?.[1];
      if (!me) return;
      let best = null, bestScore = Infinity;
      for (const [c, pos] of places) {
        const along = (pos.x - me.x) * dx + (pos.y - me.y) * dy, across = Math.abs((pos.x - me.x) * dy) + Math.abs((pos.y - me.y) * dx);
        if (along <= 0.5) continue;
        const score = along + 2 * across;
        if (score < bestScore) { bestScore = score; best = c; }
      }
      if (best) { event.preventDefault(); marks.get(best).a.focus(); }
    });

    const defaultText = () => {
      const p = frame.find((q) => q.country === country);
      return p ? describe(p) : country.name + ' · ' + current + L(' · bez bodu ve zvoleném výběru', ' · no point in the current selection');
    };

    function place(c, pos, opacity) {
      const {a, hit, dot} = marks.get(c);
      if (!pos) { a.style.display = 'none'; return; }
      a.style.display = '';
      a.setAttribute('transform', 'translate(' + pos.x.toFixed(1) + ' ' + pos.y.toFixed(1) + ')');
      dot.setAttribute('r', (c === country && !rMax ? pos.r + 1.5 : pos.r).toFixed(1));
      hit.setAttribute('r', Math.max(9, pos.r + 2).toFixed(1));
      a.style.opacity = opacity == null ? '' : opacity;
      if (colored) { dot.style.fill = pos.fill; a.classList.toggle('bod-bez-barvy', pos.fill === 'none'); }
    }

    function overlays() {
      helpers.replaceChildren();
      trailsLayer.replaceChildren();
      hoverLayer.replaceChildren();
      labelsLayer.replaceChildren();
      note.replaceChildren();
      const points = frame;
      // Pomocné čáry: regrese a mediány (počítané v zobrazeném měřítku).
      const notes = [];
      if (['regrese','obe'].includes(axes.lines)) {
        const fit = StatGrafy.regrese(points.map((p) => ({x:xAxis.t(p.x), y:yAxis.t(p.y)})));
        if (fit) {
          const [d0, d1] = xAxis.d;
          helpers.append(svgNode('line', {class:'scatter-regrese', x1:xAxis.fromT(d0), x2:xAxis.fromT(d1),
            y1:yAxis.fromT(fit.a + fit.b * d0), y2:yAxis.fromT(fit.a + fit.b * d1)}));
          notes.push('r = ' + fit.r.toLocaleString(locale, {minimumFractionDigits:2, maximumFractionDigits:2}).replace('-', '−') + ' · ' + L(fit.n + ' států', countriesEn(fit.n)) + (logX || logY ? ' · log' : ''));
        } else notes.push(L('Regrese potřebuje aspoň 3 státy', 'Regression needs at least 3 countries'));
      }
      if (['mediany','obe'].includes(axes.lines) && points.length) {
        const mx = StatGrafy.souhrn(points.map((p) => p.x)).median, my = StatGrafy.souhrn(points.map((p) => p.y)).median;
        helpers.append(svgNode('line', {class:'scatter-median', x1:xAxis(mx), x2:xAxis(mx), y1:top, y2:plotBottom}),
          svgNode('line', {class:'scatter-median', x1:left, x2:right, y1:yAxis(my), y2:yAxis(my)}),
          svgNode('text', {class:'scatter-median-text', x:xAxis(mx) + 4, y:plotBottom - 5}, L('medián ', 'median ') + StatGrafy.popisOsy(mx)),
          svgNode('text', {class:'scatter-median-text', x:right - 4, y:yAxis(my) - 5, 'text-anchor':'end'}, L('medián ', 'median ') + StatGrafy.popisOsy(my)));
      }
      notes.forEach((text, i) => note.append(svgNode('text', {class:'scatter-popisek', x:left + 8, y:top + 14 + i * 15}, text)));
      // Dráhy vybraných států.
      const starts = [];
      if (axes.trails) for (const c of [peer, country]) if (c && members.includes(c)) {
        const first = drawTrail(trailsLayer, c, current, c === country ? 'draha-hlavni' : 'draha-porovnani');
        if (first) starts.push({text:first.year, x:xAxis(first.x), y:yAxis(first.y), r:3, year:true});
      }
      // Popisky.
      if (labelMode === 'zadne') scatterLabels(labelsLayer, starts, bounds);
      else {
        const chosen = [country, peer].filter(Boolean);
        const count = narrow ? 5 : 9;
        let extra = [];
        if (labelMode === 'nejvetsi') extra = [...points].filter((p) => p.s != null).sort((a, b) => b.s - a.s).slice(0, count).map((p) => p.country);
        if (labelMode === 'odlehle' && points.length > 3) {
          const tx = points.map((p) => xAxis.t(p.x)), ty = points.map((p) => yAxis.t(p.y));
          const sx = StatGrafy.souhrn(tx), sy = StatGrafy.souhrn(ty);
          const spread = (s) => (s.q3 - s.q1) || (s.max - s.min) || 1;
          extra = points.map((p, i) => [p.country, Math.hypot((tx[i] - sx.median) / spread(sx), (ty[i] - sy.median) / spread(sy))])
            .sort((a, b) => b[1] - a[1]).slice(0, count).map(([c]) => c);
        }
        const items = [...chosen, ...extra.filter((c) => !chosen.includes(c))].map((c) => {
          const pos = places.get(c);
          return pos && {text:c.name, x:pos.x, y:pos.y, r:c === country && !rMax ? pos.r + 1.5 : pos.r, must:chosen.includes(c)};
        }).filter((item) => item && item.x >= left && item.x <= right && item.y >= top && item.y <= plotBottom);
        scatterLabels(labelsLayer, [...items, ...starts], bounds);
      }
      // Odkazy, popisy pro čtečky, tabulka a čítač.
      for (const [c, {a}] of marks) {
        const p = points.find((q) => q.country === c);
        if (!p) continue;
        a.setAttribute('href', linkFor(c));
        a.setAttribute('aria-label', describe(p));
      }
      readout.textContent = defaultText();
      const table = el('scatter-rows');
      table.replaceChildren(...points.map((p) => {
        const tr = node('tr');
        tr.append(node('th', p.country.name), node('td', chartValue(p.x, xMetric)), node('td', chartValue(p.y, yMetric)),
          ...(sizeMetric ? [node('td', p.s == null ? '—' : chartValue(p.s, sizeMetric))] : []),
          ...(colorMetric ? [node('td', p.k == null ? '—' : chartValue(p.k, colorMetric))] : []));
        return tr;
      }));
      const trail = trailPoints(country, current);
      el('scatter-count').textContent = [current + (current !== year ? L(' (pro rok ' + year + ' chybí dvojice údajů)', ' (no pairs of values for ' + year + ')') : ''),
        L('státy s oběma údaji ' + points.length + ' / ' + members.length, points.length + ' of ' + countriesEn(members.length) + ' with both values'),
        colorMetric && points.some((p) => p.k == null) ? L('bez údaje pro barvu ' + points.filter((p) => p.k == null).length, 'no colour value for ' + points.filter((p) => p.k == null).length) : '',
        region ? L('zvýrazněno ', 'highlighted: ') + regionName : '', trail.length > 1 ? country.name + ' ' + trail[0].year + '–' + trail.at(-1).year : ''
      ].filter(Boolean).join(' · ');
      el('scatter-title').textContent = xMetric.name + ' × ' + yMetric.name + (sizeMetric ? L(' · velikost ', ' · size ') + sizeMetric.name : '') +
      (colorBy ? L(' · barva kontinent', ' · colour by continent') : colorMetric ? L(' · barva ', ' · colour ') + colorMetric.name : '') + ' · ' + current;
      range.value = frameYears.indexOf(current);
      range.setAttribute('aria-valuetext', current);
      el('scatter-year-value').textContent = current;
    }

    // Přechod na jiný rok; animate = plynulý posun bodů.
    function setYear(next, animate) {
      cancelAnimationFrame(scatterState.tween);
      const from = places;
      current = next;
      frame = frames.get(next) || [];
      const target = new Map(frame.map((p) => [p.country, position(p)]));
      const finish = () => {
        for (const c of marks.keys()) place(c, target.get(c));
        places = target;
        overlays();
      };
      if (!animate || reduced || !from.size) { finish(); return; }
      labelsLayer.replaceChildren();
      bubble.skryj();
      const start = performance.now(), duration = 600;
      const step = (now) => {
        const k = Math.min(1, (now - start) / duration), e = k < .5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
        for (const c of marks.keys()) {
          const a = from.get(c), b = target.get(c);
          if (a && b) place(c, {x:a.x + (b.x - a.x) * e, y:a.y + (b.y - a.y) * e, r:a.r + (b.r - a.r) * e, fill:b.fill});
          else if (b) place(c, b, e);
          else if (a) place(c, a, 1 - e);
          else place(c, null);
        }
        if (k < 1) scatterState.tween = requestAnimationFrame(step);
        else finish();
      };
      scatterState.tween = requestAnimationFrame(step);
    }

    // Posuvník, přehrávání a přiblížení tažením.
    range.oninput = () => setYear(frameYears[+range.value], false);
    range.onchange = () => go({rok:frameYears[+range.value]});
    const stopPlay = (navigate) => {
      scatterState.stop?.();
      scatterState.stop = null;
      play.textContent = L('▶ Přehrát', '▶ Play');
      play.setAttribute('aria-pressed', 'false');
      if (navigate) { scatterState.refocus = 'scatter-play'; go({rok:current}); }
    };
    play.textContent = L('▶ Přehrát', '▶ Play');
    play.setAttribute('aria-pressed', 'false');
    play.onclick = () => {
      if (scatterState.stop) { stopPlay(true); return; }
      play.textContent = L('❚❚ Zastavit', '❚❚ Stop');
      play.setAttribute('aria-pressed', 'true');
      let first = true;
      const stop = StatGrafy.prehravej(frameYears, current, reduced ? 1200 : 1000, (y) => {
        if (first && y === current) { first = false; return; }
        first = false;
        setYear(y, true);
      }, () => setTimeout(() => stopPlay(true), reduced ? 0 : 650));
      scatterState.stop = () => stop();
    };

    let drag = null;
    const local = (event) => {
      const box = plot.getBoundingClientRect(), k = width / box.width;
      return {x:Math.max(left, Math.min(right, (event.clientX - box.left) * k)), y:Math.max(top, Math.min(plotBottom, (event.clientY - box.top) * k))};
    };
    background.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'touch' || event.button !== 0) return;
      drag = local(event);
      background.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    background.addEventListener('pointermove', (event) => {
      if (!drag) return;
      const p = local(event);
      zoomRect.setAttribute('x', Math.min(p.x, drag.x)); zoomRect.setAttribute('y', Math.min(p.y, drag.y));
      zoomRect.setAttribute('width', Math.abs(p.x - drag.x)); zoomRect.setAttribute('height', Math.abs(p.y - drag.y));
      zoomRect.setAttribute('visibility', 'visible');
    });
    background.addEventListener('pointerup', (event) => {
      if (!drag) return;
      const p = local(event), a = drag;
      drag = null;
      zoomRect.setAttribute('visibility', 'hidden');
      if (Math.abs(p.x - a.x) < 12 || Math.abs(p.y - a.y) < 12) return;
      scatterState.zoom = {key:zoomKey, x:[xAxis.inv(Math.min(a.x, p.x)), xAxis.inv(Math.max(a.x, p.x))],
        y:[yAxis.inv(Math.max(a.y, p.y)), yAxis.inv(Math.min(a.y, p.y))]};
      renderScatter(current, country, visible, axes);
    });
    background.addEventListener('pointercancel', () => { drag = null; zoomRect.setAttribute('visibility', 'hidden'); });

    setYear(current, false);
    // Při změně šířky (načtení stránky, otočení displeje) se graf překreslí.
    scatterState.width = width;
    scatterState.redraw = () => renderScatter(current, country, visible, axes);
    if (!scatterState.observer) {
      scatterState.observer = new ResizeObserver(() => {
        const w = stage.clientWidth;
        if (w && Math.abs(Math.max(280, w) - scatterState.width) > 2 && !el('debt-scatter').hidden && !scatterState.stop) scatterState.redraw?.();
      });
      scatterState.observer.observe(stage);
    }
    if (scatterState.refocus) {
      el(scatterState.refocus)?.focus({preventScroll:true});
      scatterState.refocus = null;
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

  function selectYears(id, years, counts) {
    const label = (y) => counts ? L(y + ' (' + counts[y] + ' ' + (counts[y] === 1 ? 'stát' : counts[y] > 1 && counts[y] < 5 ? 'státy' : 'států') + ')', y + ' (' + countriesEn(counts[y]) + ')') : y;
    const select = el(id), key = years.map(label).join(',');
    if (select.dataset.years !== key) {
      select.replaceChildren(...years.map((y) => option(y, label(y))));
      select.dataset.years = key;
    }
  }

  // Směr ukazatele a referenční hranice pro popis jednotky (hranice.js).
  function indicatorReading(row) {
    if (typeof StatHranice !== 'object') return [];
    const limits = StatHranice.pro(row.code).map((h) => h.kratce);
    return [StatHranice.smerText(row.code), limits.length ? L('Hranice: ', 'Reference lines: ') + limits.join(', ') : ''];
  }

  function renderComparison(year, country, params, timeSeries, tableMode) {
    const [requestedSection, requestedItem] = (params.get('ukazatel') || '').split('.');
    const activeSide = params.get('strana') === 'TE' ? 'vydaje' : 'prijmy';
    const peer = db.countries.find((c) => c.code !== country.code && c.code === params.get('porovnat'));
    let defaultSide = params.has('vydaje') && !params.has('prijmy') ? 'vydaje' : activeSide;
    if (country.profile === 'gfs') defaultSide = accounts(year, country, {id:'ucel'}).TOTAL ? 'ucel' : 'kryti';
    if (country.profile === 'weo' || peer?.profile === 'weo') defaultSide = 'kryti';
    if (tableMode || startsWithDebt(params)) defaultSide = 'dluh';
    shareBasis = params.get('zaklad') === 'hdp' ? 'hdp' : 'celek';
    fillBack = 0;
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
    const mapView = activeView === 'mapa';
    fillBack = row.unit && !timeSeries && !mapView && params.get('doplnit') === String(fillLimit) ? fillLimit : 0;
    el('compare-fill-label').hidden = !row.unit || timeSeries || mapView;
    el('compare-fill').checked = Boolean(fillBack);
    // Po změně ukazatele se rok, za který nový ukazatel nemá údaj ani pro vybraný, ani pro porovnávaný stát, zahodí.
    if (newIndicator === chartKey(section, row.code) && row.unit && !timeSeries && !mapView && params.has('rok') &&
      ![country, peer].some((c) => c && Number.isFinite(db.indicatorData[params.get('rok')]?.[c.code]?.[row.code]?.[0]))) {
      params.delete('rok');
      StatNavigace.opravAdresu(params);
    }
    newIndicator = null;
    // Mapa bez roku v adrese: nejnovější rok s dostatečným pokrytím států (grafy/mapa-vrstvy.js).
    if (row.unit) year = years.includes(params.get('rok')) ? params.get('rok') :
      (mapView && StatGrafy.mapa?.rokPokryti?.(db, row)) || countryIndicators.defaultYear(db, row, country, peer);
    const type = charts.choose(section,row,params,timeSeries,tableMode,mapView);
    const filterless = tableMode || timeSeries || ['prstenec','pyramida'].includes(type) || (charts.isExtra(type) && !StatGrafy.typ(type).filtr);
    // Mapa má skupiny států ve své liště; jinde se vybírají u roku.
    el('filter-chart').hidden = filterless || !mapView;
    el('compare-region-label').hidden = filterless || mapView;
    const axes = type === 'body' && scatterPair(row,params,country);
    if (axes && !years.includes(params.get('rok'))) year = pairedYear(axes,country,peer,year);
    // Mapy srovnávající roky mají vlastní výběr let, rok nahoře by na nich nic nezměnil.
    el('compare-year').closest('label').hidden = mapView && ownYearMaps.includes(type);
    selectYears('compare-year', [...years].reverse(), row.unit && !mapView && countryIndicators.coverage(db, row));
    for (const id of ['trend-from','trend-to']) selectYears(id, years);
    el('comparison').classList.toggle('has-indicator', Boolean(row.unit));
    el('indicator-table-mode').hidden = !row.unit;
    el('return-budget').hidden = !tableMode;
    placeDownload('chart-csv', tableMode && rankList.tools, el('comparison'));
    el('return-budget').querySelector('a').href = href({zobrazeni:'tabulky',tabulka:null,ukazatel:null,stat:null});
    const modes = {srovnani:'annual-mode', vyvoj:'trend-mode', tabulky:'indicator-table-mode'};
    for (const [view, id] of Object.entries(modes)) {
      el(id).href = href({zobrazeni:view, tabulka:view === 'tabulky' ? 'ukazatele' : null, ukazatel:chartKey(section, row.code)});
      if (view === activeView) el(id).setAttribute('aria-current', 'page');
      else el(id).removeAttribute('aria-current');
    }
    el('compare-year').value = year;
    el('compare-country').value = country.code;
    StatVyber.pripoj(el('compare-country'), L('Stát', 'Country'));
    StatVyber.pripoj(el('compare-peer'), L('Porovnat s', 'Compare with'));
    const select = el('compare-section');
    // Členění GFSM mají jen některé státy mimo EU; nabídnou se, když je takový stát (nebo položka) zvolený.
    const gfs = [country, peer].some((c) => c?.profile === 'gfs') || section.profile === 'gfs';
    const group = tableMode ? 'indicators' : gfs ? 'all' : 'bez-gfs';
    if (select.dataset.group !== group) {
      sectionOptions(select, null, tableMode, gfs);
      select.dataset.group = group;
    }
    select.value = section.id;
    itemOptions(el('compare-item'), section);
    el('compare-item').value = row.code;
    el('compare-metric').replaceChildren(termButton(indicatorName(section, row), section.id, row.code));
    el('compare-meaning').textContent = explanation(section, row.code)[0];
    el('basis-label').hidden = !gdpBasis(section);
    el('compare-basis').value = shareBasis;
    el('compare-unit').textContent = row.unit ? [L('Jednotka · ', 'Unit · ') + row.unit, row.unitNote, ...indicatorReading(row)].filter(Boolean).join(' · ') : gdpShare(section) ?
      L('Procento HDP · ' + (gdpBasis(section) === 'vydaje-hdp' ? 'podíl na celkových výdajích × výdaje vládních institucí v % HDP' :
        'podíl na celkových příjmech × příjmy vládních institucí v % HDP'), '% of GDP · ' + (gdpBasis(section) === 'vydaje-hdp' ? 'share of total expenditure × general government expenditure as % of GDP' :
        'share of total revenue × general government revenue as % of GDP')) :
      chartBases[section.bookSide || section.id] || L('Podíl na všech dávkách a službách v oblasti „' + section.name + '“ (ESSPROS)', 'Share of all benefits and services in “' + section.name + '” (ESSPROS)');
    if (row.flagNote) el('compare-unit').append(styled('span', 'compare-flag-note', ' · ' + row.flagNote));
    el('method-metric').textContent = row.unit ? row.detail :
      L('Podíl se počítá z částek v národní měně za stejné období. U rozpisů je základem celek ze stejné tabulky. U krytí výdajů dělíme příjmy země jejími výdaji.', 'Shares are calculated from amounts in national currency for the same period. For breakdowns, the base is the total from the same table. For expenditure covered by revenue, we divide the country’s revenue by its expenditure.');
    const standard = section.indicatorTopic ? section.name : section.id === 'ucel' ? 'COFOG' : section.profile === 'gfs' ? 'GFSM 2014' :
      section.source.startsWith('spr_') ? 'ESSPROS' : L('Veřejné finance', 'Public finances');
    const [start, end] = timeSeries ? trendRange(params, years, denseEnd(years, section, row, params, year)) : [year, year];
    el('edition').textContent = standard + ' · ' + (start === end ? start : start + '–' + end);
    if (mapView && ownYearMaps.includes(type)) el('edition').textContent = standard;
    el('debt-scatter').hidden = type !== 'body';
    el('compare-scale').classList.toggle('compact-readout',type !== 'osa');
    el('annual-visual').hidden = true;
    if (timeSeries) el('method-trend').textContent = charts.method(type);
    else if (!tableMode) el('method-year').textContent = charts.method(type);
    el('trend-states').hidden = !timeSeries || charts.isExtra(type);
    if (timeSeries) {
      el('trend-from').value = start;
      el('trend-to').value = end;
      for (const o of el('trend-from').options) o.disabled = o.value > end;
      for (const o of el('trend-to').options) o.disabled = o.value < start;
      trendYears = {first:years[0], end:coveredEnd(years, section, row)};
    }
    if (timeSeries && charts.isExtra(type)) {
      // Další grafy časových řad kreslí do společného panelu a dostanou data všech let.
      trend = null;
      el('trend-panel').hidden = el('trend-table').hidden = true;
      // Tyto grafy mají vlastní tlačítko „CSV grafu“, zakázané tlačítko tabulky by jen mátlo.
      el('chart-csv').disabled = el('chart-csv').hidden = true;
      const period = years.filter((y) => y >= start && y <= end);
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
    el('compare-primary-name').textContent = country.name;
    el('compare-peer-name').replaceChildren(peer ? referenceName : termButton(referenceName, 'graf', 'MEDIAN'));
    el('compare-primary-value').textContent = chartValue(primary.value, row);
    el('compare-peer-value').textContent = chartValue(reference.value, row);
    el('compare-primary-value').title = primary.note;
    el('compare-peer-value').title = reference.note;
    el('compare-difference-label').replaceChildren(termButton(country.name + ' − ' + (peer ? referenceName : L('medián EU27', 'EU27 median')), 'graf', 'ROZDIL'));
    const gap = el('compare-difference');
    const delta = shownDifference(row, primary.value, reference.value);
    if (delta == null) {
      gap.textContent = '—';
    } else {
      gap.replaceChildren(delta + ' ', node('small', gapUnit(row)));
    }
    // Obě hodnoty u rozdílu (nahrazují samostatný pruh s odečtem nad grafem).
    const pair = el('compare-pair') || el('year-gap').appendChild(Object.assign(node('span'), {id:'compare-pair', className:'compare-pair mono'}));
    pair.textContent = country.name + ' ' + chartValue(primary.value, row) + ' · ' + referenceName + ' ' + chartValue(reference.value, row);
    el('compare-scale').hidden = tableMode || n === 0;
    const visible = ranking(rows, country.code, peer?.code, params, year, section, row);
    el('compare-region').value = rankList.fields.uzemi.value;
    // Počet platí pro právě vybrané státy, stejně jako graf pod ním.
    const inSelection = rankList.filtered ? available.filter((entry) => visible.has(entry.country.code)) : available;
    const older = inSelection.filter((entry) => entry.fromYear).length;
    el('compare-coverage').textContent = L('Údaje za ' + inSelection.length + ' z ' + (rankList.filtered ? visible.size : rows.length) + ' států' +
      (older ? ', z toho ' + older + ' starší hodnotou' : ''), 'Data for ' + inSelection.length + ' of ' + countriesEn(rankList.filtered ? visible.size : rows.length) +
      (older ? ', ' + older + ' of them with an older value' : ''));
    charts.render(type,{db,params,year,section,item:row,primary,peer,rows,available,visible,accounts,country,rezim:mapView ? 'pohled' : 'graf',
      years, series:charts.needsAllYears(type) ? new Map(years.map((y) => [y, annualComparison(y, section, row, country, peer)])) : null});
    el('distribution-label').textContent = rankList.filtered ? L('Státy ve výběru', 'Selected countries') : L('Všechny státy', 'All countries');
    if (axes) renderScatter(year, country, visible,axes);
    if (n && type === 'osa') drawScale(available, primary, reference.value, peer?.code, median, visible, row);
    else {
      el('compare-distribution').replaceChildren();
      el('compare-axis').replaceChildren();
    }
    const note = el('compare-note');
    const missing = [primary, reference].filter((entry) => entry.country && entry.value == null);
    note.textContent = n ? missing.map((entry) => entry.country.name + ' · ' + entry.note).join(' / ') :
      L('Pro tuto položku v roce ' + year + ' chybějí údaje.', 'There is no data for this item in ' + year + '.');
    note.hidden = tableMode || !note.textContent;
    if (tableMode) {
      el('year-gap').hidden = el('method-year').hidden = true;
      el('year-ranking').open = true;
    }
  }

  function formatShare(fraction) {
    if (fraction == null) return '—';
    if (fraction > 0 && fraction < .001) return L('< 0,1 %', '< 0.1%');
    if (fraction < 0 && fraction > -.001) return L('> −0,1 %', '> −0.1%');
    return decimal(100 * fraction) + L(' %', '%');
  }

  function reportAmount(obs, currency) {
    const amount = obs?.[1] == null ? L('Údaj nedostupný', 'No data') : number(obs[1]) + L(' mil. ', ' million ') + currency;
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
    button.title = L('Vysvětlit ukazatel · ', 'Explain this indicator · ') + label;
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
      return [row.definition, L('MMF vykazuje tuto položku v členění GFSM 2014 pod kódem ' + row.sourceCode +
        '. Podíl z celku používá ' + (section.root === 'TR' ? 'celkové příjmy' : 'celkové výdaje') + ' téže země a roku.', 'The IMF reports this item in the GFSM 2014 classification under code ' + row.sourceCode +
        '. The share of the total uses ' + (section.root === 'TR' ? 'total revenue' : 'total expenditure') + ' of the same country and year.')];
    }
    if (section.id === 'ca_ucel') {
      const name = section.rows.find((row) => row.code === code)?.name || section.name;
      return [L(name + ' v kanadském členění výdajů vládních institucí.', name + ' in the Canadian classification of general government expenditure.'), section.description];
    }
    return financeGlossary.get(section.id, code) || [
      L('Položka v členění „' + section.name + '“.', 'An item in the breakdown “' + section.name + '”.'),
      L('Vymezení této položky najdeš v přiložené metodice.', 'See the linked methodology for the definition of this item.')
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
      fact(list, L('Jednotka', 'Unit'), row.unit);
      fact(list, L('Referenční období', 'Reference period'), obs.period);
      if (obs.scope) fact(list, L('Zahrnuté instituce', 'Institutions covered'), obs.scope);
      if (row.code === 'uroky-prijmy' && country.coverageNote) fact(list, L('Rozsah vykazování', 'Reporting coverage'), country.coverageNote);
      if (obs.note && obs.note !== obs.period) fact(list, L('Poznámka k údaji', 'Note on the value'), obs.note);
      box.append(list);
      return box;
    }
    const cells = accounts(year, country, code === 'KRYTI' ? coverageSection : section);
    const currency = unit === 0 ? 'EUR' : country.currency === 'CZK' ? L('Kč', 'CZK') : country.currency;
    function amount(key) {
      const obs = cells[key];
      const value = obs?.[unit] == null ? L('Údaj nedostupný', 'No data') : number(obs[unit]) + L(' mil.\u00a0', ' million\u00a0') + currency;
      return [value, flag(obs?.[unit + 2])].filter(Boolean).join(' · ');
    }
    if (code === 'KRYTI' || section.id === 'kryti') {
      const coverage = nationalRatio(cells.TR, cells.TE);
      fact(list, L('Příjmy celkem', 'Total revenue'), amount('TR'));
      fact(list, L('Výdaje celkem', 'Total expenditure'), amount('TE'));
      fact(list, L('Příjmy na 100 ' + currency + ' výdajů', 'Revenue per 100 ' + currency + ' of expenditure'), coverage == null ? '—' : number(100 * coverage) + ' ' + currency);
    } else {
      fact(list, code === 'B9' ? balanceName(country) : L('Částka položky', 'Item amount'), amount(code));
      const row = section.rows.find((item) => item.code === code);
      if (row?.parent) {
        function addBase(baseCode, label) {
          const base = section.rows.find((item) => item.code === baseCode);
          fact(list, label + ' · ' + base.name, amount(baseCode));
          const denominator = cells[baseCode]?.[1];
          const fraction = nationalRatio(cells[code], cells[baseCode]);
          fact(list, baseCode === section.root ? L('Podíl z celku', 'Share of total') : L('Podíl z nadřazené položky', 'Share of parent item'),
            denominator === 0 ? L('Nelze určit při nulovém základu', 'Cannot be calculated from a zero base') : percentage(fraction));
        }
        addBase(section.root, L('Celek', 'Total'));
        if (row.parent !== section.root) addBase(row.parent, L('Nadřazená položka', 'Parent item'));
      }
    }
    box.append(list);
    return box;
  }

  const graphTerms = {
    MEDIAN: [medianName, L('Prostřední hodnota mezi současnými členy EU, za které v daném roce známe údaj.', 'The middle value among current EU members with data for the year.'), L('Seřadíme dostupné hodnoty členů EU. Při lichém počtu vezmeme prostřední hodnotu, při sudém průměr dvou prostředních. Každý stát má stejnou váhu. Počet dostupných údajů se může mezi roky měnit.', 'We sort the available values of EU members. With an odd number of values we take the middle one, with an even number the average of the two middle ones. Every country has the same weight. The number of available values may differ between years.')],
    ROZDIL: [L('Rozdíl hodnot', 'Difference between values'), L('Od hodnoty prvního státu odečteme hodnotu druhého státu nebo medián EU27.', 'The value of the first country minus the value of the second country or the EU27 median.'), L('U procent vyjadřujeme rozdíl v procentních bodech. Například 12 % a 9 % se liší o 3 procentní body. U ostatních ukazatelů zachováváme jejich jednotku.', 'For percentages, the difference is in percentage points. For example, 12% and 9% differ by 3 percentage points. Other indicators keep their own unit.')]
  };

  function graphFacts(code, point, row, country, peer) {
    const box = styled('section', 'term-example');
    box.append(node('h3', row.name + ' · ' + point.year));
    const list = node('dl');
    if (code === 'MEDIAN') {
      fact(list, L('Členové EU s dostupným údajem', 'EU members with data'), L(point.memberCount + ' z 27', point.memberCount + ' of 27'));
      fact(list, medianName, chartValue(point.median, row));
    } else {
      fact(list, country.name, chartValue(point.primary.value, row));
      fact(list, peer?.name || medianName, chartValue(point.reference.value, row));
      const gap = shownDifference(row, point.primary.value, point.reference.value);
      fact(list, L('Rozdíl', 'Difference'), gap == null ? '—' : gap + ' ' + gapUnit(row));
    }
    box.append(list);
    return box;
  }

  function balanceName(country) {
    if (!country) return L('Saldo vládních institucí', 'General government balance');
    if (country.balanceSource === 'GFS_SSUC') return L('Saldo hotovostního výkazu', 'Cash statement balance');
    if (country.profile === 'weo') return L('Saldo podle WEO', 'WEO balance');
    if (country.profile === 'gfs') return L('Saldo podle GFSM', 'GFSM balance');
    return (country.balanceSource || edp) === edp ? L('Saldo EDP', 'EDP balance') : L('Saldo národních účtů', 'National accounts balance');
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
    let section = group === 'bilance' ? {id:group, name:L('Bilance vládních institucí', 'General government accounts'), rows:[], source:code === 'B9' ? edp : main} :
      db.sections.find((s) => s.id === (calculated ? el('compare-section').value : group));
    if (!calculated && country?.profile === 'gfs' && ['prijmy','vydaje'].includes(group)) {
      const native = bookSection(country, group);
      if (native.rows.some((r) => r.code === code)) section = native;
    }
    const row = section.rows.find((item) => item.code === (calculated ? el('compare-item').value : code));
    const [title, brief, detail] = calculated ? graphTerms[code] :
      [row?.name || (code === 'B9' ? balanceName(country) : L('Krytí veřejných výdajů příjmy', 'Public expenditure covered by revenue')), ...explanation(section, code)];
    el('term-section').textContent = section.name;
    el('term-title').textContent = title;
    el('term-brief').textContent = brief;
    let meaning = detail;
    if (code === 'B9' && country?.balanceSource === 'GFS_SSUC') {
      meaning = L('Od hotovostních příjmů odečítáme hotovostní výdaje v čínském výkazu MMF za tentýž rok. Kladné saldo znamená přebytek.', 'Cash revenue minus cash expenditure in the IMF statement for China in the same year. A positive balance is a surplus.');
    } else if (country?.profile === 'weo' && ['prijmy','vydaje','bilance'].includes(group) && ['TR','TE','B9'].includes(code)) {
      meaning = L('MMF uvádí částku za období ' + periodName(country, year) + '. Zahrnuté instituce jsou ' + country.scope +
        '. ' + (country.code === 'IN' ? 'Indický souhrn obsahuje odhady MMF z údajů ústřední vlády a indických států.' :
        'V tabulce jsou historická období určená zdrojem.'), 'The IMF gives the amount for the period ' + periodName(country, year) + '. Institutions covered: ' + country.scope +
        '. ' + (country.code === 'IN' ? 'The total for India contains IMF estimates based on data from the central government and the Indian states.' :
        'The table shows historical periods as defined by the source.'));
    }
    el('term-detail').textContent = meaning;
    const wages = ['D1PAY', 'D11PAY', 'D12PAY'].includes(code) && [country, peer].some((c) => c?.profile === 'gfs');
    const scope = wages ? L('U zemí s údaji MMF tato částka vynechává práci na investicích vytvářených vlastní činností. Národní účty ji zahrnují.', 'For countries with IMF data, this amount excludes labour used on investment produced in-house. National accounts include it.') :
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
    el('term-code').textContent = code === 'KRYTI' || (!calculated && section.id === 'kryti') ? L('Výpočet z TR a TE', 'Calculated from TR and TE') :
      code === 'B9' && country?.balanceSource === 'GFS_SSUC' ? L('Výpočet z hotovostních příjmů a výdajů', 'Calculated from cash revenue and expenditure') : calculated ? L('Výpočet z položky ', 'Calculated from item ') + row.code :
      section.indicatorTopic ? L('Řada · ', 'Series · ') + (row.topic === 'dluh' && country?.eu && ['dluh-hdp','saldo-hdp','prijmy-hdp','vydaje-hdp'].includes(row.code) ?
        ({'dluh-hdp':'GD','saldo-hdp':'B9','prijmy-hdp':'TR','vydaje-hdp':'TE'})[row.code] + ' / PC_GDP' : row.sourceCode) :
      row?.sourceCode ? L('Kód MMF · ', 'IMF code · ') + row.sourceCode : L('Kód v knize · ', 'Code in the book · ') + code;
    const meta = db.sources[sourceKeys.find((key) => db.sources[key])] || db.sources[section.source];
    const provider = meta?.provider || 'Eurostat';
    const useSourceGuide = meta && (section.indicatorTopic || provider !== 'Eurostat' || (code === 'B9' && sourceKeys[0] !== edp));
    const [label, url] = useSourceGuide ? [L('Metodika · ', 'Methodology · ') + provider, meta.metadata] : financeGlossary.guide(section.id, row?.code || code);
    el('term-guide').textContent = label;
    el('term-guide').href = url;
    el('term-dialog').showModal();
    el('term-dialog').scrollTop = 0;
  }

  // ---------- Měřítko knihy: mld. v národní měně, % HDP, na obyvatele ----------
  const bookMeasureKey = 'kniha-meritko';
  const perPerson = new Intl.NumberFormat(locale, {maximumFractionDigits:0});
  const roughly = new Intl.NumberFormat(locale, {maximumSignificantDigits:3});
  const hundredths = new Intl.NumberFormat(locale, {minimumFractionDigits:2, maximumFractionDigits:2});
  const bookMeasure = (params) => ['hdp', 'obyvatel', 'eur'].includes(params.get(bookMeasureKey)) ? params.get(bookMeasureKey) : null;
  // Jedno HDP v národní měně pro celý stát a rok, aby příjmy − výdaje v % HDP daly saldo v % HDP.
  // Souhrny MMF (WEO) mají HDP za účetní období přímo. U Eurostatu se HDP odvodí z celkových příjmů
  // a jejich podílu na HDP (oba údaje z Eurostatu). Jinde (OECD, MMF GFS) má podíl z WEO jiný rozsah vlády,
  // proto se HDP v USD přepočte křížovým kurzem z částek knihy v EUR (národní měna / EUR a USD / EUR).
  function bookGdp(year, country) {
    const facts = db.indicatorData[year]?.[country.code] || {};
    for (const id of ['prijmy', 'vydaje']) {
      const cells = accounts(year, country, bookSection(country, id));
      if (cells.GDP_FY?.[1]) return cells.GDP_FY[1];
    }
    const revenue = accounts(year, country, bookSection(country, 'prijmy')).TR;
    const level = facts['prijmy-hdp']?.[0];
    const fromRevenue = revenue?.[1] && Number.isFinite(level) && level > 0 ? revenue[1] * 100 / level : null;
    if (!country.profile) return fromRevenue;
    const usa = db.countries.find((c) => c.code === 'US');
    const dollars = usa && accounts(year, usa, bookSection(usa, 'prijmy')).TR;
    const usd = facts.hdp?.[0];
    if (revenue?.[0] && revenue?.[1] && dollars?.[0] && dollars?.[1] && Number.isFinite(usd) && usd > 0) {
      const perUsd = (revenue[1] / revenue[0]) / (dollars[1] / dollars[0]);
      return usd * 1000 * perUsd;
    }
    return fromRevenue;
  }
  function bookBases(year, country, section, cells) {
    let people = null, peopleYear = year;
    for (const y of [year, String(Number(year) - 1)]) {
      const value = db.indicatorData[y]?.[country.code]?.obyvatele?.[0];
      if (Number.isFinite(value) && value > 0) { people = value; peopleYear = y; break; }
    }
    const root = cells?.[section?.root] || accounts(year, country, bookSection(country, 'prijmy')).TR;
    return {gdp:bookGdp(year, country), people, peopleYear, eur:root?.[0] && root?.[1] ? root[0] / root[1] : null};
  }
  // Mezera mezi číslem a jednotkou; anglické procento stojí hned za číslem („5.2% of GDP“).
  const unitGap = (measure) => english && measure === 'hdp' ? '' : ' ';
  function measureUnit(measure, currency) {
    return measure === 'hdp' ? L('% HDP', '% of GDP') : measure === 'obyvatel' ? currency + L(' na obyvatele', ' per person') : measure === 'eur' ? L('mld. EUR', 'bn EUR') : L('mld. ', 'bn ') + currency;
  }
  function measured(amount, measure, bases) {
    if (amount == null) return '—';
    if (measure === 'hdp') {
      if (!bases.gdp) return '—';
      const value = amount / bases.gdp * 100;
      return (value !== 0 && Math.abs(value) < .1 ? hundredths : tenths).format(value).replace('-', '−');
    }
    if (measure === 'obyvatel') return bases.people ? perPerson.format(amount / bases.people).replace('-', '−') : '—';
    if (measure === 'eur') return bases.eur ? billions(amount * bases.eur) : '—';
    return billions(amount);
  }
  // Pod celkem stránky knihy: stejná částka ve zbývajících dvou měřítkách.
  function otherMeasures(amount, measure, bases, currency) {
    if (amount == null) return '';
    const parts = [];
    if (measure !== null) parts.push(billions(amount) + L(' mld. ', ' bn ') + currency);
    if (measure !== 'hdp' && bases.gdp) parts.push(measured(amount, 'hdp', bases) + L(' % HDP', '% of GDP'));
    if (measure !== 'obyvatel' && bases.people) parts.push(L('asi ' + roughly.format(amount / bases.people).replace('-', '−') + ' ' + currency + ' na obyvatele', 'about ' + roughly.format(amount / bases.people).replace('-', '−') + ' ' + currency + ' per person'));
    if (measure !== 'eur' && currency !== 'EUR' && bases.eur) parts.push(billions(amount * bases.eur) + L(' mld. EUR', ' bn EUR'));
    return parts.join(' · ');
  }

  // Krátké vysvětlení položky z pojmy.js pod názvem řádku knihy: první věta, nejvýše asi 110 znaků.
  function bookHint(section, code) {
    const brief = section.profile === 'gfs' ? section.rows.find((row) => row.code === code)?.definition : financeGlossary.get(section.id, code)?.[0];
    if (!brief) return '';
    const sentence = brief.match(/^.*?[.!?](?=\s|$)/)?.[0] || brief;
    return sentence.length > 112 ? sentence.slice(0, 110).replace(/\s+\S*$/, '') + '…' : sentence;
  }

  // Krátké lidské názvy pro nejčastější položky národních účtů (název v číselníku zůstává v nápovědě).
  const friendlyNames = {
    D61REC:L('Sociální pojistné', 'Social insurance contributions'), D2REC:L('Daně ze spotřeby a výroby', 'Taxes on consumption and production'), D5REC:L('Daně z příjmů a majetku', 'Taxes on income and wealth'), D211REC:L('DPH', 'VAT'),
    P11_P12_P131:L('Tržby a poplatky', 'Sales and fees'), D4REC:L('Příjmy z majetku (úroky, dividendy)', 'Property income (interest, dividends)'), D7REC:L('Ostatní přijaté transfery', 'Other transfers received'),
    D9REC:L('Přijaté kapitálové transfery (např. z EU)', 'Capital transfers received (e.g. from the EU)'), D39REC:L('Přijaté dotace', 'Subsidies received'), D62PAY:L('Sociální dávky v penězích', 'Cash social benefits'),
    D632PAY:L('Zdravotní péče a služby hrazené státem', 'Health care and services paid for by the state'), D62_D632PAY:L('Sociální dávky a věcná plnění', 'Social benefits in cash and in kind'), D1PAY:L('Platy a odvody zaměstnanců státu', 'Pay and contributions for government employees'),
    P2:L('Nákupy zboží a služeb', 'Purchases of goods and services'), P5:L('Investice', 'Investment'), P51G:L('Investice do budov, silnic a strojů', 'Investment in buildings, roads and machinery'), D41PAY:L('Úroky z dluhu', 'Interest on debt'), D4PAY:L('Úroky a jiné platby z majetku', 'Interest and other property payments'),
    D3PAY:L('Dotace podnikům', 'Subsidies to businesses'), D7PAY:L('Ostatní běžné transfery', 'Other current transfers'), D9PAY:L('Kapitálové transfery', 'Capital transfers'), D5PAY:L('Daně placené státem', 'Taxes paid by the government'),
    D8:L('Úprava nároků na důchod', 'Pension entitlement adjustment'), OP5ANP:L('Investice a nákup pozemků', 'Investment and land purchases')
  };
  function bookName(row) {
    return friendlyNames[row.code] || shortName(row);
  }
  // Rozbalené podřízené položky (parametr rozbalit=1): víc úrovní knihy najednou.
  const expandKey = 'rozbalit';

  function renderLeaf(section, params, accounts, currency, sideRoot, totalsOnly, measure = null, bases = {}, source = section.source, extra = {}) {
    const key = section.id;
    const current = section.rows.find((row) => row.code === (totalsOnly ? section.root : params.get(key))) ||
      section.rows.find((row) => row.code === section.root);
    const obs = accounts[current.code], amount = obs?.[1];
    const prev = extra.prev || {};
    // Souběžné členění téže položky (např. dávky podle účelu vedle členění podle druhu) má vlastní skupinu řádků.
    const groups = (section.groups || []).filter((group) => group.parent === current.code);
    const children = sortedChildren(section, current.code, accounts).filter((row) => !groups.some((group) => group.id === row.group));
    const leaf = el(sideRoot);
    const heading = styled('div', 'leaf-heading');
    const title = node('h2');
    title.append(termButton(current.parent ? bookName(current) : current.name, key, current.code));
    heading.append(title, styled('span', 'mono account-code', current.code));
    const total = styled('div', 'amount');
    total.append(node('strong', measured(amount, measure, bases)), styled('small', 'mono', measureUnit(measure, currency)));
    total.title = reportAmount(obs, currency);
    if (obs?.[3] && amount != null) total.append(styled('small', 'flag', flag(obs[3])));
    const scale = otherMeasures(amount, measure, bases, currency);
    if (scale) total.append(styled('small', 'amount-scale mono', scale));
    const trendLine = extra.trend?.(section, current.code, amount, prev[current.code]?.[1]);
    if (totalsOnly) {
      leaf.replaceChildren(heading, total, ...(trendLine ? [trendLine] : []),
        styled('p', 'book-group-note', L('Rozpis ' + (sideRoot === 'TR' ? 'příjmů' : 'výdajů') + ' MMF pro tento stát nezveřejňuje.', 'The IMF does not publish a breakdown of ' + (sideRoot === 'TR' ? 'revenue' : 'expenditure') + ' for this country.')));
      return;
    }
    const head = styled('div', 'branch-head');
    if (current.parent) {
      // Celá cesta od celku k otevřené položce; poslední odkaz vede o úroveň výš.
      const path = styled('nav', 'book-path');
      path.setAttribute('aria-label', L('Cesta v knize', 'Path in the book'));
      const chain = [];
      for (let row = section.rows.find((r) => r.code === current.parent); row; row = section.rows.find((r) => r.code === row.parent)) chain.unshift(row);
      chain.forEach((row, index) => {
        const step = viewLink({ [key]:row.code === section.root ? null : row.code, ukazatel:chartKey(section, row.code) },
          index === chain.length - 1 ? L('Zpět · ', 'Back · ') + (row.parent ? bookName(row) : row.name) : (row.parent ? bookName(row) : row.name),
          'item-' + (chain[index + 1]?.code || current.code));
        if (index === chain.length - 1) step.id = 'back-' + sideRoot;
        path.append(step, styled('span', 'book-path-sep', ' › '));
      });
      path.append(styled('span', 'book-path-here', bookName(current)));
      head.append(path);
    } else {
      head.append(node('span', L('Položka · podíl z celku', 'Item · share of total')));
    }
    head.append(node('span', children.length ? measureUnit(measure, currency) : L('Detail položky', 'Item detail')));
    const rows = styled('div', 'book-rows');
    // Záporný nebo nulový celek: podíly nedávají smysl, ukazují se jen částky.
    const sharesValid = amount != null && amount > 0;
    const signed = sharesValid && children.some((r) => accounts[r.code]?.[1] < 0);
    rows.classList.toggle('signed', signed);
    if (groups.length && children.length) rows.append(styled('p', 'book-group mono', groups[0].typeName || L('Podle druhu', 'By type')));
    if (amount != null && amount <= 0 && children.length) {
      rows.append(styled('p', 'book-group-note', L('Celek je ' + (amount < 0 ? 'záporný' : 'nulový') + ', proto se podíly nepočítají. Řádky ukazují jen částky.', 'The total is ' + (amount < 0 ? 'negative' : 'zero') + ', so shares are not calculated. The rows show amounts only.')));
    }
    const expanded = params.get(expandKey) === '1';
    let expandToggle = null;
    const silent = [];
    const makeRow = (child, whole, depth) => {
      const childObs = accounts[child.code], childAmount = childObs?.[1];
      const fraction = whole != null && whole > 0 ? ratio(childAmount, whole) : null;
      const grandchildren = sortedChildren(section, child.code, accounts);
      // Řádek bez údaje a bez rozpisu nemá kam vést: je ztlumený a bez šipky.
      const empty = childAmount == null && !grandchildren.some((r) => accounts[r.code]?.[1] != null);
      const row = empty ? styled('div', 'ledger-row ledger-empty') : viewLink({ [key]:child.code, ukazatel:chartKey(section, child.code) }, '', 'back-' + sideRoot);
      if (!empty) row.className = 'ledger-row';
      if (depth) row.classList.add('ledger-sub');
      row.id = (depth ? 'sub-' : 'item-') + child.code;
      row.title = child.name + ' · ' + reportAmount(childObs, currency);
      const left = styled('span', 'row-main');
      const part = styled('span', 'row-share');
      const track = styled('span', 'mini-rule');
      track.setAttribute('aria-hidden', 'true');
      const bar = node('i');
      bar.dataset.share = Math.abs(fraction || 0);
      bar.style.width = Math.min(1, Math.abs(fraction || 0)) * (signed ? 50 : 100) + '%';
      if (fraction < 0) bar.className = 'negative';
      track.append(bar);
      part.append(track, formatShare(fraction));
      const before = prev[child.code]?.[1];
      const change = childAmount != null && before ? (childAmount - before) / Math.abs(before) : null;
      if (change != null && Number.isFinite(change)) {
        const delta = styled('span', 'row-change mono' + (change > 0 ? ' up' : change < 0 ? ' down' : ''),
          (change > 0 ? '+' : '') + decimal(change * 100).replace('-', '−') + L(' %', '%'));
        delta.title = L('Změna proti předchozímu roku', 'Change from the previous year');
        part.append(delta);
      }
      left.append(styled('span', 'row-name', bookName(child)));
      const hint = bookHint(section, child.code);
      if (hint) left.append(styled('span', 'row-hint', hint));
      left.append(part);
      // Příznak m nebo z: zdroj položku za stát nevykazuje, pomlčka tedy neznamená nulu.
      if (childAmount == null && /[mz]/.test(childObs?.[3] || '')) {
        left.append(styled('span', 'row-unreported', L((db.sources[source]?.provider || db.sources[section.source]?.provider || 'Zdroj') + ' za tento stát nevykazuje', 'Not reported for this country by ' + (db.sources[source]?.provider || db.sources[section.source]?.provider || 'the source'))));
      }
      row.append(left, styled('span', 'row-value mono', measured(childAmount, measure, bases)));
      const shown = childAmount != null ? measured(childAmount, measure, bases) + unitGap(measure) + measureUnit(measure, currency) : L('údaj nedostupný', 'no data');
      row.setAttribute('aria-label', bookName(child) + ' · ' + shown + (fraction != null ? L(' · podíl ', ' · share ') + formatShare(fraction) : '') +
        (change != null && Number.isFinite(change) ? L(' · proti loňsku ', ' · change from the previous year ') + (change > 0 ? '+' : '') + decimal(change * 100) + L(' %', '%') : ''));
      if (empty) { row.removeAttribute('aria-label'); row.title = child.name + L(' · údaj nedostupný', ' · no data'); }
      return {row, empty, grandchildren, childAmount};
    };
    const addRows = (list, whole) => {
      let listed = 0;
      for (const child of list) {
        const made = makeRow(child, whole, 0);
        // Mimo Eurostat zdroj u prázdných řádků příznak nedává: sloučit je do jedné poznámky.
        if (made.empty && !/[mz]/.test(accounts[child.code]?.[3] || '') && (db.sources[source]?.provider || 'Eurostat') !== 'Eurostat') {
          silent.push(bookName(child));
          continue;
        }
        rows.append(made.row);
        if (made.childAmount != null) listed += made.childAmount;
        if (expanded && !made.empty && made.childAmount != null) {
          for (const sub of made.grandchildren.filter((r) => accounts[r.code]?.[1] != null)) rows.append(makeRow(sub, made.childAmount, 1).row);
        }
      }
      return listed;
    };
    const listed = addRows(children, amount);
    // Číselník u některých položek vypisuje jen vybrané části: zbytek se ukáže jako „Ostatní, bez rozpisu“.
    const values = children.map((row) => accounts[row.code]?.[1]).filter((value) => value != null);
    const gap = amount != null && values.length ? amount - listed : null;
    if (gap != null && Math.abs(gap) > Math.max(Math.abs(amount) * .005, 0.5) && (!signed || gap > 0)) {
      const rest = styled('div', 'ledger-row ledger-rest');
      rest.id = 'item-ostatni';
      const left = styled('span', 'row-main');
      left.append(styled('span', 'row-name', L('Ostatní, bez rozpisu', 'Other, no breakdown')),
        styled('span', 'row-hint', L('Zdroj tuto část položky dál nerozepisuje. Je to rozdíl mezi celkem a součtem řádků výše.', 'The source does not break this part down any further. It is the difference between the total and the sum of the rows above.')));
      const fraction = sharesValid ? gap / amount : null;
      const part = styled('span', 'row-share');
      const track = styled('span', 'mini-rule');
      track.setAttribute('aria-hidden', 'true');
      const bar = node('i');
      bar.dataset.share = Math.abs(fraction || 0);
      if (fraction < 0) bar.className = 'negative';
      track.append(bar);
      part.append(track, formatShare(fraction));
      left.append(part);
      rest.append(left, styled('span', 'row-value mono', measured(gap, measure, bases)));
      rest.setAttribute('aria-label', L('Ostatní, bez rozpisu · ', 'Other, no breakdown · ') + measured(gap, measure, bases) + unitGap(measure) + measureUnit(measure, currency) + (fraction != null ? L(' · podíl ', ' · share ') + formatShare(fraction) : ''));
      rows.append(rest);
    }
    if (silent.length) rows.append(styled('p', 'book-group-note', L('Bez údaje: ', 'No data: ') + silent.join(', ') + '.'));
    for (const group of groups) {
      const all = sortedChildren(section, current.code, accounts).filter((row) => row.group === group.id);
      // Nulové řádky souběžného členění jen vyjmenovat, aby nepřekryly nenulové.
      const zero = all.filter((row) => accounts[row.code]?.[1] === 0), list = all.filter((row) => !zero.includes(row));
      const groupValues = list.map((row) => accounts[row.code]?.[1]).filter((value) => value != null);
      const whole = groupValues.length ? groupValues.reduce((a, b) => a + b, 0) : null;
      const title = styled('p', 'book-group mono', group.name);
      const meta = db.sources[group.sources?.[source] || group.source];
      if (whole != null && meta) {
        title.append(styled('span', 'book-group-source', ' · ' + (meta.provider || 'Eurostat') + L(' COFOG, součet ', ' COFOG, total ') +
          measured(whole, measure, bases) + unitGap(measure) + measureUnit(measure, currency)));
      }
      rows.append(title);
      if (whole == null) {
        const later = extra.country?.eu || ['IS', 'NO', 'CH'].includes(extra.country?.code);
        rows.append(styled('p', 'book-group-note', later ?
          L('Rozpad podle účelu za tento rok zatím nevyšel. Eurostat ho zveřejňuje asi o rok později než souhrnné údaje, zkus předchozí rok.', 'The breakdown by function for this year is not out yet. Eurostat publishes it about a year after the totals, so try the previous year.') :
          L('Za tento stát a rok rozpad podle účelu není. Eurostat ho zveřejňuje pro státy EU, Island, Norsko a Švýcarsko, OECD pro Spojené království, Japonsko, Izrael, Kolumbii, Kostariku a za rok 2022 Austrálii. Vychází asi o rok později než souhrnné údaje.', 'There is no breakdown by function for this country and year. Eurostat publishes it for EU countries, Iceland, Norway and Switzerland, and the OECD for the United Kingdom, Japan, Israel, Colombia, Costa Rica and, for 2022, Australia. It comes out about a year after the totals.')));
      } else {
        if (amount != null && Math.abs(whole - amount) > Math.max(1, Math.abs(amount) * .0005)) {
          rows.append(styled('p', 'book-group-note', L('Rozpad pochází z tabulky výdajů podle účelu, kterou ' + (meta?.provider || 'Eurostat') + ' aktualizuje zvlášť. Její součet se od částky nahoře liší o ' +
            measured(Math.abs(whole - amount), measure, bases) + unitGap(measure) + measureUnit(measure, currency) + '. Procenta jsou z tohoto součtu.', 'This breakdown comes from the table of expenditure by function, which ' + (meta?.provider || 'Eurostat') + ' updates separately. Its total differs from the amount above by ' +
            measured(Math.abs(whole - amount), measure, bases) + unitGap(measure) + measureUnit(measure, currency) + '. Percentages are based on that total.')));
        }
        addRows(list, whole);
        if (zero.length) rows.append(styled('p', 'book-group-note', L('Nulové: ', 'Zero: ') + zero.map(bookName).join(', ') + '.'));
      }
    }
    if (!children.length && !groups.length) {
      const facts = styled('dl', 'facts');
      if (current.name !== bookName(current)) fact(facts, L('Položka', 'Item'), current.name);
      fact(facts, L('Vykázaná částka', 'Reported amount'), amount == null ? L('Údaj nedostupný', 'No data') : measured(amount, null, bases) + L(' mld. ', ' bn ') + currency);
      fact(facts, L('Podíl z nadřazené položky', 'Share of parent item'), formatShare(accounts[current.parent]?.[1] > 0 ? ratio(amount, accounts[current.parent]?.[1]) : null));
      fact(facts, section.root === 'TR' ? L('Podíl ze všech příjmů', 'Share of total revenue') : L('Podíl ze všech výdajů', 'Share of total expenditure'), formatShare(ratio(amount, accounts[section.root]?.[1])));
      rows.append(facts);
    } else if (children.some((child) => sortedChildren(section, child.code, accounts).some((r) => accounts[r.code]?.[1] != null))) {
      // Přepínač rozbalení: podřízené položky všech řádků najednou.
      const toggle = viewLink({ [expandKey]:expanded ? null : '1' }, expanded ? L('Sbalit podpoložky', 'Collapse sub-items') : L('Rozbalit podpoložky', 'Expand sub-items'), 'expand-' + sideRoot);
      toggle.className = 'book-expand';
      toggle.id = 'expand-' + sideRoot;
      toggle.setAttribute('aria-pressed', String(expanded));
      expandToggle = toggle;
    }
    leaf.replaceChildren(heading, total);
    if (trendLine) leaf.append(trendLine);
    if (current.parent) {
      const [brief, detail] = explanation(section, current.code);
      const meaning = styled('div', 'leaf-definition');
      meaning.append(node('p', brief), node('p', detail));
      leaf.append(meaning);
    }
    if (extra.after) leaf.append(...extra.after(section, current, amount).filter(Boolean));
    if (expandToggle) leaf.append(expandToggle);
    leaf.append(head, rows);
  }

  // Malý graf vývoje (sparkline) jako SVG: hodnoty po letech, poslední bod zvýrazněný.
  function sparkline(points, label) {
    const known = points.filter(([, value]) => value != null && Number.isFinite(value));
    if (known.length < 3) return null;
    const ns = 'http://www.w3.org/2000/svg', w = 120, h = 28, pad = 3;
    const values = known.map(([, v]) => v), lo = Math.min(...values), hi = Math.max(...values);
    const years = points.map(([y]) => Number(y)), first = Math.min(...years), last = Math.max(...years);
    const x = (y) => pad + (Number(y) - first) / Math.max(1, last - first) * (w - 2 * pad);
    const y = (v) => hi === lo ? h / 2 : h - pad - (v - lo) / (hi - lo) * (h - 2 * pad);
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    svg.setAttribute('class', 'sparkline');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', label);
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', known.map(([yr, v], i) => (i ? 'L' : 'M') + x(yr).toFixed(1) + ' ' + y(v).toFixed(1)).join(' '));
    const dot = document.createElementNS(ns, 'circle');
    const [ly, lv] = known.at(-1);
    dot.setAttribute('cx', x(ly)); dot.setAttribute('cy', y(lv)); dot.setAttribute('r', 2.4);
    svg.append(path, dot);
    return svg;
  }

  function bookView(year, country, params) {
    const currency = country.currency === 'CZK' ? L('Kč', 'CZK') : country.currency;
    const purposeSection = db.sections.find((s) => s.id === 'ucel');
    const chart = el('book-chart');
    // Účel výdajů (COFOG) vychází později než souhrny: pro nejnovější rok nabídnout poslední rok s členěním.
    const purposeYear = purposeSection && [...db.years].reverse().find((y) => y <= year &&
      charts.spendingParts(purposeSection, accounts(y, country, purposeSection)));
    chart.hidden = !purposeYear;
    if (!chart.hidden) {
      chart.href = href({zobrazeni:'srovnani',typ:'prstenec',ukazatel:'ucel.GF07',stat:country.code,rok:purposeYear});
      chart.textContent = purposeYear === year ? L('Složení výdajů podle účelu ve Srovnání států →', 'Expenditure by function in Compare countries →') :
        L('Složení výdajů podle účelu za rok ' + purposeYear + ' (za rok ' + year + ' členění ještě nevyšlo) →', 'Expenditure by function in ' + purposeYear + ' (the ' + year + ' breakdown is not out yet) →');
    }
    const measure = bookMeasure(params);
    const choices = [[null, L('mld. ', 'bn ') + currency], ['hdp', L('% HDP', '% of GDP')], ['obyvatel', L('Na obyvatele', 'Per person')]];
    if (country.currency !== 'EUR') choices.push(['eur', L('mld. EUR', 'bn EUR')]);
    const measureSwitch = StatGrafy.prepinac(L('Měřítko', 'Scale'), bookMeasureKey, choices, measure, href);
    measureSwitch.id = 'book-measure';
    measureSwitch.classList.add('book-measure');
    if (el('book-measure')) el('book-measure').replaceWith(measureSwitch);
    else el('ledger').querySelector('.spread').before(measureSwitch);
    // Roky bez údajů pro tento stát: ve výběru roku vynechat (kde prohlížeč skrytí neumí, aspoň označit).
    for (const option of el('year').options) {
      option.hidden = option.disabled = !hasTotals(option.value, country);
      option.textContent = option.value + (option.hidden ? L(' (bez dat)', ' (no data)') : '');
    }
    let empty = el('book-empty');
    if (!empty) {
      empty = styled('p', 'notice book-empty');
      empty.id = 'book-empty';
      empty.setAttribute('role', 'status');
      measureSwitch.before(empty);
    }
    const wantedYear = params.get('rok') || year, noData = !hasTotals(year, country);
    empty.hidden = wantedYear === year && !noData;
    el('ledger').classList.toggle('bez-dat', noData);
    empty.textContent = noData ? L(country.name + ': údaje o příjmech a výdajích nejsou, vyber jiný stát.', country.name + ': no revenue and expenditure data. Choose another country.') : StatNavigace.jinyRok(country.name, wantedYear, year);
    const bases = bookBases(year, country, bookSection(country, 'prijmy'), accounts(year, country, bookSection(country, 'prijmy')));
    const previousYear = db.years[db.years.indexOf(year) - 1];
    const basesByYear = new Map();
    const basesFor = (y) => {
      if (!basesByYear.has(y)) basesByYear.set(y, bookBases(y, country, bookSection(country, 'prijmy'), accounts(y, country, bookSection(country, 'prijmy'))));
      return basesByYear.get(y);
    };
    const inflation = db.indicatorData[year]?.[country.code]?.inflace?.[0];
    const trend = (section, code, amount, before) => {
      if (amount == null) return null;
      const box = styled('div', 'leaf-trend');
      const text = styled('p', 'leaf-trend-text mono');
      if (before) {
        const change = (amount - before) / Math.abs(before);
        text.append(L('Proti roku ' + previousYear + ': ', 'Compared with ' + previousYear + ': ') + (change > 0 ? '+' : '') + decimal(change * 100) + L(' %', '%'));
        if (Number.isFinite(inflation) && before > 0 && amount > 0) {
          const real = (1 + change) / (1 + inflation / 100) - 1;
          text.append(L(' · po odečtení inflace (' + decimal(inflation) + ' %) ', ' · adjusted for inflation (' + decimal(inflation) + '%) ') + (real > 0 ? '+' : '') + decimal(real * 100) + L(' %', '%'));
        }
      }
      const points = db.years.filter((y) => y <= year).map((y) => {
        const value = accounts(y, country, section)[code]?.[1];
        const b = basesFor(y);
        return [y, value == null ? null : measure === 'hdp' ? (b.gdp ? value / b.gdp * 100 : null) :
          measure === 'obyvatel' ? (b.people ? value / b.people : null) : measure === 'eur' ? (b.eur ? value * b.eur / 1000 : null) : value / 1000];
      });
      const known = points.filter(([, v]) => v != null);
      const spark = sparkline(points, L('Vývoj ' + known[0]?.[0] + ' až ' + year + ': ', 'Trend from ' + known[0]?.[0] + ' to ' + year + ': ') + known.map(([y, v]) => y + ' ' + decimal(v)).join(', '));
      if (spark) {
        const wrap = styled('span', 'leaf-spark');
        wrap.append(spark, styled('small', 'mono', known[0][0] + '–' + year));
        box.append(wrap);
        // Odkaz do Časových řad na stejnou položku.
        const more = link(href({zobrazeni:'vyvoj', ukazatel:chartKey(section, code), stat:country.code}), L('Časová řada →', 'Time series →'));
        more.className = 'leaf-trend-link';
        box.append(more);
      }
      if (!text.childNodes.length && !spark) return null;
      box.prepend(text);
      return box;
    };
    const side = params.get('strana') === 'TE' ? 'TE' : 'TR';
    el('ledger').dataset.side = side;
    const sideSections = {};
    const context = {db, year, country, params, measure, bases, currency, accounts, bookSection, href, measured, measureUnit,
      chartKey, sideSections, styled, node, link, viewLink, decimal, billions, downloadRows, bookName, sortedChildren, termButton, basesFor, sparkline, store,
      expenseKey:'vydaje-podle'};
    const extras = window.KnihaDoplnky;
    for (const [id, root] of [['prijmy','TR'], ['vydaje','TE']]) {
      let section = bookSection(country, id);
      if (root === 'TE' && country.bookExpense && accounts(year, country, {id:country.bookExpense}).TOTAL?.[1] != null) {
        section = db.sections.find((s) => s.id === country.bookExpense);
      }
      // Výdaje podle účelu (COFOG) jako druhá podoba pravé strany knihy.
      if (root === 'TE' && params.get('vydaje-podle') === 'ucel' && purposeSection && accounts(year, country, purposeSection).TOTAL?.[1] != null) {
        section = purposeSection;
      }
      sideSections[root] = section;
      const tab = el('side-' + root);
      const metric = country.profile === 'weo' ? 'kryti.TR' : chartKey(section, params.get(section.id));
      tab.href = href({ zobrazeni:'kniha', strana:root === 'TR' ? null : 'TE', ukazatel:metric });
      const cells = accounts(year, country, section);
      if (side === root) tab.setAttribute('aria-current', 'true');
      else tab.removeAttribute('aria-current');
      const prev = previousYear ? accounts(previousYear, country, section) : {};
      renderLeaf(section, params, cells, currency, root, country.profile === 'weo', measure, bases, sourceKey(country, section),
        {prev, trend, country, after:(sec, current, amount) => extras?.poPolozce?.(context, sec, current, amount, root) || []});
    }
    // Proužky podílu mají v každé straně knihy vlastní měřítko podle jejího největšího podílu.
    // Rozkliknutí příjmů tak nemění proužky ani popisek u výdajů (a naopak).
    const steps = [.1, .2, .25, .4, .5, .6, .8, 1];
    const tops = [];
    for (const root of ['TR', 'TE']) {
      const bars = [...el(root).querySelectorAll('.mini-rule i[data-share]')].filter((bar) => Number(bar.dataset.share) > 0);
      if (!bars.length) continue;
      const largest = Math.max(0, ...bars.map((bar) => Number(bar.dataset.share)));
      const top = steps.find((step) => largest <= step) || 1;
      tops.push(top);
      for (const bar of bars) bar.style.width = Math.min(1, Number(bar.dataset.share) / top) * (bar.closest('.signed') ? 50 : 100) + '%';
      const head = el(root).querySelector('.branch-head');
      if (head) head.children[0].after(styled('span', 'bar-scale mono', L('· proužek do ' + Math.round(top * 100) + ' %', '· bar scale up to ' + Math.round(top * 100) + '%')));
    }
    el('unit-explanation').textContent = L((tops.length ? 'Procento a proužek u řádku ukazují podíl na právě otevřené položce, číslo za ním změnu proti předchozímu roku. Každá strana knihy má vlastní měřítko proužků, ' +
      'jeho rozsah je uvedený v záhlaví seznamu. ' : '') + (measure === 'hdp' ? 'Procento HDP: obě strany i saldo se dělí stejným HDP státu za daný rok. ' :
      measure === 'obyvatel' ? 'Částka na obyvatele je částka v národní měně vydělená počtem obyvatel státu' + (bases.peopleYear !== year ? ' (počet obyvatel za rok ' + bases.peopleYear + ', novější zatím není). ' : ' ve stejném roce. ') :
      measure === 'eur' ? 'Částky v eurech jsou přepočtené průměrným ročním kurzem Eurostatu. ' : '') +
      'Pomlčka označuje chybějící údaj.', (tops.length ? 'The percentage and bar in each row show the share of the item currently open, and the next number shows the change from the previous year. Each side of the book has its own bar scale, ' +
      'stated at the top of the list. ' : '') + (measure === 'hdp' ? '% of GDP: both sides and the balance are divided by the same GDP of the country in that year. ' :
      measure === 'obyvatel' ? 'The amount per person is the amount in national currency divided by the country’s population' + (bases.peopleYear !== year ? ' (population in ' + bases.peopleYear + ', the latest available). ' : ' in the same year. ') :
      measure === 'eur' ? 'Amounts in euros are converted at Eurostat’s average annual exchange rate. ' : '') +
      'A dash marks missing data.');
    const balanceObs = accounts(year, country, {id:'bilance'}).B9, balance = balanceObs?.[1];
    const name = balanceName(country);
    const prefix = balance > 0 ? L('Přebytek', 'Surplus') : balance < 0 ? L('Schodek', 'Deficit') : '';
    const balanceLabel = prefix ? prefix + ' · ' + L('s' + name.slice(1), name) : name;
    el('balance-label').replaceChildren(termButton(balanceLabel, 'bilance', 'B9'));
    el('balance-amount').textContent = (balance > 0 ? '+' : '') + measured(balance, measure, bases);
    el('balance-amount').title = reportAmount(balanceObs, currency).replace('-', '−');
    el('balance-unit').textContent = measureUnit(measure, currency);
    const coverage = ratio(accounts(year, country, {id:'prijmy',source:main}).TR?.[1],
                           accounts(year, country, {id:'vydaje',source:main}).TE?.[1]);
    el('coverage-label').replaceChildren(termButton(L('Příjmy na 100 ' + currency + ' výdajů', 'Revenue per 100 ' + currency + ' of expenditure'), 'bilance', 'KRYTI'));
    el('coverage-amount').textContent = coverage == null ? L('Údaj nedostupný', 'No data') : decimal(coverage * 100) + ' ' + currency;
    el('gauge').hidden = el('gauge-labels').hidden = coverage == null;
    if (coverage != null) {
      const value = coverage * 100;
      const lo = Math.min(80, Math.floor(value / 10) * 10), hi = Math.max(120, Math.ceil(value / 10) * 10);
      el('coverage').style.setProperty('--marker', (value - lo) * 100 / (hi - lo) + '%');
      el('coverage').style.setProperty('--hundred', (100 - lo) * 100 / (hi - lo) + '%');
      el('gauge-min').textContent = lo;
      el('gauge-max').textContent = hi;
    }
    extras?.vykresli?.(context);
  }

  function summary(year, country, unit, params) {
    const countries = country ? [country] : db.countries;
    const currency = country && unit === 1 ? country.currency : 'EUR';
    el('heading').textContent = (country ? country.name : L('Přehled ' + db.countries.length + ' států', 'Overview of ' + countriesEn(db.countries.length))) + ' · ' + year;
    const wantedYear = params.get('rok'), yearNote = el('summary-year');
    yearNote.hidden = !country || !wantedYear || wantedYear === year;
    yearNote.textContent = yearNote.hidden ? '' : StatNavigace.jinyRok(country.name, wantedYear, year);
    const population = db.populationCoverage?.years[year], popNote = el('population-coverage');
    popNote.hidden = !!country || !population;
    if (!popNote.hidden) {
      popNote.replaceChildren(L('V ' + db.countries.length + ' sledovaných státech žilo v roce ' + year + ' celkem ' +
        number(population.catalogue, 1e9) + ' mld. lidí (' + percentage(population.catalogue / population.world) +
        ' světové populace). Příjmy, výdaje i saldo v národní měně za tento rok mají státy s ' +
        percentage(population.reporting / population.world) + ' světové populace. ',
        'The ' + db.countries.length + ' countries covered here had a total population of ' + number(population.catalogue, 1e9) + ' billion in ' + year +
        ' (' + percentage(population.catalogue / population.world) + ' of the world population). Countries with ' +
        percentage(population.reporting / population.world) + ' of the world population report revenue, expenditure and balance in national currency for that year. '), link(db.populationCoverage.url, L('Světová banka', 'World Bank')));
    }
    const columns = [[L('Příjmy', 'Revenue'), 'prijmy', 'TR'], [L('Výdaje', 'Expenditure'), 'vydaje', 'TE'], [balanceName(country), 'bilance', 'B9']];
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
      header('summary-head', [L('Stát', 'Country'), ...columns.map(([label, section, code]) => termButton(label + L(' (mld. ', ' (bn ') + currency + ')', section, code))]);
    } else {
      const metrics = columns.map(([label, section, code]) => {
        const info = termButton('', section, code);
        info.title = L('Vysvětlit ukazatel · ', 'Explain this indicator · ') + label;
        info.setAttribute('aria-label', info.title);
        const name = code === 'B9' ? L('Saldo', 'Balance') : label;
        const unitLabel = L('mld. ', 'bn ') + currency;
        return {key:code === 'B9' ? 'saldo' : section, label:name, numeric:true, range:name + ' (' + unitLabel + ')', unit:unitLabel, info};
      });
      selected = summaryList.select(records, params, [{key:'nazev', label:L('Stát', 'Country')}, ...metrics]);
    }
    const body = document.createDocumentFragment();
    exportRows = [[L('Stát', 'Country'), L('Kód státu', 'Country code'), L('Rok', 'Year'), L('Měna', 'Currency'), L('Příjmy (mil.)', 'Revenue (million)'), L('Výdaje (mil.)', 'Expenditure (million)'), L('Saldo (mil.)', 'Balance (million)'), L('Stav příjmů', 'Revenue status'), L('Stav výdajů', 'Expenditure status'), L('Stav salda', 'Balance status'), L('Zdroj příjmů', 'Revenue source'), L('Zdroj výdajů', 'Expenditure source'), L('Zdroj salda', 'Balance source')]];
    for (const {country:c, sources, observations} of selected) {
      const row = node('tr');
      const th = node('th');
      th.scope = 'row';
      th.append(country ? c.name : link(href({ rok: year, stat: c.code, skupina: null }), c.name));
      row.append(th);
      for (const [index, obs] of observations.entries()) {
        const value = obs?.[unit];
        const [label, section, code] = columns[index];
        // Hodnota je prostý text, ne tlačítko: definici nabízí „i“ v záhlaví sloupce (méně zastávek klávesy Tab).
        const td = node('td', value == null ? '—' : billionsFixed.format(value / 1000).replace('-', '−'));
        if (value == null) td.title = L('Údaj nedostupný', 'No data');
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
    exportName = [L('verejne-finance', 'public-finances'), country?.code, year].filter(Boolean).join('-');
    el('csv').textContent = L('Stáhnout souhrn (CSV)', 'Download totals (CSV)');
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
    el('group').replaceChildren(option('', L('Všechny skupiny', 'All groups')), ...groups.map((r) => option(r.code, r.name)));
    el('group').value = group;
    el('group-label').hidden = groups.length < 2;
    el('detail-heading').textContent = section.name;
    el('definition').textContent = (section.description || descriptions[section.id] || socialDefinition) + L(' Nadřazená položka už obsahuje své podpoložky.', ' A parent item already includes its sub-items.');
    sourceLine(section, country);
    const currency = unit === 1 ? country.currency : 'EUR';
    const detailRows = [[L('Stát', 'Country'), L('Země (kód)', 'Country (code)'), L('Rok', 'Year'), L('Datová sada', 'Dataset'), L('Položka (kód)', 'Item (code)'), L('Nadřazený kód', 'Parent code'), L('Položka', 'Item'), L('Měna', 'Currency'), L('Částka (mil.)', 'Amount (million)'), L('Podíl z celku (%)', 'Share of total (%)'), L('Podíl ze skupiny (%)', 'Share of group (%)'), L('Stav částky', 'Amount status'), L('Stav celku v národní měně', 'Status of total in national currency'), L('Stav nadřazené položky v národní měně', 'Status of parent item in national currency'), L('Stav položky v národní měně', 'Status of item in national currency')]];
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
      if (v == null) notes.unshift(obs?.[1] != null ? L('částka v ' + currency + ' nedostupná', 'amount in ' + currency + ' not available') : L('údaj nedostupný', 'no data'));
      records.push({r, code:r.code, nazev:r.name, castka:v, obs, parentObs, ofTotal, ofParent,
        celkem:ofTotal == null ? null : ofTotal * 100, rodic:ofParent == null ? null : ofParent * 100,
        stav:[...new Set(notes)].join(' · '), hasData:v != null, depth:ancestry.length - (group ? 1 : 0),
        path:ancestry.reverse().map((k) => attrs.get(k).name).join(' › ')});
    }
    const amountLabel = L('Částka (mil. ', 'Amount (million ') + currency + ')';
    const selected = detailList.select(records, params, [
      {key:'nazev', label:L('Položka', 'Item')}, {key:'castka', label:amountLabel, numeric:true, range:amountLabel},
      {key:'celkem', label:L('Podíl z celku', 'Share of total'), numeric:true, range:L('Podíl z celku (%)', 'Share of total (%)')},
      {key:'rodic', label:L('Podíl z nadřazené položky', 'Share of parent item'), numeric:true, range:L('Podíl z nadřazené položky (%)', 'Share of parent item (%)')},
      {key:'stav', label:L('Stav údajů', 'Data status')}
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
      exportName = [country.code, year, fileSlug(section.id, section.name), group].filter(Boolean).join('-');
      el('csv').textContent = L('Stáhnout rozpis (CSV)', 'Download breakdown (CSV)');
    }
    if (!available) {
      if (nationalAvailable) {
        notice.replaceChildren(L('Částky v eurech chybí. ', 'Amounts in euros are missing. '), viewLink({mena:'national'}, L('Zobrazit částky v ' + country.currency, 'Show amounts in ' + country.currency)));
      } else {
        notice.replaceChildren(L('Pro tento stát, rok a výběr položek nejsou dostupné částky.', 'No amounts are available for this country, year and selection of items.'));
        const previous = [...db.years].reverse().find((y) => y < year && hasAmount(accounts(y, country, section), unit));
        if (previous) notice.append(' ', viewLink({rok:previous}, L('Otevřít rok ' + previous, 'Open ' + previous)));
        if (country.code === 'CA' && section.id === 'ucel') {
          notice.append(' ', viewLink({cleneni:'ca_ucel', skupina:null}, L('Otevřít kanadské členění CCOFOG', 'Open the Canadian CCOFOG breakdown')));
        }
      }
    }
  }

  function showView(view) {
    // Na mapě je pořadí států jen doplněk pod mapou, proto se při příchodu sbalí.
    if (view === 'mapa' && activeView !== 'mapa') el('year-ranking').open = false;
    activeView = view;
    const [first, last] = financeViews.get(view);
    el('title-first').textContent = first;
    el('title-last').textContent = last;
    document.title = first + ' ' + last + L(' · Statistiky · matous.space', ' · Statistics · matous.space');
    el('workspace').dataset.page = view;
    for (const entry of el('finance-nav').querySelectorAll('[data-view]')) {
      if (entry.dataset.view === view) entry.setAttribute('aria-current', 'page');
      else entry.removeAttribute('aria-current');
    }
  }

  const hasTotals = (y, country) => accounts(y, country, {id:'prijmy',source:main}).TR?.[1] != null || accounts(y, country, {id:'vydaje',source:main}).TE?.[1] != null;
  const hasSummary = (y, country) => hasTotals(y, country) || accounts(y, country, {id:'bilance'}).B9?.[1] != null;
  // Kniha dělí státy na ty s rozpisem položek a ty jen se součty; státy bez rozpočtu nenabízí.
  function countryOptions(inBook, country) {
    const select = el('country'), missing = country?.hasBudget === false ? country.code : '';
    const kind = inBook ? 'kniha' + missing : '';
    if ((select.dataset.kind || '') === kind) return;
    select.dataset.kind = kind;
    const options = (list) => list.map((c) => option(c.code, c.name));
    const group = (label, list) => { const g = node('optgroup'); g.label = label; g.append(...options(list)); return g; };
    const offered = db.countries.filter((c) => c.hasBudget !== false || c.code === missing);
    select.replaceChildren(select.options[0], ...(inBook ? [
      group(L('S rozpisem položek', 'With a breakdown by item'), offered.filter((c) => c.profile !== 'weo')),
      group(L('Jen součty příjmů a výdajů', 'Revenue and expenditure totals only'), offered.filter((c) => c.profile === 'weo'))] : options(db.countries)));
  }

  function budgetYear(view, params, country) {
    const [firstYear, lastYear] = trendRange(params);
    let year = db.years.includes(params.get('rok')) ? params.get('rok') : db.defaultYear;
    // Kniha se bez zadaného roku otevře na nejnovějším roce se souhrny, stejně jako úvod a srovnání.
    // Členění, která za ten rok ještě nevyšla (účel výdajů), nabídne kniha s poznámkou za starší rok.
    if (view === 'kniha' && country && !params.has('rok')) {
      year = [...db.years].reverse().find((y) => accounts(y, country, {id:'prijmy',source:main}).TR?.[1] != null ||
        accounts(y, country, {id:'vydaje',source:main}).TE?.[1] != null) || year;
    }
    if (country && !params.has('rok') && accounts(year, country, {id:'prijmy',source:main}).TR?.[1] == null &&
        accounts(year, country, {id:'vydaje',source:main}).TE?.[1] == null) {
      year = [...db.years].reverse().find((y) => accounts(y, country, {id:'prijmy',source:main}).TR?.[1] != null ||
        accounts(y, country, {id:'vydaje',source:main}).TE?.[1] != null) || year;
    }
    // Zvolený rok stát nemá: kniha i tabulka rozpočtu ukážou nejbližší rok s údaji a řeknou to (bookView, summary).
    const known = view === 'kniha' ? hasTotals : view === 'tabulky' && params.get('tabulka') !== 'ukazatele' ? hasSummary : null;
    if (known && country) year = StatNavigace.nejblizsiRok(db.years.filter((y) => known(y, country)), year) || year;
    if (view === 'vyvoj') year = year < firstYear ? firstYear : year > lastYear ? lastYear : year;
    return year;
  }

  async function fetchView(source, {view, params, country, inChart, topicTable, modules}) {
    if (inChart) {
      const [id, code] = (params.get('ukazatel') || '').split('.');
      const topic = db.sections.find((s) => s.indicatorTopic && s.id === id) ||
        ((topicTable || startsWithDebt(params)) && db.sections.find((s) => s.id === 'dluh'));
      if (topic) {
        const row = indicator(topic, topic.id === id ? code : params.get(topic.id));
        const keys = new Set([row.code]);
        // Modul grafu z adresy musí být načtený dřív, než se zvolí typ (grafy-moduly.js).
        await modules;
        const type = !topicTable && charts.selection(topic, row, params, view === 'vyvoj', view === 'mapa').selected;
        if (type) await StatGrafy.moduly?.nacti([type]);
        if (type === 'body') { const a = scatterPair(row, params, country); for (const m of [a.yMetric, a.sizeMetric, a.colorMetric]) if (m) keys.add(m.code); }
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
    // Měřítko knihy (% HDP, na obyvatele) potřebuje podíl příjmů a výdajů na HDP a počet obyvatel.
    if (country && view === 'kniha') await Promise.all(['dluh', 'demografie', 'ekonomika'].map((topic) => source.profile(country.code, topic).catch(() => null)));
    // Srovnání otevřené položky s ostatními státy (medián EU, pořadí) potřebuje rozpočty všech států za rok.
    if (country && view === 'kniha') await Promise.all([source.budgetYear(budgetYear(view, params, country)).catch(() => null),
      ...['prijmy-hdp', 'hdp'].map((key) => source.indicator(key).catch(() => null))]);
    if (inChart && params.get('zaklad') === 'hdp') await Promise.all(['vydaje-hdp', 'prijmy-hdp'].map((key) => source.indicator(key)));
    await modules;
    const chartType = inChart && !topicTable && (view === 'mapa' ? charts.selection({id:''}, {code:''}, params, false, true).selected :
      params.get(view === 'vyvoj' ? 'rada' : 'typ'));
    // Rozpočtová mapa: vrstvy mapy (např. na obyvatele) potřebují další ukazatele; řádek ukazatele tu není (null).
    if (chartType === 'mapa') await Promise.all(charts.extraKeys(chartType, params, null)
      .filter((key) => db.indicators?.items.some((i) => i.code === key)).map((key) => source.indicator(key)));
    if (view === 'vyvoj' || (chartType && charts.needsAllYears(chartType))) await Promise.all(db.years.map((year) => source.budgetYear(year)));
    else if (inChart || !country) await source.budgetYear(budgetYear(view, params, country));
  }

  async function render() {
    const ticket = ++requestNumber;
    repairLink();
    const {view, params} = route();
    const topicTable = view === 'tabulky' && params.get('tabulka') === 'ukazatele' && Boolean(db.indicators);
    const inBook = view === 'kniha', inTables = view === 'tabulky' && !topicTable;
    const inChart = view === 'srovnani' || view === 'vyvoj' || view === 'mapa' || topicTable;
    const selected = db.countries.find((c) => c.code === params.get('stat'));
    // Bez státu v adrese platí naposledy zvolený stát (navigace.js), při první návštěvě Česko.
    const country = selected || (inTables ? null : StatNavigace.vychoziStat(db.countries));
    if (selected) StatNavigace.ulozStat(selected.code);
    const page = {view, params, topicTable, inBook, inTables, inChart, country};
    // Skripty grafů se stahují až pro zobrazený graf (grafy-moduly.js), souběžně s daty.
    const modules = StatGrafy.moduly?.proPohled(view, params);
    try {
      if (store) {
        el('workspace').setAttribute('aria-busy','true');
        await fetchView(store, {...page, modules});
      }
      await modules;
      if (ticket !== requestNumber) return;
      // Zobrazit plochu před kreslením, aby grafy znaly svou šířku.
      el('view').hidden = false;
      const drz = StatNavigace.drzPosun(el('workspace'));
      try { drawPage(page); } finally { drz(); }
      StatNavigace.vratPosun();
      el('status').hidden = el('local-file').hidden = true;
      el('status').classList.remove('stav-nacitani', 'stav-chyba');
      const missing = inChart && charts.missingType();
      // Výchozí graf zobrazení, jehož modul ještě nebyl stažený: načíst a pohled překreslit.
      if (missing) StatGrafy.moduly.nacti([missing]).then((loaded) => {
        if (ticket !== requestNumber) return;
        if (loaded) render();
        else el('annual-visual').querySelector('.visual-loading')?.replaceChildren(L('Graf se nepodařilo načíst. Zkus stránku obnovit.', 'The chart could not be loaded. Try refreshing the page.'));
      });
      // Nabídku „Další grafy“ doplní ostatní moduly zobrazení, stažené na pozadí.
      else if (inChart && !topicTable) StatGrafy.moduly?.doplnSkupinu(view).then((loaded) => { if (loaded) charts.refreshMenu(); });
    } catch (error) {
      if (ticket === requestNumber) loadFailed(error);
    } finally {
      if (ticket === requestNumber) el('workspace').removeAttribute('aria-busy');
    }
  }

  // Rozbalení položky v knize stránkou nehýbe; posune ji, jen když by strana knihy byla celá mimo obrazovku.
  function showLeaf(target) {
    const leaf = target?.closest('.leaf');
    if (!leaf) return;
    const box = leaf.getBoundingClientRect();
    if (Math.min(box.bottom, innerHeight) - Math.max(box.top, 0) < 120) leaf.scrollIntoView({block:'nearest'});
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
    el('view-lead').textContent = viewLeads[topicTable ? 'ukazatele' : view] || '';
    if (inBook && country?.profile === 'weo') el('view-lead').textContent = L('Souhrnný rozpočet vládních institucí jednoho státu podle MMF. Pro tento stát je jen celek příjmů, výdajů a dluhu bez rozpisu položek.', 'The general government budget of one country according to the IMF. For this country, only total revenue, expenditure and debt are available, with no breakdown by item.');
    else if (inBook && narrowScale.matches) el('view-lead').textContent = L('Rozpočet vládních institucí jednoho státu: příjmy a výdaje přepneš záložkami. Klepnutím na položku ji rozpadneš na části.', 'The general government budget of one country. Use the tabs to switch between revenue and expenditure. Tap an item to break it down.');
    // Tabulky nenabízejí rok bez údajů; z odkazu ho otevřou a označí. Kniha si roky označuje sama.
    const tableTotals = (y) => country ? [['prijmy', 'TR'], ['vydaje', 'TE'], ['bilance', 'B9']].some(([id, code]) =>
      accounts(y, country, {id, source:main})[code]?.[unit] != null) : !db.populationCoverage || Boolean(db.populationCoverage.years[y]);
    if (!inBook) for (const option of el('year').options) {
      const empty = inTables && !tableTotals(option.value);
      option.textContent = option.value + (empty ? L(' (bez dat)', ' (no data)') : '');
      option.hidden = option.disabled = empty && option.value !== year;
    }
    el('filters').hidden = inChart;
    countryOptions(inBook, country);
    el('country').options[0].hidden = el('country').options[0].disabled = !inTables;
    el('year').value = year;
    el('country').value = country?.code || '';
    StatVyber.pripoj(el('country'), L('Stát', 'Country'));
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
    if (inChart) StatNavigace.ulozUkazatel(activeTopic + '.' + el('compare-item').value);
    // The main menu holds only the browsing modes; showView marks the current one, here the links keep the context.
    for (const entry of el('finance-nav').querySelectorAll('[data-view]')) {
      const target = entry.dataset.view;
      // Chart types belong to the chart views; the book and the tables keep only the selection.
      const changes = ['kniha', 'tabulky'].includes(target) ? {zobrazeni:target, typ:null, rada:null} : {zobrazeni:target};
      // Pohled Mapa nabízí jen mapy, ostatní typy grafu do něj nepřenášíme a naopak.
      if (target === 'mapa' && !charts.isMap(params.get('typ'))) changes.typ = null;
      if (target === 'srovnani' && view === 'mapa') changes.typ = null;
      const isTopic = db.indicators?.topics[activeTopic];
      if (target === 'tabulky' && isTopic) {
        changes.tabulka = 'ukazatele';
        changes.ukazatel = activeTopic + '.' + el('compare-item').value;
      }
      if (target === 'tabulky' && country) changes.stat = country.code;
      if (!isTopic && (params.has('rok') || year !== db.defaultYear)) changes.rok = year;
      if (target === 'vyvoj' && year < firstYear) changes.od = year;
      if (target === 'vyvoj' && year > lastYear) changes.do = year;
      entry.href = tidyLink(href(changes), target, view);
    }
    contextLinks({view, params, topicTable, inChart, country, year});
    if (inBook) {
      const standard = {oecd:'OECD / SNA', gfs:L('MMF / GFSM 2014', 'IMF / GFSM 2014'), weo:L('MMF / WEO', 'IMF / WEO')}[country.profile] || 'ESA 2010';
      el('edition').textContent = L('Vládní instituce · ', 'General government · ') + standard;
      bookView(year, country, params);
    } else if (inTables) {
      el('table-topics').querySelector('a').href = href({tabulka:'ukazatele',ukazatel:'dluh.dluh-hdp'});
      el('edition').textContent = L('Vládní instituce · Běžné ceny', 'General government · Current prices');
      el('unit-explanation').textContent = L('Podíly se počítají z částek v národní měně. Základem je celek vybraného členění nebo nejbližší nadřazená položka. Pomlčka u podílu znamená chybějící údaj nebo nulový základ.', 'Shares are calculated from amounts in national currency. The base is the total of the selected breakdown or the nearest parent item. A dash in a share column means missing data or a zero base.');
      summary(year, country, unit, params);
      placeDownload('csv', !country ? summaryList.tools : !el('detail').hidden && detailList.tools, el('tables'));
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
    if (!nextFocus && historyFocus && inBook) {
      const target = historyFocus.map((code) => el('item-' + code)).find(Boolean);
      if (target) { target.focus({preventScroll:true}); showLeaf(target); }
      else el('ledger').querySelector('.leaf:not([hidden]) h2 button')?.focus({preventScroll:true});
    }
    historyFocus = null;
    if (nextFocus) {
      let target = el(nextFocus);
      // Řádek skrytého seznamu (kniha jako tok peněz) fokus nepřijme: zastoupí ho nadpis strany.
      if (inBook && target && !target.offsetParent) target = target.closest('.leaf')?.querySelector('h2 button') || target;
      target?.focus({ preventScroll:true });
      showLeaf(target);
      nextFocus = null;
    }
    // Doplňky stránky (řádek „kde jsem“, hledání) se obnoví po každém vykreslení.
    window.dispatchEvent(new CustomEvent('statistiky:vykresleno', {detail:{view, db}}));
  }

  // ---------- Navigace mezi pohledy (návrhy úvod a navigace) ----------
  // Neplatný odkaz: kód státu bez ohledu na velikost písmen, neznámý stát, ukazatel nebo pohled
  // se nahradí výchozím, nahoře se ukáže upozornění a adresa se opraví (history.replaceState).
  function repairLink() {
    const warning = el('link-warning');
    StatNavigace.skryjUpozorneni(warning);
    const fragment = location.hash.slice(1);
    if (!fragment.includes('=')) return completeLink();
    let params = new URLSearchParams(fragment);
    const messages = [];
    // Starší odkazy na zrušené příběhy a prohlídku otevřou stejný pohled bez nich.
    let changed = params.has('pribeh');
    params.delete('pribeh');
    const allCountries = route().view === 'tabulky' && params.get('tabulka') !== 'ukazatele';
    const fallbackName = () => allCountries ? L('přehled všech států', 'the overview of all countries') : StatNavigace.vychoziStat(db.countries)?.name || L('výchozí stát', 'the default country');
    for (const key of ['stat', 'porovnat']) {
      const value = params.get(key);
      if (!value) continue;
      const match = StatNavigace.najdiStat(db.countries, value);
      if (match) {
        if (match.code !== value) { params.set(key, match.code); changed = true; }
        continue;
      }
      params.delete(key);
      changed = true;
      messages.push(key === 'stat' ? L('Odkaz obsahuje neznámý stát „' + value + '“, proto se zobrazuje ' + fallbackName() + '.', 'The link contains an unknown country “' + value + '”, so ' + fallbackName() + ' is shown instead.') :
        L('Odkaz obsahuje neznámý stát pro porovnání „' + value + '“, porovnání se proto nezobrazuje.', 'The link contains an unknown country to compare with, “' + value + '”, so no comparison is shown.'));
    }
    const wantedView = params.get('zobrazeni');
    if (wantedView && !financeViews.has(wantedView)) {
      params.delete('zobrazeni');
      const fallbackView = ['rok', 'stat', 'mena', 'cleneni', 'skupina'].some((key) => params.has(key)) ? 'tabulky' : 'kniha';
      params = new URLSearchParams([['zobrazeni', fallbackView], ...params]);
      changed = true;
      messages.push(L('Odkaz obsahuje neznámý pohled „' + wantedView + '“, proto se zobrazuje ' + (fallbackView === 'tabulky' ? 'datová tabulka.' : 'rozpočtová kniha.'), 'The link contains an unknown view “' + wantedView + '”, so the ' + (fallbackView === 'tabulky' ? 'data table' : 'budget book') + ' is shown instead.'));
    }
    const view = params.get('zobrazeni') || route().view;
    const wanted = params.get('ukazatel');
    if (wanted && ['srovnani', 'vyvoj', 'mapa', 'tabulky'].includes(view)) {
      const [id = '', code = ''] = wanted.split('.');
      const findRow = (s) => s?.rows.find((r) => r.parent && r.code.toLowerCase() === code.toLowerCase());
      let section = db.sections.find((s) => !s.country && s.id.toLowerCase() === id.toLowerCase());
      // Ukazatel přesunutý do jiného tématu (nezaměstnanost z Ekonomiky do Trhu práce) starší odkaz najde podle kódu.
      if (section?.indicatorTopic && !findRow(section)) section = db.sections.find((s) => s.indicatorTopic && findRow(s)) || section;
      const row = findRow(section);
      if (row) {
        if (section.id + '.' + row.code !== wanted) { params.set('ukazatel', section.id + '.' + row.code); changed = true; }
      } else if (section) {
        // Odkaz jen s tématem (řádek „kde jsem“) otevře výchozí položku bez upozornění.
        const fallback = indicator(section, null);
        params.set('ukazatel', section.id + '.' + fallback.code);
        changed = true;
        if (code) messages.push(L('Odkaz obsahuje neznámou položku „' + code + '“ v tématu ' + plainName(section.name) + ', proto se zobrazuje ' + fallback.name + '.', 'The link contains an unknown item “' + code + '” in the topic ' + plainName(section.name) + ', so ' + fallback.name + ' is shown instead.'));
      } else {
        params.delete('ukazatel');
        for (const key of ['strana', 'prijmy', 'vydaje']) params.delete(key);
        changed = true;
        messages.push(L('Odkaz obsahuje neznámý ukazatel „' + wanted + '“, proto se zobrazuje výchozí veřejný dluh v % HDP.', 'The link contains an unknown indicator “' + wanted + '”, so public debt as % of GDP is shown by default.'));
      }
    }
    // Kniha: neplatný rok, strana, měřítko nebo kód položky se z adresy odstraní s upozorněním.
    if (view === 'kniha') {
      const year = params.get('rok');
      if (year && !db.years.includes(year)) {
        params.delete('rok');
        changed = true;
        messages.push(L('Rok „' + year + '“ v datech není (data začínají rokem ' + db.years[0] + '), proto se zobrazuje nejnovější rok s údaji.', 'The year “' + year + '” is not in the data (which starts in ' + db.years[0] + '), so the latest year with data is shown.'));
      }
      const side = params.get('strana');
      if (side && side !== 'TE') {
        if (side.toUpperCase() === 'TE') params.set('strana', 'TE');
        else params.delete('strana');
        changed = true;
      }
      const scale = params.get('kniha-meritko');
      if (scale && !['hdp', 'obyvatel', 'eur'].includes(scale)) { params.delete('kniha-meritko'); changed = true; }
      for (const section of db.sections.filter((s) => !s.indicatorTopic && params.has(s.id))) {
        const code = params.get(section.id);
        const row = section.rows.find((r) => r.code.toLowerCase() === code.toLowerCase());
        if (row && row.code !== code) { params.set(section.id, row.code); changed = true; }
        else if (!row) {
          params.delete(section.id);
          changed = true;
          messages.push(L('Položka „' + code + '“ do části ' + plainName(section.name) + ' nepatří, proto se zobrazuje celek.', 'The item “' + code + '” does not belong to ' + plainName(section.name) + ', so the total is shown.'));
        }
      }
    }
    if (changed) StatNavigace.opravAdresu(params);
    completeLink(messages.length > 0);
    if (messages.length) StatNavigace.upozorni(warning, messages);
  }

  // Chybějící stát a ukazatel se bez nového kroku v historii dopíšou do adresy, aby krok zpět
  // vrátil to, co bylo vidět. Ukazatel se bere naposledy zobrazený v této kartě prohlížeče.
  function completeLink(repaired) {
    const {view, params} = route();
    if (view === 'tabulky' && params.get('tabulka') !== 'ukazatele') return;
    let changed = false;
    if (!params.has('stat')) {
      params.set('stat', StatNavigace.vychoziStat(db.countries).code);
      changed = true;
    }
    if (!repaired && ['srovnani', 'mapa', 'vyvoj'].includes(view) && startsWithDebt(params)) {
      const last = StatNavigace.posledniUkazatel();
      const [id, code] = (last || '').split('.');
      if (db.sections.some((s) => s.id === id && !s.country && s.rows.some((r) => r.parent && r.code === code))) {
        params.set('ukazatel', last);
        changed = true;
      }
    }
    if (!changed) return;
    params.delete('zobrazeni');
    StatNavigace.opravAdresu(new URLSearchParams([['zobrazeni', view], ...params]));
  }

  // Odkaz z menu nese jen parametry, kterým cílový pohled rozumí (žádné zbytky jiných pohledů).
  const bookKeys = ['stat', 'rok', 'strana', 'kniha-meritko', 'vydaje-podle', 'podoba'];
  const budgetTableKeys = ['stat', 'rok', 'mena', 'cleneni', 'skupina', 'rozpis-od', 'rozpis-do', 'rozpis-sloupec'];
  const chartKeys = ['stat', 'porovnat', 'rok', 'ukazatel', 'zaklad', 'strana', 'prijmy', 'vydaje'];
  function tidyLink(link, target, view) {
    if (target === view) return link;
    const params = new URLSearchParams(link.slice(1));
    const topicTable = target === 'tabulky' && params.get('tabulka') === 'ukazatele';
    const keep = target === 'kniha' ? bookKeys : target === 'tabulky' ? (topicTable ? ['stat', 'rok', 'tabulka', 'ukazatel'] : budgetTableKeys) :
      target === 'vyvoj' ? [...chartKeys, 'rada', 'od', 'do'] :
      ['srovnani', 'mapa'].includes(view) ? null : [...chartKeys, 'typ'];
    if (!keep) {
      // Mezi srovnáním a mapou zůstává nastavení mapy; řady patří jen časovým řadám.
      for (const key of ['rada', 'od', 'do']) params.delete(key);
    } else for (const key of [...params.keys()]) if (key !== 'zobrazeni' && !keep.includes(key)) params.delete(key);
    params.delete('zobrazeni');
    return params.size ? '#zobrazeni=' + target + '&' + params : '#' + target;
  }

  // Název záložky, odkaz na kartu státu v menu a řádek Kam dál pod výběrem státu.
  function contextLinks({view, params, topicTable, inChart, country, year}) {
    const viewName = financeViews.get(view).join(' ');
    const section = inChart && db.sections.find((s) => s.id === el('compare-section').value);
    const row = section && indicator(section, el('compare-item').value);
    const peer = db.countries.find((c) => c.code === params.get('porovnat') && c !== country) || null;
    const countries = [country, peer].filter(Boolean).map((c) => c.name).join(L(' a ', ' and '));
    const parts = topicTable ? [row?.name, L('Tabulka ukazatele', 'Indicator table')] :
      inChart ? [row?.name, view === 'mapa' ? !el('compare-year').closest('label').hidden && el('compare-year').value : countries, viewName] :
      view === 'kniha' ? [country && country.name + ' ' + year, viewName] :
      [country ? country.name + ' ' + year : L('Všechny státy ', 'All countries ') + year, viewName];
    document.title = [...parts, L('Statistiky · matous.space', 'Statistics · matous.space')].filter(Boolean).join(' · ');

    const cards = el('cards-link');
    const cardParams = new URLSearchParams();
    if (country) cardParams.set('stat', country.code);
    if (peer && view !== 'kniha') cardParams.set('porovnat', peer.code);
    if (section?.indicatorTopic) cardParams.set('tema', section.id);
    const cardsBase = cards.href.split('#')[0];
    cards.href = cardsBase + (cardParams.size ? '#' + cardParams : '');

    const next = el('country-next');
    next.hidden = !inChart || topicTable || !country || !row;
    if (next.hidden) return;
    const sep = () => styled('span', 'oddelovac', ' · ');
    const items = [];
    const cardLink = new URLSearchParams({stat:country.code});
    if (section.indicatorTopic) cardLink.set('tema', section.id);
    items.push(link(cardsBase + '#' + cardLink, L('karta státu', 'country profile')));
    if (country.hasBudget !== false) items.push(link(tidyLink(href({zobrazeni:'kniha', stat:country.code}), 'kniha', view), L('rozpočtová kniha', 'budget book')));
    const indicatorKey = section.id + '.' + row.code;
    if (view === 'vyvoj') items.push(link(tidyLink(href({zobrazeni:'srovnani', ukazatel:indicatorKey}), 'srovnani', view), L('srovnání států v tomto ukazateli', 'compare countries on this indicator')));
    else items.push(link(tidyLink(href({zobrazeni:'vyvoj', ukazatel:indicatorKey, rok:null}), 'vyvoj', view), L('časová řada tohoto ukazatele', 'time series of this indicator')));
    next.replaceChildren(node('strong', country.name + ':'), ' ', ...items.flatMap((a, i) => i ? [sep(), a] : [a]));
  }

  function downloadRows(rows, name) {
    const csvCell = (v) => {
      if (v == null) return '';
      if (typeof v === 'number') return String(Math.round(v * 1e8) / 1e8).replace('.', L(',', '.'));
      return '"' + String(v).replaceAll('"', '""') + '"';
    };
    const text = '\uFEFF' + rows.map((row) => row.map(csvCell).join(L(';', ','))).join('\r\n') + '\r\n';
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

  // Zkratky metodik (COFOG, ESSPROS…) patří do vysvětlivek, ne do nabídky témat.
  const plainName = (name) => name.replace(/\s*\((?:COFOG|ESSPROS)\)/g, '');

  function sectionOptions(select, country, topicsOnly = false, gfs = true) {
    const benefits = node('optgroup');
    const topics = node('optgroup');
    const budget = node('optgroup');
    topics.label = L('Ukazatele států', 'Country indicators');
    budget.label = L('Veřejné rozpočty', 'Public budgets');
    benefits.label = L('Sociální dávky a služby', 'Social benefits and services');
    select.replaceChildren();
    for (const section of db.sections) {
      if (select.id === 'compare-section' ? section.country : !tableSection(country, section)) continue;
      if (topicsOnly && !section.indicatorTopic || !gfs && section.profile === 'gfs') continue;
      (section.indicatorTopic ? topics : section.source.startsWith('spr_') ? benefits : budget).append(option(section.id, plainName(section.name)));
    }
    for (const group of [topics, budget, benefits]) if (group.children.length) select.append(group);
  }

  function focusTitle() {
    StatNavigace.pustPosun();
    el('view-title').focus({preventScroll:true});
    // Krok zpět vrátí stránku na uložené místo (vratPosun), nový pohled začíná nahoře.
    if (StatNavigace.ulozenyPosun() == null) window.scrollTo(0, 0);
  }

  // Posuvné obaly tabulek jdou posouvat i klávesnicí a čtečka je ohlásí jako oblast.
  function scrollRegions() {
    for (const box of document.querySelectorAll('.scroll')) {
      if (box.hasAttribute('tabindex')) continue;
      const table = box.querySelector('table');
      const name = table?.getAttribute('aria-label') || (table?.getAttribute('aria-labelledby') && el(table.getAttribute('aria-labelledby'))?.textContent) || L('Tabulka', 'Table');
      box.tabIndex = 0;
      box.setAttribute('role', 'region');
      box.setAttribute('aria-label', name.trim() + L(' (posuvná)', ' (scrollable)'));
    }
  }

  function init(data, dataStore = null) {
    if (data.schemaVersion !== 1 || !data.data?.[data.defaultYear]) throw new Error(L('Neplatný soubor dat', 'Invalid data file'));
    const topics = countryIndicators.sections(data);
    scrollRegions();
    store = dataStore;
    db = {...data, sections:[...data.sections, coverageSection, ...topics], sources:{...data.sources,...data.indicators?.sources}};
    el('table-topics').hidden = !topics.length;
    db.countries.sort((a, b) => a.name.localeCompare(b.name, locale));
    el('year').replaceChildren(...[...db.years].reverse().map((y) => option(y, y)));
    delete el('country').dataset.kind;
    el('country').replaceChildren(option('', L('Všechny státy', 'All countries')), ...db.countries.map((c) => option(c.code, c.name)));
    delete el('compare-section').dataset.group;
    delete el('compare-item').dataset.section;
    el('compare-country').replaceChildren(...db.countries.map((c) => option(c.code, c.name)));
    el('compare-peer').replaceChildren(option('', medianName), ...db.countries.map((c) => option(c.code, c.name)));
    for (const id of ['compare-section', 'compare-item']) {
      el(id).onchange = () => {
        const section = db.sections.find((s) => s.id === el('compare-section').value);
        const item = indicator(section, id === 'compare-item' ? el(id).value : null);
        const changes = {ukazatel:chartKey(section, item.code), 'poradi-od':null, 'poradi-do':null, 'poradi-hledat':null};
        newIndicator = changes.ukazatel;
        location.hash = href(changes);
      };
    }
    const fields = { year:'rok', country:'stat', unit:'mena', section:'cleneni', group:'skupina',
      'compare-year':'rok', 'compare-country':'stat', 'compare-peer':'porovnat', 'trend-year':'rok', 'compare-basis':'zaklad' };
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
        // Rok odečtu zůstane v novém období; bez roku v adrese si ho graf zvolí sám.
        const selected = route().params.get('rok');
        const rok = selected && (selected < from ? from : selected > to ? to : selected);
        location.hash = href({ od:from === trendYears.first ? null : from, do:to === trendYears.end ? null : to, rok });
      };
    }
    el('compare-fill').onchange = () => { location.hash = href({doplnit:el('compare-fill').checked ? String(fillLimit) : null}); };
    el('compare-region').replaceChildren(...[...rankList.fields.uzemi.children].map((o) => o.cloneNode(true)));
    el('compare-region').onchange = () => changeList({'poradi-uzemi':el('compare-region').value});
    el('csv').onclick = el('chart-csv').onclick = () => downloadRows(exportRows,exportName);
    render();
  }

  showView(route().view);
  el('head-share').append(StatNavigace.odkazTlacitko());
  StatNavigace.sledujPosun();
  window.addEventListener('hashchange', (event) => {
    if (StatGrafy.mapa?.zpetZDetailu?.(event)) { StatNavigace.vratPosun(); return; }
    const view = route().view, changed = activeView !== view;
    if (!changed && view === 'kniha' && !nextFocus) {
      const old = new URLSearchParams((event.oldURL.split('#')[1] || ''));
      // Fokus se vrací jen na položku, kterou změna zavřela; změna státu, roku nebo měřítka ho nechá na místě.
      const now = route().params;
      const closed = [...old.entries()].filter(([key, code]) => db?.sections.some((s) => s.id === key) && now.get(key) !== code).map(([, code]) => code);
      historyFocus = closed.length ? closed : null;
    }
    if (el('term-dialog').open) el('term-dialog').close();
    if (db) render();
    else showView(view);
    if (changed) focusTitle();
  });
  el('finance-nav').addEventListener('click', (event) => {
    const entry = event.target.closest('a[data-view]');
    if (!entry || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (entry.dataset.view === activeView) { focusTitle(); window.scrollTo(0, 0); }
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
  window.addEventListener('statgrafy:prekresli', () => { if (db && ['srovnani', 'vyvoj', 'mapa'].includes(activeView)) render(); });
  narrowScale.addEventListener('change', () => { if (db && activeView === 'srovnani') render(); });

  async function load() {
    const embedded = el('snapshot');
    if (embedded) {
      // Přenosná kopie nemá sousední stránky webu: odkazy vedou na veřejný web (chybějící prvek nevadí).
      const site = 'https://matous.space/' + L('', 'en/');
      const absolute = { brand:site, home:site + 'statistiky/', 'overview-link':site + 'statistiky/', 'cards-link':site + 'statistiky/staty/' };
      for (const [id, url] of Object.entries(absolute)) if (el(id)) el(id).href = url;
      el('raw').href = URL.createObjectURL(new Blob([embedded.textContent], { type:'application/json' }));
      init(StatJazyk.data(JSON.parse(embedded.textContent)));
      return;
    }
    const dataStore = await CountryDataStore.open();
    init(dataStore.data, dataStore);
  }

  function loadFailed(error) {
    console.error(error);
    el('view').hidden = true;
    el('status').hidden = false;
    el('status').textContent = L('Data se nepodařilo načíst. Zkontroluj připojení k internetu a zkus to znovu.', 'The data could not be loaded. Check your internet connection and try again.');
    el('status').classList.remove('stav-nacitani');
    el('status').classList.add('stav-chyba');
    el('local-file').hidden = false;
    el('retry').onclick = () => location.reload();
    el('file').onchange = async (e) => {
      try {
        const text = await e.target.files[0].text();
        el('raw').href = URL.createObjectURL(new Blob([text], { type:'application/json' }));
        init(StatJazyk.data(JSON.parse(text)));
      } catch {
        el('status').textContent = L('Vybraný soubor nemá očekávaný formát dat.', 'The selected file does not have the expected data format.');
      }
    };
  }
  el('status').hidden = false;
  // Během načítání už platí nadpis podle adresy a místo grafu se ukáže šedý obrys.
  {
    const [first, last] = financeViews.get(route().view) || [];
    if (first) { el('title-first').textContent = first; el('title-last').textContent = last; }
    el('status').classList.add('stav-nacitani');
  }
  load().catch(loadFailed);
})();
