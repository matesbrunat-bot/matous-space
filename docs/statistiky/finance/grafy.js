'use strict';

function createFinanceCharts({el, node, styled, svgNode, link, href, chartValue, chartPercent, number, tickStep, download, firstPlaces}) {
  const {L} = StatJazyk;
  const labels = {poradi:L('Žebříček', 'Ranking'), mapa:L('Mapa', 'Map'), histogram:'Histogram', osa:L('Srovnávací osa', 'Comparison axis'), body:L('Bublinový graf', 'Bubble chart'),
    skladba:L('Věková skladba', 'Age structure'), pyramida:L('Věková pyramida', 'Population pyramid'), prstenec:L('Složení výdajů', 'Spending composition'), cara:L('Čáry', 'Lines'), sloupce:L('Sloupce', 'Columns')};
  const icons = {
    poradi:'M3 4h15 M3 9h11 M3 14h6', mapa:'M2 5l5-3 6 3 6-2v11l-6 3-6-3-5 2z M7 2v12 M13 5v12',
    histogram:'M2 16h18 M4 15v-5h4v5 M8 15V4h4v11 M12 15V7h4v8', osa:'M2 10h18 M5 7v6 M9 5v10 M16 6v8',
    body:'M4 13h.1 M7 9h.1 M12 12h.1 M13 6h.1 M18 3h.1', skladba:'M2 4h18v4H2z M7 4v4 M14 4v4 M2 11h18v4H2z M10 11v4 M16 11v4',
    prstenec:'M10 2a7.5 7.5 0 1 0 .1 0 M10 6a3.5 3.5 0 1 0 .1 0 M10 2v4 M14 10h3.5',
    cara:'M2 14l5-6 5 3 7-8', sloupce:'M3 16V9h3v7 M9 16V3h3v13 M15 16V6h3v10',
    pyramida:'M8 3h6 M6 7h10 M4 11h14 M2 15h18 M11 2v14'
  };
  const ageKeys = ['deti','vek-15-64','seniori'];

  // V pohledu Mapa (mapy=true) se nabízejí jen typy z rodiny map.
  // Pořadí karet v pohledu Mapa: hlavní mapa, mapy času, dva ukazatele, jiné tvary mapy; krátké názvy karet.
  const mapOrder = ['mapa', 'mapa-zmena', 'mapa-dva-roky', 'mapa-po-letech', 'bivariat', 'mapa-dlazdice', 'mapa-globus'];
  const mapShort = {'mapa-dlazdice':L('Dlaždice', 'Tiles'), bivariat:L('Dva ukazatele', 'Two indicators')};
  // Mimo pohled Mapa musí být z názvu poznat, že jde o mapu (vedle grafu „Změna“).
  const mapLong = {'mapa-zmena':L('Mapa změny', 'Change map')};
  function mapSelection(section, row, params) {
    const rank = (id) => (mapOrder.indexOf(id) + 1) || mapOrder.length + 1;
    const choices = ['mapa', ...StatGrafy.nabidka({section,row,time:false}).filter((t) => t.rodina === 'mapa' && t.id !== 'mapa').map((t) => t.id)]
      .sort((a, b) => rank(a) - rank(b));
    const selected = choices.includes(params.get('typ')) ? params.get('typ') : 'mapa';
    return {selected, choices, key:'typ', standard:'mapa'};
  }

  function selection(section, row, params, time, mapy) {
    if (mapy && !time) return mapSelection(section, row, params);
    const choices = time ? ['cara','sloupce'] : ['poradi','mapa','histogram','osa'];
    const age = ageKeys.includes(row.code);
    if (!time && row.unit) choices.push('body');
    if (!time && age) choices.unshift('skladba');
    if (!time && section.id === 'vek') choices.unshift('pyramida');
    if (!time && section.id === 'ucel') choices.unshift('prstenec');
    for (const t of StatGrafy.nabidka({section,row,time,naPrvnim:time && firstPlaces ? firstPlaces(row) : 0})) if (!choices.includes(t.id)) choices.push(t.id);
    const standard = time ? 'cara' : 'poradi';
    const key = time ? 'rada' : 'typ';
    const selected = choices.includes(params.get(key)) ? params.get(key) : standard;
    // Graf vhodný právě pro tento ukazatel stojí v hlavní nabídce hned za žebříčkem.
    const vhodny = time ? null : section.id === 'vek' ? 'pyramida' : age ? 'skladba' : row.code === 'uroky-prijmy' ? 'body' : !row.unit ? 'osa' : null;
    return {selected, choices, key, standard, vhodny};
  }

  const moreGroups = [
    [L('Porovnat státy', 'Compare countries'), ['poradi','mapa','histogram','roj','krabice','osa','mapa-dlazdice','mapa-globus']],
    [L('Vývoj a změna', 'Trends and change'), ['cara','sloupce','nasobky','poradi-cas','teplo','vejir','rozklad','zmena','svah','mapa-zmena','mapa-dva-roky','mapa-po-letech']],
    [L('Složení', 'Composition'), ['prstenec','skladba-cas','vodopad','pyramida','skladba','trojuhelnik','marimekko']],
    [L('Více ukazatelů najednou', 'Several indicators at once'), ['body','trajektorie','matice','paralelni','bivariat','profil','cile']]
  ];
  // Poslední volba typu grafu: nabídka se po doběhnutí líně načtených modulů překreslí (refreshMenu).
  let lastChoice = null, missing = null;
  function choose(section, row, params, time, table, mapy) {
    lastChoice = [section, row, params, time, table, mapy];
    missing = null;
    const nav = el('chart-types');
    nav.hidden = table;
    if (table) return '';
    const {selected, choices, key, standard, vhodny} = selection(section,row,params,time,mapy);
    missing = StatGrafy.moduly && !StatGrafy.moduly.pripraveno(selected) ? selected : null;
    const focused = nav.contains(document.activeElement) && document.activeElement.closest('a')?.dataset.type;
    // Hlavní nabídka ukáže základní grafy (žebříček, graf vhodný pro ukazatel a mapu, nebo čáry a sloupce), ostatní jsou pod „Další grafy“.
    const main = mapy ? [...choices] : [...new Set([standard, ...(time ? ['cara','sloupce'] : [vhodny,'mapa'])])]
      .filter((type) => choices.includes(type)).slice(0, 3);
    if (!main.includes(selected)) main.push(selected);
    const buttons = choices.map((type) => {
      const a = link(href({[key]:type, ukazatel:section.id + '.' + row.code}), '');
      a.dataset.type = type;
      const icon = svgNode('svg',{viewBox:'0 0 22 19','aria-hidden':'true'});
      const extra = StatGrafy.typ(type);
      icon.append(svgNode('path',{d:extra?.ikona || icons[type],'stroke-width':type === 'body' || extra?.tecky ? 3.6 : 1.65}));
      const name = !mapy && mapLong[type] || extra?.nazev || labels[type];
      a.append(icon, node('span',mapy && mapShort[type] || name));
      if (mapy && mapShort[type]) a.title = name;
      if (type === selected) a.setAttribute('aria-current','true');
      return a;
    });
    const extra = buttons.filter((a) => !main.includes(a.dataset.type));
    const shown = main.map((type) => buttons.find((a) => a.dataset.type === type));
    if (extra.length) {
      const more = styled('details','chart-more');
      const summary = node('summary',L('Další grafy (', 'More charts (') + extra.length + ')');
      const list = styled('div','chart-more-list');
      // Další grafy seskupené podle otázky, na kterou odpovídají; neznámý typ spadne do poslední skupiny.
      const group = (a) => moreGroups.findIndex(([, types]) => types.includes(a.dataset.type));
      for (const [i, [title]] of moreGroups.entries()) {
        const members = extra.filter((a) => (group(a) < 0 ? moreGroups.length - 1 : group(a)) === i);
        if (members.length) list.append(styled('p','chart-more-group',title), ...members);
      }
      more.append(summary, list);
      // Výběrem grafu se nabídka zavře, jiné překreslení ji nechá otevřenou.
      more.open = Boolean(nav.querySelector('.chart-more')?.open && nav.dataset.selected === selected) || Boolean(focused && extra.some((a) => a.dataset.type === focused));
      nav.replaceChildren(...shown, more);
    } else nav.replaceChildren(...shown);
    nav.dataset.selected = selected;
    if (focused) buttons.find((a) => a.dataset.type === focused)?.focus({preventScroll:true});
    // Posuvná řada karet (pohled Mapa na úzkém displeji): zvolená karta má být vidět.
    if (mapy) requestAnimationFrame(() => {
      const current = nav.querySelector('[aria-current]');
      if (!current || nav.scrollWidth <= nav.clientWidth) return;
      const n = nav.getBoundingClientRect(), c = current.getBoundingClientRect();
      if (c.left < n.left || c.right > n.right) nav.scrollLeft += c.left - n.left - (n.width - c.width) / 2;
    });
    return selected;
  }

  function heading(panel, title, caption) {
    const head = styled('header','visual-heading');
    head.append(node('h3',title), styled('span','visual-caption',caption));
    // Nadpis patří vždy nad nastavení grafu, i když ho typ grafu ohlásí až po ovládání.
    const settings = [...panel.children].find((child) => child.matches('.graf-lista, .graf-nastaveni'));
    if (settings) settings.before(head); else panel.append(head);
  }

  function csvButton(container, rows, name) {
    const button = styled('button','visual-download',L('CSV grafu', 'Chart CSV'));
    button.type = 'button';
    button.onclick = () => download(rows, name);
    container.append(button);
  }

  function countryLink(entry, ctx) {
    const code = entry.country.code;
    const a = link(href({porovnat:code === ctx.primary.country.code ? ctx.peer?.code : code}), entry.country.name);
    a.dataset.geo = code;
    a.title = [entry.country.name,chartValue(entry.value,ctx.item),entry.note].filter(Boolean).join(' · ');
    return a;
  }

  function spendingParts(section,cells) {
    const total = cells[section.root]?.[1];
    const groups = section.rows.filter((r) => r.parent === section.root && /^GF(0[1-9]|10)$/.test(r.code))
      .map((r) => ({...r,value:cells[r.code]?.[1]}));
    const sum = groups.reduce((s,r) => s+(r.value ?? 0),0);
    if (groups.length !== 10 || !(total > 0) || groups.some((r) => r.value == null || r.value < 0) || Math.abs(sum-total) > total*.001) return null;
    return {groups:groups.sort((a,b) => b.value-a.value),sum,total};
  }

  const methods = {
    poradi:L('Pruh začíná na nule. Záporné hodnoty směřují doleva. Pořadí i výběr států odpovídají tabulce. Kliknutím na stát ho vybereš ke srovnání.', 'Bars start at zero and negative values point left. The order and selection of countries match the table. Click a country to compare with it.'),
    mapa:L('Barva odpovídá hodnotě na stupnici. U celkového HDP a absolutních počtů obyvatel je hodnotě úměrná plocha kruhu. Výběrem země získáš přesnou hodnotu. Filtry států platí i pro mapu.', 'Colour shows the value on the scale. For total GDP and population counts, the area of the circle is proportional to the value. Select a country to see the exact value. Country filters also apply to the map.'),
    histogram:L('Výška sloupce udává počet států ve stejně širokém intervalu. Kliknutím na interval zobrazíš jeho státy a jejich přesné hodnoty.', 'The height of a column is the number of countries in an interval of equal width. Click an interval to see its countries and their exact values.'),
    skladba:L('Každý řádek představuje všechny obyvatele jednoho státu. Šířka části vyjadřuje podíl věkové skupiny. Řádek vyžaduje údaje za všechny tři skupiny.', 'Each row represents the whole population of one country. The width of each part is the share of an age group. A row needs data for all three groups.'),
    pyramida:L('Délka pruhu udává podíl skupiny na obyvatelstvu vlastní země. Obě země mají stejnou stupnici. Výběrem věku zobrazíš podíl i počet osob.', 'The length of a bar is the group’s share of its own country’s population. Both countries use the same scale. Select an age group to see its share and number of people.'),
    prstenec:L('Čtyři největší účely výdajů mají vlastní výseč. Zbývajících šest je sečteno. Rozpis obsahuje podíly i částky za všech deset účelů.', 'The four largest functions have their own segment and the other six are added together. The breakdown lists shares and amounts for all ten functions.'),
    body:L('Každý bod spojuje dvě zveřejněné hodnoty jednoho státu. Volba druhého ukazatele mění svislou osu. Výběrem bodu zobrazíš dráhu státu v čase. Velikost a barva bodu mohou přidat třetí a čtvrtý ukazatel nebo kontinent.', 'Each point pairs two published values for one country. The second indicator sets the vertical axis. Select a point to see the country’s path over time. Point size and colour can add a third and fourth indicator or the continent.'),
    sloupce:L('Skupina sloupců patří jednomu roku a má společnou nulovou základnu. Každá barva je jedna řada. Chybějící hodnotu poznáš podle pomlčky v odečtu roku.', 'Each group of columns belongs to one year and starts from the same zero line. Each colour is one series. A dash in the year readout marks a missing value.'),
    cara:el('method-trend').textContent, osa:el('method-year').textContent
  };
  function render(type,ctx) {
    const extra = StatGrafy.typ(type);
    const panel = el('annual-visual'), draw = extra ? (p, c) => extra.kresli(p, c) : null;
    const previous = panel.querySelector('.visual-list');
    const scroll = panel.dataset.type === type ? previous?.scrollTop : 0;
    const focused = panel.contains(document.activeElement) && document.activeElement?.dataset.geo;
    panel.replaceChildren();
    panel.dataset.type = type;
    // Modul grafu se ještě stahuje (grafy-moduly.js): finance.js po načtení pohled překreslí.
    if (!draw && StatGrafy.moduly?.druh(type)) {
      panel.hidden = false;
      panel.append(styled('p','visual-loading',L('Načítání grafu…', 'Loading chart…')));
      return;
    }
    panel.hidden = !draw;
    if (!draw) return;
    const byCode = new Map(ctx.available.map((r) => [r.country.code,r]));
    ctx.entries = [...ctx.visible].map((c) => byCode.get(c)).filter(Boolean);
    ctx.focusedGeo = focused;
    // Název obrázku: česky typ a kód, anglicky čitelný název grafu a ukazatele.
    const slug = (text) => String(text).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const soubor = [L(type, slug(extra?.nazev || labels[type] || type)), L(ctx.item.code, slug(ctx.item.name)), ctx.year].join('-');
    Object.assign(ctx, {type, deps:{el,node,styled,svgNode,link,href,chartValue,chartPercent,number,tickStep,download}, countryLink:(e) => countryLink(e,ctx),
      heading:(title,caption) => heading(panel,title,caption), csvButton:(rows,name) => csvButton(panel,rows,name)});
    const result = draw(panel,ctx);
    StatGrafy.nastroje(panel, {nazev:ctx.item.name + ' · ' + ctx.year, soubor});
    Promise.resolve(result).then(() => { if (panel.isConnected && panel.dataset.type === type)
      StatGrafy.nastroje(panel, {nazev:ctx.item.name + ' · ' + ctx.year, soubor}); });
    if (!ctx.entries.length && ['poradi','histogram'].includes(type)) panel.append(node('p',L('Ve výběru není žádná číselná hodnota.', 'There are no numeric values in the selection.')));
    const list = panel.querySelector('.visual-list');
    if (list && scroll) list.scrollTop = scroll;
    if (list && focused) list.querySelector('[data-geo="'+focused+'"]')?.focus({preventScroll:true});
  }
  const method = (type) => StatGrafy.typ(type)?.metoda || methods[type] || '';
  const extraKeys = (type, params, row) => StatGrafy.typ(type)?.klice?.(params, row) || [];
  const needsAllYears = (type) => Boolean(StatGrafy.typ(type)?.vsechnyRoky);
  const isExtra = (type) => typy.has(type);
  const isMap = (type) => StatGrafy.typ(type)?.rodina === 'mapa' || StatGrafy.moduly?.druh(type) === 'mapa';
  const missingType = () => missing;
  const refreshMenu = () => { if (lastChoice) choose(...lastChoice); };
  const typy = StatGrafy.typy;
  return {choose,selection,ageKeys,render,methods,method,extraKeys,needsAllYears,isExtra,isMap,spendingParts,missingType,refreshMenu};
}
