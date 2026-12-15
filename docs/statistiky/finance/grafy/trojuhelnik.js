'use strict';

// Trojúhelníkový (ternární) graf: tři podíly se součtem 100 % jako jeden bod
// v rovnostranném trojúhelníku. Každý bod je stát, přehrávání projde roky
// a ukáže dráhu vybraného státu.
// Adresa: troj-sada (vek | prace | prace-zen), troj-vyrez=data (výřez na oblast
// s daty), troj-velikost=obyvatele (plocha bodu podle počtu obyvatel),
// troj-oblast (zvýrazněná oblast světa).
(() => {
  const G = StatGrafy;
  const des = (v, d = 1) => new Intl.NumberFormat('cs-CZ', {minimumFractionDigits:d, maximumFractionDigits:d}).format(v);
  const pct = (v, d = 1) => Number.isFinite(v) ? des(v, d) + ' %' : '—';
  const cela = new Intl.NumberFormat('cs-CZ', {maximumFractionDigits:1});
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
    vek:{nazev:'Věková skladba', popisek:'Věk', klice:['deti', 'vek-15-64', 'seniori'], celek:'obyvatel',
      slozky:['Děti 0–14', '15–64 let', 'Senioři 65+'], kratke:['0–14', '15–64', '65+'],
      hodnoty:(cells) => ['deti', 'vek-15-64', 'seniori'].map((k) => hodnota(cells, k))},
    prace:{nazev:'Lidé od 15 let podle vztahu k práci', popisek:'Práce', klice:['zamestnanost', 'aktivita'], celek:'lidí od 15 let',
      slozky:['Zaměstnaní', 'Nezaměstnaní', 'Mimo pracovní sílu'], kratke:['Zaměstnaní', 'Nezaměstnaní', 'Mimo prac. sílu'],
      hodnoty:odvozena('zamestnanost', 'aktivita'),
      poznamka:'Nezaměstnaní = míra ekonomické aktivity − míra zaměstnanosti. Mimo pracovní sílu (studující, důchodci, v domácnosti) = 100 % − míra aktivity.'},
    'prace-zen':{nazev:'Ženy od 15 let podle vztahu k práci', popisek:'Práce žen', klice:['zamestnanost-zen', 'aktivita-zen'], celek:'žen od 15 let',
      slozky:['Zaměstnané', 'Nezaměstnané', 'Mimo pracovní sílu'], kratke:['Zaměstnané', 'Nezaměstnané', 'Mimo prac. sílu'],
      hodnoty:odvozena('zamestnanost-zen', 'aktivita-zen'),
      poznamka:'Nezaměstnané = míra ekonomické aktivity žen − míra zaměstnanosti žen. Mimo pracovní sílu = 100 % − míra aktivity žen.'}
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
    sadyNav.setAttribute('aria-label', 'Sada');
    sadyNav.append(G.html('span', 'graf-prepinac-nazev', 'Sada'));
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
      G.prepinac('Rozsah', 'troj-vyrez', [[null, 'Celý trojúhelník'], ['data', 'Jen oblast s daty']], vyrez ? 'data' : null, href),
      G.prepinac('Velikost bodu', 'troj-velikost', [[null, 'Stejná'], ['obyvatele', 'Podle obyvatel']], sObyvateli ? 'obyvatele' : null, href),
      G.vyber('Zvýraznit oblast', 'troj-oblast', [[null, 'Žádná'], ...Object.entries(G.oblastiNazvy)], oblast, href)));

    if (!roky.length) { panel.append(G.html('p', '', 'Ve výběru nemá žádný stát údaje za všechny tři složky.')); return; }

    const navod = G.html('p', 'troj-navod', 'Každý bod je stát. Tři podíly dávají dohromady 100 %. Čím blíž je bod k rohu, tím větší podíl té složky. ' +
      'Hodnotu odečteš po tenkých čarách k popiskům na straně, šipka ukazuje směr růstu.');
    panel.append(navod);

    // Rok: tlačítko přehrávání a posuvník.
    const casy = G.html('div', 'troj-roky');
    const prehrat = G.html('button', 'troj-prehrat', 'Přehrát');
    prehrat.type = 'button';
    prehrat.setAttribute('aria-label', 'Přehrát vývoj po letech');
    const posuvnik = document.createElement('input');
    posuvnik.type = 'range'; posuvnik.min = 0; posuvnik.max = roky.length - 1; posuvnik.step = 1;
    posuvnik.value = roky.indexOf(rok);
    posuvnik.setAttribute('aria-label', 'Rok');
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
    const odkaz = (kod) => href({porovnat:kod === hlavni ? peer : kod, rok});

    function popis(kod, p, r) {
      const radky = [G.html('strong', '', jmeno.get(kod) + ' · ' + r)];
      sada.slozky.forEach((n, k) => {
        const d = G.html('div', 'troj-tip-radek');
        const b = G.html('b', '', pct(p.prepocteno ? p.n[k] : p.v[k]));
        d.append(b, ' ' + n);
        radky.push(d);
      });
      if (p.prepocteno) radky.push(G.html('small', '', 'Zveřejněné údaje dávají ' + pct(p.soucet) + ' (' + sada.kratke.map((n, k) => n + ' ' + pct(p.v[k])).join(', ') +
        '), proto jsou přepočtené na 100 %.'));
      const l = sObyvateli ? lidi(r, kod) : null;
      if (l) radky.push(G.html('small', '', 'Obyvatel ' + cela.format(l) + ' mil.'));
      radky.push(G.html('small', '', G.oblastiNazvy[G.oblast(kod)] || 'Jiná oblast'));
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
      titulek.textContent = ['Podíl ' + sada.celek + ' · ' + rok, 'Států · ' + platne.length,
        chybi ? 'bez úplných údajů ' + chybi : '', chybne ? 'nesouhlasné údaje ' + chybne : '',
        prepoctene ? 'přepočteno na 100 % · ' + prepoctene : ''].filter(Boolean).join(' · ');
      vystup.textContent = rok;

      const svg = G.svg('svg', {class:'graf-hlavni troj-svg', viewBox:'0 0 ' + W + ' ' + H, width:W, height:H, role:'group',
        'aria-label':sada.nazev + ' v trojúhelníku · ' + rok + ' · ' + sada.slozky.join(', ')});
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
        const roh = (k, x, y, kotva) => rohy.append(G.svg('text', {x, y, 'text-anchor':kotva}, 'roh: ' + sada.kratke[k] + ' ' + Math.round(min[k] + S) + ' %'));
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
      prvky.push(klic(oblast ? 'Ostatní státy' : 'Další státy', G.kontext));
      if (roky.length > 1) prvky.push(klic('Dráha ' + roky[0] + '–' + roky.at(-1), G.barvyRad[0], 'is-draha'));
      if (sObyvateli) prvky.push(G.html('span', 'troj-klic-text', 'Plocha bodu = počet obyvatel'));
      legenda.replaceChildren(...prvky);
    }

    // Poznámka pod grafem
    const casti = [];
    if (sada.poznamka) casti.push(sada.poznamka);
    if (vyrez) casti.push('Výřez ukazuje jen část trojúhelníku, kde leží státy; rohy výřezu nejsou 100 %.');
    casti.push('Pokud zveřejněné podíly nedávají 98–102 %, jsou přepočtené na 100 % a bublina to uvádí.');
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
      prehrat.textContent = 'Přehrát';
      prehrat.setAttribute('aria-label', 'Přehrát vývoj po letech');
    };
    prehrat.onclick = () => {
      if (zastav) { zastav(); konec(); prejdi(); return; }
      prehrat.textContent = 'Zastavit';
      prehrat.setAttribute('aria-label', 'Zastavit přehrávání');
      zastav = G.prehravej(roky, rok, 800, (r) => {
        if (!plocha.isConnected) { zastav?.(); return; }
        rok = r; posuvnik.value = roky.indexOf(r); nakresli();
      }, () => { konec(); if (plocha.isConnected) prejdi(); });
    };

    const csv = [['Rok', 'Stát', 'Oblast', ...sada.slozky.map((n) => n + ' (%)'), 'Součet (%)', 'Přepočteno na 100 %']];
    for (const r of roky) for (const [kod, p] of data.get(r)) {
      if (p && !p.chyba) csv.push([r, jmeno.get(kod), G.oblastiNazvy[G.oblast(kod)] || 'Jiná', ...p.v, p.soucet, p.prepocteno ? 'ano' : 'ne']);
    }
    ctx.csvButton(csv, 'trojuhelnik-' + sadaId);
  }

  G.registruj({
    id:'trojuhelnik', nazev:'Trojúhelník', poradi:62, filtr:true,
    ikona:'M11 2L20 17H2Z M8 12h.1 M12 10h.1 M13 14h.1',
    kdy:({row, time}) => !time && Boolean(sadaRadku(row?.code)),
    klice:(params, row) => [...SADY[zvolenaSada(params, row)].klice, ...(velikostObyvatel(params) ? ['obyvatele'] : [])],
    kresli,
    metoda:'Každý bod je jeden stát a jeho tři podíly, které dávají dohromady 100 %. Čím blíž je bod k rohu, tím větší podíl té složky; hodnotu odečteš po čarách mřížky k popiskům strany, šipka ukazuje směr růstu. ' +
      'Přehrát projde roky a čára ukáže dráhu vybraného státu. Kliknutím na bod vybereš stát ke srovnání.'
  });
})();
