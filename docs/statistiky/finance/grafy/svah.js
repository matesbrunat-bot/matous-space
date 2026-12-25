'use strict';

// Svahový graf: dva roky vedle sebe na společné svislé stupnici, jedna čára za stát.
// Adresa: svah-od (počáteční rok), svah-osa=poradi (pořadí místo hodnot), svah-extremy=ne.
(() => {
  const G = StatGrafy;
  const {L, locale} = StatJazyk;
  const osa = (v) => G.popisOsy(v).replace('-', '−');
  const cislo = new Intl.NumberFormat(locale, {maximumSignificantDigits:3});
  const procentni = (item) => !item.unit || item.unit.startsWith('%');
  const kratce = (v, item) => v == null ? '—' : procentni(item) ? cislo.format(v).replace('-', '−') + L(' %', '%') : osa(v);
  const jednotkaZmeny = (item) => procentni(item) ? L('p. b.', 'pp') : item.unit;
  const znamenko = (v) => (v > 0 ? '+' : v < 0 ? '−' : '±') + cislo.format(Math.abs(v));
  const sirkaTextu = (t, px = 12) => String(t).length * px * .62;

  // Rozprostře popisky svisle tak, aby se nepřekrývaly (zachová pořadí).
  function rozestup(popisky, mezera, horni, dolni) {
    const s = [...popisky].sort((a, b) => a.y - b.y);
    s.forEach((p, i) => { p.yy = Math.max(p.y, i ? s[i - 1].yy + mezera : horni); });
    for (let i = s.length - 1; i >= 0; i--) {
      const mez = i === s.length - 1 ? dolni : s[i + 1].yy - mezera;
      if (s[i].yy > mez) s[i].yy = mez;
    }
    if (s.length && s[0].yy < horni) {
      s[0].yy = horni;
      for (let i = 1; i < s.length; i++) s[i].yy = Math.max(s[i].yy, s[i - 1].yy + mezera);
    }
    return s;
  }

  // První rok, za který je údaj aspoň u poloviny států cílového roku.
  function vychoziRok(ctx, roky) {
    const cil = ctx.series.get(ctx.year)?.available.length || 0;
    return roky.find((y) => ctx.series.get(y).available.length >= cil * .5) || roky[0];
  }

  // Šířka obsahu panelu; když je panel ještě skrytý (0 px), překreslí se po zobrazení nebo změně šířky.
  let sledovac;
  function sirkaPanelu(panel, typ) {
    const cs = getComputedStyle(panel);
    const w = panel.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
    const W = Math.max(280, Math.floor(w));
    sledovac?.disconnect();
    if (typeof ResizeObserver === 'function') {
      sledovac = new ResizeObserver(() => {
        if (!panel.isConnected || panel.dataset.type !== typ) { sledovac.disconnect(); return; }
        const nove = panel.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
        if (nove > 0 && Math.abs(Math.max(280, Math.floor(nove)) - W) > 20) { sledovac.disconnect(); G.prekresli(); }
      });
      sledovac.observe(panel);
    }
    return W;
  }

  function kresli(panel, ctx) {
    const {params, item, year, series, deps} = ctx;
    const W = sirkaPanelu(panel, 'svah'), narrow = W < 540;
    const roky = (ctx.years || []).filter((y) => y < year && series?.get(y)?.available.length);
    if (!series || !roky.length) {
      ctx.heading(L('Svahový graf', 'Slope chart'), item.name);
      panel.append(G.html('p', '', L('Pro rok ' + year + ' není dřívější rok s údaji. Zvol pozdější rok.', 'There is no year with data before ' + year + '. Choose a later year.')));
      return;
    }
    const od = roky.includes(params.get('svah-od')) ? params.get('svah-od') : vychoziRok(ctx, roky);
    const poradi = params.get('svah-osa') === 'poradi';
    const extremy = params.get('svah-extremy') !== 'ne';
    const zacatek = new Map(series.get(od).available.map((r) => [r.country.code, r]));
    const konec = series.get(year).available;
    const zlomy = new Set((ctx.years || []).filter((y) => y > od && y <= year)
      .flatMap((y) => series.get(y).rows.filter((x) => x.breakBefore).map((x) => x.country.code)));
    const primaryCode = ctx.country.code, peerCode = ctx.peer?.code;
    // Státy s údajem v obou letech, které prošly filtrem (první a porovnávaný stát vždy).
    const staty = konec.filter((r) => zacatek.has(r.country.code) &&
      (ctx.visible.has(r.country.code) || r.country.code === primaryCode || r.country.code === peerCode))
      .map((r) => {
        const a = zacatek.get(r.country.code);
        const zlom = zlomy.has(r.country.code);
        return {country:r.country, v0:a.value, v1:r.value, n0:a.note, n1:r.note, zlom};
      });
    const poradiPodle = (klic) => {
      const s = [...staty].sort((a, b) => b[klic] - a[klic]);
      s.forEach((d, i) => { d[klic === 'v0' ? 'r0' : 'r1'] = i + 1; });
    };
    poradiPodle('v0'); poradiPodle('v1');
    for (const d of staty) {
      d.y0 = poradi ? d.r0 : d.v0; d.y1 = poradi ? d.r1 : d.v1;
      d.zmena = poradi ? d.r0 - d.r1 : d.v1 - d.v0;
    }

    ctx.heading(L('Svahový graf', 'Slope chart'), [item.name, od + ' → ' + year, L('Státy · ', 'Countries · ') + staty.length].join(' · '));
    const lista = G.lista(
      G.vyber(L('Počáteční rok', 'Start year'), 'svah-od', roky.map((y) => [y === vychoziRok(ctx, roky) ? null : y, y]), params.has('svah-od') && od !== vychoziRok(ctx, roky) ? od : null, deps.href),
      G.prepinac(L('Svislá osa', 'Vertical axis'), 'svah-osa', [[null, L('Hodnoty', 'Values')], ['poradi', L('Pořadí', 'Rank')]], params.get('svah-osa') === 'poradi' ? 'poradi' : null, deps.href),
      G.prepinac(L('Největší změny', 'Largest changes'), 'svah-extremy', [[null, L('Zvýraznit', 'Highlight')], ['ne', L('Skrýt', 'Hide')]], extremy ? null : 'ne', deps.href));
    panel.append(lista);
    if (staty.length < 2) {
      panel.append(G.html('p', '', L('Mezi roky ' + od + ' a ' + year + ' nemají dost států údaj v obou letech.', 'Too few countries have data for both ' + od + ' and ' + year + '.')));
      return;
    }

    // Zvýrazněné řady: první stát, porovnávaný stát (nebo medián EU27), největší růst a pokles.
    const role = new Map();
    const prvni = staty.find((d) => d.country.code === primaryCode);
    const druhy = staty.find((d) => d.country.code === peerCode);
    if (prvni) role.set(prvni, {barva:G.barvyRad[0], nazev:prvni.country.name, trida:'prvni'});
    if (druhy) role.set(druhy, {barva:G.barvyRad[1], nazev:druhy.country.name, trida:'druhy'});
    if (extremy) {
      const ostatni = staty.filter((d) => !role.has(d)).sort((a, b) => b.zmena - a.zmena);
      const rust = ostatni[0], pokles = ostatni.at(-1);
      if (rust && rust.zmena > 0) role.set(rust, {barva:G.barvyRad[3], nazev:rust.country.name, trida:'rust', popis:L('největší růst', 'largest increase')});
      if (pokles && pokles !== rust && pokles.zmena < 0) role.set(pokles, {barva:G.barvyRad[2], nazev:pokles.country.name, trida:'pokles', popis:L('největší pokles', 'largest decrease')});
    }
    const median0 = series.get(od).median, median1 = series.get(year).median;
    const ukazMedian = !druhy && !poradi && median0 != null && median1 != null;

    // Rozměry.
    const plocha = G.html('div', 'svah-plocha');
    panel.append(plocha);
    const H = G.vyska(narrow ? 400 : 470, plocha);
    const top = 40, bottom = H - 14;
    const textL = (d) => narrow ? popisHodnota(d, 'y0') : role.get(d)?.nazev + ' ' + popisHodnota(d, 'y0');
    const textR = (d) => (narrow ? zkrat(role.get(d)?.nazev, 11) : role.get(d)?.nazev) + ' ' + popisHodnota(d, 'y1');
    const popisHodnota = (d, k) => poradi ? d[k] + L('.', '') : kratce(d[k], item);
    const zvyraznene = [...role.keys()];
    const medianText = (v) => (narrow ? L('Medián ', 'Median ') : L('Medián EU27 ', 'EU27 median ')) + kratce(v, item);
    const sirkyL = zvyraznene.map((d) => sirkaTextu(textL(d))).concat(ukazMedian ? [sirkaTextu(medianText(median0))] : []);
    const sirkyR = zvyraznene.map((d) => sirkaTextu(textR(d))).concat(ukazMedian ? [sirkaTextu(medianText(median1))] : []);
    const left = Math.min(W * .3, Math.max(30, ...sirkyL) + 14);
    const right = W - Math.min(W * .38, Math.max(30, ...sirkyR) + 14);

    let y;
    if (poradi) {
      const n = staty.length;
      y = (v) => top + (v - 1) / Math.max(1, n - 1) * (bottom - top);
      y.znacky = [1, ...Array.from({length:Math.floor(n / G.krok(n / 5))}, (_, i) => (i + 1) * G.krok(n / 5)).filter((v) => v < n - 1), n];
    } else {
      const hodnoty = staty.flatMap((d) => [d.v0, d.v1]).concat(ukazMedian ? [median0, median1] : []);
      y = G.linearni(Math.min(...hodnoty), Math.max(...hodnoty), [bottom, top], {pocet:3});
    }

    const svg = G.svg('svg', {class:'graf-hlavni svah-svg', viewBox:'0 0 ' + W + ' ' + H, width:W, height:H, role:'group',
      'aria-label':L('Svahový graf ' + item.name + ' mezi roky ' + od + ' a ' + year, 'Slope chart of ' + item.name + ' between ' + od + ' and ' + year)});
    plocha.append(svg);
    // Mřížka: popisky hodnot u levého okraje mimo čáry. Kde je u levé osy popisek státu, hodnota mřížky se vynechá.
    const mrizka = G.svg('g', {class:'graf-mrizka'});
    const obsazeno = zvyraznene.map((d) => y(d.y0)).concat(ukazMedian ? [y(median0)] : []);
    for (const t of y.znacky) {
      const yy = y(t);
      mrizka.append(G.svg('line', {x1:left, x2:right, y1:yy, y2:yy, class:t === 0 && !poradi ? 'nula' : null}));
      if (obsazeno.some((o) => Math.abs(o - yy) < 11)) continue;
      mrizka.append(G.svg('text', {x:left - 6, y:yy + 4, 'text-anchor':'end', class:'svah-znacka'}, poradi ? t + L('.', '') : osa(t)));
    }
    svg.append(mrizka);
    const osy = G.svg('g', {class:'graf-osa svah-osy'});
    for (const [x, rok] of [[left, od], [right, year]]) {
      osy.append(G.svg('line', {x1:x, x2:x, y1:top - 8, y2:bottom}));
      osy.append(G.svg('text', {x, y:top - 16, 'text-anchor':'middle', class:'svah-rok'}, rok));
    }
    svg.append(osy);

    const cara = (d, x0 = left, x1 = right) => 'M' + x0 + ' ' + y(d.y0) + 'L' + x1 + ' ' + y(d.y1);
    const kontext = G.svg('g', {class:'svah-kontext'}), vyrazne = G.svg('g', {class:'svah-vyrazne'});
    const hover = G.svg('g', {class:'svah-hover', 'aria-hidden':'true'});
    const bub = G.bublina(plocha);
    const obsah = (d) => {
      const r = role.get(d);
      const zmena = poradi ? (d.zmena === 0 ? L('beze změny pořadí', 'same rank') : (d.zmena > 0 ? L('o ' + d.zmena + ' míst výš', 'up by ' + d.zmena) : L('o ' + -d.zmena + ' míst níž', 'down by ' + -d.zmena)))
        : znamenko(d.v1 - d.v0) + ' ' + jednotkaZmeny(item) + (d.v0 > 0 ? ' (' + znamenko((d.v1 / d.v0 - 1) * 100) + L(' %)', '%)') : '');
      return [G.html('strong', '', d.country.name + (r?.popis ? ' · ' + r.popis : '')),
        G.html('span', 'mono', od + ': ' + deps.chartValue(d.v0, item) + L(' (' + d.r0 + '.)', ' (rank ' + d.r0 + ')')), G.html('br'),
        G.html('span', 'mono', year + ': ' + deps.chartValue(d.v1, item) + L(' (' + d.r1 + '.)', ' (rank ' + d.r1 + ')')), G.html('br'),
        G.html('small', '', [zmena, d.zlom ? L('zlom v řadě', 'break in series') : '', d.n1].filter(Boolean).join(' · '))];
    };
    const aktivuj = (d, udalost) => {
      const r = role.get(d);
      const barva = r?.barva || G.slovnik.median;
      svg.classList.add('ma-aktivni');
      hover.replaceChildren(G.svg('path', {d:cara(d), stroke:barva, 'stroke-width':3.2, fill:'none'}),
        G.svg('circle', {cx:left, cy:y(d.y0), r:4.5, fill:barva}), G.svg('circle', {cx:right, cy:y(d.y1), r:4.5, fill:barva}));
      if (udalost?.clientX) bub.ukazU(obsah(d), udalost);
      else bub.ukaz(obsah(d), right, Math.min(y(d.y0), y(d.y1)));
    };
    const zrus = () => { svg.classList.remove('ma-aktivni'); hover.replaceChildren(); bub.skryj(); };
    const poradiKresleni = [...staty].sort((a, b) => Number(role.has(a)) - Number(role.has(b)));
    for (const d of poradiKresleni) {
      const r = role.get(d);
      const kod = d.country.code;
      const a = G.svg('a', {href:deps.href({porovnat:kod === primaryCode ? peerCode : kod}), class:'svah-stat' + (r ? ' ' + r.trida : ''),
        'aria-label':d.country.name + ': ' + od + ' ' + deps.chartValue(d.v0, item) + ', ' + year + ' ' + deps.chartValue(d.v1, item)});
      a.dataset.geo = kod;
      a.append(G.svg('path', {d:cara(d), class:'svah-zasah'}));
      a.append(G.svg('path', {d:cara(d), class:'svah-cara' + (d.zlom ? ' zlom' : ''), stroke:r?.barva || G.kontext}));
      if (r) for (const [cx, cy] of [[left, y(d.y0)], [right, y(d.y1)]]) a.append(G.svg('circle', {cx, cy, r:4, fill:r.barva, class:'svah-bod'}));
      a.addEventListener('pointermove', (e) => aktivuj(d, e));
      a.addEventListener('pointerleave', zrus);
      a.addEventListener('focus', () => aktivuj(d));
      a.addEventListener('blur', zrus);
      (r ? vyrazne : kontext).append(a);
    }
    if (ukazMedian) {
      const m = {y0:median0, y1:median1};
      vyrazne.prepend(G.svg('path', {d:cara(m), class:'svah-median'}));
    }
    svg.append(kontext, vyrazne, hover);

    // Popisky na koncích bez kolizí.
    const popisky = G.svg('g', {class:'svah-popisky'});
    const polozky = zvyraznene.map((d) => ({d, l:textL(d), r:textR(d), y0:y(d.y0), y1:y(d.y1), barva:role.get(d).barva}));
    if (ukazMedian) polozky.push({l:medianText(median0), r:medianText(median1), y0:y(median0), y1:y(median1), median:true});
    for (const [strana, x, kotva] of [['0', left - 8, 'end'], ['1', right + 8, 'start']]) {
      const rozlozene = rozestup(polozky.map((p) => ({p, y:p['y' + strana]})), 15, top, bottom);
      for (const {p, y:puvodni, yy} of rozlozene) {
        if (Math.abs(yy - puvodni) > 2) popisky.append(G.svg('path', {d:'M' + (strana === '0' ? left - 2 : right + 2) + ' ' + puvodni + 'L' + (x + (strana === '0' ? 3 : -3)) + ' ' + yy, class:'svah-voditko'}));
        popisky.append(G.svg('text', {x, y:yy + 4, 'text-anchor':kotva, class:'svah-popisek' + (p.median ? ' median' : '')}, strana === '0' ? p.l : p.r));
      }
    }
    svg.append(popisky);

    // Legenda.
    const legenda = G.html('ul', 'svah-legenda');
    const polozka = (barva, text, trida = '') => {
      const li = G.html('li', trida);
      const s = G.html('span', 'svah-vzorek');
      s.style.background = barva;
      li.append(s, text);
      legenda.append(li);
    };
    for (const [d, r] of role) polozka(r.barva, d.country.name + (r.popis ? ' · ' + r.popis : ''));
    if (ukazMedian) polozka('transparent', L('Medián EU27', 'EU27 median'), 'median');
    polozka(G.kontext, L('Ostatní státy', 'Other countries'));
    if (staty.some((d) => d.zlom)) polozka('transparent', L('Přerušovaně · zlom v řadě', 'Dashed · break in series'), 'zlom');
    panel.append(legenda);
    const pozn = G.html('p', 'visual-unit', (poradi ? L('Pořadí mezi ' + staty.length + ' státy s údajem v obou letech (1 = nejvyšší hodnota)', 'Rank among ' + staty.length + ' countries with data in both years (1 = highest value)') : L('Jednotka · ', 'Unit · ') + (item.unit || L('% podíl', '% share'))) +
      (matchMedia('(pointer: coarse)').matches ? L(' · Klepnutím na čáru zobrazíš hodnoty a nastavíš porovnání', ' · Tap a line to see its values and set the comparison') :
        L(' · Najeď na čáru nebo ji vyber klávesou Tab, šipkami přejdeš na další stát · klik nastaví porovnání', ' · Hover over a line or select it with Tab, use the arrow keys to move to the next country · click to set the comparison')));
    panel.append(pozn);

    ctx.csvButton([[L('Stát', 'Country'), L('Kód', 'Code'), L('Ukazatel', 'Indicator'), L('Jednotka', 'Unit'), L('Hodnota ', 'Value ') + od, L('Hodnota ', 'Value ') + year, L('Změna', 'Change'), L('Jednotka změny', 'Unit of change'), L('Změna %', 'Change %'), L('Pořadí ', 'Rank ') + od, L('Pořadí ', 'Rank ') + year, L('Zlom v řadě', 'Break in series')],
      ...[...staty].sort((a, b) => b.zmena - a.zmena).map((d) => [d.country.name, d.country.code, item.name, item.unit || '%', d.v0, d.v1, d.v1 - d.v0, jednotkaZmeny(item),
        d.v0 > 0 ? (d.v1 / d.v0 - 1) * 100 : null, d.r0, d.r1, d.zlom ? L('ano', 'yes') : ''])], ['svah', item.code, od, year].join('-'));

    if (ctx.focusedGeo) svg.querySelector('[data-geo="' + ctx.focusedGeo + '"]')?.focus({preventScroll:true});
  }
  function zkrat(t, n) { return t && t.length > n ? t.slice(0, n - 1) + '…' : t; }

  G.registruj({
    id:'svah', nazev:L('Svahový graf', 'Slope chart'), poradi:60, vsechnyRoky:true, filtr:true,
    ikona:'M4 3v14 M18 3v14 M4 6l14 7 M4 14l14-9',
    kdy:({section}) => section.id !== 'vek',
    kresli,
    metoda:L('Každá čára spojuje hodnotu jednoho státu v počátečním a ve zvoleném roce na společné stupnici. Stoupající čára znamená růst, klesající pokles. Barevně je první stát, porovnávaný stát (jinak přerušovaně medián EU27) a stát s největším růstem a poklesem; ostatní státy jsou šedé. V režimu pořadí se státy řadí jen mezi těmi, které mají údaj v obou letech. Přerušovaná čára upozorňuje na zlom v řadě mezi oběma roky.', 'Each line joins the values of one country in the start year and the selected year on a common scale. A rising line means an increase, a falling line a decrease. The first country, the comparison country (or else the EU27 median as a dashed line) and the countries with the largest increase and decrease are in colour; the others are grey. In rank mode, countries are ranked only among those with data in both years. A dashed line warns of a break in series between the two years.')
  });
})();
