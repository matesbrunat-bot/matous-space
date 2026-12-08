'use strict';

(() => {
  const el = (id) => document.getElementById(id);
  const twoDigits = new Intl.NumberFormat('cs-CZ', {maximumFractionDigits:2});
  const threeDigits = new Intl.NumberFormat('cs-CZ', {maximumFractionDigits:3});
  // Indices between 0 and 1 (human development, gender inequality) are published to three decimals.
  const format = {format:(v) => (Math.abs(v) < 1 && v !== 0 ? threeDigits : twoDigits).format(v)};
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

  function controls(params) {
    const data = store.data;
    const country = (code) => data.countries.find((c) => c.code === code);
    const first = country(params.get('stat')) || country('CZ') || data.countries[0];
    const candidate = country(params.get('porovnat'));
    const second = candidate && candidate.code !== first.code ? candidate : null;
    const countries = second ? [first, second] : [first];
    const topics = Object.entries(data.indicators.topics).filter(([id]) => countries.some((c) => store.index.countries[c.code][id]));
    const validTopic = (id) => topics.some(([key]) => key === id);
    const topic = [params.get('tema'), 'zdravi'].find(validTopic) || topics[0]?.[0];
    const year = data.years.includes(params.get('rok')) ? params.get('rok') : '';
    el('stat').value = first.code;
    el('porovnat').value = second?.code || '';
    for (const option of el('porovnat').options) option.disabled = option.value === first.code;
    el('tema').replaceChildren(...topics.map(([id, name]) => new Option(name, id)));
    if (topic) el('tema').value = topic;
    el('rok').options[0].text = second ? 'Poslední společný rok' : 'Poslední dostupný rok';
    el('rok').value = year;
    return {countries, topic, year};
  }

  function metricRow(metric, countries, sheets, fixedYear) {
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
    name.append(link(metric.name, '../finance/#' + params), node('small', metric.unit));
    tr.append(name);
    const entries = year ? countries.map((c) => countryIndicators.entry(store.data, c, year, metric, observationNote)) : [];
    if (entries.length === 2 && entries[0].period !== entries[1].period) name.append(node('small','Odlišná účetní období'));
    for (const [i] of countries.entries()) {
      const td = document.createElement('td');
      if (year) {
        const entry = entries[i];
        td.append(node('strong', entry.value == null ? '—' : format.format(entry.value)), node('small', entry.period));
        const details = [...entry.note.split(' · ').filter((s) => s !== entry.period), entry.scope].filter(Boolean);
        if (details.length) td.append(node('small', details.join(' · ')));
      } else {
        td.append(node('strong','—'), node('small', countries.length > 1 ? 'Bez společného roku' : 'Údaj nedostupný'));
      }
      tr.append(td);
    }
    return tr;
  }

  async function render() {
    const ticket = ++generation;
    const {countries, topic, year} = controls(new URLSearchParams(location.hash.slice(1)));
    el('country-sheet').hidden = true;
    el('card-status').hidden = false;
    el('card-status').textContent = 'Načítání datových listů…';
    try {
      const sheets = await Promise.all(countries.map((country) => store.profile(country.code, topic)));
      if (ticket !== generation) return;
      const rows = store.data.indicators.items.filter((metric) => metric.topic === topic);
      el('sheet-topic').textContent = store.data.indicators.topics[topic] || 'Ukazatele';
      const pyramid = el('card-pyramid');
      pyramid.hidden = topic !== 'vek';
      if (!pyramid.hidden) {
        const period = year || [...store.data.years].reverse().find((y) => sheets.every((sheet) => sheet.years[y]));
        renderPopulationPyramids(pyramid, countries, store.data.indicatorData[period], period, store.data.indicators.sources.WPP_AGE5);
      }
      el('sheet-columns').replaceChildren(...['Ukazatel', ...countries.map((c) => c.name)].map((s) => {
        const th = node('th', s); th.scope = 'col'; return th;
      }));
      el('sheet-rows').replaceChildren(...rows.map((metric) => metricRow(metric, countries, sheets, year)));
      const links = countries.flatMap((c) => {
        const params = new URLSearchParams({zobrazeni:'kniha', stat:c.code});
        if (year) params.set('rok', year);
        const result = [c.hasBudget === false ? node('span', c.name + ' · historické rozpočtové souhrny nedostupné') :
          link('Rozpočtová kniha · ' + c.name, '../finance/#' + params)];
        const path = store.index.countries[c.code][topic];
        if (path) result.push(link('Datový list ' + c.code + ' (JSON)', new URL(path,store.base)));
        return result;
      });
      el('sheet-links').replaceChildren(...links);
      el('country-sheet').hidden = false;
      el('card-status').hidden = rows.length > 0;
      if (!rows.length) el('card-status').textContent = 'Pro tento výběr chybějí tematické ukazatele.';
    } catch (error) {
      if (ticket === generation) failed(error);
    }
  }

  function failed(error) {
    console.error(error);
    el('card-status').hidden = false;
    const retry = node('button', 'Zkusit znovu');
    retry.onclick = () => location.reload();
    el('card-status').replaceChildren('Datový list se nepodařilo načíst. ', retry);
  }

  async function init() {
    store = await CountryDataStore.open();
    const countries = [...store.data.countries].sort((a,b) => a.name.localeCompare(b.name, 'cs'));
    for (const name of ['stat','porovnat']) {
      el(name).replaceChildren(...countries.map((c) => new Option(c.name,c.code)));
    }
    el('porovnat').prepend(new Option('Samostatná karta',''));
    el('rok').replaceChildren(new Option('', ''), ...[...store.data.years].reverse().map((y) => new Option(y,y)));
    el('card-controls').hidden = false;
    el('card-controls').onchange = () => {
      const params = new URLSearchParams();
      for (const id of ['stat','tema','porovnat','rok']) {
        if (el(id).value && !(id === 'porovnat' && el(id).value === el('stat').value)) params.set(id,el(id).value);
      }
      location.hash = params.toString();
    };
    window.addEventListener('hashchange', render);
    await render();
  }
  init().catch(failed);
})();
