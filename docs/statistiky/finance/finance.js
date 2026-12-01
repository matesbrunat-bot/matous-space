'use strict';

(() => {
  const el = (id) => document.getElementById(id);
  const main = 'gov_10a_main';
  const edp = 'gov_10dd_edpt1';
  const money = new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 2 });
  const share = new Intl.NumberFormat('cs-CZ', { style: 'percent', maximumFractionDigits: 2 });
  const tenths = new Intl.NumberFormat('cs-CZ', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const narrow = window.matchMedia('(max-width: 40rem)');
  const statuses = { p: 'předběžný údaj', e: 'odhad', b: 'zlom v řadě', m: 'údaj nedostupný', c: 'důvěrný údaj',
    d: 'odlišná definice', f: 'prognóza', i: 'viz metadata', n: 'nevýznamná hodnota', r: 'revidovaný údaj',
    s: 'odhad Eurostatu', u: 'nízká spolehlivost', z: 'nepoužije se' };
  const descriptions = {
    prijmy: 'Příjmy vládních institucí podle druhu transakce. Základem podílu jsou celkové veřejné příjmy.',
    vydaje: 'Výdaje podle druhu transakce, například mzdy, nákupy, úroky nebo investice. Základem podílu jsou celkové veřejné výdaje v hlavních účtech.',
    dane: 'Daňové příjmy a sociální příspěvky. Základ zahrnuje i imputované příspěvky a odečítá předepsané, pravděpodobně nedobytné částky.',
    ucel: 'Účel veřejných výdajů podle klasifikace COFOG. Podíly vycházejí z celku této tabulky. Eurostat může její částky revidovat v jiném termínu než hlavní účty.',
  };
  const socialDefinition = 'Dávky a služby podle ESSPROS zahrnují i některé nestátní systémy. Základem podílu jsou všechny dávky dané oblasti ve stejné zemi a roce.';
  let db;
  let exportRows = [];
  let exportName = '';
  let nextFocus;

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
      const th = node('th', name);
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

  function percentage(value) {
    if (value == null) return '—';
    if (value > 0 && value < 0.0001) return '< 0,01 %';
    if (value < 0 && value > -0.0001) return '> −0,01 %';
    return share.format(value);
  }

  function flag(raw) {
    return Array.from(raw || '').filter((c) => c.trim()).map((c) => statuses[c] || c).join(', ');
  }

  function link(href, label) {
    const a = node('a', label);
    a.href = href;
    return a;
  }

  function href(changes) {
    const params = new URLSearchParams(location.hash.includes('=') ? location.hash.slice(1) : '');
    for (const [key, val] of Object.entries(changes)) {
      if (val) params.set(key, val);
      else params.delete(key);
    }
    return '#' + params.toString();
  }

  function sourceLine(section) {
    const meta = db.sources[section.source];
    const date = meta.updated.slice(0, 10).split('-').reverse().join('. ');
    el('source').replaceChildren('Aktualizace zdroje ' + date + ' · ',
      link(meta.url, 'Tabulka Eurostatu'), ' · ', link(meta.metadata, 'Metodika'), ' · ', link(meta.query, 'Dotaz API'));
  }

  const shortNames = { TR:'Příjmy', TE:'Výdaje', P2:'Mezispotřeba', P11_P12_P131:'Produkce a platby za netržní produkci' };
  const shortName = (row) => shortNames[row.code] || row.name;
  const decimal = (n) => n == null ? '—' : tenths.format(n).replace('-', '−');
  const billions = (n) => n == null ? '—' : decimal(n / 1000);

  function bookLink(changes, label, focus) {
    const a = link(href({ zobrazeni:'kniha', ...changes }), label);
    if (focus) a.dataset.focus = focus;
    return a;
  }

  const defaultIndicators = { prijmy:'D211REC', vydaje:'D1PAY', ucel:'GF07', dane:'D211' };
  const chartBases = {
    prijmy:'Podíl na celkových veřejných příjmech',
    vydaje:'Podíl na celkových veřejných výdajích',
    ucel:'Podíl na celkových veřejných výdajích podle COFOG',
    dane:'Podíl na daních a čistých sociálních příspěvcích po odpočtu nedobytných částek'
  };
  const chartPercent = (value) => value == null ? '—' : percentage(value / 100);
  const smallDifference = new Intl.NumberFormat('cs-CZ', { maximumSignificantDigits: 2 });
  const scaleNumber = new Intl.NumberFormat('cs-CZ', { maximumSignificantDigits: 5 });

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
      const cells = db.data[year][country.code]?.[section.source] || {};
      const part = cells[item.code], total = cells[section.root];
      const fraction = ratio(part?.[1], total?.[1]);
      const reason = part?.[1] == null ? 'Chybí částka položky' : total?.[1] == null ? 'Chybí celková částka' : total[1] === 0 ? 'Nulový základ' : '';
      const notes = new Set([reason, flag(part?.[3]), flag(total?.[3])].filter(Boolean));
      return { country, value:fraction == null ? null : fraction * 100, note:[...notes].join(' · ') };
    }).sort((a, b) => {
      if (a.value == null) return b.value == null ? 0 : 1;
      return b.value == null ? -1 : b.value - a.value;
    });
  }

  // Both bars and the country marks share a single, zero-based percentage scale.
  function drawScale(rows, first, reference, peerCode, median) {
    const minimum = Math.min(0, rows[rows.length - 1].value);
    const maximum = Math.max(0, rows[0].value);
    const roughStep = (maximum - minimum || 1) / (narrow.matches ? 3 : 6);
    const magnitude = 10 ** Math.floor(Math.log10(roughStep));
    const step = [1, 2, 5, 10].find((n) => n * magnitude >= roughStep) * magnitude;
    const lowTick = Math.floor(minimum / step);
    const highTick = Math.max(lowTick + 1, Math.ceil(maximum / step));
    const count = highTick - lowTick;
    const position = (value) => 100 * (value / step - lowTick) / count;
    const scale = el('compare-scale');
    scale.style.setProperty('--step', 100 / count + '%');
    scale.style.setProperty('--median', position(median) + '%');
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
    const ordered = rows.slice().reverse();
    const entry = ordered.find((entry) => entry.country.code === peerCode) ||
      ordered.find((entry) => entry.country.code !== first.country.code);
    for (const {country, value, note} of ordered) {
      const current = country.code === first.country.code;
      const id = 'compare-spot-' + country.code;
      const tick = current ? node('span') : bookLink({ porovnat:country.code }, '', id);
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
        tick.setAttribute('aria-label', [country.name, chartPercent(value), note].filter(Boolean).join(' · '));
      }
      ticks.append(tick);
    }
    el('compare-distribution').replaceChildren(ticks);
    const labels = document.createDocumentFragment();
    for (let i = lowTick; i <= highTick; i++) {
      const label = node('span', scaleNumber.format(i * step) + ' %');
      label.style.left = (i - lowTick) * 100 / count + '%';
      labels.append(label);
    }
    el('compare-axis').replaceChildren(labels);
  }

  function ranking(rows, primaryCode, peerCode) {
    const body = document.createDocumentFragment();
    let place = 0;
    rows.forEach(({country, value, note}, index) => {
      const tr = node('tr');
      const isPrimary = country.code === primaryCode;
      if (isPrimary) tr.className = 'rank-primary';
      if (country.code === peerCode) tr.className = 'rank-peer';
      if (index === 0 || value !== rows[index - 1].value) place = index + 1;
      const state = node('th');
      state.scope = 'row';
      if (isPrimary || value == null) {
        state.textContent = country.name;
      } else {
        const id = 'rank-' + country.code;
        const compare = bookLink({ porovnat:country.code }, country.name, id);
        compare.id = id;
        compare.setAttribute('aria-label', 'Porovnat s vybraným státem · ' + country.name);
        state.append(compare);
      }
      tr.append(node('td', value == null ? '—' : place + '.'), state, node('td', chartPercent(value)), node('td', note));
      body.append(tr);
    });
    el('compare-ranking').replaceChildren(body);
  }

  function renderComparison(year, country, params) {
    const [requestedSection, requestedItem] = (params.get('ukazatel') || '').split('.');
    const activeSide = params.get('strana') === 'TE' ? 'vydaje' : 'prijmy';
    const section = db.sections.find((s) => s.id === requestedSection) ||
      db.sections.find((s) => s.id === (params.has('vydaje') && !params.has('prijmy') ? 'vydaje' : activeSide));
    const row = indicator(section, requestedSection === section.id ? requestedItem : params.get(section.id));
    const rows = countryShares(year, section, row);
    const available = rows.filter((entry) => entry.value != null);
    const n = available.length, mid = Math.floor(n / 2);
    const median = n === 0 ? null : (available[mid].value + available[Math.floor((n - 1) / 2)].value) / 2;
    const primary = rows.find((entry) => entry.country.code === country.code);
    const peer = rows.find((entry) => entry.country.code !== country.code && entry.country.code === params.get('porovnat'));
    const reference = peer ? peer.value : median;
    const referenceName = peer ? peer.country.name : 'Medián států';
    const selector = el('compare-peer');
    for (const o of selector.options) o.disabled = o.value === country.code;
    selector.value = peer?.country.code || '';
    el('compare-year').value = year;
    el('compare-country').value = country.code;
    el('compare-section').value = section.id;
    itemOptions(el('compare-item'), section);
    el('compare-item').value = row.code;
    el('compare-coverage').textContent = 'Údaje za ' + n + ' z ' + rows.length + ' států';
    el('compare-metric').textContent = indicatorName(section, row);
    el('compare-unit').textContent = chartBases[section.id] || 'Podíl na všech dávkách a službách v oblasti „' + section.name + '“ (ESSPROS)';
    el('compare-peer-name').textContent = referenceName;
    el('compare-primary-value').textContent = chartPercent(primary.value);
    el('compare-peer-value').textContent = chartPercent(reference);
    el('compare-primary-value').title = primary.note;
    el('compare-peer-value').title = peer?.note || '';
    el('compare-difference-label').textContent = country.name + ' − ' + (peer ? referenceName : 'medián států');
    const gap = el('compare-difference');
    if (primary.value == null || reference == null) {
      gap.textContent = '—';
    } else {
      const delta = primary.value - reference, absolute = Math.abs(delta);
      const formatted = absolute > 0 && absolute < .01 ? smallDifference.format(absolute) : money.format(absolute);
      gap.replaceChildren((delta > 0 ? '+' : delta < 0 ? '−' : '') + formatted + ' ', node('small', 'p. b.'));
    }
    el('compare-scale').hidden = n === 0;
    if (n) drawScale(available, primary, reference, peer?.country.code, median);
    else {
      el('compare-distribution').replaceChildren();
      el('compare-axis').replaceChildren();
    }
    const note = el('compare-note');
    const missing = [primary, peer].filter((entry) => entry && entry.value == null);
    note.textContent = n ? missing.map((entry) => entry.country.name + ' · ' + entry.note).join(' / ') :
      'Eurostat pro tuto položku v roce ' + year + ' neuvádí žádný srovnatelný podíl.';
    note.hidden = !note.textContent;
    ranking(rows, country.code, peer?.country.code);
    const source = el('compare-source');
    source.href = db.sources[section.source].url;
    source.textContent = 'Eurostat · ' + (section.id === 'ucel' ? 'COFOG' : section.source.startsWith('spr_') ? 'ESSPROS' : 'ESA 2010');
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

  function renderLeaf(section, params, accounts, currency) {
    const key = section.id, pageKey = key + '-strana';
    const current = section.rows.find((row) => row.code === params.get(key)) || section.rows.find((row) => row.code === section.root);
    const obs = accounts[current.code], amount = obs?.[1];
    const children = sortedChildren(section, current.code, accounts);
    const pageSize = narrow.matches ? 7 : 3;
    const pageCount = Math.ceil(children.length / pageSize);
    const requestedPage = Number(params.get(pageKey));
    const page = Math.max(1, Math.min(Number.isInteger(requestedPage) ? requestedPage : 1, pageCount));
    const start = (page - 1) * pageSize;
    const leaf = el(section.root);
    const heading = styled('div', 'leaf-heading');
    heading.append(node('h2', current.parent ? shortName(current) : current.name), styled('span', 'mono account-code', current.code));
    const total = styled('div', 'amount');
    total.append(node('strong', billions(amount)), styled('small', 'mono', 'mld. ' + currency));
    total.title = reportAmount(obs, currency);
    if (obs?.[3] && amount != null) total.append(styled('small', 'flag', flag(obs[3])));
    const head = styled('div', 'branch-head');
    if (current.parent) {
      const parent = section.rows.find((row) => row.code === current.parent);
      const siblings = sortedChildren(section, parent.code, accounts);
      const parentPage = 1 + Math.floor(siblings.findIndex((row) => row.code === current.code) / pageSize);
      const back = bookLink({ [key]:parent.code === section.root ? null : parent.code, [pageKey]:parentPage > 1 ? parentPage : null, ukazatel:chartKey(section, parent.code) },
        'Zpět · ' + shortName(parent), 'item-' + current.code);
      back.id = 'back-' + section.root;
      head.append(back);
    } else {
      head.append(node('span', 'Položka · podíl z celku'));
    }
    head.append(node('span', children.length ? 'mld. ' + currency : 'Detail položky'));
    const rows = styled('div', 'book-rows');
    for (const child of children.slice(start, start + pageSize)) {
      const childObs = accounts[child.code], childAmount = childObs?.[1];
      const fraction = ratio(childAmount, amount);
      const row = bookLink({ [key]:child.code, [pageKey]:null, ukazatel:chartKey(section, child.code) }, '', 'back-' + section.root);
      row.className = 'ledger-row';
      row.id = 'item-' + child.code;
      row.title = child.name + ' · ' + reportAmount(childObs, currency);
      const left = styled('span', 'row-main');
      const part = styled('span', 'row-share');
      const track = styled('span', 'mini-rule');
      track.setAttribute('aria-hidden', 'true');
      const bar = node('i');
      bar.style.width = Math.min(100, Math.abs(fraction || 0) * 100) + '%';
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
    const nav = styled('div', 'leaf-nav');
    if (children.length) nav.append(node('span', (start + 1) + '–' + Math.min(children.length, start + pageSize) + ' z ' + children.length));
    if (pageCount > 1) {
      const pagination = styled('div', 'pagination');
      for (const step of [-1, 1]) {
        const target = page + step;
        const valid = target > 0 && target <= pageCount;
        const control = valid ? bookLink({ [pageKey]:target === 1 ? null : target }, '', 'item-' + children[(target - 1) * pageSize].code) : node('button');
        if (!valid) { control.type = 'button'; control.disabled = true; }
        control.setAttribute('aria-label', (step < 0 ? 'Předchozí položky' : 'Další položky') + ' · ' + shortName(current));
        control.append(styled('span', 'pg-icon'));
        pagination.append(control);
      }
      nav.append(pagination);
    }
    leaf.replaceChildren(heading, total, head, rows, nav);
  }

  function bookView(year, country, params) {
    const record = db.data[year][country.code], accounts = record[main] || {};
    const currency = country.currency === 'CZK' ? 'Kč' : country.currency;
    const side = params.get('strana') === 'TE' ? 'TE' : 'TR';
    el('ledger').dataset.side = side;
    for (const section of db.sections.filter((s) => s.id === 'prijmy' || s.id === 'vydaje')) {
      const tab = el('side-' + section.root);
      tab.href = href({ zobrazeni:'kniha', strana:section.root === 'TR' ? null : 'TE', ukazatel:chartKey(section, params.get(section.id)) });
      if (side === section.root) tab.setAttribute('aria-current', 'true');
      else tab.removeAttribute('aria-current');
      renderLeaf(section, params, accounts, currency);
    }
    const balanceObs = record[edp]?.B9, balance = balanceObs?.[1];
    el('balance-label').textContent = balance > 0 ? 'Přebytek · saldo EDP' : balance < 0 ? 'Schodek · saldo EDP' : 'Saldo EDP';
    el('balance-amount').textContent = (balance > 0 ? '+' : '') + billions(balance);
    el('balance-amount').title = reportAmount(balanceObs, currency);
    el('balance-unit').textContent = 'mld. ' + currency;
    const coverage = ratio(accounts.TR?.[1], accounts.TE?.[1]);
    el('coverage-label').textContent = 'Příjmy na 100 ' + currency + ' výdajů';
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
    renderComparison(year, country, params);
  }

  function summary(year, country, unit) {
    const countries = country ? [country] : db.countries;
    const currency = country && unit === 1 ? country.currency : 'EUR';
    el('heading').textContent = (country ? country.name : 'Přehled 27 států') + ' · ' + year;
    const cols = ['Stát', 'Příjmy', 'Výdaje', 'Saldo EDP'];
    header('summary-head', cols.map((label, index) => index ? label + ' (mld. ' + currency + ')' : label));
    const body = document.createDocumentFragment();
    exportRows = [['Stát', 'Kód Eurostatu', 'Rok', 'Měna', 'Příjmy (mil.)', 'Výdaje (mil.)', 'Saldo EDP (mil.)', 'Stav příjmů', 'Stav výdajů', 'Stav salda', 'Zdroj příjmů a výdajů', 'Zdroj salda']];
    for (const c of countries) {
      const record = db.data[year][c.code];
      const observations = [record[main]?.TR, record[main]?.TE, record[edp]?.B9];
      const row = node('tr');
      const th = node('th');
      th.scope = 'row';
      th.append(country ? c.name : link(href({ rok: year, stat: c.code, skupina: null }), c.name));
      row.append(th);
      for (const obs of observations) {
        const value = obs?.[unit];
        const td = node('td', number(value, 1000));
        if (value != null && obs?.[unit + 2]) {
          td.append(node('small', ' (' + flag(obs[unit + 2]) + ')'));
        }
        row.append(td);
      }
      body.append(row);
      exportRows.push([c.name, c.code, year, currency, ...observations.map((v) => v?.[unit]),
        ...observations.map((v) => v?.[unit + 2]), main, edp]);
    }
    el('summary-body').replaceChildren(body);
    exportName = 'finance-eu-' + year;
  }

  function sourceNotes(year, country, unit) {
    el('denmark').hidden = !((!country || country.code === 'DK') && ['2024', '2025'].includes(year) && db.data[year].DK?.[main]?.TR?.[unit] == null);
    const expenses = country && db.data[year][country.code][main]?.TE;
    el('fixed-euro').hidden = !(country?.currency === 'EUR' && unit === 1 && expenses?.[0] != null &&
      expenses[1] != null && Math.abs(expenses[0] - expenses[1]) > 0.11);
  }

  function detail(year, country, unit, section, selectedGroup) {
    const cells = db.data[year][country.code][section.source] || {};
    const rows = section.rows;
    const groups = rows.filter((r) => r.parent === section.root);
    const group = groups.find((r) => r.code === selectedGroup)?.code || '';
    el('group').replaceChildren(option('', 'Všechny skupiny'), ...groups.map((r) => option(r.code, r.name)));
    el('group').value = group;
    el('group-label').hidden = groups.length < 2;
    el('detail-heading').textContent = section.name;
    el('definition').textContent = (descriptions[section.id] || socialDefinition) + ' Nadřazená položka už obsahuje své podpoložky.';
    sourceLine(section);
    const available = rows.some((r) => cells[r.code]?.[unit] != null);
    el('detail-scroll').hidden = !available;
    el('unavailable').hidden = available;
    const currency = unit === 1 ? country.currency : 'EUR';
    exportName = [country.code, year, section.id, group].filter(Boolean).join('-');
    exportRows = [['Stát', 'Země (kód)', 'Rok', 'Datová sada', 'Položka (kód)', 'Nadřazený kód', 'Položka', 'Měna', 'Částka (mil.)', 'Podíl z celku (%)', 'Podíl ze skupiny (%)', 'Stav částky', 'Stav celku', 'Stav nadřazené položky']];
    if (!available) {
      const previous = [...db.years].reverse().find((y) => y < year && rows.some((r) => db.data[y][country.code]?.[section.source]?.[r.code]?.[unit] != null));
      el('unavailable').replaceChildren('Eurostat pro vybraný stát, rok a členění neposkytl částky.');
      if (previous) el('unavailable').append(' ', link(href({ rok: previous }), 'Otevřít rok ' + previous));
      el('detail-body').replaceChildren();
      return;
    }
    const attrs = new Map(rows.map((r) => [r.code, r]));
    const parents = new Set(rows.map((r) => r.parent));
    const body = document.createDocumentFragment();
    const denom = cells[section.root];
    header('detail-head', ['Položka', 'Částka (mil. ' + currency + ')', 'Podíl z celku', 'Podíl z nadřazené položky', 'Stav údajů']);
    for (const r of rows) {
      const ancestry = [];
      for (let k = r.parent; k; k = attrs.get(k).parent) ancestry.push(k);
      if (group && r.code !== group && !ancestry.includes(group)) continue;
      const obs = cells[r.code];
      const v = obs?.[unit];
      const parentObs = cells[r.parent];
      const ofTotal = ratio(v, denom?.[unit]);
      const ofParent = ratio(v, parentObs?.[unit]);
      const tr = node('tr');
      const th = node('th', r.name);
      th.scope = 'row';
      th.className = parents.has(r.code) ? 'item subtotal' : 'item';
      th.style.setProperty('--level', ancestry.length - (group ? 1 : 0));
      const code = node('span', r.code);
      code.className = 'code';
      th.append(code);
      const flags = new Set([obs?.[unit + 2], ...(v == null ? [] : [denom?.[unit + 2], parentObs?.[unit + 2]])].filter(Boolean));
      const status = node('td', [...flags].map(flag).join(' · ') || (v == null ? 'údaj nedostupný' : ''));
      status.className = 'flags';
      tr.append(th, node('td', number(v)), node('td', percentage(ofTotal)), node('td', percentage(ofParent)), status);
      body.append(tr);
      exportRows.push([country.name, country.code, year, section.source, r.code, r.parent, r.name, currency, v,
        ofTotal == null ? null : ofTotal * 100, ofParent == null ? null : ofParent * 100,
        obs?.[unit + 2], denom?.[unit + 2], parentObs?.[unit + 2]]);
    }
    el('detail-body').replaceChildren(body);
  }

  function render() {
    const params = new URLSearchParams(location.hash.slice(1));
    // Older shared links and portable files open their original table view.
    const tableLink = ['rok', 'stat', 'mena', 'cleneni', 'skupina'].some((key) => params.has(key));
    const mode = params.get('zobrazeni');
    const chartLink = location.hash === '#srovnani' || params.get('graf') === 'srovnani';
    const inBook = mode === 'kniha' || (mode !== 'tabulky' && (chartLink || (!tableLink && !el('snapshot'))));
    const year = db.years.includes(params.get('rok')) ? params.get('rok') : db.defaultYear;
    const selected = db.countries.find((c) => c.code === params.get('stat'));
    const country = selected || (inBook ? db.countries.find((c) => c.code === 'CZ') || db.countries[0] : null);
    const section = db.sections.find((s) => s.id === params.get('cleneni')) || db.sections[0];
    const unit = country && (inBook || params.get('mena') !== 'eur') ? 1 : 0;
    el('year').value = year;
    el('country').value = country?.code || '';
    el('section').value = section.id;
    el('unit').value = unit === 1 ? 'national' : 'eur';
    el('ledger').hidden = !inBook;
    el('tables').hidden = inBook;
    el('unit-label').hidden = el('detail').hidden = inBook || !country;
    el('title-first').textContent = inBook ? 'Rozpočtová' : 'Datové';
    el('title-last').textContent = inBook ? 'kniha' : 'tabulky';
    el('edition').textContent = (country ? country.name : '27 států EU') + ' / ' + year;
    el('standard').textContent = inBook ? 'Vládní instituce · ESA 2010' : 'Veřejné finance · Eurostat';
    el('switch-view').textContent = inBook ? 'Datové tabulky' : 'Rozpočtová kniha';
    el('switch-view').href = href({ zobrazeni:inBook ? 'tabulky' : 'kniha', stat:country?.code || 'CZ', rok:year });
    el('compare-jump').hidden = !inBook;
    el('compare-jump').href = href({ zobrazeni:'kniha', graf:'srovnani' });
    document.title = (inBook ? 'Rozpočtová kniha' : 'Datové tabulky') + ' · Statistiky · matous.space';
    sourceNotes(year, country, unit);
    if (inBook) {
      bookView(year, country, params);
    } else {
      summary(year, country, unit);
      if (country) detail(year, country, unit, section, params.get('skupina'));
      el('csv').disabled = exportRows.length < 2;
    }
    if (nextFocus) {
      el(nextFocus)?.focus({ preventScroll:true });
      nextFocus = null;
    }
  }

  function exportCSV() {
    const csvCell = (v) => {
      if (v == null) return '';
      if (typeof v === 'number') return String(Math.round(v * 1e8) / 1e8).replace('.', ',');
      return '"' + String(v).replaceAll('"', '""') + '"';
    };
    const text = '\uFEFF' + exportRows.map((row) => row.map(csvCell).join(';')).join('\r\n') + '\r\n';
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    const a = link(url, '');
    a.download = exportName + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function sectionOptions(select) {
    const benefits = node('optgroup');
    benefits.label = 'Sociální dávky a služby (ESSPROS)';
    select.replaceChildren();
    for (const section of db.sections) {
      (section.source.startsWith('spr_') ? benefits : select).append(option(section.id, section.name));
    }
    select.append(benefits);
  }

  function scrollToComparison() {
    el('srovnani').scrollIntoView({ block:'start' });
  }

  function init(data) {
    if (data.schemaVersion !== 1 || !data.data?.[data.defaultYear]) throw new Error('Neplatný soubor dat');
    db = data;
    el('year').replaceChildren(...[...db.years].reverse().map((y) => option(y, y)));
    el('country').replaceChildren(option('', 'Všechny státy EU'), ...db.countries.map((c) => option(c.code, c.name)));
    sectionOptions(el('section'));
    sectionOptions(el('compare-section'));
    delete el('compare-item').dataset.section;
    el('compare-year').replaceChildren(...Array.from(el('year').options, (o) => o.cloneNode(true)));
    el('compare-country').replaceChildren(...db.countries.map((c) => option(c.code, c.name)));
    el('compare-peer').replaceChildren(option('', 'Medián států'), ...db.countries.map((c) => option(c.code, c.name)));
    for (const id of ['compare-section', 'compare-item']) {
      el(id).onchange = () => {
        const section = db.sections.find((s) => s.id === el('compare-section').value);
        const item = indicator(section, id === 'compare-item' ? el(id).value : null);
        const changes = { zobrazeni:'kniha', ukazatel:chartKey(section, item.code) };
        if (section.id === 'prijmy' || section.id === 'vydaje') {
          changes[section.id] = item.code;
          changes[section.id + '-strana'] = null;
          changes.strana = section.root === 'TE' ? 'TE' : null;
        }
        location.hash = href(changes);
      };
    }
    const fields = { year:'rok', country:'stat', unit:'mena', section:'cleneni', group:'skupina',
      'compare-year':'rok', 'compare-country':'stat', 'compare-peer':'porovnat' };
    for (const [id, key] of Object.entries(fields)) {
      el(id).onchange = () => {
        const changes = { [key]:el(id).value };
        if (!el('ledger').hidden) changes.zobrazeni = id === 'country' && !el(id).value ? 'tabulky' : 'kniha';
        if (key === 'stat' && el(id).value === el('compare-peer').value) changes.porovnat = null;
        if (id === 'section') changes.skupina = null;
        location.hash = href(changes);
      };
    }
    el('csv').onclick = exportCSV;
    window.onhashchange = () => {
      render();
      if (location.hash === '#srovnani') requestAnimationFrame(scrollToComparison);
    };
    render();
    el('status').hidden = el('local-file').hidden = true;
    el('view').hidden = el('filters').hidden = false;
    if (!el('ledger').hidden && (location.hash === '#srovnani' || new URLSearchParams(location.hash.slice(1)).get('graf') === 'srovnani')) {
      requestAnimationFrame(scrollToComparison);
    }
  }

  el('compare-jump').addEventListener('click', (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const hash = el('compare-jump').hash;
    if (location.hash !== hash) history.pushState(null, '', hash);
    el('compare-title').focus({ preventScroll:true });
    scrollToComparison();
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
  el('ledger').addEventListener('click', (event) => {
    const row = event.target.closest('a[data-focus]');
    if (row && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) nextFocus = row.dataset.focus;
  });
  narrow.addEventListener('change', () => { if (db && !el('ledger').hidden) render(); });

  async function load() {
    const embedded = el('snapshot');
    if (embedded) {
      el('brand').href = 'https://matous.space/';
      el('home').href = 'https://matous.space/statistiky/';
      el('raw').href = URL.createObjectURL(new Blob([embedded.textContent], { type:'application/json' }));
      init(JSON.parse(embedded.textContent));
      return;
    }
    const response = await fetch('finance-eu.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    init(await response.json());
  }

  load().catch(() => {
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
  });
})();
