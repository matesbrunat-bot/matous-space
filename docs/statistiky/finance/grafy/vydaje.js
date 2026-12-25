'use strict';

// Složení veřejných rozpočtů: „Složení výdajů“ (prstenec, dlaždice, pruhy),
// „Složení v čase“ (skládaná plocha nebo sloupce účelů COFOG) a „Saldo jako vodopád“.
// Volby grafu jsou v adrese s prefixem vyd-.
(() => {
  const S = StatGrafy;
  const {L, locale} = StatJazyk;
  const PROC = L(' %', '%'), MLD = L(' mld. ', ' bn ');
  const POVRCH = '#f3f8ff', INKOUST = '#102d53';

  // Pevné pořadí a barvy účelů COFOG ve všech grafech. Barva patří účelu, ne pořadí:
  // pět typicky největších účelů má skutečně odlišné odstíny ze slovníku barev
  // (kategorie 1–5, barvy.css: modrá, okrová, tyrkysová, vínová, fialová), ostatních pět
  // odstíny šedé, které se v pořadí střídají světlá/tmavá. Ověřeno validátorem palety
  // (sousední dvojice, povrch #f3f8ff): barvoslepost ΔE ≥ 10,5, běžné vidění ≥ 17,7.
  // Šedé mají kontrast pod 3 : 1, proto mají vždy popisek, bublinu a tabulku.
  const K = S.barvyKategorii;
  const UCELY = [
    ['GF10', L('Sociální ochrana', 'Social protection'), K[0]],
    ['GF07', L('Zdravotnictví', 'Health'), K[1]],
    ['GF09', L('Vzdělávání', 'Education'), K[2]],
    ['GF01', L('Veřejné služby', 'Public services'), K[3]],
    ['GF04', L('Ekonomika', 'Economy'), K[4]],
    ['GF02', L('Obrana', 'Defence'), '#b0b9c5'],
    ['GF03', L('Pořádek a bezpečnost', 'Order and safety'), '#6b7788'],
    ['GF06', L('Bydlení a obce', 'Housing and amenities'), '#d3d9e0'],
    ['GF08', L('Kultura a rekreace', 'Culture and recreation'), '#8793a3'],
    ['GF05', L('Životní prostředí', 'Environment'), '#c3cad4']
  ].map(([code, kratce, barva]) => ({code, kratce, barva}));
  const OSTATNI = {code:'OSTATNI', kratce:L('Ostatní účely', 'Other functions'), barva:'#e6e9ee', obrys:'#8f9bab'};
  const ucel = Object.fromEntries(UCELY.map((u) => [u.code, u]));

  const jas = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
    return .2126 * r + .7152 * g + .0722 * b;
  };
  // Barva textu uvnitř výplně: bílá na tmavé, inkoust na světlé (vyšší kontrast vyhrává).
  const textNa = (hex) => (1.05 / (jas(hex) + .05) >= (jas(hex) + .05) / (jas(INKOUST) + .05) ? '#ffffff' : INKOUST);
  const mena = (country) => country.currency === 'CZK' ? L('Kč', 'CZK') : country.currency;
  const procenta1 = new Intl.NumberFormat(locale, {maximumFractionDigits:1, minimumFractionDigits:1});
  const kratke = new Intl.NumberFormat(locale, {maximumSignificantDigits:3});
  const desetiny = new Intl.NumberFormat(locale, {maximumFractionDigits:1});
  const median = (hodnoty) => S.souhrn(hodnoty)?.median ?? null;

  // ---------- Data ----------
  // Buňka účtu: cells[kód] = [mil. EUR, mil. v národní měně, příznak EUR, příznak národní].
  // Rozpis deseti účelů přijmeme, jen když je úplný, nezáporný a součtově sedí na celek.
  function slozeni(section, cells) {
    const celek = cells[section.root];
    if (!(celek?.[1] > 0)) return null;
    const skupiny = UCELY.map((u) => {
      const c = cells[u.code], row = section.rows.find((r) => r.code === u.code);
      return {...u, name:row?.name || u.kratce, castka:c?.[1], eur:c?.[0], priznak:c?.[3] || ''};
    });
    const soucet = skupiny.reduce((s, g) => s + (g.castka ?? 0), 0);
    if (skupiny.some((g) => g.castka == null || g.castka < 0) || Math.abs(soucet - celek[1]) > celek[1] * .001) return null;
    const eurOk = celek[0] > 0 && skupiny.every((g) => g.eur != null);
    for (const g of skupiny) {
      g.podil = g.castka / celek[1] * 100;
      const deti = section.rows.filter((r) => r.parent === g.code)
        .map((r) => ({code:r.code, name:r.name, castka:cells[r.code]?.[1], eur:cells[r.code]?.[0]}))
        .filter((d) => d.castka != null);
      const sd = deti.reduce((s, d) => s + d.castka, 0);
      g.deti = deti.length > 1 && deti.every((d) => d.castka >= 0) && Math.abs(sd - g.castka) <= Math.max(g.castka * .005, .5) ? deti : null;
    }
    return {skupiny, celek:celek[1], celekEur:eurOk ? celek[0] : null, eurOk};
  }

  function medianEU(ctx, year) {
    const rozpisy = ctx.db.countries.filter((c) => c.eu !== false)
      .map((c) => slozeni(ctx.section, ctx.accounts(year, c, ctx.section))).filter(Boolean);
    if (!rozpisy.length) return null;
    const skupiny = UCELY.map((u, i) => ({...u, name:rozpisy[0].skupiny[i].name, podil:median(rozpisy.map((r) => r.skupiny[i].podil)), castka:null, eur:null}));
    return {skupiny, celek:null, celekEur:null, eurOk:false, n:rozpisy.length};
  }

  // ---------- Pomocníci kreslení ----------
  const el = (tag, attrs, text) => S.svg(tag, attrs, text);
  function textSvg(x, y, text, {kotva = 'start', barva, velikost = 12, tucne = false, trida} = {}) {
    const t = el('text', {x, y, 'text-anchor':kotva, class:trida}, text);
    const styl = [];
    if (barva) styl.push('fill:' + barva);
    // Nejmenší písmo v grafech je 12 px (jednotná stupnice v grafy-jednotne.css).
    if (velikost > 12) styl.push('font-size:' + velikost + 'px');
    if (tucne) styl.push('font-weight:600');
    if (styl.length) t.setAttribute('style', styl.join(';'));
    return t;
  }
  const zkrat = (text, sirka, znak = 7.2) => {
    const max = Math.floor(sirka / znak);
    return text.length <= max ? text : max < 4 ? '' : text.slice(0, max - 1).trimEnd() + '…';
  };
  function plocha(panel) {
    const d = S.html('div', 'vyd-plocha');
    panel.append(d);
    return d;
  }
  // Bublina u prvku SVG (fokus klávesnicí) nebo u ukazatele myši.
  function napojBublinu(prvek, bublina, obal, obsah) {
    prvek.addEventListener('pointerenter', (e) => bublina.ukazU(obsah(), e));
    prvek.addEventListener('pointermove', (e) => bublina.ukazU(obsah(), e));
    prvek.addEventListener('pointerleave', () => bublina.skryj());
    prvek.addEventListener('focus', () => {
      const r = prvek.getBoundingClientRect(), k = obal.getBoundingClientRect();
      bublina.ukaz(obsah(), r.left - k.left + r.width / 2, r.top - k.top);
    });
    prvek.addEventListener('blur', () => bublina.skryj());
  }
  const radek = (text, trida) => S.html('div', trida || '', text);

  // Panel může být v okamžiku kreslení ještě bez rozměru (skrytý rodič při načítání).
  // Pak počkáme na jeho šířku a kreslíme až potom; mezitím vykreslený jiný graf vyhrává.
  let poradiKresleni = 0;
  const poSirce = (kresli) => (panel, ctx) => {
    const cislo = ++poradiKresleni;
    if (panel.clientWidth > 50) return kresli(panel, ctx);
    return new Promise((hotovo) => {
      const ro = new ResizeObserver(() => {
        if (cislo !== poradiKresleni || !panel.isConnected) { ro.disconnect(); hotovo(); return; }
        if (panel.clientWidth > 50) { ro.disconnect(); hotovo(kresli(panel, ctx)); }
      });
      ro.observe(panel);
    });
  };

  // ---------- Složení výdajů ----------
  function kresliSlozeni(panel, ctx) {
    const {params, year, section, deps} = ctx, href = deps.href, country = ctx.primary.country;
    const forma = ['dlazdice', 'pruh'].includes(params.get('vyd-forma')) ? params.get('vyd-forma') : 'prstenec';
    const pocet = forma === 'dlazdice' ? 10 : ({4:4, 10:10}[params.get('vyd-pocet')] || 6);
    let hodnota = ['castka', 'eur'].includes(params.get('vyd-hodnota')) ? params.get('vyd-hodnota') : 'podil';
    const srovnat = ['rok', 'ne'].includes(params.get('vyd-srovnat')) ? params.get('vyd-srovnat') : 'stat';
    const rozpis = forma === 'dlazdice' && params.get('vyd-rozpis') === 'ano';
    const zvyrazneny = /^GF(0[1-9]|10)/.test(ctx.item.code) ? ctx.item.code.slice(0, 4) : null;
    const poznamky = [];

    const A = slozeni(section, ctx.accounts(year, country, section));
    const panelA = A && {...A, country, year, nazev:country.name, kratce:country.code + ' · ' + year};
    let panelB = null, rokyB = [];
    if (srovnat === 'stat') {
      if (ctx.peer) {
        const B = slozeni(section, ctx.accounts(year, ctx.peer, section));
        if (B) panelB = {...B, country:ctx.peer, year, nazev:ctx.peer.name, kratce:ctx.peer.code + ' · ' + year};
        else poznamky.push(ctx.peer.name + L(' · v roce ' + year + ' chybí úplný rozpis deseti účelů.', ' · no complete breakdown into the ten functions for ' + year + '.'));
      } else {
        const M = medianEU(ctx, year);
        if (M) panelB = {...M, median:true, year, nazev:L('Medián EU27', 'EU27 median'), kratce:L('Medián EU27 · ', 'EU27 median · ') + year};
      }
    } else if (srovnat === 'rok') {
      rokyB = (ctx.years || []).filter((y) => y !== year && slozeni(section, ctx.accounts(y, country, section)));
      const pozadovany = params.get('vyd-rok2');
      const rok2 = rokyB.includes(pozadovany) ? pozadovany : rokyB[0];
      if (rok2) panelB = {...slozeni(section, ctx.accounts(rok2, country, section)), country, year:rok2, nazev:country.name + ' · ' + rok2, kratce:country.code + ' · ' + rok2};
    }

    // Jednotka: částky v národní měně jen při shodné měně, jinak EUR; medián má jen podíly.
    if (hodnota === 'castka' && panelB?.country && panelB.country.currency !== country.currency) {
      hodnota = 'eur';
      poznamky.push(L('Státy mají různou měnu, částky jsou proto v eurech.', 'The countries use different currencies, so amounts are in euros.'));
    }
    if (hodnota === 'eur' && [panelA, panelB].some((p) => p && !p.median && !p.eurOk)) {
      hodnota = 'podil';
      poznamky.push(L('Částky v eurech pro tento výběr chybějí, graf ukazuje podíly.', 'Amounts in euros are not available for this selection, the chart shows shares.'));
    }
    if (hodnota !== 'podil' && panelB?.median) poznamky.push(L('Medián EU27 nemá souhrnné částky, proto je vyjádřen podíly.', 'The EU27 median has no total amounts, so it is shown as shares.'));

    const cap = [country.name, panelB && srovnat === 'rok' ? year + L(' a ', ' and ') + panelB.year : year,
      panelB && srovnat === 'stat' ? L('srovnání · ', 'compared with ') + panelB.nazev : null, 'COFOG'].filter(Boolean).join(' · ');
    ctx.heading(L('Složení veřejných výdajů', 'Composition of public expenditure'), cap);

    // Ovládání
    const ucelNazev = zvyrazneny ? ucel[zvyrazneny].kratce : '';
    const lista = S.lista(
      S.prepinac(L('Forma', 'Form'), 'vyd-forma', [[null, L('Prstenec', 'Ring')], ['dlazdice', L('Dlaždice', 'Tiles')], ['pruh', L('Pruhy', 'Bars')]], forma === 'prstenec' ? null : forma, href),
      forma !== 'dlazdice' && S.prepinac(L('Samostatně', 'Shown separately'), 'vyd-pocet', [['4', L('4 účely', '4 functions')], [null, '6'], ['10', L('všech 10', 'all 10')]], pocet === 6 ? null : String(pocet), href),
      S.prepinac(L('Hodnota', 'Value'), 'vyd-hodnota', [[null, L('Podíl', 'Share')], ['castka', L('Částka · ', 'Amount · ') + mena(country)], ['eur', 'EUR']],
        params.get('vyd-hodnota') === 'castka' || params.get('vyd-hodnota') === 'eur' ? params.get('vyd-hodnota') : null, href),
      S.prepinac(L('Srovnat s', 'Compare with'), 'vyd-srovnat', [[null, ctx.peer ? ctx.peer.name : L('Medián EU27', 'EU27 median')], ['rok', L('Jiný rok', 'Another year')], ['ne', L('Bez srovnání', 'No comparison')]], srovnat === 'stat' ? null : srovnat, href),
      srovnat === 'rok' && rokyB.length && S.vyber(L('Rok srovnání', 'Comparison year'), 'vyd-rok2', rokyB.map((y) => [y === rokyB[0] ? null : y, y]),
        rokyB.includes(params.get('vyd-rok2')) && params.get('vyd-rok2') !== rokyB[0] ? params.get('vyd-rok2') : null, href),
      forma === 'dlazdice' && zvyrazneny && S.prepinac(L('Podskupiny', 'Subgroups'), 'vyd-rozpis', [[null, L('Skrýt', 'Hide')], ['ano', L('Rozbalit · ', 'Expand · ') + ucelNazev]], rozpis ? 'ano' : null, href)
    );
    panel.append(lista);

    if (!panelA) {
      panel.append(S.html('p', '', L('Pro tento stát a rok chybí úplný, součtově ověřený rozpis deseti účelů.', 'For this country and year there is no complete breakdown into the ten functions that adds up to the total.')));
      return;
    }
    const panely = [panelA, panelB].filter(Boolean);

    // Hodnota účelu v panelu podle zvolené jednotky (medián vždy podíl).
    const jednotka = (p) => p.median || hodnota === 'podil' ? 'podil' : hodnota;
    const hodnotaV = (p, g) => jednotka(p) === 'podil' ? g.podil : jednotka(p) === 'eur' ? g.eur : g.castka;
    const celekV = (p) => jednotka(p) === 'podil' ? p.skupiny.reduce((s, g) => s + g.podil, 0) : jednotka(p) === 'eur' ? p.celekEur : p.celek;
    const menaP = (p) => jednotka(p) === 'eur' ? 'EUR' : mena(p.country);
    const plne = (p, v) => v == null ? '—' : jednotka(p) === 'podil' ? deps.chartPercent(v) : deps.number(v / 1000) + MLD + menaP(p);
    const vnitrni = (p, v) => jednotka(p) === 'podil' ? procenta1.format(v) + PROC : kratke.format(v / 1000);

    // Samostatné účely: největší podle prvního státu + zvýrazněný; zbytek do „Ostatní“.
    const podleVelikosti = [...panelA.skupiny].sort((a, b) => b.podil - a.podil).map((g) => g.code);
    const samostatne = new Set(podleVelikosti.slice(0, pocet));
    if (zvyrazneny) samostatne.add(zvyrazneny);
    const casti = (p) => {
      const vlastni = p.skupiny.filter((g) => samostatne.has(g.code)).map((g) => ({...g, hodnota:hodnotaV(p, g)}));
      const zbytek = p.skupiny.filter((g) => !samostatne.has(g.code));
      if (zbytek.length) vlastni.push({...OSTATNI, name:L('Ostatní účely', 'Other functions'), clenove:zbytek, podil:zbytek.reduce((s, g) => s + g.podil, 0),
        hodnota:zbytek.reduce((s, g) => s + hodnotaV(p, g), 0)});
      return vlastni;
    };

    const obsahBubliny = (g, p) => () => {
      const out = [S.html('strong', '', g.code === 'OSTATNI' ? L('Ostatní účely', 'Other functions') : g.name)];
      for (const q of panely) {
        const h = q === p ? g : g.code === 'OSTATNI' ? casti(q).find((x) => x.code === 'OSTATNI') : {...q.skupiny.find((x) => x.code === g.code)};
        if (!h) continue;
        const v = g.code === 'OSTATNI' ? h.hodnota : hodnotaV(q, h);
        const dil = [q.kratce, plne(q, v)];
        if (jednotka(q) !== 'podil') dil.push(deps.chartPercent(h.podil));
        if (q.median) dil.push(L('medián podílů', 'median of shares'));
        out.push(radek(dil.join(' · '), q === p ? '' : 'mono'));
      }
      if (g.clenove) out.push(S.html('small', '', g.clenove.map((c) => c.kratce).join(', ')));
      return out;
    };
    const odkazUcelu = (code) => code === 'OSTATNI' ? null : href({ukazatel:'ucel.' + code});

    const obal = plocha(panel), bublina = S.bublina(obal);
    const W = Math.max(280, panel.clientWidth - 2), vedle = panely.length === 2 && W >= 560;
    const svg = el('svg', {class:'graf-hlavni vyd-slozeni', role:'group', 'aria-label':L('Složení veřejných výdajů · ', 'Composition of public expenditure · ') + cap});
    const znacka = (g, p, uvnitr, popis) => {
      const a = el('a', {href:odkazUcelu(g.code) || '#vyd-ostatni', class:'vyd-znacka' + (g.code === zvyrazneny ? ' je-zvyrazneny' : ''),
        'aria-label':popis || [p.nazev, g.code === 'OSTATNI' ? L('Ostatní účely', 'Other functions') : g.name, plne(p, g.hodnota ?? hodnotaV(p, g))].join(' · ')});
      if (g.code === 'OSTATNI') a.addEventListener('click', (e) => e.preventDefault());
      a.append(...uvnitr);
      napojBublinu(a, bublina, obal, obsahBubliny(g, p));
      return a;
    };

    let H;
    if (forma === 'prstenec') {
      const bunkaH = S.vyska(vedle || panely.length === 1 ? 320 : 290, panel);
      H = vedle ? bunkaH : bunkaH * panely.length;
      panely.forEach((p, i) => {
        const bw = vedle ? W / 2 : W, x0 = vedle ? i * bw : 0, y0 = vedle ? 0 : i * bunkaH;
        const cx = x0 + bw / 2, R = Math.max(60, Math.min(bw / 2 - 12, (bunkaH - 34) / 2 - 8)), cy = y0 + 30 + R + 4, r0 = R * .6;
        svg.append(textSvg(cx, y0 + 16, p.nazev + (p.median ? ' · ' + p.n + L(' států', ' countries') : ''), {kotva:'middle', barva:INKOUST, velikost:13, tucne:true}));
        const seznam = casti(p), soucet = seznam.reduce((s, g) => s + g.hodnota, 0);
        let uhel = 0;
        for (const g of seznam) {
          const a0 = uhel, a1 = uhel + (g.hodnota / soucet) * Math.PI * 2;
          uhel = a1;
          if (!(a1 - a0 > 1e-4)) continue;
          const stred = (a0 + a1) / 2, posun = g.code === zvyrazneny ? 6 : 0;
          const dx = posun * Math.sin(stred), dy = -posun * Math.cos(stred);
          const tvar = el('path', {d:oblouk(cx + dx, cy + dy, r0, R, a0, a1), fill:g.barva, stroke:g.obrys || POVRCH, 'stroke-width':g.obrys ? 1 : 2,
            'stroke-dasharray':g.obrys ? '3 2' : null});
          const uvnitr = [tvar];
          const rm = (r0 + R) / 2, delka = (a1 - a0) * rm;
          const popis = vnitrni(p, g.hodnota);
          if (delka >= popis.length * 7.2 + 8 && R - r0 >= 18) {
            uvnitr.push(textSvg(cx + dx + rm * Math.sin(stred), cy + dy - rm * Math.cos(stred) + 4, popis,
              {kotva:'middle', barva:textNa(g.barva), velikost:11.5, trida:'vyd-uvnitr'}));
          }
          svg.append(znacka(g, p, uvnitr));
        }
        // Střed: zvýrazněný účel a celek.
        const z = zvyrazneny && seznam.find((g) => g.code === zvyrazneny);
        if (z && r0 > 40) {
          svg.append(textSvg(cx, cy - 2, vnitrni(p, z.hodnota), {kotva:'middle', barva:'#173981', velikost:Math.min(28, r0 * .42), trida:'vyd-stred'}));
          svg.append(textSvg(cx, cy + 16, zkrat(z.kratce, r0 * 1.7, 6.6), {kotva:'middle', velikost:11}));
          const celek = p.median ? L('medián podílů', 'median of shares') : jednotka(p) === 'podil' ? L('z ', 'of ') + kratke.format(p.celek / 1000) + MLD + mena(p.country) :
            L('z ', 'of ') + kratke.format(celekV(p) / 1000) + MLD + menaP(p);
          svg.append(textSvg(cx, cy + 32, zkrat(celek, r0 * 1.8, 6.6), {kotva:'middle', velikost:11}));
        }
      });
    } else if (forma === 'dlazdice') {
      const bunkaH = S.vyska(vedle || panely.length === 1 ? 380 : 300, panel);
      H = vedle ? bunkaH : bunkaH * panely.length;
      const stejnaJednotka = panely.every((p) => jednotka(p) !== 'podil') && new Set(panely.map(menaP)).size === 1;
      const maxCelek = Math.max(...panely.map(celekV));
      panely.forEach((p, i) => {
        const bw = vedle ? W / 2 - 6 : W, x0 = vedle ? i * (W / 2 + 6) : 0, y0 = vedle ? 0 : i * bunkaH;
        const meritko = stejnaJednotka && panely.length === 2 ? Math.sqrt(celekV(p) / maxCelek) : 1;
        const tw = bw * meritko, th = (bunkaH - 30) * meritko;
        svg.append(textSvg(x0, y0 + 16, p.nazev + (p.median ? ' · ' + p.n + L(' států', ' countries') : '') +
          (jednotka(p) !== 'podil' ? ' · ' + kratke.format(celekV(p) / 1000) + MLD + menaP(p) : ''), {barva:INKOUST, velikost:13, tucne:true}));
        const polozky = p.skupiny.map((g) => ({...g, hodnota:hodnotaV(p, g), v:hodnotaV(p, g)})).filter((g) => g.v > 0).sort((a, b) => b.v - a.v);
        for (const t of ctverce(polozky, x0, y0 + 26, tw, th)) {
          const uvnitr = [el('rect', {x:t.x, y:t.y, width:Math.max(0, t.w), height:Math.max(0, t.h), fill:t.barva, stroke:POVRCH, 'stroke-width':2})];
          const rozbalit = rozpis && t.code === zvyrazneny && t.deti && t.w > 30 && t.h > 30;
          if (!rozbalit) uvnitr.push(...popiskyDlazdice(t, p, vnitrni));
          svg.append(znacka(t, p, uvnitr));
          if (rozbalit) {
            const pod = t.deti.map((d) => ({...d, v:jednotka(p) === 'eur' ? d.eur : d.castka})).filter((d) => d.v > 0).sort((a, b) => b.v - a.v);
                        ctverce(pod, t.x + 2, t.y + 2, t.w - 4, t.h - 4).forEach((d, j) => {
              const barva = S.mix(hexRgb(t.barva), [243, 248, 255], j % 2 ? .22 : 0);
              const hd = {...d, kratce:d.name, barva:rgbHex(barva), hodnota:jednotka(p) === 'podil' ? d.castka / p.celek * 100 : d.v};
              const g = el('g');
              g.append(el('rect', {x:d.x, y:d.y, width:Math.max(0, d.w), height:Math.max(0, d.h), fill:barva, stroke:POVRCH, 'stroke-width':1}),
                ...popiskyDlazdice(hd, p, vnitrni, 6.4));
              const a = el('a', {href:href({ukazatel:'ucel.' + d.code}), class:'vyd-znacka',
                'aria-label':[p.nazev, d.name, plne(p, jednotka(p) === 'podil' ? d.castka / p.celek * 100 : d.v)].join(' · ')});
              a.append(g);
              napojBublinu(a, bublina, obal, () => [S.html('strong', '', d.name), radek(t.name),
                radek(p.kratce + ' · ' + plne(p, jednotka(p) === 'podil' ? d.castka / p.celek * 100 : d.v)),
                S.html('small', '', deps.chartPercent(d.castka / t.castka * 100) + L(' účelu', ' of the function'))]);
              svg.append(a);
            });
            svg.append(el('rect', {x:t.x + 1, y:t.y + 1, width:t.w - 2, height:t.h - 2, fill:'none', stroke:INKOUST, 'stroke-width':2, 'pointer-events':'none'}));
          } else if (t.code === zvyrazneny) {
            svg.append(el('rect', {x:t.x + 1.5, y:t.y + 1.5, width:Math.max(0, t.w - 3), height:Math.max(0, t.h - 3), fill:'none', stroke:INKOUST, 'stroke-width':2, 'pointer-events':'none'}));
          }
        }
      });
      const bezRozpisu = panely.filter((p) => !p.skupiny.find((g) => g.code === zvyrazneny)?.deti).map((p) => p.nazev);
      if (rozpis && bezRozpisu.length) poznamky.push(bezRozpisu.join(', ') + L(' · pro účel „' + ucelNazev + '“ chybí úplný rozpis podskupin.', ' · no complete breakdown into subgroups for “' + ucelNazev + '”.'));
    } else {
      // Skládané pruhy: jeden pruh na stát nebo rok.
      const vyskaPruhu = Math.round(S.vyska(44, panel)), krok = vyskaPruhu + 44;
      const x0 = 0, x1 = W - 4;
      const castky = panely.every((p) => jednotka(p) !== 'podil') && new Set(panely.map(menaP)).size === 1;
      const maxCelek = castky ? Math.max(...panely.map(celekV)) : 100;
      const osa = S.linearni(0, maxCelek, [x0, x1], {nula:true});
      H = panely.length * krok + 30;
      panely.forEach((p, i) => {
        const y = i * krok + 24;
        svg.append(textSvg(0, y - 8, p.nazev + (p.median ? ' · ' + p.n + L(' států', ' countries') : '') +
          (jednotka(p) !== 'podil' ? ' · ' + kratke.format(celekV(p) / 1000) + MLD + menaP(p) : ''), {barva:INKOUST, velikost:13, tucne:true}));
        const seznam = casti(p), soucet = seznam.reduce((s, g) => s + g.hodnota, 0);
        const sirka = castky ? osa(celekV(p)) - x0 : x1 - x0;
        let x = x0;
        for (const g of seznam) {
          const w = g.hodnota / soucet * sirka;
          if (!(w > .2)) { continue; }
          const uvnitr = [el('rect', {x, y, width:w, height:vyskaPruhu, fill:g.barva, stroke:g.obrys || POVRCH, 'stroke-width':g.obrys ? 1 : 2,
            'stroke-dasharray':g.obrys ? '3 2' : null})];
          const popis = vnitrni(p, g.hodnota);
          if (w >= popis.length * 7.2 + 8) uvnitr.push(textSvg(x + w / 2, y + vyskaPruhu / 2 + 4, popis, {kotva:'middle', barva:textNa(g.barva), velikost:11.5, trida:'vyd-uvnitr'}));
          svg.append(znacka(g, p, uvnitr));
          if (g.code === zvyrazneny) svg.append(el('rect', {x:x + 1, y:y + 1, width:Math.max(0, w - 2), height:vyskaPruhu - 2, fill:'none', stroke:INKOUST, 'stroke-width':2, 'pointer-events':'none'}));
          x += w;
        }
      });
      const osaG = el('g', {class:'graf-osa'});
      const yOsy = panely.length * krok + 6;
      const znacky = castky ? osa.znacky : [0, 25, 50, 75, 100];
      for (const v of znacky) {
        const x = castky ? osa(v) : x0 + v / 100 * (x1 - x0);
        osaG.append(el('line', {x1:x, x2:x, y1:yOsy - 4, y2:yOsy}),
          textSvg(Math.min(Math.max(x, 14), W - 20), yOsy + 15, castky ? S.popisOsy(v / 1000) : v + PROC, {kotva:'middle', velikost:11}));
      }
      osaG.append(el('line', {x1:x0, x2:x1, y1:yOsy - 4, y2:yOsy - 4}));
      if (castky) osaG.append(textSvg(x1, yOsy + 28, L('mld. ', 'bn ') + menaP(panelA), {kotva:'end', velikost:11}));
      svg.append(osaG);
      if (castky) H += 14;
    }
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.setAttribute('width', W);
    svg.setAttribute('height', H);
    obal.append(svg);

    if (poznamky.length) panel.append(S.html('p', 'vyd-poznamka', poznamky.join(' ')));
    panel.append(legenda(panely, {zvyrazneny, samostatne, hodnotaV, plne, jednotka, href, chartPercent:deps.chartPercent}));

    const csv = [L(['Rok', 'Stát', 'Kód COFOG', 'Účel', 'Měna', 'Částka (mil. národní měny)', 'Částka (mil. EUR)', 'Podíl (%)'],
      ['Year', 'Country', 'COFOG code', 'Function', 'Currency', 'Amount (million, national currency)', 'Amount (million EUR)', 'Share (%)'])];
    for (const p of panely) for (const g of p.skupiny) {
      csv.push([p.year, p.nazev, g.code, g.name, p.median ? '' : p.country.currency, g.castka, g.eur, g.podil]);
      if (!p.median && g.deti) for (const d of g.deti) csv.push([p.year, p.nazev, d.code, d.name, p.country.currency, d.castka, d.eur, d.castka / p.celek * 100]);
    }
    ctx.csvButton(csv, L('slozeni-vydaju-', 'spending-composition-') + country.code + '-' + year);
  }

  function popiskyDlazdice(t, p, vnitrni, znak = 7) {
    const out = [], barva = textNa(t.barva.startsWith('#') ? t.barva : '#888888');
    const hodnota = vnitrni(p, t.hodnota);
    if (t.w >= 64 && t.h >= 36) {
      const jmeno = zkrat(t.kratce, t.w - 12, znak);
      if (jmeno) out.push(textSvg(t.x + 6, t.y + 16, jmeno, {barva, velikost:znak < 7 ? 11 : 12}));
      out.push(textSvg(t.x + 6, t.y + 31, hodnota, {barva, velikost:11}));
    } else if (t.w >= hodnota.length * 6.6 + 8 && t.h >= 18) {
      out.push(textSvg(t.x + t.w / 2, t.y + t.h / 2 + 4, hodnota, {kotva:'middle', barva, velikost:11}));
    }
    return out;
  }
  const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const rgbHex = (rgb) => '#' + rgb.match(/\d+/g).map((n) => Number(n).toString(16).padStart(2, '0')).join('');

  // Tabulka účelů pod grafem: barva, název (odkaz zvýrazní účel), hodnoty panelů.
  function legenda(panely, {zvyrazneny, samostatne, hodnotaV, plne, jednotka, href, chartPercent}) {
    const wrap = S.html('div', 'vyd-legenda');
    const t = S.html('table', 'vyd-tabulka');
    const hlava = S.html('tr');
    hlava.append(S.html('th', '', L('Účel', 'Function')), ...panely.map((p) => S.html('th', 'cislo', p.kratce)));
    const thead = S.html('thead'); thead.append(hlava);
    const tbody = S.html('tbody');
    for (const u of UCELY) {
      const tr = S.html('tr', (u.code === zvyrazneny ? 'je-zvyrazneny' : '') + (samostatne && !samostatne.has(u.code) ? ' je-ostatni' : ''));
      const td = S.html('td', 'vyd-nazev');
      const klic = S.html('span', 'vyd-klic');
      klic.style.setProperty('--barva', samostatne && !samostatne.has(u.code) ? OSTATNI.barva : u.barva);
      const g0 = panely[0].skupiny.find((g) => g.code === u.code);
      const a = S.html('a');
      a.append(S.html('span', 'vyd-dlouhy', g0?.name || u.kratce), S.html('span', 'vyd-kratky', u.kratce));
      a.href = href({ukazatel:'ucel.' + u.code});
      if (u.code === zvyrazneny) a.setAttribute('aria-current', 'true');
      a.title = L('Zvýraznit účel ', 'Highlight ') + (g0?.name || u.kratce);
      const vnitrek = S.html('span', 'vyd-nazev-in');
      vnitrek.append(klic, a);
      td.append(vnitrek);
      tr.append(td);
      for (const p of panely) {
        const g = p.skupiny.find((x) => x.code === u.code);
        const c = S.html('td', 'cislo', plne(p, hodnotaV(p, g)));
        if (jednotka(p) !== 'podil') c.append(S.html('small', '', ' · ' + chartPercent(g.podil)));
        tr.append(c);
      }
      tbody.append(tr);
    }
    t.append(thead, tbody);
    wrap.append(t);
    if (samostatne && samostatne.size < 10) wrap.append(S.html('p', 'vyd-poznamka', L('Šedě podložené účely jsou v grafu sečtené jako „Ostatní účely“.', 'Functions on a grey background are added together in the chart as “Other functions”.')));
    return wrap;
  }

  // Výseč mezikruží; úhly v radiánech od dvanácté hodiny po směru hodin.
  function oblouk(cx, cy, r0, r1, a0, a1) {
    if (a1 - a0 >= Math.PI * 2 - 1e-6) a1 = a0 + Math.PI * 2 - 1e-4;
    const p = (r, a) => (cx + r * Math.sin(a)).toFixed(2) + ' ' + (cy - r * Math.cos(a)).toFixed(2);
    const velky = a1 - a0 > Math.PI ? 1 : 0;
    return 'M' + p(r1, a0) + 'A' + r1 + ' ' + r1 + ' 0 ' + velky + ' 1 ' + p(r1, a1) + 'L' + p(r0, a1) +
      'A' + r0 + ' ' + r0 + ' 0 ' + velky + ' 0 ' + p(r0, a0) + 'Z';
  }

  // Čtvercová stromová mapa (squarified). polozky seřazené sestupně podle v.
  function ctverce(polozky, x, y, w, h) {
    const out = [], celkem = polozky.reduce((s, p) => s + p.v, 0);
    if (!(celkem > 0) || w <= 0 || h <= 0) return out;
    const k = w * h / celkem;
    const nejhorsi = (rada, strana) => {
      const plochy = rada.map((p) => p.v * k), s = plochy.reduce((a, b) => a + b, 0);
      return Math.max(strana * strana * Math.max(...plochy) / (s * s), s * s / (strana * strana * Math.min(...plochy)));
    };
    let zbytek = polozky.slice();
    while (zbytek.length) {
      const strana = Math.min(w, h);
      let rada = [zbytek[0]], nej = nejhorsi(rada, strana);
      for (let i = 1; i < zbytek.length; i++) {
        const dalsi = [...rada, zbytek[i]], n = nejhorsi(dalsi, strana);
        if (n > nej) break;
        rada = dalsi; nej = n;
      }
      const plocha = rada.reduce((s, p) => s + p.v, 0) * k;
      if (w >= h) {
        const sw = plocha / h;
        let yy = y;
        for (const p of rada) { const ph = p.v * k / sw; out.push({...p, x, y:yy, w:sw, h:ph}); yy += ph; }
        x += sw; w -= sw;
      } else {
        const sh = plocha / w;
        let xx = x;
        for (const p of rada) { const pw = p.v * k / sh; out.push({...p, x:xx, y, w:pw, h:sh}); xx += pw; }
        y += sh; h -= sh;
      }
      zbytek = zbytek.slice(rada.length);
    }
    return out;
  }

  S.registruj({
    id:'prstenec', nazev:L('Složení výdajů', 'Spending composition'), vsechnyRoky:true, poradi:5,
    ikona:'M10 2a7.5 7.5 0 1 0 .1 0 M10 6a3.5 3.5 0 1 0 .1 0 M10 2v4 M14 10h3.5',
    kdy:({section}) => section.id === 'ucel',
    kresli:poSirce(kresliSlozeni),
    metoda:L('Graf rozkládá veřejné výdaje prvního státu na deset účelů COFOG. Barva patří vždy stejnému účelu, ' +
      'modré odstíny mají čtyři obvykle největší účely, šedé ostatní. Zvolíš formu (prstenec, dlaždice, pruhy), ' +
      'počet samostatných účelů (zbylé se sečtou do „Ostatních účelů“) a podíl nebo částku. Srovnání se týká ' +
      'porovnávaného státu, mediánu EU27 nebo jiného roku. Medián EU27 se počítá pro každý účel zvlášť, ' +
      'proto se jeho podíly nemusí sečíst na 100 % a nemá částky. Dlaždice mají plochu úměrnou hodnotě, ' +
      'při částkách ve stejné měně i velikost celé mapy. Výběr účelu ho zvýrazní; u dlaždic lze rozbalit jeho podskupiny. ' +
      'Graf vyžaduje úplný a součtově ověřený rozpis všech deseti účelů.',
      'The chart splits the public expenditure of the first country into the ten COFOG functions. Each function always keeps its colour: ' +
      'the five that are usually largest have distinct colours, the others are grey. You can choose the form (ring, tiles, bars), ' +
      'the number of functions shown separately (the rest are added up as “Other functions”) and a share or an amount. The comparison is with ' +
      'the other country, the EU27 median or another year. The EU27 median is calculated for each function separately, ' +
      'so its shares need not add up to 100% and it has no amounts. The area of each tile is proportional to its value, ' +
      'and for amounts in the same currency so is the size of the whole chart. Selecting a function highlights it, and with tiles its subgroups can be expanded. ' +
      'The chart needs a complete breakdown into all ten functions that adds up to the total.')
  });

  // ---------- Složení v čase ----------
  function kresliCas(panel, ctx) {
    const {params, section, deps} = ctx, href = deps.href, country = ctx.country;
    const tvar = params.get('vyd-tvar') === 'sloupce' ? 'sloupce' : 'plocha';
    let mira = ['castka', 'eur'].includes(params.get('vyd-mira')) ? params.get('vyd-mira') : 'podil';
    const zvyrazneny = /^GF(0[1-9]|10)/.test(ctx.item.code) ? ctx.item.code.slice(0, 4) : null;
    const obdobi = (ctx.period || ctx.years || []).slice();
    const data = new Map(obdobi.map((y) => [y, slozeni(section, ctx.accounts(y, country, section))]));
    if (mira === 'eur') for (const [y, d] of data) if (d && !d.eurOk) data.set(y, null);
    const platne = obdobi.filter((y) => data.get(y));
    const chybi = obdobi.filter((y) => !data.get(y));
    // Osa začíná prvním a končí posledním rokem s úplným rozpisem; mezery uvnitř zůstanou.
    const roky = platne.length ? obdobi.slice(obdobi.indexOf(platne[0]), obdobi.indexOf(platne.at(-1)) + 1) : obdobi;
    const jednotka = mira === 'podil' ? '%' : L('mld. ', 'bn ') + (mira === 'eur' ? 'EUR' : mena(country));
    const hodnota = (g) => mira === 'podil' ? g.podil : (mira === 'eur' ? g.eur : g.castka) / 1000;
    const plne = (v) => v == null ? '—' : mira === 'podil' ? deps.chartPercent(v) : deps.number(v) + ' ' + jednotka;

    ctx.heading(L('Složení výdajů v čase', 'Composition of expenditure over time'), [country.name, roky.length ? roky[0] + '–' + roky.at(-1) : '', 'COFOG'].filter(Boolean).join(' · '));
    panel.append(S.lista(
      S.prepinac(L('Forma', 'Form'), 'vyd-tvar', [[null, L('Plocha', 'Area')], ['sloupce', L('Sloupce', 'Columns')]], tvar === 'plocha' ? null : tvar, href),
      S.prepinac(L('Hodnota', 'Value'), 'vyd-mira', [[null, L('Podíl 100 %', 'Share 100%')], ['castka', L('Částka · ', 'Amount · ') + mena(country)], ['eur', 'EUR']], mira === 'podil' ? null : mira, href),
      S.vyber(L('Zvýraznit účel', 'Highlight function'), 'ukazatel', UCELY.map((u) => ['ucel.' + u.code, u.kratce]),
        'ucel.' + (zvyrazneny || 'GF07'), (z) => href({ukazatel:z.ukazatel || 'ucel.GF07'}))
    ));
    if (!platne.length) {
      panel.append(S.html('p', '', country.name + L(' · v tomto období chybí úplný, součtově ověřený rozpis deseti účelů.', ' · in this period there is no complete breakdown into the ten functions that adds up to the total.')));
      return;
    }

    const obal = plocha(panel), bublina = S.bublina(obal);
    const W = Math.max(280, panel.clientWidth - 2), H = S.vyska(400, panel);
    const siroke = W >= 640;
    const m = {l:mira === 'podil' ? 44 : 56, r:siroke ? 168 : 10, t:mira === 'podil' ? 12 : 24, b:28};
    const x0 = m.l, x1 = W - m.r, yb = H - m.b, yt = m.t;
    const maxH = mira === 'podil' ? 100 : Math.max(...platne.map((y) => data.get(y).skupiny.reduce((s, g) => s + hodnota(g), 0)));
    const ys = S.linearni(0, maxH, [yb, yt], {nula:true});
    const n = roky.length;
    const pasmo = (x1 - x0) / n;
    const xRok = (i) => tvar === 'sloupce' ? x0 + (i + .5) * pasmo : n === 1 ? (x0 + x1) / 2 : x0 + i * (x1 - x0) / (n - 1);
    const svg = el('svg', {class:'graf-hlavni vyd-cas', viewBox:'0 0 ' + W + ' ' + H, width:W, height:H, role:'group',
      'aria-label':L('Složení veřejných výdajů v čase · ', 'Composition of public expenditure over time · ') + country.name});

    // Mřížka a osy
    const mrizka = el('g', {class:'graf-mrizka'});
    for (const v of ys.znacky) {
      if (v > ys.domena[1] + 1e-9) continue;
      mrizka.append(el('line', {x1:x0, x2:x1, y1:ys(v), y2:ys(v), class:v === 0 ? 'nula' : null}),
        textSvg(x0 - 6, ys(v) + 4, S.popisOsy(v) + (mira === 'podil' ? PROC : ''), {kotva:'end', velikost:11}));
    }
    svg.append(mrizka);
    const krokPopisu = Math.max(1, Math.ceil(n / Math.max(2, Math.floor((x1 - x0) / 46))));
    roky.forEach((y, i) => {
      if (i % krokPopisu && i !== n - 1) return;
      if (i !== n - 1 && n - 1 - i < krokPopisu && i % krokPopisu === 0 && i !== 0) return;
      svg.append(textSvg(xRok(i), yb + 17, y, {kotva:'middle', velikost:11}));
    });
    if (mira !== 'podil') svg.append(textSvg(4, 11, jednotka, {velikost:11}));

    // Kumulované hranice pásů v pevném pořadí (Sociální ochrana dole).
    const hranice = new Map();
    for (const y of platne) {
      let s = 0;
      const d = data.get(y), radky = {};
      for (const u of UCELY) {
        const g = d.skupiny.find((x) => x.code === u.code);
        const v = hodnota(g);
        radky[u.code] = [s, s + v, v, g];
        s += v;
      }
      hranice.set(y, radky);
    }
    // Zvýrazněný účel je vždy plně modrý, ostatní mají svou barvu utlumenou.
    const barvaPasu = (u) => !zvyrazneny ? u.barva : u.code === zvyrazneny ? K[0] : rgbHex(S.mix(hexRgb(u.barva), hexRgb(POVRCH), .5));
    const vrstvy = el('g');
    for (const u of UCELY) {
      const g = el('g', {class:'vyd-pas' + (u.code === zvyrazneny ? ' je-zvyrazneny' : '')});
      const barva = barvaPasu(u);
      if (tvar === 'sloupce') {
        roky.forEach((y, i) => {
          const h = hranice.get(y);
          if (!h) return;
          const [a, b] = h[u.code];
          const w = Math.max(2, pasmo * .72);
          if (ys(a) - ys(b) > .3) g.append(el('rect', {x:xRok(i) - w / 2, y:ys(b), width:w, height:ys(a) - ys(b), fill:barva, stroke:POVRCH, 'stroke-width':1}));
        });
      } else {
        // Souvislé úseky; chybějící rok plochu přeruší.
        let usek = [];
        const zavri = () => {
          if (!usek.length) return;
          const body = usek.length === 1 ? [[usek[0][0] - 3, usek[0][1], usek[0][2]], [usek[0][0] + 3, usek[0][1], usek[0][2]]] : usek;
          const horni = body.map(([x, , b]) => x.toFixed(2) + ',' + ys(b).toFixed(2));
          const dolni = body.slice().reverse().map(([x, a]) => x.toFixed(2) + ',' + ys(a).toFixed(2));
          g.append(el('path', {d:'M' + horni.join('L') + 'L' + dolni.join('L') + 'Z', fill:barva}),
            el('path', {d:'M' + horni.join('L'), fill:'none', stroke:POVRCH, 'stroke-width':1}));
          usek = [];
        };
        roky.forEach((y, i) => {
          const h = hranice.get(y);
          if (!h) { zavri(); return; }
          usek.push([xRok(i), h[u.code][0], h[u.code][1]]);
        });
        zavri();
      }
      vrstvy.append(g);
    }
    svg.append(vrstvy);
    if (zvyrazneny) {
      // Obrys zvýrazněného účelu, aby byl čitelný i uprostřed vrstev.
      const obrys = el('g', {'pointer-events':'none'});
      let usek = [];
      const zavri = () => {
        if (usek.length > 1 || (tvar === 'sloupce' && usek.length)) {
          if (tvar === 'plocha') obrys.append(el('path', {d:'M' + usek.map(([x, , b]) => x.toFixed(2) + ',' + ys(b).toFixed(2)).join('L'),
            fill:'none', stroke:INKOUST, 'stroke-width':2}));
        }
        usek = [];
      };
      roky.forEach((y, i) => {
        const h = hranice.get(y);
        if (!h) { zavri(); return; }
        usek.push([xRok(i), ...h[zvyrazneny]]);
        if (tvar === 'sloupce') {
          const [a, b] = h[zvyrazneny], w = Math.max(2, pasmo * .72);
          obrys.append(el('rect', {x:xRok(i) - w / 2 + 1, y:ys(b) + 1, width:w - 2, height:Math.max(0, ys(a) - ys(b) - 2), fill:'none', stroke:INKOUST, 'stroke-width':2}));
        }
      });
      zavri();
      svg.append(obrys);
    }

    // Přímé popisky vpravo u posledního roku s údajem (jen kde se pás vejde).
    if (siroke) {
      const posledni = platne.at(-1), i = roky.indexOf(posledni), h = hranice.get(posledni);
      const xl = (tvar === 'sloupce' ? xRok(i) + pasmo * .36 : xRok(i)) + 8;
      const stred = (u) => (ys(h[u.code][0]) + ys(h[u.code][1])) / 2;
      const hlavni = zvyrazneny && ucel[zvyrazneny];
      for (const u of UCELY) {
        const [a, b, v] = h[u.code], ym = stred(u);
        // Zvýrazněný účel má popisek vždy, sousední mu případně ustoupí.
        if (u !== hlavni && (ys(a) - ys(b) < 13 || (hlavni && Math.abs(ym - stred(hlavni)) < 13))) continue;
        svg.append(el('line', {x1:xl - 6, x2:xl - 2, y1:ym, y2:ym, stroke:'#8fa6c4'}),
          textSvg(xl, ym + 4, zkrat(u.kratce, L(108, 118), 6.6) + ' ' + (mira === 'podil' ? procenta1.format(v) : kratke.format(v)),
            {velikost:11, barva:u.code === zvyrazneny ? INKOUST : null, tucne:u.code === zvyrazneny}));
      }
    }

    // Vodítko, bublina a ovládání klávesnicí po rocích.
    const voditko = el('line', {y1:yt, y2:yb, stroke:'#244fa6', 'stroke-dasharray':'3 3', visibility:'hidden', 'pointer-events':'none'});
    svg.append(voditko);
    const zasahy = el('g');
    const obsah = (y) => {
      const h = hranice.get(y);
      if (!h) return [S.html('strong', '', y), radek(L('Chybí úplný rozpis účelů', 'No complete breakdown by function'))];
      const out = [S.html('strong', '', country.name + ' · ' + y)];
      for (const u of [...UCELY].reverse()) {
        const [, , v, g] = h[u.code];
        const r = radek(u.kratce + ' · ' + plne(v) + (mira !== 'podil' ? ' · ' + procenta1.format(g.podil) + PROC : ''), 'mono');
        if (u.code === zvyrazneny) r.style.fontWeight = '700';
        out.push(r);
      }
      const d = data.get(y);
      out.push(S.html('small', '', L('Celkem ', 'Total ') + deps.number((mira === 'eur' ? d.celekEur : d.celek) / 1000) + MLD + (mira === 'eur' ? 'EUR' : mena(country))));
      return out;
    };
    roky.forEach((y, i) => {
      const xa = tvar === 'sloupce' ? x0 + i * pasmo : i === 0 ? x0 - 4 : (xRok(i - 1) + xRok(i)) / 2;
      const xb = tvar === 'sloupce' ? x0 + (i + 1) * pasmo : i === n - 1 ? x1 + 4 : (xRok(i) + xRok(i + 1)) / 2;
      const r = el('rect', {x:xa, y:yt, width:Math.max(1, xb - xa), height:yb - yt, fill:'transparent', tabindex:0, class:'vyd-rok',
        role:'img', 'aria-label':y + ' · ' + (hranice.get(y) ? UCELY.map((u) => u.kratce + ' ' + plne(hranice.get(y)[u.code][2])).join(', ') : L('chybí úplný rozpis', 'no complete breakdown'))});
      const ukaz = () => { voditko.setAttribute('x1', xRok(i)); voditko.setAttribute('x2', xRok(i)); voditko.setAttribute('visibility', 'visible'); };
      r.addEventListener('pointerenter', (e) => { ukaz(); bublina.ukazU(obsah(y), e); });
      r.addEventListener('pointermove', (e) => bublina.ukazU(obsah(y), e));
      r.addEventListener('pointerleave', () => { voditko.setAttribute('visibility', 'hidden'); bublina.skryj(); });
      r.addEventListener('focus', () => {
        ukaz();
        const k = obal.getBoundingClientRect(), s = svg.getBoundingClientRect();
        bublina.ukaz(obsah(y), s.left - k.left + xRok(i) * s.width / W, s.top - k.top + yt + 30);
      });
      r.addEventListener('blur', () => { voditko.setAttribute('visibility', 'hidden'); bublina.skryj(); });
      r.addEventListener('keydown', (e) => {
        const smer = {ArrowRight:1, ArrowLeft:-1, Home:-n, End:n}[e.key];
        if (!smer) return;
        e.preventDefault();
        const cil = zasahy.children[Math.max(0, Math.min(n - 1, i + smer))];
        cil?.focus();
      });
      zasahy.append(r);
    });
    svg.append(zasahy);
    obal.append(svg);

    const pozn = [];
    if (chybi.length) pozn.push(L('Bez úplného rozpisu', 'No complete breakdown') + (mira === 'eur' ? L(' v eurech', ' in euros') : '') + ': ' + chybi.join(', ') + '.');
    if (mira !== 'podil') pozn.push(L('Částky jsou v běžných cenách, bez očištění o inflaci.', 'Amounts are in current prices, not adjusted for inflation.'));
    if (pozn.length) panel.append(S.html('p', 'vyd-poznamka', pozn.join(' ')));

    // Legenda a tabulka: barva → účel, kliknutí zvýrazní účel.
    const leg = S.html('nav', 'vyd-klice');
    leg.setAttribute('aria-label', L('Účely výdajů', 'Expenditure functions'));
    for (const u of UCELY) {
      const a = S.html('a', 'vyd-klic-odkaz');
      a.href = href({ukazatel:'ucel.' + u.code});
      const k = S.html('span', 'vyd-klic');
      // Legenda tlumí stejně jako plochy v grafu, aby barvy seděly.
      k.style.setProperty('--barva', barvaPasu(u));
      a.append(k, u.kratce);
      if (u.code === zvyrazneny) a.setAttribute('aria-current', 'true');
      leg.append(a);
    }
    panel.append(leg);
    const csv = [L(['Stát', 'Rok', 'Kód COFOG', 'Účel', 'Měna', 'Částka (mil. národní měny)', 'Částka (mil. EUR)', 'Podíl (%)'],
      ['Country', 'Year', 'COFOG code', 'Function', 'Currency', 'Amount (million, national currency)', 'Amount (million EUR)', 'Share (%)'])];
    for (const y of platne) for (const g of data.get(y).skupiny) csv.push([country.name, y, g.code, g.name, country.currency, g.castka, g.eur, g.podil]);
    ctx.csvButton(csv, L('slozeni-vydaju-v-case-', 'composition-over-time-') + country.code);
  }

  S.registruj({
    id:'skladba-cas', nazev:L('Složení v čase', 'Composition over time'), rada:true, poradi:30,
    ikona:'M2 16h18 M2 16l5-4 5 1 8-5v8z M2 11l5-4 5 1 8-5',
    kdy:({section, time}) => time && section.id === 'ucel',
    kresli:poSirce(kresliCas),
    metoda:L('Každý pás je jeden účel COFOG prvního státu; pásy jsou vždy ve stejném pořadí a barvě, ' +
      'sociální ochrana leží dole. Při podílech má každý rok výšku 100 %, při částkách výška ukazuje celkové výdaje ' +
      'v běžných cenách. Zvýrazněný účel má obrys, ostatní jsou utlumené. Rok bez úplného, součtově ověřeného rozpisu ' +
      'plochu přeruší. Najetím nebo šipkami po rocích zobrazíš hodnoty všech účelů.',
      'Each band is one COFOG function of the first country. The bands always keep the same order and colour, ' +
      'with social protection at the bottom. With shares every year is 100% high, with amounts the height shows total expenditure ' +
      'in current prices. The highlighted function is outlined and the others are muted. A year without a complete breakdown that adds up ' +
      'to the total leaves a gap. Hover over the years or move between them with the arrow keys to see the values of all functions.')
  });

  // ---------- Saldo jako vodopád ----------
  const STRANY = ['prijmy', 'vydaje', 'gfs_prijmy', 'gfs_vydaje', 'kryti'];
  function kresliVodopad(panel, ctx) {
    const {params, year, deps, db} = ctx, href = deps.href, country = ctx.primary.country;
    const eur = params.get('vyd-mena') === 'eur';
    const vse = params.get('vyd-polozky') === 'vse';
    const sekce = (strana) => db.sections.find((s) => s.bookSide === strana && s.profile === country.profile) || db.sections.find((s) => s.id === strana);
    const idx = eur ? 0 : 1;
    const strana = (id, root) => {
      const sec = sekce(id), cells = ctx.accounts(year, country, sec), celek = cells[root]?.[idx];
      if (celek == null) return null;
      let polozky = sec.rows.filter((r) => r.parent === root).map((r) => ({code:r.code, name:r.name, v:cells[r.code]?.[idx], sec}))
        .filter((p) => p.v != null && p.v !== 0);
      // Jedna položka nad 70 % (např. „Náklady“ v GFSM) se rozloží na své podpoložky.
      const velka = polozky.find((p) => Math.abs(p.v) > .7 * Math.abs(celek));
      if (velka) {
        const deti = sec.rows.filter((r) => r.parent === velka.code).map((r) => ({code:r.code, name:r.name, v:cells[r.code]?.[idx], sec})).filter((p) => p.v != null && p.v !== 0);
        if (deti.length > 1 && Math.abs(deti.reduce((s, p) => s + p.v, 0) - velka.v) <= Math.abs(velka.v) * .005) polozky = [...polozky.filter((p) => p !== velka), ...deti];
      }
      polozky.sort((a, b) => b.v - a.v);
      const rozepsano = polozky.reduce((s, p) => s + p.v, 0), zbytek = celek - rozepsano;
      if (polozky.length && Math.abs(zbytek) > Math.abs(celek) * .005) polozky.push({code:'-', name:L('Nerozepsáno ve zdroji', 'Not itemised in the source'), v:zbytek, nerozepsano:true});
      const limit = vse ? Infinity : 6;
      if (polozky.length > limit) {
        const hlavni = polozky.filter((p) => !p.nerozepsano).slice(0, limit - 1);
        const ostatni = polozky.filter((p) => !hlavni.includes(p));
        polozky = [...hlavni, {code:'+', name:(id === 'prijmy' ? L('Další příjmy', 'Other revenue') : L('Další výdaje', 'Other expenditure')) + ' (' + ostatni.length + ')', v:ostatni.reduce((s, p) => s + p.v, 0), clenove:ostatni}];
      }
      return {celek, polozky, sec, cells};
    };
    const P = strana('prijmy', 'TR'), V = strana('vydaje', 'TE');
    const menaT = eur ? 'EUR' : mena(country);
    ctx.heading(L('Saldo jako vodopád', 'Balance waterfall'), country.name + ' · ' + year + L(' · mld. ', ' · bn ') + menaT);
    panel.append(S.lista(
      S.prepinac(L('Měna', 'Currency'), 'vyd-mena', [[null, mena(country)], ['eur', 'EUR']], eur ? 'eur' : null, href),
      S.prepinac(L('Položky', 'Items'), 'vyd-polozky', [[null, L('Hlavní', 'Main')], ['vse', L('Všechny', 'All')]], vse ? 'vse' : null, href)
    ));
    if (!P || !V) {
      panel.append(S.html('p', '', L('Pro ' + country.name + ' v roce ' + year + ' chybí ' + (!P && !V ? 'celkové příjmy i výdaje' : !P ? 'celkové příjmy' : 'celkové výdaje'),
        country.name + ' has no data on ' + (!P && !V ? 'total revenue and expenditure' : !P ? 'total revenue' : 'total expenditure') + ' for ' + year) + (eur ? L(' v eurech.', ' in euros.') : '.')));
      return;
    }
    const saldo = P.celek - V.celek;
    // Kroky vodopádu: příjmy nahoru, součet, výdaje dolů, saldo.
    const kroky = [];
    let hladina = 0;
    for (const p of P.polozky) { kroky.push({...p, typ:'prijem', a:hladina, b:hladina + p.v}); hladina += p.v; }
    kroky.push({code:'TR', name:L('Příjmy celkem', 'Total revenue'), v:P.celek, typ:'soucet', a:0, b:P.celek});
    hladina = P.celek;
    for (const p of V.polozky) { kroky.push({...p, typ:'vydaj', a:hladina, b:hladina - p.v}); hladina -= p.v; }
    kroky.push({code:'TE', name:L('Výdaje celkem', 'Total expenditure'), v:V.celek, typ:'soucet-vydaje', a:0, b:V.celek, jenPopis:true});
    kroky.push({code:'SALDO', name:saldo >= 0 ? L('Přebytek', 'Surplus') : L('Schodek', 'Deficit'), v:saldo, typ:'saldo', a:0, b:saldo});

    const obal = plocha(panel), bublina = S.bublina(obal);
    const W = Math.max(280, panel.clientWidth - 2), uzke = W < 560;
    const popisW = uzke ? 0 : Math.min(320, W * .38);
    const radekH = Math.round(S.vyska(uzke ? 40 : 27, panel));
    const H = kroky.length * radekH + 40;
    const x0 = popisW + 8, x1 = W - (uzke ? 8 : 70);
    const lo = Math.min(0, ...kroky.map((k) => Math.min(k.a, k.b))), hi = Math.max(0, ...kroky.map((k) => Math.max(k.a, k.b)));
    const xs = S.linearni(lo / 1000, hi / 1000, [x0, x1], {nula:true});
    const X = (v) => xs(v / 1000);
    const svg = el('svg', {class:'graf-hlavni vyd-vodopad', viewBox:'0 0 ' + W + ' ' + H, width:W, height:H, role:'group',
      'aria-label':L('Saldo jako vodopád · ', 'Balance waterfall · ') + country.name + ' · ' + year});
    const mrizka = el('g', {class:'graf-mrizka'});
    for (const v of xs.znacky) {
      mrizka.append(el('line', {x1:xs(v), x2:xs(v), y1:4, y2:H - 26, class:v === 0 ? 'nula' : null}),
        textSvg(xs(v), H - 10, S.popisOsy(v), {kotva:'middle', velikost:11}));
    }
    svg.append(mrizka);
    const B = S.slovnik, barvy = {prijem:B.prijmy, soucet:B.prijmySoucet, vydaj:B.vydaje, 'soucet-vydaje':B.vydajeSoucet, saldo:saldo >= 0 ? B.prijmySoucet : B.vydaje};
    kroky.forEach((k, i) => {
      const y = 4 + i * radekH, vys = uzke ? radekH * .45 : radekH * .66, yBar = uzke ? y + radekH - vys - 4 : y + (radekH - vys) / 2;
      const xa = X(Math.min(k.a, k.b)), xb = X(Math.max(k.a, k.b));
      const g = el('g');
      const souhrn = ['soucet', 'soucet-vydaje', 'saldo'].includes(k.typ);
      g.append(el('rect', {x:xa, y:yBar, width:Math.max(1, xb - xa), height:vys, fill:barvy[k.typ],
        'fill-opacity':k.nerozepsano ? .35 : 1, stroke:k.nerozepsano ? barvy[k.typ] : 'none', 'stroke-dasharray':k.nerozepsano ? '3 2' : null}));
      if (i < kroky.length - 1 && !k.jenPopis && kroky[i + 1].typ !== 'soucet-vydaje') {
        const dalsiA = kroky[i + 1].a;
        g.append(el('line', {x1:X(k.b), x2:X(k.b), y1:yBar + vys, y2:yBar + radekH,
          stroke:'#7f99bb', 'stroke-dasharray':'2 2', opacity:Math.abs(dalsiA - k.b) < 1e-6 ? 1 : 0}));
      }
      const nazev = zkrat(k.name, uzke ? W - 90 : popisW - 6, 6.1);
      g.append(uzke ? textSvg(4, y + 12, nazev, {velikost:11.5, barva:INKOUST, tucne:souhrn}) :
        textSvg(popisW, yBar + vys / 2 + 4, nazev, {kotva:'end', velikost:11.5, barva:INKOUST, tucne:souhrn}));
      const hodnota = (k.typ === 'vydaj' ? '−' : k.v < 0 ? '−' : '') + desetiny.format(Math.abs(k.v) / 1000);
      const vpravo = Math.max(xa, xb) + 5;
      g.append(uzke ? textSvg(W - 4, y + 12, hodnota, {kotva:'end', velikost:11.5, barva:INKOUST}) :
        textSvg(vpravo, yBar + vys / 2 + 4, hodnota, {velikost:11.5, barva:INKOUST}));
      const zaklad = k.typ === 'prijem' ? P.celek : k.typ === 'vydaj' ? V.celek : null;
      const popis = [k.name, desetiny.format(k.v / 1000) + MLD + menaT, zaklad ? deps.chartPercent(k.v / zaklad * 100) + (k.typ === 'prijem' ? L(' příjmů', ' of revenue') : L(' výdajů', ' of expenditure')) : null]
        .filter(Boolean).join(' · ');
      const a = el('a', {href:k.sec && !['+', '-'].includes(k.code) ? href({ukazatel:k.sec.id + '.' + k.code, typ:null}) : '#vyd-vodopad', class:'vyd-znacka', 'aria-label':popis});
      if (!k.sec || ['+', '-'].includes(k.code)) a.addEventListener('click', (e) => e.preventDefault());
      a.append(g);
      napojBublinu(a, bublina, obal, () => {
        const out = [S.html('strong', '', k.name), radek(desetiny.format(k.v / 1000) + MLD + menaT, 'mono')];
        if (zaklad) out.push(radek(deps.chartPercent(k.v / zaklad * 100) + (k.typ === 'prijem' ? L(' celkových příjmů', ' of total revenue') : L(' celkových výdajů', ' of total expenditure'))));
        if (k.typ === 'saldo') out.push(radek(deps.chartPercent(saldo / V.celek * 100) + L(' výdajů', ' of expenditure')));
        if (k.clenove) out.push(S.html('small', '', k.clenove.map((c) => c.name).join(', ')));
        return out;
      });
      svg.append(a);
    });
    obal.append(svg);
    panel.append(S.html('p', 'vyd-poznamka', L('Saldo = příjmy celkem − výdaje celkem ze stejných tabulek. Může se lišit od salda EDP v souhrnu státu.', 'Balance = total revenue − total expenditure from the same tables. It may differ from the EDP balance in the country summary.')));
    const csv = [[...L(['Stát', 'Rok', 'Krok', 'Kód', 'Položka'], ['Country', 'Year', 'Step', 'Code', 'Item']), L('Částka (mil. ', 'Amount (million ') + (eur ? 'EUR' : country.currency) + ')']];
    for (const k of kroky) csv.push([country.name, year, L(k.typ, {prijem:'revenue', soucet:'total revenue', vydaj:'expenditure', 'soucet-vydaje':'total expenditure', saldo:'balance'}[k.typ]), k.code, k.name, k.v]);
    ctx.csvButton(csv, L('vodopad-salda-', 'balance-waterfall-') + country.code + '-' + year);
  }

  S.registruj({
    id:'vodopad', nazev:L('Saldo jako vodopád', 'Balance waterfall'), poradi:60,
    ikona:'M2 16h18 M3 15V11h3v4 M7 11V6h3v5 M11 6h3v6 M15 12h3v3',
    kdy:({section, time}) => !time && STRANY.includes(section.id),
    kresli:poSirce(kresliVodopad),
    metoda:L('Vodopád začíná na nule. Modré pruhy přidávají hlavní druhy příjmů prvního státu až k celkovým příjmům, ' +
      'oranžové pruhy odečítají druhy výdajů. Poslední pruh je saldo: přebytek míří doprava, schodek doleva od nuly. ' +
      'Položky jsou seřazené podle velikosti; drobné se sečtou do „Dalších příjmů“ a „Dalších výdajů“. Rozdíl mezi celkem a součtem položek ' +
      'je přerušovaně jako „Nerozepsáno ve zdroji“. Částky jsou v miliardách národní měny nebo eur.',
      'The waterfall starts at zero. Blue bars add the main types of revenue of the first country up to total revenue, ' +
      'red bars subtract the types of expenditure. The last bar is the balance: a surplus points right from zero, a deficit left. ' +
      'Items are sorted by size and small ones are added up as “Other revenue” and “Other expenditure”. The difference between the total and the sum of items ' +
      'is shown with a dashed outline as “Not itemised in the source”. Amounts are in billions of national currency or euros.')
  });
})();
