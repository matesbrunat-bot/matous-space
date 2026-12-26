'use strict';

// Malé násobky: mřížka malých čárových grafů, jeden na stát, se slabým mediánem EU27.
// Adresa: nas-vyber (eu | oblast | prvni | vybrane), nas-n, nas-staty (kódy oddělené čárkou),
// nas-osa=vlastni, nas-razeni=zmena|abeceda.
(() => {
  const G = StatGrafy;
  const {L, locale} = StatJazyk;
  const osa = (v) => G.popisOsy(v).replace('-', '−');
  const cislo = new Intl.NumberFormat(locale, {maximumSignificantDigits:3});
  const procentni = (item) => !item.unit || item.unit.startsWith('%');
  const kratce = (v, item) => v == null ? '—' : procentni(item) ? cislo.format(v).replace('-', '−') + L(' %', '%') : osa(v);
  const zkrat = (t, n) => t.length > n ? t.slice(0, n - 1) + '…' : t;
  const vybery = [[null, 'EU27'], ...Object.entries(G.oblastiNazvy), ['prvni', L('Nejvyšší poslední hodnota', 'Highest latest value')], ['vybrane', L('Vybrané státy', 'Selected countries')]];

  // Osa políčka: konce jen o kousek za daty (na pětinu dílku), dílky po „hezkém“ kroku uvnitř.
  // Dřív osa se dvěma dílky zaokrouhlila 210 % na 400 % a horní půlka políček zůstala prázdná.
  function osaBunky(min, max, rozsah) {
    let lo = min, hi = max;
    if (lo === hi) { lo -= Math.abs(lo) * .1 || 1; hi += Math.abs(hi) * .1 || 1; }
    let k = G.krok((hi - lo) / 3);
    const jemne = k / 5;
    const a = Math.floor(lo / jemne + 1e-9) * jemne, b = Math.ceil(hi / jemne - 1e-9) * jemne;
    const dilky = (k) => { const z = []; for (let v = Math.ceil(a / k - 1e-9) * k; v <= b + 1e-9; v += k) z.push(Number(v.toPrecision(12))); return z; };
    let znacky = dilky(k);
    if (znacky.length < 2) { k /= 2; znacky = dilky(k); }
    const [r0, r1] = rozsah;
    const f = (v) => r0 + (v - a) / ((b - a) || 1) * (r1 - r0);
    f.znacky = znacky; f.domena = [a, b];
    return f;
  }

  let sledovac;
  function sirkaPanelu(panel) {
    const cs = getComputedStyle(panel);
    const vnitrni = () => panel.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
    const W = Math.max(280, Math.floor(vnitrni()));
    sledovac?.disconnect();
    if (typeof ResizeObserver === 'function') {
      sledovac = new ResizeObserver(() => {
        if (!panel.isConnected || panel.dataset.type !== 'nasobky') { sledovac.disconnect(); return; }
        const nove = vnitrni();
        if (nove > 0 && Math.abs(Math.max(280, Math.floor(nove)) - W) > 20) { sledovac.disconnect(); G.prekresli(); }
      });
      sledovac.observe(panel);
    }
    return W;
  }

  function kresli(panel, ctx) {
    const {params, item, series, deps, db} = ctx;
    const period = ctx.period || [...series.keys()];
    const W = sirkaPanelu(panel), narrow = W < 540;
    const primaryCode = ctx.country.code;
    const vyber = vybery.some(([k]) => k && k === params.get('nas-vyber')) ? params.get('nas-vyber') : null;
    const n = [6, 12, 24, 48].includes(Number(params.get('nas-n'))) ? Number(params.get('nas-n')) : 12;
    const vlastni = params.get('nas-osa') === 'vlastni';
    const razeni = ['zmena', 'abeceda'].includes(params.get('nas-razeni')) ? params.get('nas-razeni') : null;
    const kody = new Set(db.countries.map((c) => c.code));
    const vybraneKody = (params.get('nas-staty') || '').split(',').filter((k) => kody.has(k));

    // Řady všech států v období (chybějící = null, zlom přeruší čáru).
    const roky = period.map((y) => ({y, mapa:new Map(series.get(y).rows.map((r) => [r.country.code, r])), median:series.get(y).median}));
    const rada = (country) => {
      const body = roky.map(({y, mapa}) => {
        const r = mapa.get(country.code);
        return {rok:y, v:r?.value ?? null, zlom:Boolean(r?.breakBefore), pozn:r?.note || ''};
      });
      const platne = body.filter((b) => b.v != null);
      return {country, body, posledni:platne.at(-1) || null, prvni:platne[0] || null};
    };
    let staty;
    if (vyber === 'vybrane') {
      const kodyVyberu = vybraneKody.length ? vybraneKody : [primaryCode, ctx.peer?.code].filter(Boolean);
      staty = kodyVyberu.map((k) => db.countries.find((c) => c.code === k));
    } else if (vyber === 'prvni') {
      staty = db.countries;
    } else if (vyber) {
      staty = db.countries.filter((c) => G.oblast(c.code) === vyber);
    } else {
      staty = db.countries.filter((c) => c.eu === true);
    }
    let rady = staty.map(rada).filter((r) => r.posledni);
    if (vyber === 'prvni') rady = rady.sort((a, b) => b.posledni.v - a.posledni.v).slice(0, n);
    if (!rady.some((r) => r.country.code === primaryCode)) {
      const p = rada(ctx.country);
      if (p.posledni) rady.unshift(p);
    }
    const zmena = (r) => r.posledni.v - r.prvni.v;
    if (razeni === 'abeceda') rady.sort((a, b) => a.country.name.localeCompare(b.country.name, locale));
    else if (razeni === 'zmena') rady.sort((a, b) => zmena(b) - zmena(a));
    else rady.sort((a, b) => b.posledni.v - a.posledni.v);

    const od = period[0], doRok = period.at(-1);
    ctx.heading(L('Malé násobky', 'Small multiples'), [item.name, od === doRok ? od : od + '–' + doRok, L('Státy · ', 'Countries · ') + rady.length].join(' · '));
    const ovladani = [
      G.vyber(L('Státy', 'Countries'), 'nas-vyber', vybery, vyber, deps.href),
      vyber === 'prvni' && G.prepinac(L('Počet', 'Number'), 'nas-n', [['6', '6'], [null, '12'], ['24', '24'], ['48', '48']], n === 12 ? null : String(n), deps.href),
      G.prepinac(L('Osa y', 'Y-axis'), 'nas-osa', [[null, L('Společná', 'Shared')], ['vlastni', L('Vlastní', 'Own')]], vlastni ? 'vlastni' : null, deps.href),
      G.prepinac(L('Řadit', 'Sort by'), 'nas-razeni', [[null, L('Poslední hodnota', 'Latest value')], ['zmena', L('Změna', 'Change')], ['abeceda', L('Abeceda', 'Name')]], razeni, deps.href)];
    panel.append(G.lista(...ovladani));
    if (vyber === 'vybrane') panel.append(vyberStatu(ctx, rady.map((r) => r.country.code), vybraneKody.length ? vybraneKody : rady.map((r) => r.country.code)));
    if (!rady.length) {
      panel.append(G.html('p', '', L('Ve zvoleném období nemá žádný vybraný stát údaj.', 'No selected country has data in this period.')));
      return;
    }

    // Mřížka.
    const sloupcu = Math.max(1, Math.min(8, Math.floor(W / (narrow ? 160 : 186)), rady.length));
    const cw = W / sloupcu;
    const plocha = G.html('div', 'nas-plocha');
    panel.append(plocha);
    const ch = G.vyska(narrow ? 118 : 134, plocha);
    const radku = Math.ceil(rady.length / sloupcu);
    const H = radku * ch;
    const svg = G.svg('svg', {class:'graf-hlavni nas-svg', viewBox:'0 0 ' + W + ' ' + H, width:W, height:H, role:'group',
      'aria-label':L('Malé násobky · ', 'Small multiples · ') + item.name + ' · ' + rady.length + L(' států', rady.length === 1 ? ' country' : ' countries')});
    plocha.append(svg);
    const medianHodnoty = roky.map((r) => r.median).filter((v) => v != null);
    const rozsah = (vals) => [Math.min(...vals), Math.max(...vals)];
    const spolecny = rozsah(rady.flatMap((r) => r.body.map((b) => b.v)).filter((v) => v != null).concat(medianHodnoty));
    const pravy = 10, horni = 28, dolni = 18;
    const znackyBunky = (r) => osaBunky(...(vlastni ? rozsah(r.body.map((b) => b.v).filter((v) => v != null).concat(medianHodnoty)) : spolecny), [1, 0]).znacky;
    const levy = Math.max(26, ...rady.flatMap(znackyBunky).map((t) => osa(t).length * 7 + 14));
    const bub = G.bublina(plocha);
    const i0 = Number(od), rozpeti = Math.max(1, Number(doRok) - i0);

    rady.forEach((r, i) => {
      const sx = (i % sloupcu) * cw, sy = Math.floor(i / sloupcu) * ch;
      const x0 = sx + levy, x1 = sx + cw - pravy, y0 = sy + ch - dolni, y1 = sy + horni;
      const vals = r.body.map((b) => b.v).filter((v) => v != null).concat(medianHodnoty);
      const [mn, mx] = vlastni ? rozsah(vals) : spolecny;
      const y = osaBunky(mn, mx, [y0, y1]);
      const x = (rok) => period.length === 1 ? (x0 + x1) / 2 : x0 + (Number(rok) - i0) / rozpeti * (x1 - x0);
      const kod = r.country.code, prvni = kod === primaryCode;
      const zmeny = {stat:kod, rada:'cara'};
      if (params.get('porovnat') === kod) zmeny.porovnat = primaryCode;
      const a = G.svg('a', {href:deps.href(zmeny), class:'nas-bunka' + (prvni ? ' prvni' : ''),
        'aria-label':r.country.name + ' · ' + r.posledni.rok + ': ' + deps.chartValue(r.posledni.v, item) + L(' · otevřít vývoj státu', ' · open the time series of the country')});
      a.dataset.geo = kod;
      a.append(G.svg('rect', {x:sx + 2, y:sy + 2, width:cw - 4, height:ch - 4, class:'nas-pozadi'}));
      // Osa y: značky (u společné osy jen v prvním sloupci).
      const g = G.svg('g', {class:'graf-mrizka'});
      for (const t of y.znacky) {
        g.append(G.svg('line', {x1:x0, x2:x1, y1:y(t), y2:y(t), class:t === 0 ? 'nula' : null}));
        if (vlastni || i % sloupcu === 0) g.append(G.svg('text', {x:x0 - 4, y:y(t) + 3.5, 'text-anchor':'end', class:'nas-znacka'}, osa(t)));
      }
      a.append(g);
      if (period.length > 1) for (const [rok, kotva] of [[od, 'start'], [doRok, 'end']])
        a.append(G.svg('text', {x:x(rok), y:y0 + 13, 'text-anchor':kotva, class:'nas-znacka'}, rok));
      // Medián EU27.
      a.append(G.svg('path', {d:cesta(roky.map((m) => ({rok:m.y, v:m.median})), x, y), class:'nas-median'}));
      // Řada státu.
      a.append(G.svg('path', {d:cesta(r.body, x, y), class:'nas-cara', stroke:prvni ? G.barvyRad[0] : '#3d5e8e'}));
      r.body.forEach((b, j) => {
        const osamely = b.v != null && (j === 0 || r.body[j - 1].v == null || b.zlom) && (j === r.body.length - 1 || r.body[j + 1].v == null || r.body[j + 1].zlom);
        if (osamely || b === r.posledni) a.append(G.svg('circle', {cx:x(b.rok), cy:y(b.v), r:2.6, fill:prvni ? G.barvyRad[0] : '#3d5e8e'}));
      });
      a.append(G.svg('text', {x:sx + 8, y:sy + 17, class:'nas-nazev'}, zkrat(r.country.name, Math.floor((cw - 70) / 7.4))));
      a.append(G.svg('text', {x:sx + cw - 8, y:sy + 17, 'text-anchor':'end', class:'nas-posledni'}, kratce(r.posledni.v, item)));
      const kurzor = G.svg('g', {class:'nas-kurzor'});
      a.append(kurzor);
      let aktivni = r.body.indexOf(r.posledni);
      const ukaz = (j, udalost) => {
        aktivni = j;
        const b = r.body[j], m = roky[j].median, xx = x(b.rok);
        kurzor.replaceChildren(G.svg('line', {x1:xx, x2:xx, y1:y1, y2:y0, class:'nas-voditko'}));
        if (b.v != null) kurzor.append(G.svg('circle', {cx:xx, cy:y(b.v), r:4.2, fill:prvni ? G.barvyRad[0] : '#3d5e8e', class:'nas-bod'}));
        const obsah = [G.html('strong', '', r.country.name + ' · ' + b.rok), G.html('span', 'mono', deps.chartValue(b.v, item)), G.html('br'),
          G.html('small', '', [L('Medián EU27 ', 'EU27 median ') + deps.chartValue(m, item), b.zlom ? L('zlom v řadě', 'break in series') : '', b.v == null ? '' : b.pozn].filter(Boolean).join(' · '))];
        if (udalost) bub.ukazU(obsah, udalost);
        else bub.ukaz(obsah, xx, b.v != null ? y(b.v) : y1);
      };
      a.addEventListener('pointermove', (e) => {
        const k = svg.getBoundingClientRect(), px = (e.clientX - k.left) * W / k.width;
        const rok = i0 + Math.round((px - x0) / Math.max(1, x1 - x0) * rozpeti);
        const j = Math.max(0, Math.min(period.length - 1, period.indexOf(String(Math.max(i0, Math.min(Number(doRok), rok))))));
        ukaz(j, e);
      });
      const skryj = () => { kurzor.replaceChildren(); bub.skryj(); };
      a.addEventListener('pointerleave', skryj);
      a.addEventListener('focus', () => ukaz(aktivni));
      a.addEventListener('blur', skryj);
      a.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        ukaz(Math.max(0, Math.min(period.length - 1, aktivni + (e.key === 'ArrowRight' ? 1 : -1))));
      });
      svg.append(a);
    });

    // Legenda a poznámka.
    const legenda = G.html('ul', 'nas-legenda');
    for (const [trida, text] of [['cara', L('Stát', 'Country')], ['median', L('Medián EU27', 'EU27 median')], ['prvni', ctx.country.name + L(' · první stát', ' · first country')]]) {
      const li = G.html('li');
      li.append(G.html('span', 'nas-vzorek ' + trida), text);
      legenda.append(li);
    }
    panel.append(legenda);
    panel.append(G.html('p', 'visual-unit', [L('Jednotka · ', 'Unit · ') + (item.unit || L('% podíl', '% share')), vlastni ? L('Každý graf má vlastní osu y', 'Each chart has its own y-axis') : L('Společná osa y', 'Shared y-axis'),
      L('Šipky ← → posouvají rok · klik otevře vývoj státu', 'Use ← → to move between years · click to open the time series of the country')].join(' · ')));

    const csv = [[L('Stát', 'Country'), L('Kód', 'Code'), L('Rok', 'Year'), L('Ukazatel', 'Indicator'), L('Jednotka', 'Unit'), L('Hodnota', 'Value'), L('Medián EU27', 'EU27 median'), L('Zlom v řadě', 'Break in series'), L('Poznámka', 'Note')]];
    for (const r of rady) r.body.forEach((b, j) => csv.push([r.country.name, r.country.code, b.rok, item.name, item.unit || '%', b.v, roky[j].median, b.zlom ? L('ano', 'yes') : '', b.pozn]));
    ctx.csvButton(csv, ['nasobky', item.code, od, doRok].join('-'));
    if (ctx.focusedGeo) svg.querySelector('[data-geo="' + ctx.focusedGeo + '"]')?.focus({preventScroll:true});
  }

  // Čára přerušená u chybějícího údaje i u zlomu řady.
  function cesta(body, x, y) {
    let d = '', predchozi = false;
    for (const b of body) {
      if (b.v == null) { predchozi = false; continue; }
      d += (predchozi && !b.zlom ? 'L' : 'M') + x(b.rok).toFixed(1) + ' ' + y(b.v).toFixed(1);
      predchozi = true;
    }
    return d || 'M0 0';
  }

  // Výběr vlastních států: odebrání (odkazy) a přidání (rozbalovací seznam).
  function vyberStatu(ctx, zobrazene, kody) {
    const {db, deps} = ctx;
    const box = G.html('div', 'nas-vyber');
    box.append(G.html('span', 'graf-prepinac-nazev', L('Vybrané', 'Selected')));
    for (const k of kody) {
      const c = db.countries.find((x) => x.code === k);
      const zbytek = kody.filter((x) => x !== k);
      const a = G.html('a', 'nas-stitek', c.name + ' ×');
      a.href = deps.href({'nas-staty':zbytek.join(',') || null});
      a.setAttribute('aria-label', L('Odebrat ', 'Remove ') + c.name);
      if (!zobrazene.includes(k)) a.title = L('Bez údaje v období', 'No data in this period');
      box.append(a);
    }
    const select = document.createElement('select');
    select.setAttribute('aria-label', L('Přidat stát', 'Add a country'));
    select.append(new Option(L('Přidat stát…', 'Add a country…'), ''));
    for (const c of [...db.countries].sort((a, b) => a.name.localeCompare(b.name, locale))) if (!kody.includes(c.code)) select.append(new Option(c.name, c.code));
    select.onchange = () => { if (select.value) location.hash = deps.href({'nas-staty':[...kody, select.value].join(',')}); };
    const pick = G.html('span', 'pick');
    pick.append(select);
    box.append(pick);
    StatVyber.pripoj(select, L('Přidat stát', 'Add a country'));
    return box;
  }

  G.registruj({
    id:'nasobky', nazev:L('Malé násobky', 'Small multiples'), rada:true, poradi:62,
    ikona:'M2 2h8v7H2z M12 2h8v7h-8z M2 11h8v7H2z M12 11h8v7h-8z M3 7l3-2 3 1 M13 7l3-2 3 1',
    kdy:({section}) => section.id !== 'vek',
    kresli,
    metoda:L('Každý malý graf ukazuje vývoj jednoho státu; slabá přerušovaná čára je medián EU27 ve stejném roce. Při společné ose y lze grafy porovnávat výškou, při vlastní ose vynikne tvar vývoje každého státu. Číslo vpravo nahoře je poslední dostupná hodnota. Chybějící údaj nebo zlom v řadě čáru přeruší. Výběrem grafu (klik nebo Enter) otevřeš vývoj státu.', 'Each small chart shows one country over time; the faint dashed line is the EU27 median in the same year. With a shared y-axis you can compare the charts by height; with its own axis the shape of each country’s trend stands out. The number at the top right is the latest available value. Missing data or a break in series interrupts the line. Select a chart (click or Enter) to open the time series of the country.')
  });
})();
