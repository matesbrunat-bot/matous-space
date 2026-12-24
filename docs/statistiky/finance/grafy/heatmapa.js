'use strict';

// Teplotní mapa: řádky = státy, sloupce = roky, barva buňky = hodnota.
// Volby v adrese: tep-razeni, tep-staty, tep-barva, tep-skala, tep-stred.
(() => {
  const G = StatGrafy;
  const TRIDY = 5;
  const poradiOblasti = ['evropa', 'asie', 'afrika', 'amerika', 'oceanie', 'jine'];
  const nazevOblasti = (o) => G.oblastiNazvy[o] || 'Ostatní';
  const abeceda = new Intl.Collator('cs');
  const kratke = new Intl.NumberFormat('cs-CZ', {maximumSignificantDigits:3});

  // Barevná škála pro hodnoty měřené veličiny: sekvenční, nebo divergentní kolem nuly.
  function skala(hodnoty, divergentni, obratit) {
    const s = hodnoty.filter(Number.isFinite).sort((a, b) => a - b);
    if (!s.length) return null;
    if (divergentni) {
      // Krajních 5 % na každé straně neurčuje rozsah, aby jeden extrém nevybělil celou mapu.
      const m = Math.max(Math.abs(G.kvantil(s, .05)), Math.abs(G.kvantil(s, .95))) || 1;
      const {zaporne, stred, kladne} = G.divergentni;
      const f = (v) => v < 0 ? G.mix(stred, zaporne, -v / m) : G.mix(stred, kladne, v / m);
      return Object.assign(f, {min:-m, max:m, div:true, serazene:s});
    }
    const lo = G.kvantil(s, .05), hi = G.kvantil(s, .95), r = hi - lo || 1;
    const [a, b] = G.sekvencni;
    const f = (v) => G.mix(a, b, obratit ? (hi - v) / r : (v - lo) / r);
    return Object.assign(f, {min:lo, max:hi, div:false, serazene:s, obratit});
  }
  // Kvantilové třídy. Sekvenční škála: třídy mají rovnoměrné kroky od světlé po tmavou,
  // aby se sousední třídy daly rozlišit i při šikmém rozdělení. Divergentní: barva mediánu
  // hodnot ve třídě (znaménko a střed zůstanou zachované).
  function tridy(f) {
    const s = f.serazene, hranice = [];
    for (let i = 1; i < TRIDY; i++) hranice.push(G.kvantil(s, i / TRIDY));
    const trida = (v) => hranice.filter((h) => v > h).length;
    const [a, b] = G.sekvencni;
    const barvy = [...Array(TRIDY)].map((_, i) => {
      if (!f.div) return G.mix(a, b, (f.obratit ? TRIDY - 1 - i : i) / (TRIDY - 1));
      const cast = s.filter((v) => trida(v) === i);
      return f(cast.length ? G.kvantil(cast, .5) : (i < hranice.length ? hranice[i] : s.at(-1)));
    });
    const g = (v) => barvy[trida(v)];
    return Object.assign(g, {hranice, barvy, tridy:true});
  }

  // Šířka obsahu panelu; když panel ještě nemá rozměr, překreslí se po zobrazení.
  function sirkaPanelu(panel) {
    const cs = getComputedStyle(panel);
    const w = panel.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
    if (w > 0) return w;
    const ro = new ResizeObserver(() => { if (panel.clientWidth > 0) { ro.disconnect(); if (panel.isConnected) G.prekresli(); } });
    ro.observe(panel);
    return Math.min(1000, document.documentElement.clientWidth - 40);
  }

  function kresli(panel, ctx) {
    const {params, period, series, item, primary, peer, deps} = ctx;
    const href = deps.href, roky = period.filter((y) => series.has(y));
    const hodnota = (v) => deps.chartValue(v, item);
    const jednotkaZmeny = !item.unit || item.unit.startsWith('%') ? 'p. b.' : item.unit;
    const prvni = primary?.country?.code, druhy = peer?.code;

    // ---------- Volby ----------
    const razeni = params.get('tep-razeni') || 'posledni';
    const vyberStatu = params.get('tep-staty') || 'vse';
    const rezim = params.get('tep-barva') || 'hodnota';
    // Výchozí jsou pětiny: spojitá škála u šikmých dat (dluh 9–155 %) zbarví většinu států skoro stejně.
    const kvantily = params.get('tep-skala') !== 'spojita';
    const stredMedian = params.get('tep-stred') === 'median';

    // ---------- Data ----------
    const staty = new Map();
    for (const y of roky) for (const r of series.get(y).rows) {
      if (!staty.has(r.country.code)) staty.set(r.country.code, {country:r.country, bunky:new Map()});
      staty.get(r.country.code).bunky.set(y, r);
    }
    let radky = [...staty.values()].filter((s) => roky.some((y) => s.bunky.get(y)?.value != null));
    const bezUdaju = staty.size - radky.length;
    for (const s of radky) {
      const h = roky.map((y) => s.bunky.get(y)?.value).filter((v) => v != null);
      s.posledni = h.at(-1); s.rokPosledni = roky.findLast((y) => s.bunky.get(y)?.value != null); s.prvniHodnota = h[0];
      s.prumer = h.reduce((a, b) => a + b, 0) / h.length;
      s.zmena = h.length > 1 ? h.at(-1) - h[0] : null;
      s.oblast = s.country.eu ? 'evropa' : G.oblast(s.country.code);
    }
    if (vyberStatu === 'eu') radky = radky.filter((s) => s.country.eu);
    else if (G.oblastiNazvy[vyberStatu]) radky = radky.filter((s) => s.oblast === vyberStatu);

    const klic = {posledni:'posledni', prumer:'prumer', zmena:'zmena'}[razeni];
    const podleHodnoty = (a, b) => (b[klic || 'posledni'] ?? -Infinity) - (a[klic || 'posledni'] ?? -Infinity) || abeceda.compare(a.country.name, b.country.name);
    if (razeni === 'abeceda') radky.sort((a, b) => abeceda.compare(a.country.name, b.country.name));
    else if (razeni === 'oblast') radky.sort((a, b) => poradiOblasti.indexOf(a.oblast) - poradiOblasti.indexOf(b.oblast) || podleHodnoty(a, b));
    else radky.sort(podleHodnoty);
    const top = /^prvnich(\d+)$/.exec(vyberStatu);
    if (top) {
      // „Prvních N“ podle poslední hodnoty, ale vybraný a porovnávaný stát zůstanou vidět.
      const nejvyssi = new Set([...radky].sort((a, b) => b.posledni - a.posledni).slice(0, Number(top[1])).map((s) => s.country.code));
      radky = radky.filter((s) => nejvyssi.has(s.country.code) || s.country.code === prvni || s.country.code === druhy);
    }

    // Pořadí ve výběru v každém roce (1 = nejvyšší hodnota).
    const poradi = new Map(roky.map((y) => {
      const r = radky.map((s) => [s.country.code, s.bunky.get(y)?.value]).filter(([, v]) => v != null).sort((a, b) => b[1] - a[1]);
      return [y, {mapa:new Map(r.map(([c], i) => [c, i + 1])), n:r.length}];
    }));
    const medianRoku = new Map(roky.map((y) => [y, series.get(y).median]));
    const predchozi = (s, i) => {
      const b = s.bunky.get(roky[i]), a = i ? s.bunky.get(roky[i - 1]) : null;
      return b?.value != null && a?.value != null && !b.breakBefore && +roky[i - 1] === +roky[i] - 1 ? b.value - a.value : null;
    };
    // Měřená veličina pro barvu buňky.
    const mira = (s, i) => {
      const v = s.bunky.get(roky[i])?.value;
      if (v == null) return null;
      if (rezim === 'zmena') return predchozi(s, i);
      if (rezim === 'poradi') { const p = poradi.get(roky[i]); return p.n > 1 ? 1 - (p.mapa.get(s.country.code) - 1) / (p.n - 1) : 1; }
      if (stredMedian) { const m = medianRoku.get(roky[i]); return m == null ? null : v - m; }
      return v;
    };
    const vsechny = radky.flatMap((s) => roky.map((_, i) => mira(s, i)));
    const divergentni = rezim === 'zmena' || (rezim === 'hodnota' && (stredMedian || vsechny.some((v) => v < 0)));
    const spojita = skala(vsechny, divergentni);
    const barva = spojita && kvantily ? tridy(spojita) : spojita;

    // Na telefonu prvních 20 států a tlačítko pro zbytek (bez vnitřního posuvu).
    const M = G.mobilVypis, klicVypisu = ['teplo', item.code, vyberStatu, razeni].join('.');
    const celkemStatu = radky.length;
    const vypis = M ? M.zkrat(radky, klicVypisu, (s) => s.country.code === prvni || s.country.code === druhy) : {polozky:radky, zkraceno:false};
    const dalsiGeo = vypis.zkraceno ? radky.find((s) => !vypis.polozky.includes(s))?.country.code : null;
    radky = vypis.polozky;

    // ---------- Ovládání ----------
    const vyberVolby = [['', 'Všechny státy'], ['eu', 'EU27'], ...Object.entries(G.oblastiNazvy), ['prvnich10', 'Prvních 10'], ['prvnich20', 'Prvních 20'], ['prvnich40', 'Prvních 40']];
    panel.append(G.lista(
      G.vyber('Státy', 'tep-staty', vyberVolby, vyberStatu === 'vse' ? '' : vyberStatu, href),
      G.vyber('Řadit podle', 'tep-razeni', [['', 'Poslední hodnoty'], ['prumer', 'Průměru za období'], ['zmena', 'Změny za období'], ['abeceda', 'Abecedy'], ['oblast', 'Oblasti světa']], razeni === 'posledni' ? '' : razeni, href),
      G.prepinac('Barva', 'tep-barva', [[null, 'Hodnota'], ['zmena', 'Meziroční změna'], ['poradi', 'Pořadí v roce']], rezim === 'hodnota' ? null : rezim, href),
      G.prepinac('Škála', 'tep-skala', [[null, 'Pětiny'], ['spojita', 'Spojitá']], kvantily ? null : 'spojita', href),
      rezim === 'hodnota' ? G.prepinac('Střed', 'tep-stred', [[null, 'Nula'], ['median', 'Medián EU27']], stredMedian ? 'median' : null, href) : null
    ));
    const popisBarvy = {hodnota:stredMedian ? 'barva = odchylka od mediánu EU27' : 'barva = hodnota', zmena:'barva = změna proti předchozímu roku', poradi:'barva = pořadí ve výběru'}[rezim];
    ctx.heading('Teplotní mapa', [celkemStatu + ' států', roky[0] + '–' + roky.at(-1), popisBarvy].join(' · '));
    if (!radky.length || !barva) { panel.append(deps.node('p', 'Ve zvoleném období a výběru nejsou žádné hodnoty.')); return; }

    // ---------- Rozměry ----------
    const sirka = Math.max(280, sirkaPanelu(panel));
    const uzky = sirka < 540;
    const levy = uzky ? 96 : 168, pravy = uzky ? 8 : radky.some((s) => s.rokPosledni !== roky.at(-1)) ? 100 : 64, hlava = 30;
    const bunkaW = Math.max(uzky ? 11 : 14, Math.min(64, (sirka - levy - pravy) / roky.length));
    const W = Math.round(levy + pravy + bunkaW * roky.length);
    const radekH = 18;
    const oddily = razeni === 'oblast' ? new Set(radky.filter((s, i) => !i || radky[i - 1].oblast !== s.oblast).map((s) => s.country.code)) : new Set();
    const oddilH = 20;
    let y = hlava + 4;
    const pozice = radky.map((s) => { if (oddily.has(s.country.code)) y += oddilH; const p = y; y += radekH; return p; });
    const H = y + 6;

    // ---------- Kreslení ----------
    const ram = G.html('div', 'tep-ram');
    const posuv = G.html('div', 'tep-posuv');
    if (!M?.bezPosuvu()) posuv.style.maxHeight = G.vyska(540, panel) + 'px';
    posuv.tabIndex = -1;
    const svg = G.svg('svg', {class:'graf-hlavni tep-svg', viewBox:'0 0 ' + W + ' ' + H, width:W, height:H, role:'group',
      'aria-label':'Teplotní mapa · ' + item.name + ' · ' + roky[0] + '–' + roky.at(-1)});
    const vzor = G.svg('pattern', {id:'tep-sraf', width:5, height:5, patternUnits:'userSpaceOnUse', patternTransform:'rotate(45)'});
    vzor.append(G.svg('rect', {width:5, height:5, fill:'#eef3f9'}), G.svg('line', {x1:0, y1:0, x2:0, y2:5, stroke:'#a9bad0', 'stroke-width':1.6}));
    const defs = G.svg('defs'); defs.append(vzor); svg.append(defs);

    // Hlavička let; kopie nahoře zůstává při posuvu viditelná.
    const krokPopisku = Math.max(1, Math.ceil(36 / bunkaW));
    const hlavicka = (cil) => {
      const g = G.svg('g', {class:'tep-roky'});
      roky.forEach((r, i) => {
        if ((roky.length - 1 - i) % krokPopisku) return;
        g.append(G.svg('text', {x:levy + (i + .5) * bunkaW, y:hlava - 10, 'text-anchor':'middle'}, r));
      });
      if (!uzky) g.append(G.svg('text', {x:levy + roky.length * bunkaW + 6, y:hlava - 10}, 'Poslední'));
      cil.append(g);
    };
    hlavicka(svg);
    const pevna = G.svg('svg', {class:'tep-pevna', viewBox:'0 0 ' + W + ' ' + hlava, width:W, height:hlava, 'aria-hidden':'true'});
    hlavicka(pevna);

    const bublina = G.bublina(ram);
    const obsahBubliny = (s, i) => {
      const r = s.bunky.get(roky[i]), v = r?.value;
      const out = [G.html('strong', '', s.country.name + ' · ' + roky[i])];
      if (v == null) { out.push(G.html('span', '', 'Bez údaje' + (r?.note ? ' · ' + r.note : ''))); return out; }
      out.push(G.html('span', '', hodnota(v)));
      const p = poradi.get(roky[i]);
      const radek = [p.mapa.get(s.country.code) + '. z ' + p.n + ' ve výběru'];
      const d = predchozi(s, i);
      if (d != null) radek.push((d > 0 ? '+' : d < 0 ? '−' : '±') + kratke.format(Math.abs(d)) + ' ' + jednotkaZmeny + ' za rok');
      if (stredMedian && rezim === 'hodnota' && medianRoku.get(roky[i]) != null) radek.push('medián EU27 ' + hodnota(medianRoku.get(roky[i])));
      if (r.breakBefore) radek.push('zlom řady');
      out.push(G.html('small', '', radek.join(' · ')));
      return out;
    };

    const odkazy = [];
    radky.forEach((s, ri) => {
      const kod = s.country.code, ry = pozice[ri];
      if (oddily.has(kod)) svg.append(G.svg('text', {class:'tep-oddil', x:4, y:ry - 6}, nazevOblasti(s.oblast)));
      const zmeny = {stat:kod, ...(kod === druhy ? {porovnat:null} : {})};
      const a = G.svg('a', {href:href(zmeny), class:'tep-radek' + (kod === prvni ? ' je-prvni' : kod === druhy ? ' je-druhy' : ''),
        'data-geo':kod, 'aria-label':s.country.name + ' · poslední hodnota ' + hodnota(s.posledni) + ' · vybrat stát'});
      a.append(G.svg('rect', {class:'tep-zasah', x:0, y:ry, width:W, height:radekH}));
      if (kod === prvni || kod === druhy) a.append(G.svg('rect', {x:0, y:ry + 2, width:4, height:radekH - 4, fill:G.barvyRad[kod === prvni ? 0 : 1]}));
      a.append(G.svg('text', {class:'tep-nazev', x:levy - 6, y:ry + radekH / 2 + 4, 'text-anchor':'end'},
        uzky && s.country.name.length > 13 ? s.country.name.slice(0, 12) + '…' : s.country.name));
      roky.forEach((r, i) => {
        const m = mira(s, i), b = s.bunky.get(r);
        const x = levy + i * bunkaW;
        const fill = b?.value == null ? 'url(#tep-sraf)' : m == null ? '#fbfdff' : barva(m);
        const cell = G.svg('rect', {class:'tep-bunka', x:x + .5, y:ry + .5, width:bunkaW - 1, height:radekH - 1, fill, 'data-i':i});
        a.append(cell);
        if (b?.breakBefore && b.value != null) a.append(G.svg('rect', {class:'tep-zlom', x:x + .5, y:ry + .5, width:2, height:radekH - 1}));
      });
      if (!uzky) a.append(G.svg('text', {class:'tep-posledni', x:levy + roky.length * bunkaW + 6, y:ry + radekH / 2 + 4},
        s.posledni == null ? '—' : G.popisOsy(s.posledni) + (s.rokPosledni === roky.at(-1) ? '' : ' (' + s.rokPosledni + ')')));
      if (kod === prvni || kod === druhy) a.append(G.svg('rect', {class:'tep-obrys', x:levy - .5, y:ry, width:roky.length * bunkaW + 1, height:radekH,
        stroke:G.barvyRad[kod === prvni ? 0 : 1]}));
      let aktivni = roky.length - 1;
      const ukaz = (i, udalost) => {
        aktivni = i;
        a.querySelectorAll('.tep-bunka.aktivni').forEach((e) => e.classList.remove('aktivni'));
        a.querySelector('.tep-bunka[data-i="' + i + '"]')?.classList.add('aktivni');
        if (udalost) bublina.ukazU(obsahBubliny(s, i), udalost);
        else {
          const k = ram.getBoundingClientRect(), c = a.querySelector('.tep-bunka[data-i="' + i + '"]').getBoundingClientRect();
          bublina.ukaz(obsahBubliny(s, i), c.left - k.left + c.width / 2, c.top - k.top);
        }
      };
      a.addEventListener('pointermove', (e) => {
        const i = e.target.dataset?.i;
        if (i != null) ukaz(Number(i), e);
        else bublina.skryj();
      });
      a.addEventListener('pointerleave', () => { bublina.skryj(); a.querySelectorAll('.aktivni').forEach((e) => e.classList.remove('aktivni')); });
      a.addEventListener('focus', () => ukaz(aktivni));
      a.addEventListener('blur', () => { bublina.skryj(); a.querySelectorAll('.aktivni').forEach((e) => e.classList.remove('aktivni')); });
      a.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); ukaz(Math.max(0, Math.min(roky.length - 1, aktivni + (e.key === 'ArrowLeft' ? -1 : 1)))); }
        else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); ukaz(e.key === 'Home' ? 0 : roky.length - 1); }
        else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const dalsi = odkazy[ri + (e.key === 'ArrowDown' ? 1 : -1)];
          if (dalsi) { dalsi.dataset.rok = aktivni; dalsi.focus(); }
        }
      });
      a.addEventListener('focus', () => { if (a.dataset.rok) { ukaz(Number(a.dataset.rok)); delete a.dataset.rok; } });
      odkazy.push(a);
      svg.append(a);
    });

    posuv.append(pevna, svg);
    ram.append(posuv);
    panel.append(ram);
    if (vypis.zkraceno) M.tlacitko(panel, klicVypisu, celkemStatu, dalsiGeo);
    M?.obnovFokus(panel);
    // Vybraný stát posunout do zorného pole.
    requestAnimationFrame(() => {
      const i = radky.findIndex((s) => s.country.code === prvni);
      if (i >= 0 && pozice[i] > posuv.clientHeight - 40) posuv.scrollTop = pozice[i] - posuv.clientHeight / 2;
      const f = ctx.focusedGeo && odkazy.find((a) => a.dataset.geo === ctx.focusedGeo);
      if (f) f.focus({preventScroll:false});
    });

    // ---------- Legenda ----------
    const leg = G.html('div', 'tep-legenda');
    const popisMiry = (v) => {
      if (rezim === 'poradi') return v >= .5 ? (v === 1 ? '1. místo' : 'vyšší') : (v === 0 ? 'poslední' : 'nižší');
      const t = G.popisOsy(Number(v.toPrecision(3)));
      return (divergentni && v > 0 ? '+' : '') + t;
    };
    const nazevLegendy = rezim === 'zmena' ? 'Meziroční změna (' + jednotkaZmeny + ')' : rezim === 'poradi' ? 'Pořadí v roce' :
      stredMedian ? 'Odchylka od mediánu EU27 (' + jednotkaZmeny + ')' : item.unit || '%';
    leg.append(G.html('span', 'tep-legenda-nazev', nazevLegendy));
    if (barva.tridy) {
      const s = spojita.serazene, meze = [s[0], ...barva.hranice, s.at(-1)];
      barva.barvy.forEach((c, i) => {
        const pol = G.html('span', 'tep-trida');
        const vzorek = G.html('i'); vzorek.style.background = c;
        pol.append(vzorek, rezim === 'poradi' ? (i === TRIDY - 1 ? 'nejvyšší pětina' : i === 0 ? 'nejnižší pětina' : '') :
          popisMiry(meze[i]) + ' až ' + popisMiry(meze[i + 1]));
        leg.append(pol);
      });
    } else {
      const pruh = G.html('span', 'tep-prechod');
      const kroky = [...Array(11)].map((_, i) => spojita(spojita.min + (spojita.max - spojita.min) * i / 10));
      pruh.style.background = 'linear-gradient(90deg,' + kroky.join(',') + ')';
      const meze = G.html('span', 'tep-meze');
      if (rezim === 'poradi') meze.append(G.html('span', '', 'poslední'), G.html('span', '', '1. místo'));
      else meze.append(G.html('span', '', '≤ ' + popisMiry(spojita.min)), G.html('span', '', divergentni ? '0' : ''), G.html('span', '', '≥ ' + popisMiry(spojita.max)));
      const obal = G.html('span', 'tep-spojita'); obal.append(pruh, meze);
      leg.append(obal);
    }
    if (rezim === 'zmena') { const z = G.html('span', 'tep-trida'); z.append(G.html('i', 'tep-bez-srovnani'), 'Bez předchozího roku'); leg.append(z); }
    const chybi = G.html('span', 'tep-trida'); const sraf = G.html('i', 'tep-sraf-vzorek'); chybi.append(sraf, 'Bez údaje'); leg.append(chybi);
    if (radky.some((s) => roky.some((r) => s.bunky.get(r)?.breakBefore))) {
      const z = G.html('span', 'tep-trida'); z.append(G.html('i', 'tep-zlom-vzorek'), 'Zlom řady'); leg.append(z);
    }
    for (const [kod, i] of [[prvni, 0], [druhy, 1]]) {
      const s = kod && radky.find((r) => r.country.code === kod);
      if (!s) continue;
      const z = G.html('span', 'tep-trida'); const v = G.html('i', 'tep-obrys-vzorek'); v.style.borderColor = G.barvyRad[i];
      z.append(v, s.country.name); leg.append(z);
    }
    panel.append(leg);
    const pozn = [];
    if (bezUdaju) pozn.push(bezUdaju + ' států bez údaje v období není zobrazeno');
    if (top) pozn.push('vybraný a porovnávaný stát se zobrazí vždy');
    pozn.push(matchMedia('(pointer: coarse)').matches ? 'klepnutím na řádek vybereš stát' : 'šipkami ← → procházíš roky, ↑ ↓ státy');
    panel.append(G.html('p', 'tep-poznamka', pozn.join(' · ')));

    ctx.csvButton([['Stát', 'Kód', ...roky], ...radky.map((s) => [s.country.name, s.country.code, ...roky.map((r) => s.bunky.get(r)?.value ?? null)])],
      'teplotni-mapa-' + item.code + '-' + roky[0] + '-' + roky.at(-1));
  }

  G.registruj({
    id:'teplo', nazev:'Teplotní mapa', rada:true, poradi:30,
    ikona:'M2 2h5v4H2z M8 2h5v4H8z M14 2h5v4h-5z M2 7h5v4H2z M8 7h5v4H8z M14 7h5v4h-5z M2 12h5v4H2z M8 12h5v4H8z M14 12h5v4h-5z',
    kdy:({section}) => section.id !== 'vek',
    kresli,
    metoda:'Každý řádek je jeden stát, každý sloupec jeden rok. Barva buňky udává hodnotu: u veličin, které mohou být záporné, nebo při středu v mediánu EU27 se škála dělí na dva odstíny kolem šedého středu. Barvu lze přepnout na meziroční změnu nebo pořadí státu ve výběru. Výchozí pětiny rozdělí buňky do pěti stejně početných tříd, takže jsou vidět rozdíly i tam, kde je většina států blízko sebe. Spojitá škála ořezává krajních 5 % hodnot na každé straně. Šrafovaná buňka nemá údaj, svislá tmavá čárka označuje zlom řady. Kliknutím na řádek stát vybereš.'
  });
})();
