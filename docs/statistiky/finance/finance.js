'use strict';

(() => {
  const el = (id) => document.getElementById(id);
  const main = 'gov_10a_main';
  const edp = 'gov_10dd_edpt1';
  const money = new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 2 });
  const share = new Intl.NumberFormat('cs-CZ', { style: 'percent', maximumFractionDigits: 2 });
  const statuses = { p: 'předběžný údaj', e: 'odhad', b: 'zlom v řadě', m: 'údaj nedostupný', c: 'důvěrný údaj' };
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

  function node(tag, text) {
    const item = document.createElement(tag);
    if (text !== undefined) item.textContent = text;
    return item;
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
    const params = new URLSearchParams(location.hash.slice(1));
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
    el('denmark').hidden = !((!country || country.code === 'DK') && ['2024', '2025'].includes(year) && db.data[year].DK?.[main]?.TR?.[unit] == null);
    const expenses = country && db.data[year][country.code][main]?.TE;
    el('fixed-euro').hidden = !(country?.currency === 'EUR' && unit === 1 && expenses?.[0] != null &&
      expenses[1] != null && Math.abs(expenses[0] - expenses[1]) > 0.11);
    exportName = 'finance-eu-' + year;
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
    const year = db.years.includes(params.get('rok')) ? params.get('rok') : db.defaultYear;
    const country = db.countries.find((c) => c.code === params.get('stat'));
    const section = db.sections.find((s) => s.id === params.get('cleneni')) || db.sections[0];
    const unit = country && params.get('mena') !== 'eur' ? 1 : 0;
    el('year').value = year;
    el('country').value = country?.code || '';
    el('section').value = section.id;
    el('unit').value = unit === 1 ? 'national' : 'eur';
    el('unit-label').hidden = el('detail').hidden = !country;
    summary(year, country, unit);
    if (country) detail(year, country, unit, section, params.get('skupina'));
    el('csv').disabled = exportRows.length < 2;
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

  function init(data) {
    if (data.schemaVersion !== 1 || !data.data?.[data.defaultYear]) throw new Error('Neplatný soubor dat');
    db = data;
    el('year').replaceChildren(...[...db.years].reverse().map((y) => option(y, y)));
    el('country').replaceChildren(option('', 'Všechny státy EU'), ...db.countries.map((c) => option(c.code, c.name)));
    const benefits = node('optgroup');
    benefits.label = 'Sociální dávky a služby (ESSPROS)';
    el('section').replaceChildren();
    for (const s of db.sections) {
      (s.source.startsWith('spr_') ? benefits : el('section')).append(option(s.id, s.name));
    }
    el('section').append(benefits);
    for (const [id, key] of Object.entries({ year:'rok', country:'stat', unit:'mena', section:'cleneni', group:'skupina' })) {
      el(id).onchange = () => {
        const changes = { [key]:el(id).value };
        if (id === 'section') changes.skupina = null;
        location.hash = href(changes);
      };
    }
    el('csv').onclick = exportCSV;
    window.onhashchange = render;
    render();
    el('status').hidden = el('local-file').hidden = true;
    el('view').hidden = false;
  }

  async function load() {
    const embedded = el('snapshot');
    if (embedded) {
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
