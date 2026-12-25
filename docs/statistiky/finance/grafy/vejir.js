'use strict';

// Vývoj s prognózou: skutečné hodnoty plnou čarou, prognóza MMF (WEO) čárkovaně.
// Prognózy se načítají ze samostatného souboru data/v1/prognozy/<ukazatel>.<otisk>.json
// (klíč forecasts v index.json), nikdy se nemíchají se skutečnými hodnotami.
// Pás nejistoty se nekreslí: MMF ho k prognózám jednotlivých států nezveřejňuje.
// Adresa: vejir-osa=nula (svislá osa vždy od nuly).
(() => {
  const G = StatGrafy;
  const {L, locale} = StatJazyk;
  const UKAZATELE = ['dluh-hdp', 'saldo-hdp', 'primarni-saldo-hdp', 'cisty-dluh-hdp'];
  const cislo = new Intl.NumberFormat(locale, {minimumFractionDigits:1, maximumFractionDigits:1});
  const kratce = (v) => v == null ? '—' : cislo.format(v).replace('-', '−') + L(' %', '%');
  const osa = (v) => G.popisOsy(v).replace('-', '−');
  const zkrat = (t, n) => t.length > n ? t.slice(0, n - 1) + '…' : t;

  // ---------- Načtení prognóz ----------
  const zaklad = () => new URL('data/v1/', StatJazyk.koren);
  let index = null;
  const soubory = new Map();
  async function prognoza(kod) {
    index ||= fetch(new URL('index.json', zaklad()), {cache:'no-cache'}).then((r) => r.ok ? r.json() : {}).catch(() => ({}));
    const cesta = (await index).forecasts?.[kod];
    if (!cesta) return {soubor:null};
    if (!soubory.has(cesta)) {
      const nacteni = typeof CountryDataStore === 'function' ? CountryDataStore.fetchFile(zaklad(), cesta)
        : fetch(new URL(cesta, zaklad())).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
      soubory.set(cesta, nacteni.then((soubor) => ({soubor}), () => { soubory.delete(cesta); return {soubor:null, chyba:true}; }));
    }
    return soubory.get(cesta);
  }
  const MESICE = L(['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec'],
    ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']);
  const vydani = (t) => /^\d{4}-\d{2}-\d{2}$/.test(t || '') ? Number(t.slice(8)) + L('. ' + Number(t.slice(5, 7)) + '. ', ' ' + MESICE[Number(t.slice(5, 7)) - 1] + ' ') + t.slice(0, 4) : t || '';

  let sledovac;
  function sirkaPanelu(panel) {
    const cs = getComputedStyle(panel);
    const w = panel.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
    const W = Math.max(280, Math.floor(w > 0 ? w : Math.min(1000, document.documentElement.clientWidth - 40)));
    sledovac?.disconnect();
    if (typeof ResizeObserver === 'function') {
      sledovac = new ResizeObserver(() => {
        if (!panel.isConnected || panel.dataset.type !== 'vejir') { sledovac.disconnect(); return; }
        const nove = panel.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
        if (nove > 0 && Math.abs(Math.max(280, Math.floor(nove)) - W) > 20) { sledovac.disconnect(); G.prekresli(); }
      });
      sledovac.observe(panel);
    }
    return W;
  }

  let poradiKresleni = 0;
  async function kresli(panel, ctx) {
    const {params, db, item, deps, period} = ctx;
    const tah = ++poradiKresleni;
    const prvni = ctx.country || ctx.primary?.country, druhy = ctx.peer;
    const staty = [prvni, druhy].filter(Boolean);
    const odNuly = params.get('vejir-osa') === 'nula';
    ctx.heading(L('Vývoj s prognózou', 'Trend with forecast'), item.name + L(' · načítám prognózy…', ' · loading forecasts…'));
    const {soubor, chyba} = await prognoza(item.code);
    if (tah !== poradiKresleni || !panel.isConnected || panel.dataset.type !== 'vejir') return;
    panel.replaceChildren();

    // ---------- Řady ----------
    const hodnota = (y, geo) => { const v = db.indicatorData[y]?.[geo]?.[item.code]?.[0]; return Number.isFinite(v) ? v : null; };
    const historie = (period?.length ? period : db.years);
    const rady = staty.map((c, i) => {
      const body = historie.map((y) => ({rok:Number(y), v:hodnota(y, c.code)})).filter((b) => b.v != null);
      const posledniVsech = [...db.years].reverse().find((y) => hodnota(y, c.code) != null);
      const hranice = Math.max(Number(posledniVsech || 0), db.indicators?.weo?.[c.code]?.[item.code]?.lastHistorical || 0);
      const prog = soubor ? Object.entries(soubor.years || {}).map(([y, s]) => ({rok:Number(y), v:s?.[c.code]?.[0]}))
        .filter((b) => Number.isFinite(b.v) && b.rok > hranice).sort((a, b) => a.rok - b.rok) : [];
      return {stat:c, barva:G.barvyRad[i], body, prog, posledni:body.at(-1)};
    });
    const sPrognozou = rady.filter((r) => r.prog.length);
    const vsechnyRoky = [...new Set(rady.flatMap((r) => [...r.body, ...r.prog].map((b) => b.rok)))].sort((a, b) => a - b);

    const popisek = [staty.map((c) => c.name).join(L(' a ', ' and ')), vsechnyRoky.length ? vsechnyRoky[0] + '–' + vsechnyRoky.at(-1) : '', item.unit].filter(Boolean).join(' · ');
    ctx.heading(L('Vývoj s prognózou', 'Trend with forecast'), popisek);
    panel.append(G.lista(G.prepinac(L('Svislá osa', 'Vertical axis'), 'vejir-osa', [[null, L('Podle dat', 'Fit to data')], ['nula', L('Od nuly', 'From zero')]], odNuly ? 'nula' : null, deps.href)));

    const zprava = G.html('p', 'vejir-zprava');
    if (chyba) zprava.textContent = L('Soubor s prognózami se nepodařilo načíst. Graf ukazuje jen skutečné hodnoty.', 'The forecast file could not be loaded. The chart shows only actual values.');
    else if (!soubor) zprava.textContent = L('Prognóza MMF pro ukazatel „' + item.name + '“ zatím v datech není. Graf ukazuje jen skutečné hodnoty.',
      'The data do not yet include an IMF forecast for “' + item.name + '”. The chart shows only actual values.');
    else if (!sPrognozou.length) zprava.textContent = L('Pro ' + staty.map((c) => c.name).join(' ani ') + ' prognóza MMF v datech není', 'The data include no IMF forecast for ' + staty.map((c) => c.name).join(' or ')) +
      (staty.some((c) => c.eu) ? L(' (u států EU přebíráme dluh a saldo z Eurostatu, který prognózy nezveřejňuje)', ' (for EU countries, debt and the balance come from Eurostat, which does not publish forecasts)') : '') +
      L('. Graf ukazuje jen skutečné hodnoty.', '. The chart shows only actual values.');
    else zprava.textContent = L('Prognóza: MMF World Economic Outlook', 'Forecast: IMF World Economic Outlook') + (soubor.release ? L(', vydání ', ', released ') + vydani(soubor.release) : '') +
      L('. Pás nejistoty nekreslíme, protože MMF ho k prognózám jednotlivých států nezveřejňuje.', '. No uncertainty band is drawn, because the IMF does not publish one for its country forecasts.');
    panel.append(zprava);
    if (!vsechnyRoky.length) { panel.append(G.html('p', '', L('Pro vybrané státy nejsou ve zvoleném období žádné údaje.', 'No data for the selected countries in this period.'))); return; }

    // ---------- Legenda ----------
    const legenda = G.html('ul', 'vejir-legenda');
    const polozka = (trida, barva, text) => {
      const li = G.html('li', trida), v = G.html('span', 'vejir-vzorek');
      v.style.setProperty('--barva', barva);
      li.append(v, text);
      legenda.append(li);
    };
    for (const r of rady) polozka('', r.barva, r.stat.name + (r === rady[0] ? L(' · vybraný', ' · selected') : L(' · porovnávaný', ' · compared')) +
      (r.prog.length && r.posledni ? L(' · skutečnost do ', ' · actual data to ') + r.posledni.rok : ''));
    if (sPrognozou.length) polozka('prognoza', '#33507a', L('Prognóza MMF (čárkovaně na podbarveném pozadí)', 'IMF forecast (dashed, on a shaded background)'));
    panel.append(legenda);

    // ---------- Rozměry ----------
    const W = sirkaPanelu(panel), uzky = W < 540;
    const plocha = G.html('div', 'vejir-plocha');
    panel.append(plocha);
    const H = G.vyska(uzky ? 300 : 360, plocha);
    const textKonce = (r) => { const b = r.prog.at(-1) || r.posledni; return b ? zkrat(r.stat.name, uzky ? 9 : 16) + ' ' + kratce(b.v) : ''; };
    const levy = uzky ? 34 : 44, pravy = Math.min(W * .34, 14 + Math.max(0, ...rady.map((r) => textKonce(r).length * 6.6))), nahore = 26, dole = 26;
    const r0 = vsechnyRoky[0], r1 = vsechnyRoky.at(-1);
    const x = (rok) => levy + (r1 === r0 ? .5 : (rok - r0) / (r1 - r0)) * (W - levy - pravy);
    const hodnoty = rady.flatMap((r) => [...r.body, ...r.prog].map((b) => b.v));
    const y = G.linearni(Math.min(...hodnoty), Math.max(...hodnoty), [H - dole, nahore], {nula:odNuly || Math.min(...hodnoty) < 0, pocet:uzky ? 4 : 5, rezerva:.06});

    const svg = G.svg('svg', {class:'graf-hlavni vejir-svg', viewBox:'0 0 ' + W + ' ' + H, width:W, height:H, tabindex:0, role:'img',
      'aria-label':item.name + ' · ' + popisek + (sPrognozou.length ? L(' · s prognózou MMF', ' · with IMF forecast') : L(' · bez prognózy', ' · no forecast')) + L(' · šipkami vlevo a vpravo procházíš roky', ' · use the left and right arrow keys to move between years')});
    plocha.append(svg);

    // Pozadí prognózy od posledního skutečného roku.
    const zacatekPrognozy = sPrognozou.length ? Math.min(...sPrognozou.map((r) => r.posledni?.rok ?? r.prog[0].rok - 1)) : null;
    if (zacatekPrognozy != null) {
      const xp = Math.max(levy, x(zacatekPrognozy));
      svg.append(G.svg('rect', {class:'vejir-oblast', x:xp, y:nahore - 18, width:W - pravy - xp, height:H - dole - nahore + 18}));
      svg.append(G.svg('line', {class:'vejir-hranice', x1:xp, x2:xp, y1:nahore - 18, y2:H - dole}));
      // Popisky oddělují skutečnost a prognózu i bez barev: vlevo skutečnost, vpravo prognóza MMF s měsícem vydání.
      const mesic = /^\d{4}-\d{2}/.test(soubor?.release || '') ? ' · ' + MESICE[Number(soubor.release.slice(5, 7)) - 1] + ' ' + soubor.release.slice(0, 4) : '';
      svg.append(G.svg('text', {class:'vejir-oblast-popis', x:xp + 6, y:nahore - 6}, (uzky ? L('prognóza', 'forecast') : L('prognóza MMF', 'IMF forecast') + mesic) + ' →'));
      if (xp - levy > 90) svg.append(G.svg('text', {class:'vejir-oblast-popis vejir-skutecnost-popis', x:xp - 6, y:nahore - 6, 'text-anchor':'end'}, L('← skutečnost', '← actual')));
    }
    const mrizka = G.svg('g', {class:'graf-mrizka'});
    for (const t of y.znacky) {
      mrizka.append(G.svg('line', {x1:levy, x2:W - pravy, y1:y(t), y2:y(t), class:t === 0 ? 'nula' : null}));
      mrizka.append(G.svg('text', {x:levy - 5, y:y(t) + 4, 'text-anchor':'end', class:'vejir-znacka'}, osa(t)));
    }
    svg.append(mrizka);
    const krokX = (W - levy - pravy) / Math.max(1, r1 - r0);
    const krokPopisku = Math.max(1, Math.ceil((uzky ? 30 : 38) / krokX));
    for (let rok = r0; rok <= r1; rok++) {
      if ((r1 - rok) % krokPopisku) continue;
      svg.append(G.svg('text', {x:x(rok), y:H - 8, 'text-anchor':'middle', class:'vejir-rok'}, uzky && krokX * krokPopisku < 34 ? "'" + String(rok).slice(2) : rok));
    }

    // ---------- Čáry ----------
    // Skutečné hodnoty: chybějící rok čáru přeruší. Prognóza navazuje na poslední skutečný rok vždy.
    const cesta = (body, souvisle = false) => {
      let d = '', pred = null;
      for (const b of body) { d += (pred && (souvisle || b.rok === pred.rok + 1) ? 'L' : 'M') + x(b.rok) + ' ' + y(b.v); pred = b; }
      return d;
    };
    for (const r of [...rady].reverse()) {
      const g = G.svg('g', {class:'vejir-rada'});
      g.style.setProperty('--barva', r.barva);
      if (r.prog.length) g.append(G.svg('path', {class:'vejir-prognoza', d:cesta(r.posledni ? [r.posledni, ...r.prog] : r.prog, true)}));
      g.append(G.svg('path', {class:'vejir-historie', d:cesta(r.body)}));
      for (const b of r.body) g.append(G.svg('circle', {class:'vejir-bod', cx:x(b.rok), cy:y(b.v), r:2.6}));
      for (const b of r.prog) g.append(G.svg('circle', {class:'vejir-bod prognoza', cx:x(b.rok), cy:y(b.v), r:2.6}));
      svg.append(g);
    }
    // Popisky na konci řad bez překryvu.
    const konecne = rady.filter((r) => r.prog.at(-1) || r.posledni).map((r) => { const b = r.prog.at(-1) || r.posledni; return {r, b, yy:y(b.v)}; })
      .sort((a, b) => a.yy - b.yy);
    konecne.forEach((k, i) => { if (i && k.yy - konecne[i - 1].yy < 14) k.yy = konecne[i - 1].yy + 14; });
    for (const k of konecne) {
      const t = G.svg('text', {class:'vejir-popisek', x:x(k.b.rok) + 7, y:k.yy + 4}, textKonce(k.r));
      t.style.fill = k.r.barva;
      svg.append(t);
    }

    // ---------- Odečet ----------
    const kurzor = G.svg('line', {class:'vejir-kurzor', visibility:'hidden', y1:nahore - 18, y2:H - dole});
    const znacky = rady.map((r) => { const c = G.svg('circle', {class:'vejir-aktivni', r:5, visibility:'hidden'}); c.style.stroke = r.barva; return c; });
    svg.append(kurzor, ...znacky);
    const bub = G.bublina(plocha);
    const najdi = (r, rok) => r.body.find((b) => b.rok === rok) ? {b:r.body.find((b) => b.rok === rok), druh:L('skutečnost', 'actual')} :
      r.prog.find((b) => b.rok === rok) ? {b:r.prog.find((b) => b.rok === rok), druh:L('prognóza MMF', 'IMF forecast')} : null;
    let aktivni = vsechnyRoky.at(-1);
    const ukaz = (rok, udalost) => {
      aktivni = rok;
      kurzor.setAttribute('x1', x(rok)); kurzor.setAttribute('x2', x(rok)); kurzor.setAttribute('visibility', 'visible');
      const obsah = [G.html('strong', '', String(rok))];
      rady.forEach((r, i) => {
        const n = najdi(r, rok);
        znacky[i].setAttribute('visibility', n ? 'visible' : 'hidden');
        if (n) { znacky[i].setAttribute('cx', x(rok)); znacky[i].setAttribute('cy', y(n.b.v)); }
        obsah.push(G.html('span', 'vejir-radek', r.stat.name + ': ' + (n ? deps.chartValue(n.b.v, item) + ' · ' + n.druh : L('bez údaje', 'no data'))));
      });
      if (udalost?.clientX) bub.ukazU(obsah, udalost);
      else {
        const s = svg.getBoundingClientRect(), k = plocha.getBoundingClientRect(), m = s.width / W;
        const vrch = Math.min(...rady.map((r) => najdi(r, rok)).filter(Boolean).map((n) => y(n.b.v)), H / 2);
        bub.ukaz(obsah, s.left - k.left + x(rok) * m, s.top - k.top + vrch * m);
      }
    };
    const skryj = () => { for (const z of [kurzor, ...znacky]) z.setAttribute('visibility', 'hidden'); bub.skryj(); };
    const rokZUdalosti = (e) => {
      const s = svg.getBoundingClientRect(), px = (e.clientX - s.left) * W / s.width;
      return vsechnyRoky.reduce((a, b) => Math.abs(x(b) - px) < Math.abs(x(a) - px) ? b : a, vsechnyRoky[0]);
    };
    svg.addEventListener('pointermove', (e) => ukaz(rokZUdalosti(e), e));
    svg.addEventListener('pointerdown', (e) => ukaz(rokZUdalosti(e), e));
    svg.addEventListener('pointerleave', skryj);
    svg.addEventListener('focus', () => ukaz(aktivni));
    svg.addEventListener('blur', skryj);
    svg.addEventListener('keydown', (e) => {
      const i = vsechnyRoky.indexOf(aktivni);
      const cil = {ArrowLeft:i - 1, ArrowRight:i + 1, Home:0, End:vsechnyRoky.length - 1}[e.key];
      if (cil == null) return;
      e.preventDefault();
      ukaz(vsechnyRoky[Math.max(0, Math.min(vsechnyRoky.length - 1, cil))]);
    });

    panel.append(G.html('p', 'visual-unit', [L('Jednotka · ', 'Unit · ') + (item.unit || ''), sPrognozou.length ? L('plná čára = skutečnost, čárkovaná = prognóza', 'solid line = actual, dashed = forecast') : '', L('najeď na graf nebo jej vyber klávesou Tab', 'hover over the chart or select it with Tab')].filter(Boolean).join(' · ')));
    ctx.csvButton([L(['Stát', 'Kód', 'Ukazatel', 'Jednotka', 'Rok', 'Hodnota', 'Druh', 'Vydání prognózy'], ['Country', 'Code', 'Indicator', 'Unit', 'Year', 'Value', 'Type', 'Forecast release']),
      ...rady.flatMap((r) => [...r.body.map((b) => [r.stat.name, r.stat.code, item.name, item.unit, b.rok, b.v, L('skutečnost', 'actual'), '']),
        ...r.prog.map((b) => [r.stat.name, r.stat.code, item.name, item.unit, b.rok, b.v, L('prognóza MMF WEO', 'IMF WEO forecast'), soubor?.release || ''])])],
    [L('vyvoj-prognoza', 'trend-forecast'), item.code, r0, r1].join('-'));
  }

  G.registruj({
    id:'vejir', nazev:L('Vývoj s prognózou', 'Trend with forecast'), rada:true, poradi:29,
    ikona:'M2 14l4-3 4 1 4-4 M14 8l6-4 M14 8l6 0 M14 8l6 4',
    kdy:({row, time}) => time && UKAZATELE.includes(row.code) &&
      typeof CountryDataStore === 'function' && Boolean(CountryDataStore.forecasts?.[row.code]),
    kresli,
    metoda:L('Plná čára spojuje skutečné hodnoty, čárkovaná navazuje od posledního skutečného roku prognózou MMF z aktuálního vydání World Economic Outlook. ' +
      'Prognózy ukládáme do samostatného souboru a s pozorováními je nemícháme; v tabulkách a ostatních grafech se neobjeví. ' +
      'Pás nejistoty nekreslíme: MMF k prognózám jednotlivých států rozptyl nezveřejňuje a vlastní odhad bychom nemohli doložit. ' +
      'Prognózy MMF bývají na několik let dopředu nepřesné, zvlášť u dluhu a salda v obdobích krizí. ' +
      'U států EU jsou skutečné hodnoty dluhu a salda z Eurostatu, ke kterým prognózu MMF nepřipojujeme. ' +
      'Když prognóza v datech není, graf ukáže jen skutečné hodnoty.',
      'The solid line joins actual values. From the last actual year it continues as a dashed line with the IMF forecast from the current World Economic Outlook. ' +
      'Forecasts are stored in a separate file and never mixed with observations, so they do not appear in the tables or other charts. ' +
      'No uncertainty band is drawn: the IMF does not publish one for its country forecasts and an estimate of our own could not be backed up. ' +
      'IMF forecasts several years ahead tend to be inaccurate, especially for debt and the balance in times of crisis. ' +
      'For EU countries, actual debt and balance figures come from Eurostat, and the IMF forecast is not attached to them. ' +
      'When the data include no forecast, the chart shows only actual values.')
  });
})();
