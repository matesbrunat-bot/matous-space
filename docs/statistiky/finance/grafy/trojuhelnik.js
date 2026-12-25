'use strict';

// Trojúhelníkový (ternární) graf: tři podíly se součtem 100 % jako jeden bod
// v rovnostranném trojúhelníku. Každý bod je stát, přehrávání projde roky
// a ukáže dráhu vybraného státu.
// Adresa: troj-sada (vek | prace | prace-zen), troj-vyrez=data (výřez na oblast
// s daty), troj-velikost=obyvatele (plocha bodu podle počtu obyvatel),
// troj-oblast (zvýrazněná oblast světa).
(() => {
  const G = StatGrafy;
  const {L, locale} = StatJazyk;
  const des = (v, d = 1) => new Intl.NumberFormat(locale, {minimumFractionDigits:d, maximumFractionDigits:d}).format(v);
  const pct = (v, d = 1) => Number.isFinite(v) ? des(v, d) + L(' %', '%') : '—';
  const cela = new Intl.NumberFormat(locale, {maximumFractionDigits:1});
  const R3 = Math.sqrt(3) / 2;

  // Sady tří složek. hodnoty(cells) vrací tři čísla v % (null = chybí).
  // Věk: tři zveřejněné ukazatele (součet ověřen na datech, 156 států × 11 let, odchylka < 0,5 p. b.).
  // Trh práce: zaměstnaní / nezaměstnaní / mimo pracovní sílu odvozené ze dvou řad ILOSTAT
  // (míra aktivity − míra zaměstnanosti odpovídá míře nezaměstnanosti × aktivitě, medián odchylky ~0).
  const hodnota = (cells, k) => { const v = cells?.[k]?.[0]; return Number.isFinite(v) ? v : null; };
  const odvozena = (zam, akt) => (cells) => {
    const z = hodnota(cells, zam), a = hodnota(cells, akt);
    return z == null || a == null ? [null, null, null] : [z, a - z, 100 - a];
  };
  const SADY = {
    vek:{nazev:L('Věková skladba', 'Age structure'), popisek:L('Věk', 'Age'), klice:['deti', 'vek-15-64', 'seniori'], celek:L('obyvatel', 'the population'),
      slozky:[L('Děti 0–14', 'Children 0–14'), L('15–64 let', 'Ages 15–64'), L('Senioři 65+', 'Older people 65+')], kratke:['0–14', '15–64', '65+'],
      hodnoty:(cells) => ['deti', 'vek-15-64', 'seniori'].map((k) => hodnota(cells, k))},
    prace:{nazev:L('Lidé od 15 let podle vztahu k práci', 'People aged 15 and over by labour market status'), popisek:L('Práce', 'Work'), klice:['zamestnanost', 'aktivita'], celek:L('lidí od 15 let', 'people aged 15 and over'),
      slozky:[L('Zaměstnaní', 'Employed'), L('Nezaměstnaní', 'Unemployed'), L('Mimo pracovní sílu', 'Outside the labour force')], kratke:[L('Zaměstnaní', 'Employed'), L('Nezaměstnaní', 'Unemployed'), L('Mimo prac. sílu', 'Inactive')],
      hodnoty:odvozena('zamestnanost', 'aktivita'),
      poznamka:L('Nezaměstnaní = míra ekonomické aktivity − míra zaměstnanosti. Mimo pracovní sílu (studující, důchodci, v domácnosti) = 100 % − míra aktivity.', 'Unemployed = labour force participation rate − employment rate. Outside the labour force (students, pensioners, homemakers) = 100% − participation rate.')},
    'prace-zen':{nazev:L('Ženy od 15 let podle vztahu k práci', 'Women aged 15 and over by labour market status'), popisek:L('Práce žen', 'Women’s work'), klice:['zamestnanost-zen', 'aktivita-zen'], celek:L('žen od 15 let', 'women aged 15 and over'),
      slozky:[L('Zaměstnané', 'Employed'), L('Nezaměstnané', 'Unemployed'), L('Mimo pracovní sílu', 'Outside the labour force')], kratke:[L('Zaměstnané', 'Employed'), L('Nezaměstnané', 'Unemployed'), L('Mimo prac. sílu', 'Inactive')],
      hodnoty:odvozena('zamestnanost-zen', 'aktivita-zen'),
      poznamka:L('Nezaměstnané = míra ekonomické aktivity žen − míra zaměstnanosti žen. Mimo pracovní sílu = 100 % − míra aktivity žen.', 'Unemployed = female labour force participation rate − female employment rate. Outside the labour force = 100% − female participation rate.')}
  };
  const sadaRadku = (code) => Object.keys(SADY).find((k) => SADY[k].klice.includes(code));
  const zvolenaSada = (params, row) => SADY[params.get('troj-sada')] ? params.get('troj-sada') : sadaRadku(row?.code) || 'vek';
  const velikostObyvatel = (params) => params.get('troj-velikost') === 'obyvatele';

  // Překreslí graf při změně šířky plochy (první vykreslení, otočení telefonu).
  function sleduj(prvek, kresli, sirka) {
    if (typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(() => {
      if (!prvek.isConnected) { ro.disconnect(); return; }
      const w = prvek.clientWidth;
      if (w && Math.abs(w - sirka()) > 1) kresli();
    });
    ro.observe(prvek);
  }

  // Podíly jednoho státu v roce: null = chybí složka; jinak {v (zveřejněné), n (na 100 %), soucet, prepocteno}.
  function podily(sada, cells) {
    const v = sada.hodnoty(cells);
    if (v.some((x) => x == null)) return null;
    if (v.some((x) => x < -.05)) return {chyba:true};
    const k = v.map((x) => Math.max(0, x)), soucet = k[0] + k[1] + k[2];
    if (!(soucet > 0)) return null;
    return {v, n:k.map((x) => x / soucet * 100), soucet, prepocteno:soucet < 98 || soucet > 102};
  }

  function kresli(panel, ctx) {
    const {db, params, deps} = ctx, href = deps.href;
    const sadaId = zvolenaSada(params, ctx.item), sada = SADY[sadaId];
    const vyrez = params.get('troj-vyrez') === 'data';
    const sObyvateli = velikostObyvatel(params);
    const oblast = G.oblastiNazvy[params.get('troj-oblast')] ? params.get('troj-oblast') : null;
    const hlavni = ctx.primary.country.code, peer = ctx.peer?.code || null;
    const staty = db.countries.filter((c) => ctx.visible.has(c.code) || c.code === hlavni || c.code === peer);

    // Roky: všechny roky složek sady, ve kterých má údaje aspoň jeden stát.
    const polozky = sada.klice.map((k) => db.indicators.items.find((i) => i.code === k)).filter(Boolean);
    const vsechnyRoky = [...new Set(polozky.flatMap((i) => i.years || []))].sort();
    const data = new Map();   // rok → Map(kód → podíly)
    for (const r of vsechnyRoky) {
      const m = new Map();
      for (const c of staty) m.set(c.code, podily(sada, db.indicatorData[r]?.[c.code]));
      if ([...m.values()].some((p) => p && !p.chyba)) data.set(r, m);
    }
    const roky = [...data.keys()];
    let rok = data.has(String(ctx.year)) ? String(ctx.year) : roky.at(-1);

    // Ovládání
    const odkazSady = (id) => {
      const s = SADY[id];
      if (s.klice.includes(ctx.item.code)) return {};
      const i = db.indicators.items.find((x) => x.code === s.klice[0]);
      return i ? {ukazatel:i.topic + '.' + i.code} : {};
    };
    const sadyNav = G.html('div', 'graf-prepinac');
    sadyNav.setAttribute('role', 'group');
    sadyNav.setAttribute('aria-label', L('Sada', 'Data set'));
    sadyNav.append(G.html('span', 'graf-prepinac-nazev', L('Sada', 'Data set')));
    for (const id of Object.keys(SADY)) {
      const a = document.createElement('a');
      a.href = href({'troj-sada':id === sadaRadku(ctx.item.code) ? null : id, ...odkazSady(id)});
      a.textContent = SADY[id].popisek;
      if (id === sadaId) a.setAttribute('aria-current', 'true');
      a.setAttribute('role', 'button');
      a.setAttribute('aria-pressed', String(id === sadaId));
      sadyNav.append(a);
    }

    ctx.heading(sada.nazev, '');
    const titulek = panel.querySelector('.visual-caption');
    panel.append(G.lista(sadyNav,
      G.prepinac(L('Rozsah', 'Range'), 'troj-vyrez', [[null, L('Celý trojúhelník', 'Whole triangle')], ['data', L('Jen oblast s daty', 'Only the area with data')]], vyrez ? 'data' : null, href),
      G.prepinac(L('Velikost bodu', 'Dot size'), 'troj-velikost', [[null, L('Stejná', 'Equal')], ['obyvatele', L('Podle obyvatel', 'By population')]], sObyvateli ? 'obyvatele' : null, href),
      G.vyber(L('Zvýraznit oblast', 'Highlight region'), 'troj-oblast', [[null, L('Žádná', 'None')], ...Object.entries(G.oblastiNazvy)], oblast, href)));

    if (!roky.length) { panel.append(G.html('p', '', L('Ve výběru nemá žádný stát údaje za všechny tři složky.', 'No country in the selection has data for all three components.'))); return; }

    const navod = G.html('p', 'troj-navod', L('Každý bod je stát. Tři podíly dávají dohromady 100 %. Čím blíž je bod k rohu, tím větší podíl té složky. ', 'Each dot is a country. The three shares add up to 100%. The closer a dot is to a corner, the larger that share. ') +
      L('Hodnotu odečteš po tenkých čarách k popiskům na straně, šipka ukazuje směr růstu.', 'Follow the thin lines to the labels on the side to read a value; the arrow shows the direction of increase.'));
    panel.append(navod);

    // Rok: tlačítko přehrávání a posuvník.
    const casy = G.html('div', 'troj-roky');
    const prehrat = G.html('button', 'troj-prehrat', L('Přehrát', 'Play'));
    prehrat.type = 'button';
    prehrat.setAttribute('aria-label', L('Přehrát vývoj po letech', 'Play the change over the years'));
    const posuvnik = document.createElement('input');
    posuvnik.type = 'range'; posuvnik.min = 0; posuvnik.max = roky.length - 1; posuvnik.step = 1;
    posuvnik.value = roky.indexOf(rok);
    posuvnik.setAttribute('aria-label', L('Rok', 'Year'));
    const vystup = G.html('output', 'troj-rok', rok);
    casy.append(prehrat, posuvnik, vystup, G.html('span', 'troj-meze', roky[0] + '–' + roky.at(-1)));
    if (roky.length > 1) panel.append(casy);

    const legenda = G.html('div', 'troj-legenda');
    const plocha = G.html('div', 'troj-plocha');
    const pozn = G.html('p', 'troj-poznamka');
    panel.append(legenda, plocha, pozn);
    const bublina = G.bublina(plocha);

    // Výřez: nejmenší hodnota každé složky přes všechny roky (stálý během přehrávání), zaokrouhlená na mřížku.
    let min = [0, 0, 0];
    if (vyrez) {
      const nejmensi = [100, 100, 100];
      for (const m of data.values()) for (const p of m.values()) if (p && !p.chyba) p.n.forEach((x, k) => { nejmensi[k] = Math.min(nejmensi[k], x); });
      const zaokrouhli = (r) => nejmensi.map((x) => Math.max(0, Math.floor((x - 1.5) / r) * r));
      min = zaokrouhli(10);
      // Velmi těsný shluk: jemnější krok 5 %, aby výřez nebyl zbytečně velký.
      if (100 - min[0] - min[1] - min[2] > 40) { const jemne = zaokrouhli(5); if (100 - jemne[0] - jemne[1] - jemne[2] <= 40) min = jemne; }
    }
    const S = 100 - min[0] - min[1] - min[2];
    const krokMrizky = S <= 40 ? 5 : 10;

    // Počet obyvatel pro velikost bodu (stejné měřítko pro všechny roky).
    const lidi = (r, kod) => hodnota(db.indicatorData[r]?.[kod], 'obyvatele');
    let maxLidi = 0;
    if (sObyvateli) for (const r of roky) for (const c of staty) maxLidi = Math.max(maxLidi, lidi(r, c.code) || 0);

    const jmeno = new Map(staty.map((c) => [c.code, c.name]));
    const odkaz = (kod) => href({porovnat:kod === hlavni ? peer : kod});

    function popis(kod, p, r) {
      const radky = [G.html('strong', '', jmeno.get(kod) + ' · ' + r)];
      sada.slozky.forEach((n, k) => {
        const d = G.html('div', 'troj-tip-radek');
        const b = G.html('b', '', pct(p.prepocteno ? p.n[k] : p.v[k]));
        d.append(b, ' ' + n);
        radky.push(d);
      });
      if (p.prepocteno) radky.push(G.html('small', '', L('Zveřejněné údaje dávají ', 'The published figures add up to ') + pct(p.soucet) + ' (' + sada.kratke.map((n, k) => n + ' ' + pct(p.v[k])).join(', ') +
        L('), proto jsou přepočtené na 100 %.', '), so they are rescaled to 100%.')));
      const l = sObyvateli ? lidi(r, kod) : null;
      if (l) radky.push(G.html('small', '', L('Obyvatel ' + cela.format(l) + ' mil.', 'Population ' + cela.format(l) + ' million')));
      radky.push(G.html('small', '', G.oblastiNazvy[G.oblast(kod)] || L('Jiná oblast', 'Other region')));
      return radky;
    }
    const popisText = (kod, p, r) => popis(kod, p, r).map((e) => e.textContent).join(' · ');

    let sirka = 0;
    function nakresli() {
      sirka = plocha.clientWidth;
      bublina.skryj();
      const W = Math.max(300, plocha.clientWidth || panel.clientWidth || 800);
      const uzky = W < 520;
      const m = {l:uzky ? 40 : 76, r:uzky ? 40 : 76, t:vyrez ? 30 : 16, b:vyrez ? 78 : 60};
      const H0 = G.vyska(Math.min(600, Math.max(330, W * .74)), panel);
      const strana = Math.max(160, Math.min(W - m.l - m.r, (H0 - m.t - m.b) / R3));
      const vyskaT = strana * R3, H = Math.round(m.t + vyskaT + m.b);
      const ax = (W - strana) / 2, ay = m.t + vyskaT;
      const A = [ax, ay], B = [ax + strana, ay], C = [ax + strana / 2, m.t];   // 0 vlevo dole, 1 vpravo dole, 2 nahoře
      const bod = (n) => {
        const a = (n[0] - min[0]) / S, b = (n[1] - min[1]) / S, c = (n[2] - min[2]) / S;
        return [a * A[0] + b * B[0] + c * C[0], a * A[1] + b * B[1] + c * C[1]];
      };
      const mapa = data.get(rok);
      const platne = [...mapa.entries()].filter(([, p]) => p && !p.chyba);
      const chybi = [...mapa.values()].filter((p) => !p).length, chybne = [...mapa.values()].filter((p) => p?.chyba).length;
      const prepoctene = platne.filter(([, p]) => p.prepocteno).length;
      titulek.textContent = [L('Podíl ', 'Share of ') + sada.celek + ' · ' + rok, L('Států · ', 'Countries · ') + platne.length,
        chybi ? L('bez úplných údajů ', 'incomplete data: ') + chybi : '', chybne ? L('nesouhlasné údaje ', 'inconsistent data: ') + chybne : '',
        prepoctene ? L('přepočteno na 100 % · ', 'rescaled to 100% · ') + prepoctene : ''].filter(Boolean).join(' · ');
      vystup.textContent = rok;

      const svg = G.svg('svg', {class:'graf-hlavni troj-svg', viewBox:'0 0 ' + W + ' ' + H, width:W, height:H, role:'group',
        'aria-label':sada.nazev + L(' v trojúhelníku · ', ' in a ternary plot · ') + rok + ' · ' + sada.slozky.join(', ')});
      const obrys = 'M' + A + 'L' + B + 'L' + C + 'Z';
      svg.append(G.svg('path', {d:obrys, class:'troj-pozadi'}));

      // Mřížka: čára konstantní hodnoty složky k vede rovnoběžně se stranou naproti jejímu rohu.
      // Popisky: složka 0 na spodní straně, 1 na pravé, 2 na levé (proti směru hodinových ručiček).
      const mriz = G.svg('g', {class:'graf-mrizka', 'aria-hidden':'true'}), znacky = G.svg('g', {class:'troj-znacky', 'aria-hidden':'true'});
      for (let k = 0; k < 3; k++) {
        const o1 = (k + 1) % 3, o2 = (k + 2) % 3;
        for (let v = min[k]; v <= min[k] + S + .01; v += krokMrizky) {
          const p1 = [], p2 = [];
          p1[k] = v; p1[o1] = min[o1]; p1[o2] = 100 - v - min[o1];
          p2[k] = v; p2[o2] = min[o2]; p2[o1] = 100 - v - min[o2];
          const [x1, y1] = bod(p1), [x2, y2] = bod(p2);
          if (v > min[k] + .01 && v < min[k] + S - .01) mriz.append(G.svg('line', {x1, y1, x2, y2}));
          // Konec čáry na straně se značkami: pro k=0 kde c = min (spodní strana), k=1 kde a = min (pravá), k=2 kde b = min (levá).
          const kde = k === 0 ? (p1[2] === min[2] ? [x1, y1] : [x2, y2]) : k === 1 ? (p1[0] === min[0] ? [x1, y1] : [x2, y2]) : (p1[1] === min[1] ? [x1, y1] : [x2, y2]);
          if (v < min[k] + .01 || v > min[k] + S - .01) continue;   // konce strany popisují rohy
          if (uzky && Math.round(v) % (krokMrizky === 5 ? 10 : 20)) continue;
          const t = k === 0 ? {x:kde[0] - 4, y:kde[1] + 15, 'text-anchor':'middle'}
            : k === 1 ? {x:kde[0] + 6, y:kde[1] - 2, 'text-anchor':'start'} : {x:kde[0] - 6, y:kde[1] + 6, 'text-anchor':'end'};
          znacky.append(G.svg('text', t, String(Math.round(v))));
        }
      }
      svg.append(mriz, G.svg('path', {d:obrys, class:'troj-obrys', fill:'none'}), znacky);

      // Popisky stran: název složky a šipka ve směru růstu.
      const strany = G.svg('g', {class:'troj-strany'});
      const odsazeni = uzky ? 37 : 40;
      const stredAB = [(A[0] + B[0]) / 2, A[1] + odsazeni + 4];
      strany.append(G.svg('text', {x:stredAB[0], y:stredAB[1], 'text-anchor':'middle'}, '← ' + sada.slozky[0] + ' (%)'));
      const stredBC = [(B[0] + C[0]) / 2 + odsazeni * R3, (B[1] + C[1]) / 2 - odsazeni * .5];
      strany.append(G.svg('text', {x:stredBC[0], y:stredBC[1], 'text-anchor':'middle', transform:'rotate(60 ' + stredBC + ')'}, sada.slozky[1] + ' (%) →'));
      const stredCA = [(C[0] + A[0]) / 2 - odsazeni * R3, (C[1] + A[1]) / 2 - odsazeni * .5];
      strany.append(G.svg('text', {x:stredCA[0], y:stredCA[1], 'text-anchor':'middle', transform:'rotate(-60 ' + stredCA + ')'}, sada.slozky[2] + ' (%) →'));
      svg.append(strany);
      // Rohy ve výřezu: kolik procent znamená roh (v celém trojúhelníku je to 100 %).
      const rohy = G.svg('g', {class:'troj-rohy', 'aria-hidden':'true'});
      if (vyrez) {
        const roh = (k, x, y, kotva) => rohy.append(G.svg('text', {x, y, 'text-anchor':kotva}, L('roh: ', 'corner: ') + sada.kratke[k] + ' ' + Math.round(min[k] + S) + L(' %', '%')));
        roh(0, Math.max(4, A[0] - 30), A[1] + odsazeni + 22, 'start');
        roh(1, Math.min(W - 4, B[0] + 30), B[1] + odsazeni + 22, 'end');
        roh(2, C[0], C[1] - 10, 'middle');
      }
      svg.append(rohy);

      // Dráhy vybraných států přes všechny roky (do aktuálního roku plně, dál slabě).
      const drahy = G.svg('g', {class:'troj-drahy', 'aria-hidden':'true'});
      [[hlavni, G.barvyRad[0]], [peer, G.barvyRad[1]]].forEach(([kod, barva]) => {
        if (!kod) return;
        const body = roky.map((r) => [r, data.get(r).get(kod)]).filter(([, p]) => p && !p.chyba).map(([r, p]) => [r, bod(p.n)]);
        if (body.length < 2) return;
        const pred = body.filter(([r]) => r <= rok), po = body.filter(([r]) => r >= rok);
        const cara = (b, cls) => b.length > 1 && drahy.append(G.svg('polyline', {points:b.map(([, xy]) => xy.map((c) => c.toFixed(1))).join(' '), stroke:barva, class:cls}));
        cara(po, 'troj-draha is-dalsi');
        cara(pred, 'troj-draha');
        for (const [r, [x, y]] of body) if (r !== rok) drahy.append(G.svg('circle', {cx:x, cy:y, r:1.8, fill:barva, 'fill-opacity':r < rok ? .9 : .4}));
        const [r0, [x0, y0]] = body[0];
        if (r0 !== rok) drahy.append(G.svg('text', {x:x0, y:y0 + 13, 'text-anchor':'middle', class:'troj-draha-rok'}, r0));
      });
      svg.append(drahy);

      // Body: šedý kontext, zvýrazněná oblast, vybrané státy navrch.
      const vaha = (kod) => kod === hlavni ? 3 : kod === peer ? 2 : oblast && G.oblast(kod) === oblast ? 1 : 0;
      const polomer = (kod, w) => {
        if (sObyvateli && maxLidi > 0) { const l = lidi(rok, kod); if (l) return Math.max(2.4, Math.sqrt(l / maxLidi) * (uzky ? 18 : 26)); }
        return w >= 2 ? 6 : 4;
      };
      const vrstva = G.svg('g', {class:'troj-body'}), popisky = G.svg('g', {class:'troj-popisky', 'aria-hidden':'true'});
      const serazene = [...platne].sort((a, b) => vaha(a[0]) - vaha(b[0]) || (sObyvateli ? (lidi(rok, b[0]) || 0) - (lidi(rok, a[0]) || 0) : 0));
      const umisteni = [];
      for (const [kod, p] of serazene) {
        const [x, y] = bod(p.n), w = vaha(kod), r = polomer(kod, w);
        const barva = w === 3 ? G.barvyRad[0] : w === 2 ? G.barvyRad[1] : w === 1 ? G.barvyRad[2] : G.kontext;
        const a = G.svg('a', {href:odkaz(kod), 'aria-label':popisText(kod, p, rok), 'data-geo':kod, class:'troj-bod' + (w >= 2 ? ' is-vybrany' : '')});
        a.append(G.svg('circle', {cx:x, cy:y, r:Math.max(12, r), class:'troj-zasah'}),
          G.svg('circle', {cx:x, cy:y, r, fill:barva, 'fill-opacity':w >= 2 ? 1 : w === 1 ? .9 : oblast ? .4 : sObyvateli ? .55 : .8,
            stroke:w >= 2 ? '#ffffff' : sObyvateli ? '#6f86a6' : '#ffffff', 'stroke-width':w >= 2 ? 1.6 : .8, class:'troj-znacka'}));
        const ukaz = (e) => {
          if (e) { bublina.ukazU(popis(kod, p, rok), e); return; }
          const box = plocha.getBoundingClientRect(), sb = svg.getBoundingClientRect(), k = sb.width / W;
          bublina.ukaz(popis(kod, p, rok), sb.left - box.left + x * k, sb.top - box.top + (y - r) * k);
        };
        a.addEventListener('pointermove', ukaz);
        a.addEventListener('pointerleave', () => bublina.skryj());
        a.addEventListener('focus', () => ukaz());
        a.addEventListener('blur', () => bublina.skryj());
        vrstva.append(a);
        if (w >= 2) umisteni.push({kod, x, y, r, w});
      }
      // Popisky vybraných států vedle bodu (u pravého okraje vlevo); blízké popisky se rozestoupí.
      umisteni.forEach((u) => { u.vlevo = u.x > W - 120; u.ty = u.y + 4; });
      if (umisteni.length === 2) {
        const [p, q] = umisteni, dy = q.ty - p.ty;
        if (Math.abs(dy) < 15 && Math.abs(p.x - q.x) < 130) {
          const posun = (15 - Math.abs(dy)) / 2, smer = dy >= 0 ? 1 : -1;
          p.ty -= smer * posun; q.ty += smer * posun;
        }
      }
      for (const u of umisteni) {
        popisky.append(G.svg('text', {x:u.x + (u.vlevo ? -u.r - 4 : u.r + 4), y:u.ty, 'text-anchor':u.vlevo ? 'end' : 'start', class:'troj-stat'}, jmeno.get(u.kod)));
      }
      svg.append(vrstva, popisky);

      plocha.querySelector('svg')?.remove();
      plocha.prepend(svg);
      if (ctx.focusedGeo) { svg.querySelector('a[data-geo="' + ctx.focusedGeo + '"]')?.focus({preventScroll:true}); ctx.focusedGeo = null; }

      // Legenda
      const klic = (t, b, trida = '') => { const e = G.html('span', 'troj-klic ' + trida, t); e.style.setProperty('--barva', b); return e; };
      const prvky = [klic(ctx.primary.country.name, G.barvyRad[0])];
      if (peer) prvky.push(klic(ctx.peer.name, G.barvyRad[1]));
      if (oblast) prvky.push(klic(G.oblastiNazvy[oblast], G.barvyRad[2]));
      prvky.push(klic(oblast ? L('Ostatní státy', 'Other countries') : L('Další státy', 'Other countries'), G.kontext));
      if (roky.length > 1) prvky.push(klic(L('Dráha ', 'Path ') + roky[0] + '–' + roky.at(-1), G.barvyRad[0], 'is-draha'));
      if (sObyvateli) prvky.push(G.html('span', 'troj-klic-text', L('Plocha bodu = počet obyvatel', 'Dot area = population')));
      legenda.replaceChildren(...prvky);
    }

    // Poznámka pod grafem
    const casti = [];
    if (sada.poznamka) casti.push(sada.poznamka);
    if (vyrez) casti.push(L('Výřez ukazuje jen část trojúhelníku, kde leží státy; rohy výřezu nejsou 100 %.', 'The view shows only the part of the triangle where countries lie; its corners are not 100%.'));
    casti.push(L('Pokud zveřejněné podíly nedávají 98–102 %, jsou přepočtené na 100 % a bublina to uvádí.', 'If the published shares do not add up to between 98% and 102%, they are rescaled to 100% and the tooltip says so.'));
    pozn.textContent = casti.join(' ');

    nakresli();
    sleduj(plocha, nakresli, () => sirka);

    // Rok: posuvník kreslí hned, adresa se upraví po puštění.
    let zastav = null;
    const prejdi = () => { if (String(ctx.year) !== rok) location.hash = href({rok}); };
    posuvnik.addEventListener('input', () => { rok = roky[posuvnik.value]; nakresli(); });
    posuvnik.addEventListener('change', prejdi);
    const konec = () => {
      zastav = null;
      prehrat.textContent = L('Přehrát', 'Play');
      prehrat.setAttribute('aria-label', L('Přehrát vývoj po letech', 'Play the change over the years'));
    };
    prehrat.onclick = () => {
      if (zastav) { zastav(); konec(); prejdi(); return; }
      prehrat.textContent = L('Zastavit', 'Stop');
      prehrat.setAttribute('aria-label', L('Zastavit přehrávání', 'Stop playback'));
      zastav = G.prehravej(roky, rok, 800, (r) => {
        if (!plocha.isConnected) { zastav?.(); return; }
        rok = r; posuvnik.value = roky.indexOf(r); nakresli();
      }, () => { konec(); if (plocha.isConnected) prejdi(); });
    };

    const csv = [[L('Rok', 'Year'), L('Stát', 'Country'), L('Oblast', 'Region'), ...sada.slozky.map((n) => n + ' (%)'), L('Součet (%)', 'Sum (%)'), L('Přepočteno na 100 %', 'Rescaled to 100%')]];
    for (const r of roky) for (const [kod, p] of data.get(r)) {
      if (p && !p.chyba) csv.push([r, jmeno.get(kod), G.oblastiNazvy[G.oblast(kod)] || L('Jiná', 'Other'), ...p.v, p.soucet, p.prepocteno ? L('ano', 'yes') : L('ne', 'no')]);
    }
    ctx.csvButton(csv, 'trojuhelnik-' + sadaId);
  }

  G.registruj({
    id:'trojuhelnik', nazev:L('Trojúhelník', 'Ternary plot'), poradi:62, filtr:true,
    ikona:'M11 2L20 17H2Z M8 12h.1 M12 10h.1 M13 14h.1',
    kdy:({row, time}) => !time && Boolean(sadaRadku(row?.code)),
    klice:(params, row) => [...SADY[zvolenaSada(params, row)].klice, ...(velikostObyvatel(params) ? ['obyvatele'] : [])],
    kresli,
    metoda:L('Každý bod je jeden stát a jeho tři podíly, které dávají dohromady 100 %. Čím blíž je bod k rohu, tím větší podíl té složky; hodnotu odečteš po čarách mřížky k popiskům strany, šipka ukazuje směr růstu. ', 'Each dot is one country and its three shares, which add up to 100%. The closer a dot is to a corner, the larger that share; follow the grid lines to the labels on the side to read a value, and the arrow shows the direction of increase. ') +
      L('Přehrát projde roky a čára ukáže dráhu vybraného státu. Kliknutím na bod vybereš stát ke srovnání.', 'Play runs through the years and a line shows the path of the selected country. Click a dot to choose a country for comparison.')
  });
})();
