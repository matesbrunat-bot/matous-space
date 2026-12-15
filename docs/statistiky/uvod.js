'use strict';

// Rychlý start: výběr státu a odkazy na jeho data v jednotlivých pohledech.
// Sekce je v HTML skrytá a zobrazí se až po úspěšném načtení seznamu států.
(function () {
  const section = document.getElementById('rychly-start');
  if (!section) return;
  const base = new URL('data/v1/', document.baseURI);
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

  // Každá položka vrací odkaz, nebo důvod, proč pro daný stát není k dispozici.
  const routes = [
    {
      title:'Rozpočtová kniha',
      text:'Příjmy, výdaje a saldo vládních institucí po jednotlivých položkách.',
      missing:(c) => c.hasBudget === false && 'Zdroj pro tento stát nezveřejnil historické rozpočtové souhrny.',
      href:(c) => 'finance/' + hash({zobrazeni:'kniha', stat:c.code})
    },
    {
      title:'Srovnání států',
      text:'Žebříček států podle hrubého veřejného dluhu v\u00a0%\u00a0HDP s vyznačeným vybraným státem.',
      missing:(c) => !c.topics.dluh && 'Pro tento stát chybí údaj o veřejném dluhu.',
      href:(c) => 'finance/' + hash({zobrazeni:'srovnani', ukazatel:'dluh.dluh-hdp', stat:c.code, typ:'poradi'})
    },
    {
      title:'Mapa světa',
      text:'Veřejný dluh v\u00a0%\u00a0HDP na mapě světa, vybraný stát je zvýrazněný.',
      missing:(c) => !c.topics.dluh && 'Pro tento stát chybí údaj o veřejném dluhu.',
      href:(c) => 'finance/' + hash({zobrazeni:'mapa', ukazatel:'dluh.dluh-hdp', stat:c.code})
    },
    {
      title:'Časové řady',
      text:'Vývoj hrubého veřejného dluhu v\u00a0%\u00a0HDP od roku 2015 ve srovnání s mediánem EU27.',
      missing:(c) => !c.topics.dluh && 'Pro tento stát chybí řada veřejného dluhu.',
      href:(c) => 'finance/' + hash({zobrazeni:'vyvoj', ukazatel:'dluh.dluh-hdp', stat:c.code})
    },
    {
      title:'Datové tabulky',
      text:'Všechny položky rozpočtu státu v tabulce s podíly a exportem do CSV.',
      missing:(c) => c.hasBudget === false && 'Zdroj pro tento stát nezveřejnil historické rozpočtové souhrny.',
      href:(c) => 'finance/' + hash({zobrazeni:'tabulky', stat:c.code})
    },
    {
      title:'Karty států',
      text:'Všechny tematické ukazatele státu na jedné stránce včetně věkové pyramidy.',
      href:(c) => 'staty/' + hash({stat:c.code})
    }
  ];

  function render(list, country) {
    list.replaceChildren(...routes.map((route) => {
      const li = node('li');
      const reason = route.missing && route.missing(country);
      if (reason) {
        li.className = 'rs-off';
        li.append(node('strong', route.title), node('span', reason));
      } else {
        const a = node('a');
        a.href = route.href(country);
        a.append(node('strong', route.title), node('span', route.text));
        li.append(a);
      }
      return li;
    }));
  }

  // Menu a nadpisy způsobů procházení vedou na zvolený stát. Stát Česko je výchozí, proto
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

  // Datum sestavení dat (index.json → generated) jako čtvrtá položka v pruhu s čísly.
  function showGenerated(date) {
    const list = document.querySelector('.uvod-metriky');
    const [y, m, d] = String(date || '').split('-');
    if (!list || !d || document.getElementById('uvod-sestaveno')) return;
    const item = node('div');
    item.id = 'uvod-sestaveno';
    item.append(node('dt', 'Data sestavena'), node('dd', Number(d) + '. ' + Number(m) + '. ' + y));
    list.append(item);
  }

  async function init() {
    const shared = window.statistikyIndex ||= fetch(new URL('index.json', base), {cache:'no-cache'})
      .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
    const index = await shared.catch((e) => { window.statistikyIndex = null; throw e; });
    if (!index.countries || !(index.countryList || index.catalog)) throw new Error('Neplatný index dat');
    // Malý seznam států (kód, název, rozpočet); starší vydání ho nemají, pak stačí katalog.
    showGenerated(index.generated);
    const names = index.countryList ? await json(index.countryList) : (await json(index.catalog)).countries;
    const countries = names
      .filter((c) => index.countries[c.code])
      .map((c) => ({...c, topics:index.countries[c.code]}))
      .sort((a, b) => a.name.localeCompare(b.name, 'cs'));
    if (!countries.length) throw new Error('Prázdný seznam států');

    const select = node('select');
    select.id = 'rychly-start-stat';
    select.append(...countries.map((c) => new Option(c.name, c.code)));
    // Výchozí je naposledy zvolený stát (navigace.js), při první návštěvě Česko.
    const remembered = window.StatNavigace?.najdiStat(countries, StatNavigace.posledniStat());
    select.value = remembered ? remembered.code : countries.some((c) => c.code === fallback) ? fallback : countries[0].code;
    const label = node('label', 'Stát');
    label.htmlFor = select.id;
    const pick = node('span', null, 'pick');
    pick.append(select);
    const field = node('div', null, 'rs-field');
    field.append(label, pick);

    const list = node('ul', null, 'rs-links');
    list.id = 'rychly-start-odkazy';
    const update = () => {
      const country = countries.find((c) => c.code === select.value) || countries[0];
      render(list, country);
      menuLinks(country);
    };
    select.addEventListener('change', () => {
      window.StatNavigace?.ulozStat(select.value);
      update();
    });

    const title = node('h2', 'Začít u státu');
    title.id = 'rychly-start-title';
    const head = node('div', null, 'rs-head');
    head.append(title, node('p', 'Vyber stát a otevři jeho data ve způsobu procházení, který potřebuješ.'), field);
    section.replaceChildren(head, list);
    update();
    // Rychlý start je hned pod úvodem, aby byl výběr státu vidět na první obrazovce.
    document.querySelector('.zpusoby')?.before(section);
    section.hidden = false;
  }

  init().catch(() => { section.hidden = true; });
})();
