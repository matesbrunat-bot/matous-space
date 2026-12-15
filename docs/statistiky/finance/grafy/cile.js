'use strict';

// Vzdálenost od cíle: tabulka ukazatelů tématu, které mají doložitelnou referenční
// hranici nebo cíl. Řádek: název, hodnota, minigraf vývoje, bullet graf (hodnota,
// hranice, medián EU a světa) a slovní vzdálenost. Adresa: cile-srovnani=svet|eu
// (který medián je výrazný; výchozí oba), cile-rozsah=hranice (stupnice jen kolem hranice a hodnot).
(() => {
  const G = StatGrafy;
  const cislo = new Intl.NumberFormat('cs-CZ', {maximumSignificantDigits:3});
  const ctyri = new Intl.NumberFormat('cs-CZ', {maximumSignificantDigits:4});
  const minus = (t) => String(t).replace(/-(?=\d)/g, '−');
  const zkrat = (t, n) => t.length > n ? t.slice(0, n - 1) + '…' : t;

  // Referenční hranice a cíle. smer: 'nejvyse' = hodnota má být nejvýše hranice,
  // 'aspon' = aspoň hranice. plati: komu je hranice určena (jinak jde jen o srovnání).
  // Každou hranici jsme ověřili v uvedeném zdroji (prosinec 2026).
  const NATO = 'AL BE BG CA CZ DE DK EE EL ES FI FR GB HR HU IS IT LT LU LV ME MK NL NO PL PT RO SE SI SK TR US'.split(' ');
  const HRANICE = [
    {kod:'dluh-hdp', tema:'dluh', hodnota:60, smer:'nejvyse', druh:'hranice', kratce:'Maastricht 60 % HDP',
      popis:'Referenční hodnota hrubého veřejného dluhu 60 % HDP',
      zdroj:'Čl. 126 odst. 2 SFEU a čl. 1 Protokolu č. 12 o postupu při nadměrném schodku',
      url:'https://eur-lex.europa.eu/eli/treaty/tfeu_2016/pro_12/oj/eng', plati:'členské státy EU', clen:(c) => c.eu === true},
    {kod:'saldo-hdp', tema:'dluh', hodnota:-3, smer:'aspon', druh:'hranice', kratce:'Maastricht −3 % HDP',
      popis:'Referenční hodnota schodku veřejných financí 3 % HDP',
      zdroj:'Čl. 126 odst. 2 SFEU a čl. 1 Protokolu č. 12 o postupu při nadměrném schodku',
      url:'https://eur-lex.europa.eu/eli/treaty/tfeu_2016/pro_12/oj/eng', plati:'členské státy EU', clen:(c) => c.eu === true},
    {kod:'vojenske-vydaje', tema:'spolecnost', hodnota:2, smer:'aspon', druh:'cíl', kratce:'NATO 2 % HDP (Wales 2014)',
      popis:'Směrnice NATO vydávat na obranu aspoň 2 % HDP',
      zdroj:'Deklarace summitu NATO ve Walesu 2014, odst. 14',
      url:'https://www.nato.int/cps/en/natohq/official_texts_112964.htm', plati:'členové NATO', clen:(c) => NATO.includes(c.code),
      pozn:'NATO počítá obranné výdaje podle vlastní definice, naše řada je ze SIPRI.'},
    {kod:'vojenske-vydaje', tema:'spolecnost', hodnota:3.5, smer:'aspon', druh:'cíl', kratce:'NATO 3,5 % HDP do 2035 (Haag 2025)',
      popis:'Závazek vydávat do roku 2035 aspoň 3,5 % HDP na základní obranné potřeby (součást cíle 5 % HDP)',
      zdroj:'Deklarace summitu NATO v Haagu 2025, odst. 2–3',
      url:'https://www.nato.int/en/about-us/official-texts-and-resources/official-texts/2025/06/25/the-hague-summit-declaration', plati:'členové NATO (termín 2035)',
      clen:(c) => NATO.includes(c.code), pozn:'Termín je rok 2035. NATO počítá obranné výdaje podle vlastní definice, naše řada je ze SIPRI.'},
    {kod:'umrtnost-do-peti', tema:'zdravi', hodnota:25, smer:'nejvyse', druh:'cíl', kratce:'SDG 3.2: nejvýše 25 na 1 000', jednotka:'na 1 000',
      popis:'Úmrtnost do pěti let nejvýše 25 na 1 000 živě narozených do roku 2030',
      zdroj:'Cíl udržitelného rozvoje 3.2 (OSN, Agenda 2030)',
      url:'https://data.unicef.org/topic/child-survival/child-survival-sdgs/', plati:'všechny státy (do 2030)', clen:() => true},
    {kod:'ockovani', tema:'zdravi', hodnota:90, smer:'aspon', druh:'cíl', kratce:'IA2030: 90 % DTP3',
      popis:'Globální cíl proočkovanosti 90 % (DTP3) do roku 2030',
      zdroj:'WHO, Immunization Agenda 2030, ukazatel IG 3.1',
      url:'https://www.who.int/data/gho/indicator-metadata-registry/imr-details/7791', plati:'globální cíl (do 2030)', clen:() => true,
      pozn:'Cíl je stanoven pro svět jako celek, ne pro jednotlivé státy.'},
    {kod:'elektrina', tema:'podminky', hodnota:100, smer:'aspon', druh:'cíl', kratce:'SDG 7.1: 100 %',
      popis:'Všeobecný přístup k elektřině do roku 2030 (ukazatel SDG 7.1.1)',
      zdroj:'Cíl udržitelného rozvoje 7.1 (OSN, Agenda 2030)',
      url:'https://unstats.un.org/sdgs/metadata/', plati:'všechny státy (do 2030)', clen:() => true},
    {kod:'pitna-voda', tema:'podminky', hodnota:100, smer:'aspon', druh:'cíl', kratce:'SDG 1.4: 100 %',
      popis:'Přístup všech lidí k základním službám včetně základní služby pitné vody do roku 2030 (součást ukazatele SDG 1.4.1)',
      zdroj:'Cíl udržitelného rozvoje 1.4, metadata ukazatele 1.4.1',
      url:'https://worldbank.github.io/sdg-metadata/metadata/en/1-4-1', plati:'všechny státy (do 2030)', clen:() => true,
      pozn:'Cíl 6.1 požaduje bezpečně spravovanou vodu, kterou naše řada neměří.'},
    {kod:'chudoba', tema:'spolecnost', hodnota:0, smer:'nejvyse', druh:'cíl', kratce:'SDG 1.1: vymýcení',
      popis:'Vymýtit extrémní chudobu do roku 2030',
      zdroj:'Cíl udržitelného rozvoje 1.1 (OSN, Agenda 2030)',
      url:'https://unstats.un.org/sdgs/metadata/', plati:'všechny státy (do 2030)', clen:() => true},
    {kod:'vydaje-vzdelavani', tema:'vzdelavani', hodnota:4, smer:'aspon', druh:'cíl', kratce:'Incheon: aspoň 4–6 % HDP',
      popis:'Veřejné výdaje na vzdělávání aspoň 4–6 % HDP (graf ukazuje dolní mez 4 %)',
      zdroj:'Incheonská deklarace a Rámec pro akci Vzdělávání 2030 (UNESCO 2015), potvrzeno na summitu OSN o proměně vzdělávání 2022',
      url:'https://www.un.org/en/transforming-education-summit/financing-education', plati:'všechny státy', clen:() => true,
      pozn:'Druhou mezí je 15–20 % veřejných výdajů, tu naše řada neměří.'},
    {kod:'vyzkum', tema:'vzdelavani', hodnota:3, smer:'aspon', druh:'cíl', kratce:'EU: 3 % HDP',
      popis:'Investovat 3 % HDP Unie do výzkumu a vývoje',
      zdroj:'Doporučení Rady (EU) 2021/2122 o Paktu pro výzkum a inovace v Evropě (cíl z Barcelony 2002)',
      url:'https://eur-lex.europa.eu/eli/reco/2021/2122/oj', plati:'EU jako celek', clen:(c) => c.eu === true,
      pozn:'Cíl platí pro EU jako celek, k němuž státy přispívají.'},
    {kod:'pm25', tema:'prostredi', hodnota:5, smer:'nejvyse', druh:'hranice', kratce:'WHO 2021: 5 µg/m³',
      popis:'Směrná hodnota WHO pro roční průměr PM2,5',
      zdroj:'WHO global air quality guidelines (2021)',
      url:'https://www.who.int/publications/i/item/9789240034228', plati:'doporučení pro všechny státy', clen:() => true}
  ];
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
  const jednotkaRozdilu = (row) => procentni(row) ? 'p. b.' : row.unit;

  // Slovní vzdálenost od hranice.
  function vzdalenost(v, h, row) {
    const rozdil = v - h.hodnota, abs = Math.abs(rozdil);
    const nazev = h.druh === 'hranice' ? 'hranicí' : 'cílem';
    const splneno = h.smer === 'nejvyse' ? v <= h.hodnota : v >= h.hodnota;
    if (Number(cislo.format(abs).replace(/\s/g, '').replace(',', '.')) === 0 || abs < 1e-9)
      return {text:'přesně na ' + (h.druh === 'hranice' ? 'hranici' : 'cíli'), splneno:true, rozdil};
    const kolik = 'o ' + new Intl.NumberFormat('cs-CZ', {maximumFractionDigits:abs >= 10 ? 1 : 2}).format(abs) + ' ' + (h.jednotka || jednotkaRozdilu(row)) + ' ' + (rozdil > 0 ? 'nad ' : 'pod ') + nazev;
    return {text:kolik, splneno, rozdil, stav:splneno ? (h.druh === 'hranice' ? 'v mezích' : 'splněno') : (h.druh === 'hranice' ? 'překročeno' : 'nesplněno')};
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
    ctx.heading('Vzdálenost od cíle', [ctx.country.name, section.name, year].join(' · '));
    panel.append(G.lista(
      G.prepinac('Stupnice', 'cile-rozsah', [[null, 'Od nuly'], ['hranice', 'Kolem hranice']], zuzit ? 'hranice' : null, deps.href)));
    if (!hranice.length) {
      panel.append(G.html('p', '', 'V tomto tématu nemáme žádný ukazatel s doloženou hranicí nebo cílem.'));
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
      'aria-label':'Vzdálenost od cíle · ' + ctx.country.name + ' · ' + section.name + ' · ' + year});
    plocha.append(svg);
    if (!narrow) {
      const g = G.svg('g', {class:'cile-hlavicka', 'aria-hidden':'true'});
      g.append(G.svg('text', {x:sl.nazev, y:14}, 'Ukazatel a hranice'),
        G.svg('text', {x:sl.hodnota, y:14, 'text-anchor':'end'}, 'Hodnota'),
        G.svg('text', {x:sl.trend, y:14}, 'Vývoj'),
        G.svg('text', {x:sl.bullet, y:14}, 'Hodnota, hranice a mediány'),
        G.svg('text', {x:sl.text, y:14}, 'Vzdálenost'));
      svg.append(g);
    }

    const bub = G.bublina(plocha);
    const hodn = (v, row) => v == null ? '—' : minus(deps.chartValue(v, row));
    const obsah = (d) => [G.html('strong', '', d.row.name),
      G.html('span', 'mono', ctx.country.name + ': ' + hodn(d.v, d.row) + (d.rok && d.rok !== year ? ' (' + d.rok + ')' : '')), G.html('br'),
      G.html('span', 'mono', (d.h.druh === 'hranice' ? 'Hranice: ' : 'Cíl: ') + d.h.popis), G.html('br'),
      ...(d.peer != null ? [G.html('span', 'mono', ctx.peer.name + ': ' + hodn(d.peer, d.row)), G.html('br')] : []),
      G.html('small', '', ['Medián EU ' + hodn(d.medEu, d.row), 'medián světa ' + hodn(d.medSvet, d.row),
        d.podil != null ? 'hranici splňuje ' + d.podil + ' z ' + d.pocet + ' států s údajem' : '', 'Platí pro: ' + d.h.plati, d.h.pozn || ''].filter(Boolean).join(' · '))];

    const radky = G.svg('g', {class:'cile-radky'});
    data.forEach((d, i) => {
      const y = hlavicka + i * rh;
      const aktivni = d.row.code === ctx.item.code;
      const a = G.svg('a', {href:deps.href({ukazatel:section.id + '.' + d.row.code, typ:null}),
        class:'cile-radek' + (aktivni ? ' aktivni' : ''),
        'aria-label':d.row.name + ', ' + d.h.kratce + ': ' + (d.v == null ? 'bez údaje' : hodn(d.v, d.row) + ', ' + d.vzd.text + (d.vzd.stav ? ', ' + d.vzd.stav : ''))});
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
      a.append(G.svg('text', {x:hodnotaXY[0], y:hodnotaXY[1], 'text-anchor':'end', class:'cile-hodnota'}, d.v == null ? '—' : minus((Math.abs(d.v) >= 1000 ? ctyri : cislo).format(d.v)) + (procentni(d.row) ? ' %' : '')));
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
      } else a.append(G.svg('text', {x:tx, y:ty + th / 2 + 4, class:'cile-rok'}, 'málo let'));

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
      const t1 = d.v == null ? 'bez údaje' : d.vzd.text;
      const t2 = [d.v == null ? '' : d.vzd.stav, d.clen ? '' : 'stát mimo: ' + d.h.plati].filter(Boolean).join(' · ');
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
    polozka('hranice', 'Hranice nebo cíl');
    polozka('splneno', 'Pásmo splňující hranici');
    polozka('eu', 'Medián EU27');
    polozka('svet', 'Medián světa');
    panel.append(legenda);
    panel.append(G.html('p', 'visual-unit', ['Stupnice každého řádku je vlastní' + (zuzit ? '' : ' a začíná na nule'),
      'Minigraf ukazuje vývoj státu do roku ' + year + ' s čárkovanou hranicí', 'Klik na řádek otevře ukazatel'].join(' · ')));

    // Zdroje hranic.
    const zdroje = G.html('details', 'cile-zdroje');
    zdroje.append(G.html('summary', '', 'Zdroje hranic a cílů (' + hranice.length + ')'));
    const seznam = G.html('ul');
    for (const h of hranice) {
      const li = G.html('li');
      const odkaz = G.html('a', '', h.zdroj);
      odkaz.href = h.url; odkaz.rel = 'noopener'; odkaz.target = '_blank';
      li.append(G.html('strong', '', radkyTematu.get(h.kod).name + ' · '), h.popis + '. ', odkaz, '. Platí pro: ' + h.plati + '.' + (h.pozn ? ' ' + h.pozn : ''));
      seznam.append(li);
    }
    zdroje.append(seznam);
    panel.append(zdroje);

    ctx.csvButton([['Ukazatel', 'Kód', 'Jednotka', 'Rok údaje', 'Stát', 'Hodnota', 'Hranice nebo cíl', 'Směr', 'Rozdíl od hranice', 'Jednotka rozdílu', 'Stav',
      ...(ctx.peer ? [ctx.peer.name + ' · hodnota'] : []), 'Medián EU27', 'Medián světa', 'Států splňujících', 'Států s údajem', 'Platí pro', 'Zdroj hranice', 'Odkaz'],
      ...data.map((d) => [d.row.name, d.row.code, d.row.unit, d.rok || '', ctx.country.name, d.v, d.h.hodnota, d.h.smer === 'nejvyse' ? 'nejvýše' : 'aspoň',
        d.vzd ? d.vzd.rozdil : null, jednotkaRozdilu(d.row), d.vzd ? d.vzd.stav || d.vzd.text : '',
        ...(ctx.peer ? [d.peer] : []), d.medEu, d.medSvet, d.podil, d.pocet, d.h.plati, d.h.zdroj, d.h.url])],
      ['cile', ctx.country.code, section.id, year].join('-'));
  }

  G.registruj({
    id:'cile', nazev:'Vzdálenost od cíle', poradi:63,
    ikona:'M2 10h12 M15 4v12 M2 7h18v6H2z M4 16l2-3 3 1 3-4',
    kdy:({section}) => Boolean(section.indicatorTopic) && section.rows.some((r) => HRANICE.some((h) => h.kod === r.code && h.tema === section.id)),
    klice:(params, row) => [...new Set(proTema(row.topic).map((h) => h.kod))],
    kresli,
    metoda:'Tabulka obsahuje jen ukazatele, k nimž existuje doložitelná hranice nebo cíl (Maastrichtská kritéria, závazky NATO, cíle udržitelného rozvoje OSN, směrná hodnota WHO, cíl EU pro výzkum); zdroj každé hranice je pod grafem. Modrý pruh je hodnota vybraného státu, svislá tmavá čára hranice, světle zelené pásmo hodnoty, které ji splňují. Šedá čárka je medián všech států s údajem, trojúhelník nad pruhem medián EU27, oranžová tečka porovnávaný stát. Minigraf vlevo ukazuje vývoj státu v čase s čárkovanou hranicí. Vzdálenost je rozdíl hodnoty a hranice (u procent v procentních bodech). Některé hranice platí jen pro členy EU nebo NATO, nebo jen pro svět či EU jako celek; řádek to uvádí. Vojenské výdaje jsou ze SIPRI a nemusí přesně odpovídat definici NATO.'
  });
})();
