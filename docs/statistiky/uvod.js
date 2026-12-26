'use strict';

// Rychlý start: výběr státu a odkazy na jeho data v jednotlivých pohledech.
// Sekce i s odkazy na Česko stojí v HTML na svém místě, aby se stránka po načtení neposunula.
// Seznam států se doplní po načtení; když se nenačte, výběr zůstane skrytý.
(function () {
  const section = document.getElementById('rychly-start');
  if (!section) return;
  const {L, locale, english} = StatJazyk;
  const base = new URL('data/v1/', StatJazyk.koren);
  const fallback = 'CZ';

  function node(tag, text, className) {
    const n = document.createElement(tag);
    if (text != null) n.textContent = text;
    if (className) n.className = className;
    return n;
  }

  async function json(path) {
    const response = await fetch(new URL(path, base));
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return response.json();
  }

  const hash = (params) => '#' + new URLSearchParams(params);

  // Odkazy ve stejném pořadí jako dlaždice v HTML, nebo důvod, proč pro daný stát nejsou k dispozici.
  const bezRozpoctu = (c) => c.hasBudget === false && L('Zdroj pro tento stát nezveřejnil historické rozpočtové souhrny.', 'The source has not published historical budget aggregates for this country.');
  const routes = [
    {missing:bezRozpoctu, href:(c) => 'finance/' + hash({zobrazeni:'kniha', stat:c.code})},
    {missing:(c) => !c.topics.dluh && L('Pro tento stát chybí údaj o veřejném dluhu.', 'There is no public debt data for this country.'),
      href:(c) => 'finance/' + hash({zobrazeni:'srovnani', ukazatel:'dluh.dluh-hdp', stat:c.code, typ:'poradi'})},
    {missing:(c) => !c.topics.dluh && L('Pro tento stát chybí údaj o veřejném dluhu.', 'There is no public debt data for this country.'),
      href:(c) => 'finance/' + hash({zobrazeni:'mapa', ukazatel:'dluh.dluh-hdp', stat:c.code})},
    {missing:(c) => !c.topics.dluh && L('Pro tento stát chybí řada veřejného dluhu.', 'There is no public debt series for this country.'),
      href:(c) => 'finance/' + hash({zobrazeni:'vyvoj', ukazatel:'dluh.dluh-hdp', stat:c.code})},
    {missing:bezRozpoctu, href:(c) => 'finance/' + hash({zobrazeni:'tabulky', stat:c.code})},
    {href:(c) => 'staty/' + hash({stat:c.code})}
  ];
  const list = document.getElementById('rychly-start-odkazy');
  const tiles = [...list.children].map((li) => [...li.querySelectorAll('strong, span')].map((n) => n.textContent));

  function render(country) {
    list.replaceChildren(...routes.map((route, i) => {
      const [title, text] = tiles[i];
      const li = node('li');
      const reason = route.missing && route.missing(country);
      if (reason) {
        li.className = 'rs-off';
        li.append(node('strong', title), node('span', reason));
      } else {
        const a = node('a');
        a.href = route.href(country);
        a.append(node('strong', title), node('span', text));
        li.append(a);
      }
      return li;
    }));
  }

  // Menu vede na zvolený stát. Stát Česko je výchozí, proto
  // ho odkazy nenesou a adresy zůstávají krátké.
  function menuLinks(country) {
    const stat = country.code === fallback && !window.StatNavigace?.posledniStat() ? null : country.code;
    for (const a of document.querySelectorAll('a[data-view]')) {
      a.dataset.base ||= a.getAttribute('href');
      a.href = stat ? 'finance/' + hash({zobrazeni:a.dataset.view, stat}) : a.dataset.base;
    }
    const cards = document.getElementById('cards-link');
    if (cards) cards.href = 'staty/' + (stat ? hash({stat}) : '');
  }

  // Datum sestavení dat (index.json → generated) v pruhu s čísly.
  function showGenerated(date) {
    const [y, m, d] = String(date || '').split('-');
    const field = document.querySelector('#uvod-sestaveno dd');
    if (field && d) field.textContent = english ? new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(locale, {day:'numeric', month:'short', year:'numeric', timeZone:'UTC'}) : Number(d) + '. ' + Number(m) + '. ' + y;
  }

  async function init() {
    const shared = window.statistikyIndex ||= fetch(new URL('index.json', base), {cache:'no-cache'})
      .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
    const index = await shared.catch((e) => { window.statistikyIndex = null; throw e; });
    if (!index.countries || !(index.countryList || index.catalog)) throw new Error('Neplatný index dat');
    // Malý seznam států (kód, název, rozpočet); starší vydání ho nemají, pak stačí katalog.
    showGenerated(index.generated);
    const names = StatJazyk.data(index.countryList ? await json(index.countryList) : (await json(index.catalog)).countries);
    const countries = names
      .filter((c) => index.countries[c.code])
      .map((c) => ({...c, topics:index.countries[c.code]}))
      .sort((a, b) => a.name.localeCompare(b.name, locale));
    if (!countries.length) throw new Error('Prázdný seznam států');

    select.append(...countries.map((c) => new Option(c.name, c.code)));
    // Výchozí je naposledy zvolený stát (navigace.js), při první návštěvě Česko.
    const remembered = window.StatNavigace?.najdiStat(countries, StatNavigace.posledniStat());
    select.value = remembered ? remembered.code : countries.some((c) => c.code === fallback) ? fallback : countries[0].code;
    const update = () => {
      StatVyber.pripoj(select, L('Stát', 'Country'));
      const country = countries.find((c) => c.code === select.value) || countries[0];
      render(country);
      menuLinks(country);
    };
    select.addEventListener('change', () => {
      window.StatNavigace?.ulozStat(select.value);
      update();
      window.dispatchEvent(new CustomEvent('statistiky:stat', {detail:select.value}));
    });

    update();
    field.classList.remove('rs-nacita');
  }

  // Naposledy zvolený stát platí v odkazech hned, ještě než se načte seznam států.
  const select = document.getElementById('rychly-start-stat');
  const field = document.getElementById('rychly-start-pole');
  const posledni = window.StatNavigace?.posledniStat();
  if (posledni) render({code:posledni, topics:{dluh:true}});
  init().catch(() => {});

  // Otevřené Ukázky grafů zůstanou otevřené po obnovení a po kroku zpět (ke kroku historie, jako posun stránky).
  const ukazky = document.getElementById('ukazky-grafu');
  const uloz = () => { try { history.replaceState({...history.state, ukazky:ukazky.open}, ''); } catch {} };
  if (history.state?.ukazky) ukazky.open = true;
  ukazky.addEventListener('toggle', uloz);
  // Změna nastavení grafu dole založí nový krok bez uloženého stavu, proto se zapíše i při odchodu na ukázku.
  ukazky.addEventListener('click', (e) => { if (e.target.closest('a')) uloz(); });
})();
