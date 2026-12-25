'use strict';

// Vzdálenost od cíle: tabulka ukazatelů tématu, které mají doložitelnou referenční
// hranici nebo cíl. Řádek: název, hodnota, minigraf vývoje, bullet graf (hodnota,
// hranice, medián EU a světa) a slovní vzdálenost. Adresa: cile-srovnani=svet|eu
// (který medián je výrazný; výchozí oba), cile-rozsah=hranice (stupnice jen kolem hranice a hodnot).
(() => {
  const G = StatGrafy;
  const {L, locale} = StatJazyk;
  const cislo = new Intl.NumberFormat(locale, {maximumSignificantDigits:3});
  const ctyri = new Intl.NumberFormat(locale, {maximumSignificantDigits:4});
  const minus = (t) => String(t).replace(/-(?=\d)/g, '−');
  const zkrat = (t, n) => t.length > n ? t.slice(0, n - 1) + '…' : t;

  // Referenční hranice a cíle jsou společné s mapou a časovými řadami (hranice.js).
  const HRANICE = StatHranice.seznam.filter((h) => h.cile !== false);
  const proTema = (tema) => HRANICE.filter((h) => h.tema === tema);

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

  const bunka = (db, rok, geo, kod) => {
    const v = db.indicatorData[rok]?.[geo]?.[kod]?.[0];
    return Number.isFinite(v) ? v : null;
  };
  const procentni = (row) => !row.unit || row.unit.startsWith('%');
  const jednotkaRozdilu = (row) => procentni(row) ? L('p. b.', 'pp') : row.unit;

  // Slovní vzdálenost od hranice.
  function vzdalenost(v, h, row) {
    const rozdil = v - h.hodnota, abs = Math.abs(rozdil);
    const nazev = h.druh === 'hranice' ? L('hranicí', 'threshold') : L('cílem', 'target');
    const splneno = h.smer === 'nejvyse' ? v <= h.hodnota : v >= h.hodnota;
    if (Number(cislo.format(abs).replace(/\s/g, '').replace(',', '.')) === 0 || abs < 1e-9)
      return {text:h.druh === 'hranice' ? L('přesně na hranici', 'exactly at the threshold') : L('přesně na cíli', 'exactly on target'), splneno:true, rozdil};
    const kolik = L('o ', '') + new Intl.NumberFormat(locale, {maximumFractionDigits:abs >= 10 ? 1 : 2}).format(abs) + ' ' + (h.jednotka || jednotkaRozdilu(row)) + ' ' + (rozdil > 0 ? L('nad ', 'above ') : L('pod ', 'below ')) + nazev;
    return {text:kolik, splneno, rozdil, stav:splneno ? (h.druh === 'hranice' ? L('v mezích', 'within the limit') : L('splněno', 'met')) : (h.druh === 'hranice' ? L('překročeno', 'breached') : L('nesplněno', 'not met'))};
  }

  function median(db, rok, kod, staty) {
    return G.souhrn(staty.map((c) => bunka(db, rok, c.code, kod)))?.median ?? null;
  }

  function kresli(panel, ctx) {
    const {db, params, section, year, deps} = ctx;
    const W = sirkaPanelu(panel, 'cile'), narrow = W < 680;
    const zuzit = params.get('cile-rozsah') === 'hranice';
    const radkyTematu = new Map(section.rows.map((r) => [r.code, r]));
    const hranice = proTema(section.id).filter((h) => radkyTematu.has(h.kod));
    ctx.heading(L('Vzdálenost od cíle', 'Distance to target'), [ctx.country.name, section.name, year].join(' · '));
    panel.append(G.lista(
      G.prepinac(L('Stupnice', 'Scale'), 'cile-rozsah', [[null, L('Od nuly', 'From zero')], ['hranice', L('Kolem hranice', 'Around the threshold')]], zuzit ? 'hranice' : null, deps.href)));
    if (!hranice.length) {
      panel.append(G.html('p', '', L('V tomto tématu nemáme žádný ukazatel s doloženou hranicí nebo cílem.', 'This topic has no indicator with a documented threshold or target.')));
      return;
    }
    const eu = db.countries.filter((c) => c.eu === true);
    const vse = db.countries;
    const roky = Object.keys(db.indicatorData).sort();

    // Údaje řádků.
    const data = hranice.map((h) => {
      const row = radkyTematu.get(h.kod);
      const dostupne = (row.years || roky).filter((y) => y <= year).reverse();
      const rok = dostupne.find((y) => bunka(db, y, ctx.country.code, h.kod) != null) || null;
      const v = rok ? bunka(db, rok, ctx.country.code, h.kod) : null;
      const rokSrovnani = rok || dostupne[0];
      const peer = ctx.peer && rokSrovnani ? bunka(db, rokSrovnani, ctx.peer.code, h.kod) : null;
      const rada = (row.years || roky).filter((y) => y <= year).map((y) => ({rok:y, v:bunka(db, y, ctx.country.code, h.kod)})).filter((b) => b.v != null);
      const medEu = rokSrovnani ? median(db, rokSrovnani, h.kod, eu) : null;
      const medSvet = rokSrovnani ? median(db, rokSrovnani, h.kod, vse) : null;
      const splnujiciSvet = rokSrovnani ? vse.map((c) => bunka(db, rokSrovnani, c.code, h.kod)).filter((x) => x != null) : [];
      const podil = splnujiciSvet.length ? splnujiciSvet.filter((x) => h.smer === 'nejvyse' ? x <= h.hodnota : x >= h.hodnota).length : null;
      return {h, row, rok, v, peer, rada, medEu, medSvet, rokSrovnani, pocet:splnujiciSvet.length, podil,
        vzd:v == null ? null : vzdalenost(v, h, row), clen:h.clen(ctx.country)};
    });

    // Rozměry.
    const plocha = G.html('div', 'cile-plocha');
    panel.append(plocha);
    const rh = narrow ? 118 : Math.max(64, Math.min(96, G.vyska(70, plocha)));
    const hlavicka = narrow ? 0 : 22;
    const H = hlavicka + data.length * rh + 4;
    // Sloupce (široké zobrazení).
    const sl = narrow ? null : (() => {
      const nazev = Math.round(W * .25), hodnota = 78, trend = Math.min(130, Math.round(W * .12)), text = Math.min(190, Math.round(W * .19));
      const x = {nazev:4, hodnota:nazev + hodnota, trend:nazev + hodnota + 16};
      x.bullet = x.trend + trend + 18; x.bulletKonec = W - text - 14; x.text = W - text;
      return {...x, sirkaTrend:trend, sirkaText:text, sirkaNazev:nazev};
    })();
    const svg = G.svg('svg', {class:'graf-hlavni cile-svg', viewBox:'0 0 ' + W + ' ' + H, width:W, height:H, role:'group',
      'aria-label':L('Vzdálenost od cíle · ', 'Distance to target · ') + ctx.country.name + ' · ' + section.name + ' · ' + year});
    plocha.append(svg);
    if (!narrow) {
      const g = G.svg('g', {class:'cile-hlavicka', 'aria-hidden':'true'});
      g.append(G.svg('text', {x:sl.nazev, y:14}, L('Ukazatel a hranice', 'Indicator and threshold')),
        G.svg('text', {x:sl.hodnota, y:14, 'text-anchor':'end'}, L('Hodnota', 'Value')),
        G.svg('text', {x:sl.trend, y:14}, L('Vývoj', 'Trend')),
        G.svg('text', {x:sl.bullet, y:14}, L('Hodnota, hranice a mediány', 'Value, threshold and medians')),
        G.svg('text', {x:sl.text, y:14}, L('Vzdálenost', 'Distance')));
      svg.append(g);
    }

    const bub = G.bublina(plocha);
    const hodn = (v, row) => v == null ? '—' : minus(deps.chartValue(v, row));
    const obsah = (d) => [G.html('strong', '', d.row.name),
      G.html('span', 'mono', ctx.country.name + ': ' + hodn(d.v, d.row) + (d.rok && d.rok !== year ? ' (' + d.rok + ')' : '')), G.html('br'),
      G.html('span', 'mono', (d.h.druh === 'hranice' ? L('Hranice: ', 'Threshold: ') : L('Cíl: ', 'Target: ')) + d.h.popis), G.html('br'),
      ...(d.peer != null ? [G.html('span', 'mono', ctx.peer.name + ': ' + hodn(d.peer, d.row)), G.html('br')] : []),
      G.html('small', '', [L('Medián EU ', 'EU median ') + hodn(d.medEu, d.row), L('medián světa ', 'world median ') + hodn(d.medSvet, d.row),
        d.podil != null ? L('hranici splňuje ' + d.podil + ' z ' + d.pocet + ' států s údajem', 'met by ' + d.podil + ' of ' + d.pocet + ' countries with data') : '', L('Platí pro: ', 'Applies to: ') + d.h.plati, d.h.pozn || ''].filter(Boolean).join(' · '))];

    const radky = G.svg('g', {class:'cile-radky'});
    data.forEach((d, i) => {
      const y = hlavicka + i * rh;
      const aktivni = d.row.code === ctx.item.code;
      const a = G.svg('a', {href:deps.href({ukazatel:section.id + '.' + d.row.code, typ:null}),
        class:'cile-radek' + (aktivni ? ' aktivni' : ''),
        'aria-label':d.row.name + ', ' + d.h.kratce + ': ' + (d.v == null ? L('bez údaje', 'no data') : hodn(d.v, d.row) + ', ' + d.vzd.text + (d.vzd.stav ? ', ' + d.vzd.stav : ''))});
      a.append(G.svg('rect', {x:0, y:y + 1, width:W, height:rh - 2, class:'cile-pas'}));
      if (i || !narrow) radky.append(G.svg('line', {x1:0, x2:W, y1:y, y2:y, class:'cile-predel'}));

      // Rozložení buněk.
      let nazevXY, hodnotaXY, trendBox, bulletBox, textXY, znakuNazev;
      if (narrow) {
        nazevXY = [6, y + 17]; hodnotaXY = [W - 6, y + 17]; znakuNazev = Math.floor((W - 90) / 6.9);
        trendBox = [6, y + 44, Math.min(96, W * .26), 30];
        bulletBox = [trendBox[0] + trendBox[2] + 14, y + 40, W - 8 - (trendBox[0] + trendBox[2] + 14), 40];
        textXY = [6, y + rh - 14];
      } else {
        znakuNazev = Math.floor(sl.sirkaNazev / 6.9);
        nazevXY = [sl.nazev, y + rh / 2 - 6]; hodnotaXY = [sl.hodnota, y + rh / 2 + 4];
        trendBox = [sl.trend, y + rh / 2 - 16, sl.sirkaTrend, 32];
        bulletBox = [sl.bullet, y + rh / 2 - 20, sl.bulletKonec - sl.bullet, 40];
        textXY = [sl.text, y + rh / 2 - 2];
      }
      a.append(G.svg('text', {x:nazevXY[0], y:nazevXY[1], class:'cile-nazev'}, zkrat(d.row.name, znakuNazev)));
      a.append(G.svg('text', {x:nazevXY[0], y:nazevXY[1] + 14, class:'cile-hranice-popis'}, zkrat(d.h.kratce, znakuNazev + 6)));
      a.append(G.svg('text', {x:hodnotaXY[0], y:hodnotaXY[1], 'text-anchor':'end', class:'cile-hodnota'}, d.v == null ? '—' : minus((Math.abs(d.v) >= 1000 ? ctyri : cislo).format(d.v)) + (procentni(d.row) ? L(' %', '%') : '')));
      if (d.rok && d.rok !== year) a.append(G.svg('text', {x:hodnotaXY[0], y:hodnotaXY[1] + 13, 'text-anchor':'end', class:'cile-rok'}, d.rok));

      // Minigraf vývoje s hranicí.
      const [tx, ty, tw, th] = trendBox;
      if (d.rada.length >= 2) {
        const hodnotyT = d.rada.map((b) => b.v).concat(d.h.hodnota);
        const sy = G.linearni(Math.min(...hodnotyT), Math.max(...hodnotyT), [ty + th, ty], {pocet:2});
        const r0 = Number(d.rada[0].rok), r1 = Number(d.rada.at(-1).rok);
        const sx = (r) => tx + (Number(r) - r0) / ((r1 - r0) || 1) * tw;
        const g = G.svg('g', {class:'cile-trend', 'aria-hidden':'true'});
        g.append(G.svg('line', {x1:tx, x2:tx + tw, y1:sy(d.h.hodnota), y2:sy(d.h.hodnota), class:'cile-trend-hranice'}));
        g.append(G.svg('path', {d:d.rada.map((b, k) => (k ? 'L' : 'M') + sx(b.rok).toFixed(1) + ' ' + sy(b.v).toFixed(1)).join(''), class:'cile-trend-cara'}));
        g.append(G.svg('circle', {cx:sx(d.rada.at(-1).rok), cy:sy(d.rada.at(-1).v), r:2.6, class:'cile-trend-bod'}));
        g.append(G.svg('text', {x:tx, y:ty + th + 10, class:'cile-trend-rok'}, d.rada[0].rok));
        g.append(G.svg('text', {x:tx + tw, y:ty + th + 10, 'text-anchor':'end', class:'cile-trend-rok'}, d.rada.at(-1).rok));
        a.append(g);
      } else a.append(G.svg('text', {x:tx, y:ty + th / 2 + 4, class:'cile-rok'}, L('málo let', 'too few years')));

      // Bullet graf.
      const [bx, by, bw, bh] = bulletBox;
      const body = [d.v, d.h.hodnota, d.medEu, d.medSvet, d.peer].filter((v) => v != null);
      const sx = G.linearni(Math.min(...body), Math.max(...body), [bx, bx + bw], {nula:!zuzit, rezerva:.03, pocet:narrow ? 3 : 4});
      const stred = by + bh / 2 - 4;
      const b = G.svg('g', {class:'cile-bullet', 'aria-hidden':'true'});
      const [d0, d1] = sx.domena;
      // Pásmo, které hranici splňuje.
      const okA = d.h.smer === 'nejvyse' ? d0 : d.h.hodnota, okB = d.h.smer === 'nejvyse' ? d.h.hodnota : d1;
      b.append(G.svg('rect', {x:bx, y:stred - 9, width:bw, height:18, class:'cile-pozadi'}));
      if (okB > okA) b.append(G.svg('rect', {x:sx(Math.max(d0, okA)), y:stred - 9, width:Math.max(0, sx(Math.min(d1, okB)) - sx(Math.max(d0, okA))), height:18, class:'cile-splneno'}));
      for (const t of sx.znacky) {
        b.append(G.svg('line', {x1:sx(t), x2:sx(t), y1:stred + 9, y2:stred + 12, class:'cile-tik'}));
      }
      for (const t of [sx.znacky[0], sx.znacky.at(-1)]) b.append(G.svg('text', {x:sx(t), y:stred + 22, 'text-anchor':t === sx.znacky[0] ? 'start' : 'end', class:'cile-znacka'}, minus(G.popisOsy(t))));
      if (d.v != null) {
        const z = sx(zuzit ? Math.max(d0, Math.min(d1, 0)) : 0), c = sx(d.v);
        b.append(G.svg('rect', {x:Math.min(z, c), y:stred - 4, width:Math.max(1.5, Math.abs(c - z)), height:8, fill:G.barvyRad[0], class:'cile-hodnota-pruh'}));
      }
      if (d.medSvet != null) b.append(G.svg('line', {x1:sx(d.medSvet), x2:sx(d.medSvet), y1:stred - 8, y2:stred + 8, class:'cile-median-svet'}));
      if (d.medEu != null) b.append(G.svg('path', {d:'M' + sx(d.medEu) + ' ' + (stred - 9) + 'l4 -5h-8z', class:'cile-median-eu'}));
      if (d.peer != null) b.append(G.svg('circle', {cx:sx(d.peer), cy:stred, r:4, fill:G.barvyRad[1], class:'cile-peer'}));
      b.append(G.svg('line', {x1:sx(d.h.hodnota), x2:sx(d.h.hodnota), y1:stred - 13, y2:stred + 13, class:'cile-hranice'}));
      a.append(b);

      // Slovní vzdálenost (u úzkého zobrazení na jednom řádku).
      const t1 = d.v == null ? L('bez údaje', 'no data') : d.vzd.text;
      const t2 = [d.v == null ? '' : d.vzd.stav, d.clen ? '' : L('stát mimo: ', 'not covered: ') + d.h.plati].filter(Boolean).join(' · ');
      if (narrow) {
        a.append(G.svg('text', {x:textXY[0], y:textXY[1], class:'cile-vzdalenost' + (d.vzd && !d.vzd.splneno ? ' mimo' : '')}, t1 + (t2 ? ' · ' + t2 : '')));
      } else {
        a.append(G.svg('text', {x:textXY[0], y:textXY[1], class:'cile-vzdalenost' + (d.vzd && !d.vzd.splneno ? ' mimo' : '')}, zkrat(t1, Math.floor(sl.sirkaText / 6.6))));
        if (t2) a.append(G.svg('text', {x:textXY[0], y:textXY[1] + 14, class:'cile-stav'}, zkrat(t2, Math.floor(sl.sirkaText / 6))));
      }

      a.addEventListener('pointermove', (e) => bub.ukazU(obsah(d), e));
      a.addEventListener('pointerleave', () => bub.skryj());
      a.addEventListener('focus', () => bub.ukaz(obsah(d), bx + bw / 2, y + 6));
      a.addEventListener('blur', () => bub.skryj());
      radky.append(a);
    });
    svg.append(radky);

    // Legenda.
    const legenda = G.html('ul', 'cile-legenda');
    const polozka = (trida, text, barva) => {
      const li = G.html('li');
      const s = G.html('span', 'cile-vzorek ' + trida);
      if (barva) s.style.background = barva;
      li.append(s, text);
      legenda.append(li);
    };
    polozka('pruh', ctx.country.name, G.barvyRad[0]);
    if (ctx.peer) polozka('bod', ctx.peer.name, G.barvyRad[1]);
    polozka('hranice', L('Hranice nebo cíl', 'Threshold or target'));
    polozka('splneno', L('Pásmo splňující hranici', 'Range that meets the threshold'));
    polozka('eu', L('Medián EU27', 'EU27 median'));
    polozka('svet', L('Medián světa', 'World median'));
    panel.append(legenda);
    panel.append(G.html('p', 'visual-unit', [L('Stupnice každého řádku je vlastní', 'Each row has its own scale') + (zuzit ? '' : L(' a začíná na nule', ', starting at zero')),
      L('Minigraf ukazuje vývoj státu do roku ' + year + ' s čárkovanou hranicí', 'The small chart shows the trend of the country up to ' + year + ', with the threshold as a dashed line'), L('Klik na řádek otevře ukazatel', 'Click a row to open the indicator')].join(' · ')));

    // Zdroje hranic.
    const zdroje = G.html('details', 'cile-zdroje');
    zdroje.append(G.html('summary', '', L('Zdroje hranic a cílů (', 'Sources of thresholds and targets (') + hranice.length + ')'));
    const seznam = G.html('ul');
    for (const h of hranice) {
      const li = G.html('li');
      const odkaz = G.html('a', '', h.zdroj);
      odkaz.href = h.url; odkaz.rel = 'noopener'; odkaz.target = '_blank';
      li.append(G.html('strong', '', radkyTematu.get(h.kod).name + ' · '), h.popis + '. ', odkaz, L('. Platí pro: ', '. Applies to: ') + h.plati + '.' + (h.pozn ? ' ' + h.pozn : ''));
      seznam.append(li);
    }
    zdroje.append(seznam);
    panel.append(zdroje);

    ctx.csvButton([[L('Ukazatel', 'Indicator'), L('Kód', 'Code'), L('Jednotka', 'Unit'), L('Rok údaje', 'Data year'), L('Stát', 'Country'), L('Hodnota', 'Value'), L('Hranice nebo cíl', 'Threshold or target'), L('Směr', 'Direction'), L('Rozdíl od hranice', 'Difference from threshold'), L('Jednotka rozdílu', 'Unit of difference'), L('Stav', 'Status'),
      ...(ctx.peer ? [ctx.peer.name + L(' · hodnota', ' · value')] : []), L('Medián EU27', 'EU27 median'), L('Medián světa', 'World median'), L('Států splňujících', 'Countries meeting it'), L('Států s údajem', 'Countries with data'), L('Platí pro', 'Applies to'), L('Zdroj hranice', 'Threshold source'), L('Odkaz', 'Link')],
      ...data.map((d) => [d.row.name, d.row.code, d.row.unit, d.rok || '', ctx.country.name, d.v, d.h.hodnota, d.h.smer === 'nejvyse' ? L('nejvýše', 'at most') : L('aspoň', 'at least'),
        d.vzd ? d.vzd.rozdil : null, jednotkaRozdilu(d.row), d.vzd ? d.vzd.stav || d.vzd.text : '',
        ...(ctx.peer ? [d.peer] : []), d.medEu, d.medSvet, d.podil, d.pocet, d.h.plati, d.h.zdroj, d.h.url])],
      ['cile', ctx.country.code, section.id, year].join('-'));
  }

  G.registruj({
    id:'cile', nazev:L('Vzdálenost od cíle', 'Distance to target'), poradi:63,
    ikona:'M2 10h12 M15 4v12 M2 7h18v6H2z M4 16l2-3 3 1 3-4',
    kdy:({section}) => Boolean(section.indicatorTopic) && section.rows.some((r) => HRANICE.some((h) => h.kod === r.code && h.tema === section.id)),
    klice:(params, row) => [...new Set(proTema(row.topic).map((h) => h.kod))],
    kresli,
    metoda:L('Tabulka obsahuje jen ukazatele, k nimž existuje doložitelná hranice nebo cíl (Maastrichtská kritéria, závazky NATO, cíle udržitelného rozvoje OSN, směrná hodnota WHO, cíl EU pro výzkum); zdroj každé hranice je pod grafem. Modrý pruh je hodnota vybraného státu, svislá tmavá čára hranice, světle zelené pásmo hodnoty, které ji splňují. Šedá čárka je medián všech států s údajem, trojúhelník nad pruhem medián EU27, oranžová tečka porovnávaný stát. Minigraf vlevo ukazuje vývoj státu v čase s čárkovanou hranicí. Vzdálenost je rozdíl hodnoty a hranice (u procent v procentních bodech). Některé hranice platí jen pro členy EU nebo NATO, nebo jen pro svět či EU jako celek; řádek to uvádí. Vojenské výdaje jsou ze SIPRI a nemusí přesně odpovídat definici NATO.', 'The chart covers only indicators with a documented threshold or target (Maastricht criteria, NATO commitments, UN Sustainable Development Goals, a WHO guideline value, the EU research target); the source of each one is listed below the chart. The blue bar is the value of the selected country, the dark vertical line the threshold and the light green band the values that meet it. The grey line is the median of all countries with data, the triangle above the bar the EU27 median and the orange dot the comparison country. The small chart on the left shows the trend of the country over time with the threshold as a dashed line. Distance is the difference between the value and the threshold (in percentage points for percentages). Some thresholds apply only to EU or NATO members, or only to the world or the EU as a whole; the row says so. Military expenditure comes from SIPRI and may not match the NATO definition exactly.')
  });
})();
