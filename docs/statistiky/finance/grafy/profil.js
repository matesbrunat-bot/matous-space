'use strict';

// Percentilový profil státu: jeden řádek na každý ukazatel tématu. V řádku je
// rozložení všech států (šedé tečky, pruh 10.–90. percentilu a medián), vybraný
// a porovnávaný stát a vpravo hodnota s pořadím. Každý řádek má vlastní stupnici.
// Adresa: profil-osa=percentil (společná osa 0–100), profil-skupina=eu (jen státy EU27),
// profil-tecky=ne (jen pruh a medián).
(() => {
  const G = StatGrafy;
  const {L, locale, mnozne} = StatJazyk;
  const cislo = new Intl.NumberFormat(locale, {maximumSignificantDigits:3});
  const celaCisla = new Intl.NumberFormat(locale, {maximumFractionDigits:0});
  const zkrat = (t, n) => t.length > n ? t.slice(0, n - 1) + '…' : t;
  const ctyri = new Intl.NumberFormat(locale, {maximumSignificantDigits:3});
  // Krátká hodnota do pravého sloupce (jednotka je pod názvem řádku).
  const kratce = (v, row) => minus((Math.abs(v) >= 1000 ? celaCisla : ctyri).format(v)) + (!row.unit || row.unit.startsWith('%') ? L(' %', '%') : '');
  const minus = (t) => String(t).replace(/-(?=\d)/g, '−');
  const sirkaTextu = (t, px) => String(t).length * px * .56;

  // Kódy ukazatelů podle témat. Registr klice() dostává jen řádek, proto si
  // katalog zapamatujeme při prvním kreslení a další načtení už vyžádá všechna data tématu.
  const temata = new Map();
  let vyzadano = new Set();
  function zapamatuj(db) {
    if (temata.size || !db?.indicators?.items) return;
    for (const i of db.indicators.items) {
      if (!temata.has(i.topic)) temata.set(i.topic, []);
      temata.get(i.topic).push(i.code);
    }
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

  const hodnota = (db, rok, geo, kod) => {
    const v = db.indicatorData[rok]?.[geo]?.[kod]?.[0];
    return Number.isFinite(v) ? v : null;
  };

  // Údaje jednoho ukazatele: rok (zvolený, jinak poslední dřívější s údajem vybraného státu),
  // hodnoty států ve skupině, pořadí a percentil vybraného a porovnávaného státu.
  function radekUkazatele(ctx, row, staty) {
    const {db, year} = ctx;
    const roky = (row.years || []).filter((y) => y <= year).reverse();
    const maData = (y) => staty.some((c) => hodnota(db, y, c.code, row.code) != null);
    const rok = roky.find((y) => hodnota(db, y, ctx.country.code, row.code) != null && maData(y)) || roky.find(maData);
    if (!rok) return {row, rok:null, body:[]};
    const body = staty.map((c) => ({country:c, v:hodnota(db, rok, c.code, row.code)})).filter((b) => b.v != null);
    const serazene = body.map((b) => b.v).sort((a, b) => a - b);
    const n = serazene.length;
    const poloha = (v) => {
      if (v == null) return null;
      const pod = serazene.filter((x) => x < v).length, stejne = serazene.filter((x) => x === v).length;
      return {poradi:n - pod - stejne + 1, percentil:n > 1 ? (pod + (stejne - 1) / 2) / (n - 1) * 100 : 50};
    };
    for (const b of body) Object.assign(b, poloha(b.v));
    const najdi = (kod) => body.find((b) => b.country.code === kod) || null;
    return {row, rok, body, n,
      q02:G.kvantil(serazene, .02), q98:G.kvantil(serazene, .98), p10:G.kvantil(serazene, .1), median:G.kvantil(serazene, .5), p90:G.kvantil(serazene, .9),
      min:serazene[0], max:serazene.at(-1),
      prvni:najdi(ctx.country.code), druhy:ctx.peer ? najdi(ctx.peer.code) : null};
  }

  function kresli(panel, ctx) {
    const {params, section, year, deps} = ctx;
    zapamatuj(ctx.db);
    const W = sirkaPanelu(panel, 'profil'), narrow = W < 600;
    const percentily = params.get('profil-osa') === 'percentil';
    const jenEu = params.get('profil-skupina') === 'eu';
    const tecky = params.get('profil-tecky') !== 'ne';
    const radkyTematu = section.rows.filter((r) => r.unit && r.code);
    const chybi = radkyTematu.filter((r) => !Object.values(ctx.db.indicatorData).some((s) => Object.values(s).some((c) => c[r.code])));
    ctx.heading(L('Profil státu', 'Country profile chart'), [ctx.country.name, section.name, year].join(' · '));
    // První kreslení: klice() ještě neznal ukazatele tématu, data se dotáhnou překreslením.
    if (chybi.length && !vyzadano.has(section.id)) {
      vyzadano.add(section.id);
      panel.append(G.html('p', 'visual-unit', L('Načítám ukazatele tématu…', 'Loading the indicators of this topic…')));
      setTimeout(() => G.prekresli(), 0);
      return;
    }

    panel.append(G.lista(
      G.prepinac(L('Osa', 'Axis'), 'profil-osa', [[null, L('Hodnoty', 'Values')], ['percentil', L('Percentily 0–100', 'Percentiles 0–100')]], percentily ? 'percentil' : null, deps.href),
      G.prepinac(L('Srovnat s', 'Compare with'), 'profil-skupina', [[null, L('Svět', 'World')], ['eu', 'EU27']], jenEu ? 'eu' : null, deps.href),
      G.prepinac(L('Státy', 'Countries'), 'profil-tecky', [[null, L('Tečky', 'Dots')], ['ne', L('Jen pruh', 'Range only')]], tecky ? null : 'ne', deps.href)));

    const staty = ctx.db.countries.filter((c) => !jenEu || c.eu === true);
    const radky = radkyTematu.map((r) => radekUkazatele(ctx, r, staty));
    const sData = radky.filter((r) => r.rok && r.n);
    if (!sData.length) {
      panel.append(G.html('p', '', L('Pro rok ' + year + ' chybějí v tomto tématu údaje.', 'This topic has no data for ' + year + '.')));
      return;
    }

    // Rozměry.
    const plocha = G.html('div', 'profil-plocha');
    panel.append(plocha);
    const nazevSirka = narrow ? 0 : Math.min(250, Math.round(W * .27));
    const hodnotaSirka = narrow ? 0 : 104;
    const x0 = narrow ? 8 : nazevSirka + 14, x1 = W - (narrow ? 8 : hodnotaSirka + 14);
    const zakladRadku = G.vyska(narrow ? 62 : 46, plocha);
    const rh = Math.max(narrow ? 58 : 40, Math.min(narrow ? 84 : 70, zakladRadku));
    const horni = percentily ? 26 : 6;
    const H = horni + radky.length * rh + 6;
    const svg = G.svg('svg', {class:'graf-hlavni profil-svg', viewBox:'0 0 ' + W + ' ' + H, width:W, height:H, role:'group',
      'aria-label':L('Profil státu ' + ctx.country.name + ' v tématu ' + section.name, 'Country profile of ' + ctx.country.name + ' · ' + section.name) + ' · ' + year});
    plocha.append(svg);

    // Společná percentilová osa.
    const px = (p) => x0 + p / 100 * (x1 - x0);
    if (percentily) {
      const osa = G.svg('g', {class:'graf-mrizka profil-mrizka'});
      for (const p of [0, 10, 25, 50, 75, 90, 100]) {
        if (narrow && (p === 25 || p === 75)) continue;
        osa.append(G.svg('line', {x1:px(p), x2:px(p), y1:horni - 6, y2:H - 4, class:p === 50 ? 'nula' : null}));
        osa.append(G.svg('text', {x:px(p), y:horni - 10, 'text-anchor':'middle', class:'profil-znacka'}, p + L('.', '')));
      }
      svg.append(osa);
    }

    const bub = G.bublina(plocha);
    const hodn = (v, row) => minus(deps.chartValue(v, row));
    const odkaz = (r) => deps.href({ukazatel:section.id + '.' + r.code, typ:null});
    const polohaText = (b, d) => b ? b.poradi + L('. z ', ' of ') + d.n : '—';
    const obsahStatu = (b, d) => [G.html('strong', '', b.country.name),
      G.html('span', 'mono', hodn(b.v, d.row)), G.html('br'),
      G.html('small', '', [L(b.poradi + '. z ' + d.n + ' (od nejvyšší hodnoty)', 'rank ' + b.poradi + ' of ' + d.n + ' (highest value first)'), L('percentil ', 'percentile ') + celaCisla.format(b.percentil), d.rok].join(' · '))];
    const obsahRadku = (d) => {
      const casti = [G.html('strong', '', d.row.name)];
      if (!d.rok) return [...casti, G.html('small', '', L('Bez údaje do roku ', 'No data up to ') + year)];
      for (const b of [d.prvni, d.druhy].filter(Boolean)) {
        casti.push(G.html('span', 'mono', b.country.name + ': ' + hodn(b.v, d.row) + ' · ' + b.poradi + L('. z ', ' of ') + d.n), G.html('br'));
      }
      if (!d.prvni) casti.push(G.html('span', 'mono', ctx.country.name + L(': bez údaje', ': no data')), G.html('br'));
      casti.push(G.html('small', '', [L('Medián ', 'Median ') + hodn(d.median, d.row), L('10.–90. percentil ', '10th–90th percentile ') + hodn(d.p10, d.row) + L(' až ', ' to ') + hodn(d.p90, d.row),
        L('rok ', 'year ') + d.rok, d.orez && (d.orez[0] || d.orez[1]) ? L('mimo osu ' + (d.orez[0] + d.orez[1]) + ' odlehlých států (u kraje)',
          'beyond the axis: ' + (d.orez[0] + d.orez[1]) + mnozne(d.orez[0] + d.orez[1], [], [' outlying country', ' outlying countries']) + ' (at the edge)') : '',
        L('klik otevře ukazatel', 'click to open the indicator')].filter(Boolean).join(' · ')));
      return casti;
    };

    const skupina = G.svg('g', {class:'profil-radky'});
    radky.forEach((d, i) => {
      const y = horni + i * rh;
      const pasY = narrow ? y + rh * .62 : y + rh / 2;
      const aktivni = d.row.code === ctx.item.code;
      const a = G.svg('a', {href:odkaz(d.row), class:'profil-radek' + (aktivni ? ' aktivni' : '') + (d.rok ? '' : ' prazdny'),
        'aria-label':d.row.name + ': ' + (d.prvni ? ctx.country.name + ' ' + hodn(d.prvni.v, d.row) + ', ' + polohaText(d.prvni, d) + ' (' + d.rok + ')' : L('bez údaje', 'no data')) +
          (d.druhy ? '; ' + d.druhy.country.name + ' ' + hodn(d.druhy.v, d.row) + ', ' + polohaText(d.druhy, d) : '')});
      a.dataset.kod = d.row.code;
      if (aktivni) a.setAttribute('aria-current', 'true');
      a.append(G.svg('rect', {x:0, y:y + 1, width:W, height:rh - 2, class:'profil-pas'}));
      if (i) skupina.append(G.svg('line', {x1:0, x2:W, y1:y, y2:y, class:'profil-predel'}));

      // Název a hodnota.
      const vpravo = d.prvni ? kratce(d.prvni.v, d.row) : '—';
      const poradi = d.prvni ? polohaText(d.prvni, d) + (d.rok !== year ? ' · ' + d.rok : '') : d.rok ? L('bez údaje', 'no data') : '';
      if (narrow) {
        const pravySirka = Math.max(sirkaTextu(vpravo, 12.5), sirkaTextu(poradi, 11)) + 6;
        a.append(G.svg('text', {x:8, y:y + 16, class:'profil-nazev'}, zkrat(d.row.name, Math.max(16, Math.floor((W - pravySirka - 16) / 6.9)))));
        a.append(G.svg('text', {x:W - 8, y:y + 16, 'text-anchor':'end', class:'profil-hodnota'}, vpravo));
        a.append(G.svg('text', {x:8, y:y + 29, class:'profil-jednotka'}, zkrat(d.row.unit, 30)));
        a.append(G.svg('text', {x:W - 8, y:y + 29, 'text-anchor':'end', class:'profil-poradi'}, poradi));
      } else {
        const znaku = Math.floor(nazevSirka / 6.9);
        a.append(G.svg('text', {x:6, y:pasY - 2, class:'profil-nazev'}, zkrat(d.row.name, znaku)));
        a.append(G.svg('text', {x:6, y:pasY + 12, class:'profil-jednotka'}, zkrat(d.row.unit, znaku + 4)));
        a.append(G.svg('text', {x:W - 6, y:pasY - 2, 'text-anchor':'end', class:'profil-hodnota'}, vpravo));
        a.append(G.svg('text', {x:W - 6, y:pasY + 12, 'text-anchor':'end', class:'profil-poradi'}, poradi));
      }
      if (!d.rok) {
        a.append(G.svg('text', {x:(x0 + x1) / 2, y:pasY + 4, 'text-anchor':'middle', class:'profil-chybi'}, L('Bez údaje do roku ', 'No data up to ') + year));
        skupina.append(a);
        a.addEventListener('focus', () => bub.ukaz(obsahRadku(d), (x0 + x1) / 2, y + 4));
        a.addEventListener('blur', () => bub.skryj());
        return;
      }

      // Stupnice řádku: percentily, nebo hodnoty (u silně sešikmených kladných dat logaritmicky).
      let x, log = false;
      if (percentily) x = (b) => px(b.percentil);
      else {
        log = d.min > 0 && d.p10 > 0 && d.p90 / d.p10 > 25;
        // Osa pokrývá 2.–98. percentil a oba vybrané státy; odlehlé státy se přišpendlí ke kraji.
        const vybrane = [d.prvni?.v, d.druhy?.v].filter((v) => v != null);
        const lo = Math.min(d.q02, ...vybrane), hi = Math.max(d.q98, ...vybrane);
        const m = G.meritko(log, lo, hi, [x0, x1], {pocet:narrow ? 3 : 4});
        const [a0, a1] = [m(m.domena[0]), m(m.domena[1])];
        x = (b) => Math.max(a0, Math.min(a1, m(b.v)));
        d.orez = [d.body.filter((b) => m(b.v) < a0 - .5).length, d.body.filter((b) => m(b.v) > a1 + .5).length, a0, a1];
        d.meritko = m;
        const mriz = G.svg('g', {class:'profil-osa', 'aria-hidden':'true'});
        const znacky = log ? m.znacky.filter((_, k, s) => s.length <= 5 || k % Math.ceil(s.length / 5) === 0) : m.znacky;
        for (const t of [znacky[0], znacky.at(-1)]) {
          mriz.append(G.svg('text', {x:m(t), y:pasY + 16, 'text-anchor':t === znacky[0] ? 'start' : 'end', class:'profil-znacka'}, G.popisOsy(t) + (log && t === znacky.at(-1) ? ' · log' : '')));
        }
        for (const t of znacky) mriz.append(G.svg('line', {x1:m(t), x2:m(t), y1:pasY - 7, y2:pasY + 7, class:'profil-tik' + (t === 0 ? ' nula' : '')}));
        a.append(mriz);
      }
      const xHodnoty = (v) => percentily ? null : d.meritko(v);
      const zX = percentily ? px(10) : xHodnoty(d.p10), kX = percentily ? px(90) : xHodnoty(d.p90);
      a.append(G.svg('line', {x1:x0, x2:x1, y1:pasY, y2:pasY, class:'profil-linka'}));
      a.append(G.svg('rect', {x:Math.min(zX, kX), y:pasY - 5, width:Math.max(1, Math.abs(kX - zX)), height:10, rx:2, class:'profil-rozsah'}));
      if (tecky) {
        const g = G.svg('g', {class:'profil-tecky', 'aria-hidden':'true'});
        for (const b of d.body) g.append(G.svg('circle', {cx:x(b), cy:pasY, r:narrow ? 2.2 : 2.6}));
        a.append(g);
      }
      const mX = percentily ? px(50) : xHodnoty(d.median);
      a.append(G.svg('line', {x1:mX, x2:mX, y1:pasY - 9, y2:pasY + 9, class:'profil-median'}));
      if (d.orez) {
        const [vlevo, vpravo2, a0, a1] = d.orez;
        if (vlevo) a.append(G.svg('path', {d:'M' + (a0 - 3) + ' ' + pasY + 'l5 -4v8z', class:'profil-orez'}, undefined));
        if (vpravo2) a.append(G.svg('path', {d:'M' + (a1 + 3) + ' ' + pasY + 'l-5 -4v8z', class:'profil-orez'}));
      }
      for (const [b, barva, trida] of [[d.druhy, G.barvyRad[1], 'druhy'], [d.prvni, G.barvyRad[0], 'prvni']]) {
        if (b) a.append(G.svg('circle', {cx:x(b), cy:pasY, r:trida === 'prvni' ? 6 : 5, fill:barva, class:'profil-stat ' + trida}));
      }

      // Bublina: nejbližší stát pod ukazatelem, jinak souhrn řádku.
      a.addEventListener('pointermove', (e) => {
        const k = svg.getBoundingClientRect(), sx = (e.clientX - k.left) * W / k.width;
        if (sx < x0 - 6 || sx > x1 + 6) { bub.ukazU(obsahRadku(d), e); return; }
        let nej = null, vzd = Infinity;
        for (const b of d.body) { const dd = Math.abs(x(b) - sx); if (dd < vzd) { vzd = dd; nej = b; } }
        if (nej && vzd < 8) bub.ukazU(obsahStatu(nej, d), e); else bub.ukazU(obsahRadku(d), e);
      });
      a.addEventListener('pointerleave', () => bub.skryj());
      a.addEventListener('focus', () => bub.ukaz(obsahRadku(d), d.prvni ? x(d.prvni) : (x0 + x1) / 2, y + 4));
      a.addEventListener('blur', () => bub.skryj());
      skupina.append(a);
    });
    svg.append(skupina);

    // Legenda a poznámka.
    const legenda = G.html('ul', 'profil-legenda');
    const polozka = (trida, text, barva) => {
      const li = G.html('li');
      const s = G.html('span', 'profil-vzorek ' + trida);
      if (barva) s.style.background = barva;
      li.append(s, text);
      legenda.append(li);
    };
    polozka('bod', ctx.country.name, G.barvyRad[0]);
    if (ctx.peer) polozka('bod', ctx.peer.name, G.barvyRad[1]);
    if (tecky) polozka('bod maly', jenEu ? L('Ostatní státy EU27', 'Other EU27 countries') : L('Ostatní státy', 'Other countries'), G.kontext);
    polozka('rozsah', L('10.–90. percentil', '10th–90th percentile'));
    polozka('median', L('Medián', 'Median'));
    panel.append(legenda);
    const posunute = radky.filter((d) => d.rok && d.rok !== year);
    panel.append(G.html('p', 'visual-unit', [percentily ? L('Osa · percentil mezi státy (0 = nejnižší hodnota, 100 = nejvyšší)', 'Axis · percentile among countries (0 = lowest value, 100 = highest)') : L('Každý řádek má vlastní stupnici v jednotce ukazatele', 'Each row has its own scale in the unit of the indicator'),
      L('Pořadí od nejvyšší hodnoty', 'Rank 1 = highest value'), L('Srovnání · ', 'Comparison · ') + (jenEu ? L('státy EU27', 'EU27 countries') : L('všechny státy s údajem', 'all countries with data')),
      posunute.length ? L('U ' + posunute.length + ' ukazatelů je poslední dostupný dřívější rok', posunute.length + mnozne(posunute.length, [], [' indicator uses', ' indicators use']) + ' the latest earlier year available') : '',
      L('Klik na řádek otevře ukazatel', 'Click a row to open the indicator')].filter(Boolean).join(' · ')));

    const peer = ctx.peer;
    ctx.csvButton([[L('Ukazatel', 'Indicator'), L('Kód', 'Code'), L('Jednotka', 'Unit'), L('Rok údaje', 'Data year'), L('Srovnání', 'Comparison'), L('Počet států', 'Number of countries'), ctx.country.name + L(' · hodnota', ' · value'), ctx.country.name + L(' · pořadí', ' · rank'), ctx.country.name + L(' · percentil', ' · percentile'),
      ...(peer ? [peer.name + L(' · hodnota', ' · value'), peer.name + L(' · pořadí', ' · rank'), peer.name + L(' · percentil', ' · percentile')] : []), L('Medián', 'Median'), L('10. percentil', '10th percentile'), L('90. percentil', '90th percentile'), 'Minimum', 'Maximum'],
      ...radky.map((d) => [d.row.name, d.row.code, d.row.unit, d.rok || '', jenEu ? 'EU27' : L('svět', 'world'), d.n || 0,
        d.prvni?.v ?? null, d.prvni?.poradi ?? null, d.prvni ? Number(d.prvni.percentil.toFixed(1)) : null,
        ...(peer ? [d.druhy?.v ?? null, d.druhy?.poradi ?? null, d.druhy ? Number(d.druhy.percentil.toFixed(1)) : null] : []),
        d.median ?? null, d.p10 ?? null, d.p90 ?? null, d.min ?? null, d.max ?? null])],
      ['profil', ctx.country.code, section.id, year].join('-'));

  }

  G.registruj({
    id:'profil', nazev:L('Profil státu', 'Country profile chart'), poradi:62,
    ikona:'M2 4h18 M2 9.5h18 M2 15h18 M6 4h.1 M14 9.5h.1 M9 15h.1',
    kdy:({section}) => Boolean(section.indicatorTopic) && section.id !== 'vek',
    klice:(params, row) => temata.get(row.topic) || [],
    kresli,
    metoda:L('Každý řádek je jeden ukazatel tématu a má vlastní stupnici, protože ukazatele mají různé jednotky. Šedé tečky jsou všechny státy s údajem, světlý pruh sahá od 10. do 90. percentilu a svislá čárka je medián. Modrá tečka je vybraný stát, oranžová porovnávaný. Vpravo je hodnota a pořadí od nejvyšší hodnoty („12. z 145“). Osa hodnot pokrývá 2.–98. percentil a oba vybrané státy; odlehlé státy leží u kraje osy, který označuje šipka. Poloha neříká, zda je hodnota dobrá, nebo špatná. U silně sešikmených kladných ukazatelů (například HDP nebo počet obyvatel) je stupnice logaritmická a řádek nese značku „log“. Volba „Percentily 0–100“ dá všem řádkům společnou osu. Když vybraný stát za zvolený rok údaj nemá, řádek použije poslední dřívější rok a uvede ho. Kliknutím na řádek otevřeš daný ukazatel.', 'Each row is one indicator of the topic and has its own scale, because the indicators use different units. Grey dots are all countries with data, the light band runs from the 10th to the 90th percentile and the vertical line is the median. The blue dot is the selected country, the orange one the comparison country. On the right are the value and the rank from the highest value (“12 of 145”). The value axis covers the 2nd to 98th percentile and both selected countries; outlying countries sit at the edge of the axis, marked by an arrow. The position does not say whether a value is good or bad. For strongly skewed positive indicators (such as GDP or population) the scale is logarithmic and the row is marked “log”. The “Percentiles 0–100” option gives all rows a common axis. If the selected country has no data for the chosen year, the row uses the latest earlier year and states it. Click a row to open the indicator.')
  });
})();
