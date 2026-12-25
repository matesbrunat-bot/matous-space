'use strict';

// Grafy Rozpočtové knihy: dlaždice jedné strany, tok peněz, „Kam jde 100 Kč“
// a kalkulačka „Kam jdou mé daně“. Samostatný modul bez závislosti na finance.js
// a StatGrafy (jen jazyk.js): dostane hotový model (částky v jednotce, kterou volající zobrazuje)
// a kreslí do kontejneru. Každá funkce vrací {destroy()} a překreslí se při změně
// šířky kontejneru. Barvy čte ze slovníku barev (barvy.css), styl z kniha-grafy.css.
//
//   KnihaGrafy.dlazdice(el, {title, unit, currency, total, side?, scaleTotal?, gapLabel?,
//                            items:[{code, name, amount, label?, href?, hint?, color?}]})
//   KnihaGrafy.tok(el, {currency, unit, revenue:[{code, name, amount, href?}], expense:[…],
//                       balance?, title?, centerLabel?})
//   KnihaGrafy.sto(el, {currency, year?, title?, strucne?, items:[{code, name, amount, short?, phrase?}]})
//     strucne: bez nadpisu a věty, která opakuje legendu (nadpis má kapitola knihy)
//   KnihaGrafy.kalkulacka(el, {currency, year?, title?, value?, items:[…jako sto]})
// side: 'prijmy' | 'vydaje' (barva dlaždic). scaleTotal: celek, který odpovídá celé ploše
// (stejné měřítko obou stran); zbytek se vyšrafuje s popiskem gapLabel. Částka v kalkulačce
// se nikam neukládá. Kódy GF01–GF10 mají pevné barvy a vazby věty („na zdravotnictví“).
(() => {
  const {L, locale, procento, sJednotkou} = StatJazyk;
  const SVG = 'http://www.w3.org/2000/svg';
  const INKOUST = '#102d53', POVRCH = '#f3f8ff';
  let poradi = 0;

  // ---------- Barvy ----------
  const barva = (nazev, zaloha) => {
    try {
      const v = getComputedStyle(document.documentElement).getPropertyValue('--barva-' + nazev).trim();
      return /^#[0-9a-f]{6}$/i.test(v) ? v : zaloha;
    } catch { return zaloha; }
  };
  const B = {
    prijmy: () => barva('prijmy', '#2458c0'), vydaje: () => barva('vydaje', '#9b2a2a'),
    prijmySoucet: () => barva('prijmy-soucet', '#0c2b70'), schodek: () => barva('vydaje', '#9b2a2a'),
    zbytek: () => barva('kat-zbytek', '#9aa7b8')
  };
  // Účely COFOG: stejné pořadí a barvy jako „Složení výdajů“ (grafy/vydaje.js, UCELY).
  const UCELY = {
    GF10: {kratce:L('Sociální ochrana', 'Social protection'), na:L('na sociální ochranu', 'to social protection'), barva:() => barva('kat-1', '#2458c0')},
    GF07: {kratce:L('Zdravotnictví', 'Health'), na:L('na zdravotnictví', 'to health'), barva:() => barva('kat-2', '#b07d00')},
    GF09: {kratce:L('Vzdělávání', 'Education'), na:L('na vzdělávání', 'to education'), barva:() => barva('kat-3', '#14967a')},
    GF01: {kratce:L('Veřejné služby', 'Public services'), na:L('na veřejné služby včetně úroků', 'to public services including interest'), barva:() => barva('kat-4', '#8f1f5c')},
    GF04: {kratce:L('Ekonomika', 'Economy'), na:L('na ekonomiku (doprava, zemědělství, podpory)', 'to the economy (transport, agriculture, subsidies)'), barva:() => barva('kat-5', '#6a4ce2')},
    GF02: {kratce:L('Obrana', 'Defence'), na:L('na obranu', 'to defence'), barva:() => '#b0b9c5'},
    GF03: {kratce:L('Pořádek a bezpečnost', 'Order and safety'), na:L('na pořádek a bezpečnost', 'to public order and safety'), barva:() => '#6b7788'},
    GF06: {kratce:L('Bydlení a obce', 'Housing and amenities'), na:L('na bydlení a obce', 'to housing and community amenities'), barva:() => '#d3d9e0'},
    GF08: {kratce:L('Kultura a rekreace', 'Culture and recreation'), na:L('na kulturu, sport a rekreaci', 'to culture, sport and recreation'), barva:() => '#8793a3'},
    GF05: {kratce:L('Životní prostředí', 'Environment'), na:L('na životní prostředí', 'to environmental protection'), barva:() => '#c3cad4'}
  };
  const POTLACENE = ['#b0b9c5', '#6b7788', '#d3d9e0', '#8793a3', '#c3cad4'];

  const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const rgbHex = (rgb) => '#' + rgb.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('');
  const zesvetli = (hex, t) => rgbHex(hexRgb(hex).map((v) => v + (255 - v) * t));
  const jas = (hex) => {
    const [r, g, b] = hexRgb(hex).map((c) => c / 255).map((c) => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
    return .2126 * r + .7152 * g + .0722 * b;
  };
  // Barva textu na výplni: bílá, nebo inkoust, podle vyššího kontrastu (jako textNa ve vydaje.js).
  const textNa = (hex) => (1.05 / (jas(hex) + .05) >= (jas(hex) + .05) / (jas(INKOUST) + .05) ? '#ffffff' : INKOUST);
  const ztmav = (hex, t) => rgbHex(hexRgb(hex).map((v) => v * (1 - t)));
  // Odstíny jedné strany knihy: barva patří položce (pořadí v modelu), ne velikosti.
  // Jen ztmavení a mírné zesvětlení, aby bílý text měl všude kontrast aspoň 4,5 : 1.
  const ODSTINY = [0, .3, -.1, .5, .15, -.18, .4];
  const odstin = (zaklad, i) => { const t = ODSTINY[i % ODSTINY.length]; return t < 0 ? zesvetli(zaklad, -t) : ztmav(zaklad, t); };

  // ---------- Čísla ----------
  const formaty = new Map();
  const nf = (min, max) => {
    const k = min + '-' + max;
    if (!formaty.has(k)) formaty.set(k, new Intl.NumberFormat(locale, {minimumFractionDigits:min, maximumFractionDigits:max}));
    return formaty.get(k);
  };
  const minus = (s) => s.replace(/^[-−]/, '−');
  const cislo = (v, des = 1) => {
    const s = nf(des, des).format(v);
    return /^[-−]0([.,]0*)?$/.test(s) ? s.slice(1) : minus(s);
  };
  const cele = (v) => minus(nf(0, 0).format(Math.round(v)));
  const procenta = (v) => cislo(v, 1) + procento;
  const KC = L('Kč', 'CZK');
  const mena = (c) => !c ? '' : c === 'CZK' ? KC : c;
  const jednotka = (m) => [m.unit, mena(m.currency)].filter(Boolean).join(' ');
  const castka = (v, m) => sJednotkou(cislo(v, 1), jednotka(m));
  const kc = (v, m) => cele(v) + ' ' + (mena(m.currency) || KC);
  const platna = (v) => typeof v === 'number' && Number.isFinite(v);

  // Zaokrouhlení na celá čísla se zachovaným součtem (metoda největšího zbytku).
  function nejvetsiZbytek(hodnoty, cil) {
    const soucet = hodnoty.reduce((s, v) => s + v, 0);
    if (!(soucet > 0)) return hodnoty.map(() => 0);
    const presne = hodnoty.map((v) => v / soucet * cil), dolu = presne.map(Math.floor);
    let zbyva = Math.round(cil) - dolu.reduce((s, v) => s + v, 0);
    const poradiZbytku = presne.map((v, i) => [v - dolu[i], i]).sort((a, b) => b[0] - a[0] || hodnoty[b[1]] - hodnoty[a[1]]);
    for (let k = 0; zbyva > 0 && k < poradiZbytku.length; k++, zbyva--) dolu[poradiZbytku[k][1]]++;
    return dolu;
  }

  // ---------- DOM ----------
  function svg(tag, atributy = {}, text) {
    const e = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(atributy)) if (v != null) e.setAttribute(k, v);
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function html(tag, trida, text) {
    const e = document.createElement(tag);
    if (trida) e.className = trida;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  const PISMO = '"DM Sans", system-ui, sans-serif';
  let platno = null;
  function sirkaTextu(text, velikost = 13, vaha = 400) {
    platno = platno || document.createElement('canvas').getContext('2d');
    if (!platno) return text.length * velikost * .53;
    platno.font = vaha + ' ' + velikost + 'px ' + PISMO;
    return platno.measureText(text).width;
  }
  function zkrat(text, max, velikost, vaha) {
    if (sirkaTextu(text, velikost, vaha) <= max) return text;
    let lo = 0, hi = text.length;
    while (lo < hi) {
      const m = Math.ceil((lo + hi) / 2);
      if (sirkaTextu(text.slice(0, m).trimEnd() + '…', velikost, vaha) <= max) lo = m; else hi = m - 1;
    }
    return lo < 3 ? '' : text.slice(0, lo).trimEnd() + '…';
  }
  // Zalomení do nejvýš `radku` řádků; poslední řádek se případně zkrátí.
  function zalom(text, max, velikost, radku, vaha) {
    const slova = text.split(/\s+/), out = [];
    let i = 0;
    while (i < slova.length && out.length < radku - 1) {
      let r = slova[i++];
      while (i < slova.length && sirkaTextu(r + ' ' + slova[i], velikost, vaha) <= max) r += ' ' + slova[i++];
      out.push(r);
    }
    if (i < slova.length) out.push(slova.slice(i).join(' '));
    const res = out.map((r) => sirkaTextu(r, velikost, vaha) <= max ? r : zkrat(r, max, velikost, vaha));
    return res.some((r) => !r) ? [] : res;
  }
  function text(x, y, obsah, {kotva = 'start', barva: fill, velikost = 13, vaha = 400, trida} = {}) {
    const t = svg('text', {x, y, 'text-anchor':kotva, class:trida, fill});
    t.textContent = obsah;
    t.setAttribute('style', 'font-size:' + velikost + 'px' + (vaha !== 400 ? ';font-weight:' + vaha : ''));
    return t;
  }

  // Bublina s hodnotou u ukazatele nebo u prvku s fokusem.
  function bublina(obal) {
    const b = html('div', 'kg-bublina');
    b.hidden = true;
    b.setAttribute('aria-hidden', 'true');
    obal.append(b);
    const ukaz = (obsah, x, y) => {
      b.replaceChildren(...obsah);
      b.hidden = false;
      const k = obal.getBoundingClientRect(), w = b.offsetWidth, h = b.offsetHeight;
      const left = Math.max(4, Math.min(k.width - w - 4, x - w / 2));
      const top = y - h - 12 < 0 ? y + 18 : y - h - 12;
      b.style.transform = 'translate(' + left + 'px,' + top + 'px)';
    };
    return {
      napoj(prvek, obsah) {
        const mys = (e) => { const k = obal.getBoundingClientRect(); ukaz(obsah(), e.clientX - k.left, e.clientY - k.top); };
        prvek.addEventListener('pointerenter', mys);
        prvek.addEventListener('pointermove', mys);
        prvek.addEventListener('pointerleave', () => { b.hidden = true; });
        prvek.addEventListener('focus', () => {
          const r = prvek.getBoundingClientRect(), k = obal.getBoundingClientRect();
          ukaz(obsah(), r.left - k.left + r.width / 2, r.top - k.top);
        });
        prvek.addEventListener('blur', () => { b.hidden = true; });
      }
    };
  }
  const radkyBubliny = (nazev, ...radky) => [html('strong', '', nazev), ...radky.filter(Boolean).map((r) => html('span', '', r))];

  // Skrytá tabulka jako textová alternativa grafu.
  function tabulka(popis, hlavicka, radky) {
    const obal = html('div', 'kg-sr'), t = html('table');
    t.append(html('caption', '', popis));
    const th = html('tr');
    th.append(...hlavicka.map((h) => { const c = html('th', '', h); c.scope = 'col'; return c; }));
    const thead = html('thead'); thead.append(th);
    const tbody = html('tbody');
    for (const r of radky) {
      const tr = html('tr');
      r.forEach((v, i) => { const c = html(i ? 'td' : 'th', '', v); if (!i) c.scope = 'row'; tr.append(c); });
      tbody.append(tr);
    }
    t.append(thead, tbody);
    obal.append(t);
    return obal;
  }

  // Napojení na změnu šířky. kresli(sirka) dostane šířku kontejneru v px.
  function napoj(kontejner, trida, kresli) {
    if (!kontejner || !kontejner.nodeType) throw new Error('KnihaGrafy: chybí kontejner');
    kontejner.classList.add('kg', trida);
    let sirka = -1, snimek = 0, zruseno = false;
    const spust = () => {
      snimek = 0;
      if (zruseno) return;
      const w = Math.floor(kontejner.clientWidth);
      if (w < 40 || w === sirka) return;
      sirka = w;
      kresli(w);
    };
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (!snimek) snimek = requestAnimationFrame(spust); }) : null;
    ro?.observe(kontejner);
    spust();
    return {
      destroy() {
        zruseno = true;
        ro?.disconnect();
        if (snimek) cancelAnimationFrame(snimek);
        kontejner.replaceChildren();
        kontejner.classList.remove('kg', trida);
      }
    };
  }
  // Šířka obsahu uvnitř rámečku: obrázek se vloží do kontejneru a změří se prvek uvnitř.
  function vnitrni(kontejner, fig, prvek) {
    kontejner.replaceChildren(fig);
    return Math.max(200, Math.floor(prvek.clientWidth));
  }
  const odkaz = (href, popis) => {
    const a = svg('a', {href, class:'kg-odkaz', 'aria-label':popis});
    return a;
  };

  // ---------- Dlaždice ----------
  // Čtvercová stromová mapa (squarified, Bruls a kol.). polozky: [{v, …}] seřazené sestupně.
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

  function srafa(defs, id, barvaCar, pozadi = POVRCH) {
    const p = svg('pattern', {id, width:7, height:7, patternUnits:'userSpaceOnUse', patternTransform:'rotate(45)'});
    p.append(svg('rect', {width:7, height:7, fill:pozadi}), svg('line', {x1:0, y1:0, x2:0, y2:7, stroke:barvaCar, 'stroke-width':2.4}));
    defs.append(p);
    return 'url(#' + id + ')';
  }

  function dlazdice(kontejner, model) {
    const id = 'kg' + (++poradi);
    return napoj(kontejner, 'kg-dlazdice', () => {
      const polozky = (model.items || []).map((p, i) => ({...p, i}));
      const kladne = polozky.filter((p) => platna(p.amount) && p.amount > 0).sort((a, b) => b.amount - a.amount);
      const mimo = polozky.filter((p) => !(platna(p.amount) && p.amount > 0));
      const soucetKladnych = kladne.reduce((s, p) => s + p.amount, 0);
      const celek = platna(model.total) ? model.total : polozky.reduce((s, p) => s + (platna(p.amount) ? p.amount : 0), 0);
      const zaklad = model.side === 'vydaje' ? B.vydaje() : B.prijmy();
      const hodnota = (p) => p.label || castka(p.amount, model);
      const podil = (v) => celek > 0 ? procenta(v / celek * 100) : '';

      const fig = html('figure', 'kg-figura');
      const cap = html('figcaption', 'kg-hlava');
      if (model.title) cap.append(html('span', 'kg-nadpis', model.title));
      if (platna(celek)) cap.append(html('span', 'kg-celek', L('Celkem ', 'Total ') + castka(celek, model)));
      fig.append(cap);
      const obal = html('div', 'kg-plocha'), bub = bublina(obal);
      fig.append(obal);
      const W = vnitrni(kontejner, fig, obal);
      const uzke = W < 520;
      const H = Math.round(uzke ? Math.min(W * 1.15, 560) : Math.max(300, Math.min(W * .5, 540)));
      const vstup = kladne.map((p) => ({...p, v:p.amount}));
      const mezera = platna(model.scaleTotal) && model.scaleTotal > soucetKladnych * 1.002 ? model.scaleTotal - soucetKladnych : 0;
      if (mezera) vstup.push({mezera:true, v:mezera, name:model.gapLabel || L('Rozdíl', 'Difference'), code:'_mezera'});
      const dl = ctverce(vstup, 0, 0, W, H);
      const ma = kladne.some((p) => p.href);
      const s = svg('svg', {class:'kg-svg', viewBox:'0 0 ' + W + ' ' + H, width:W, height:H,
        role:ma ? 'group' : 'img', 'aria-label':(model.title || L('Dlaždicový graf', 'Tile chart')) + L('. Plocha dlaždice odpovídá částce. Hodnoty jsou v tabulce.', '. The area of each tile is proportional to the amount. The values are in the table.')});
      const defs = svg('defs');
      s.append(defs);
      for (const t of dl) {
        if (t.mezera) {
          const g = svg('g', {class:'kg-mezera'});
          g.append(svg('rect', {x:t.x + 1, y:t.y + 1, width:Math.max(0, t.w - 2), height:Math.max(0, t.h - 2),
            fill:srafa(defs, id + '-m', zesvetli(B.schodek(), .55)), stroke:B.schodek(), 'stroke-width':1, 'stroke-dasharray':'4 3'}));
          if (t.w > 70 && t.h > 30) {
            const r = zalom(t.name, t.w - 14, 13, 3, 600);
            r.forEach((l, k) => g.append(text(t.x + 7, t.y + 18 + k * 15, l, {barva:INKOUST, vaha:600, trida:'kg-obrys'})));
          }
          g.append(svg('title', {}, t.name));
          s.append(g);
          continue;
        }
        const fill = t.color || odstin(zaklad, t.i), tc = textNa(fill);
        const g = svg('g', {class:'kg-dlazdice-g'});
        g.append(svg('rect', {x:t.x + 1, y:t.y + 1, width:Math.max(0, t.w - 2), height:Math.max(0, t.h - 2), fill}));
        // Popisky jen tam, kde se vejdou: název (až 3 řádky), pak hodnota a podíl.
        const hod = hodnota(t), pod = podil(t.amount), pad = 7, maxW = t.w - 2 * pad;
        if (t.w >= 60 && t.h >= 42) {
          const volnoRadku = Math.max(1, Math.min(3, Math.floor((t.h - 2 * pad - 17) / 15)));
          // Název useknutý uprostřed krátkého slova („Ostat…“) nic neřekne: zkusit menší písmo, jinak jen hodnota.
          const spatne = (r) => r.some((l) => l.endsWith('…') && l.length < 12);
          let pismo = 13, radky = zalom(t.name, maxW, 13, volnoRadku, 600);
          if (spatne(radky)) { pismo = 12; radky = zalom(t.name, maxW, 12, volnoRadku, 600); }
          if (spatne(radky)) radky = [];
          radky.forEach((l, k) => g.append(text(t.x + pad, t.y + pad + 12 + k * 15, l, {barva:tc, vaha:600, velikost:pismo})));
          const yH = t.y + pad + 12 + radky.length * 15 + 2;
          const s1 = hod + (pod ? ' · ' + pod : '');
          const holy = t.label ? '' : cislo(t.amount, 1);
          const hText = [s1, hod, holy].find((x) => x && sirkaTextu(x, 12) <= maxW) || '';
          if (hText && yH <= t.y + t.h - 5) g.append(text(t.x + pad, yH, hText, {barva:tc, velikost:12}));
        } else if (t.w >= sirkaTextu(hod, 12) + 10 && t.h >= 20) {
          g.append(text(t.x + t.w / 2, t.y + t.h / 2 + 4, hod, {kotva:'middle', barva:tc, velikost:12}));
        }
        const popis = t.name + ': ' + hod + (pod ? ', ' + pod : '') + (t.hint ? '. ' + t.hint : '');
        g.append(svg('title', {}, popis));
        const prvek = t.href ? odkaz(t.href, popis + (t.href ? L('. Otevřít rozpis.', '. Open the breakdown.') : '')) : g;
        if (t.href) prvek.append(g);
        bub.napoj(prvek, () => radkyBubliny(t.name, hod + (pod ? ' · ' + pod : ''), t.hint, t.href ? L('Klepnutím otevřeš rozpis', 'Select to open the breakdown') : null));
        s.append(prvek);
      }
      obal.append(s);

      const poznamky = [];
      const zaporne = mimo.filter((p) => platna(p.amount) && p.amount < 0);
      const nulove = mimo.filter((p) => platna(p.amount) && p.amount === 0);
      const chybi = mimo.filter((p) => !platna(p.amount));
      if (zaporne.length) poznamky.push(L('Odečítá se (záporná položka nemá plochu): ', 'Deducted (a negative item has no area): ') + zaporne.map((p) => p.name + ' ' + hodnota(p)).join(', ') + '.');
      if (nulove.length) poznamky.push(L('Nulové: ', 'Zero: ') + nulove.map((p) => p.name).join(', ') + '.');
      if (chybi.length) poznamky.push(L('Bez údaje ve zdroji: ', 'No data in the source: ') + chybi.map((p) => p.name).join(', ') + '.');
      if (zaporne.length) poznamky.push(L('Dlaždice kreslí součet kladných položek ', 'The tiles show the sum of positive items, ') + castka(soucetKladnych, model) + '.');
      if (mezera) poznamky.push(L('Šrafovaná plocha: ', 'Hatched area: ') + (model.gapLabel || L('rozdíl', 'difference')) + L('. Měřítko plochy je ', '. The full rectangle represents ') + castka(model.scaleTotal, model) + L(' na celý obdélník.', '.'));
      if (poznamky.length) fig.append(html('p', 'kg-poznamka', poznamky.join(' ')));
      fig.append(tabulka((model.title || L('Položky', 'Items')) + ' (' + jednotka(model) + ')', L(['Položka', 'Částka', 'Podíl'], ['Item', 'Amount', 'Share']),
        polozky.map((p) => [p.name, platna(p.amount) ? hodnota(p) : L('bez údaje', 'no data'), platna(p.amount) ? podil(p.amount) : ''])));
      kontejner.replaceChildren(fig);
    });
  }

  // ---------- Tok peněz (Sankey) ----------
  // Kladné položky strany seřadí a drobné (pod 2 % strany) sloučí do „Ostatní“.
  function pripravStranu(polozky, nazevOstatnich) {
    const vse = (polozky || []).map((p, i) => ({...p, i}));
    const kladne = vse.filter((p) => platna(p.amount) && p.amount > 0);
    const mimo = vse.filter((p) => !(platna(p.amount) && p.amount > 0));
    const soucet = kladne.reduce((s, p) => s + p.amount, 0);
    let drobne = kladne.filter((p) => p.amount < soucet * .02);
    if (drobne.length < 2) drobne = [];
    const hlavni = kladne.filter((p) => !drobne.includes(p)).sort((a, b) => b.amount - a.amount);
    if (drobne.length) hlavni.push({code:'OSTATNI', name:nazevOstatnich + ' (' + drobne.length + ')', amount:drobne.reduce((s, p) => s + p.amount, 0),
      clenove:drobne, ostatni:true});
    const zaporne = mimo.filter((p) => platna(p.amount) && p.amount < 0);
    return {uzly:hlavni, soucet, celek:soucet + zaporne.reduce((s, p) => s + p.amount, 0), zaporne};
  }
  // Rozprostření popisků: žádané středy y, nejmenší rozestup, meze.
  function rozprostri(stredy, rozestup, min, max) {
    const y = stredy.slice();
    for (let i = 0; i < y.length; i++) y[i] = Math.max(y[i], i ? y[i - 1] + rozestup : min);
    const pres = y.length ? y[y.length - 1] - max : 0;
    if (pres > 0) {
      y[y.length - 1] -= pres;
      for (let i = y.length - 2; i >= 0; i--) y[i] = Math.min(y[i], y[i + 1] - rozestup);
    }
    return y;
  }

  function tok(kontejner, model) {
    const id = 'kg' + (++poradi);
    return napoj(kontejner, 'kg-tok', () => {
      const P = pripravStranu(model.revenue, L('Ostatní příjmy', 'Other revenue')), V = pripravStranu(model.expense, L('Ostatní výdaje', 'Other expenditure'));
      const rozdil = V.celek - P.celek;  // kladný = schodek dorovnaný půjčkou
      const prah = Math.max(P.celek, V.celek) * .0005;
      const barvaP = B.prijmy(), barvaV = B.vydaje();
      const vlevo = P.uzly.map((p, k) => ({...p, barva:p.ostatni ? B.zbytek() : odstin(barvaP, k)}));
      const vpravo = V.uzly.map((p, k) => ({...p, barva:p.ostatni ? B.zbytek() : odstin(barvaV, k)}));
      const fig = html('figure', 'kg-figura');
      const cap = html('figcaption', 'kg-hlava');
      cap.append(html('span', 'kg-nadpis', model.title || L('Tok peněz rozpočtem', 'Money flow through the budget')),
        html('span', 'kg-celek', L('Příjmy ', 'Revenue ') + castka(P.celek, model) + L(' · výdaje ', ' · expenditure ') + castka(V.celek, model)));
      fig.append(cap);
      const obal = html('div', 'kg-plocha'), bub = bublina(obal);
      fig.append(obal);
      const W = vnitrni(kontejner, fig, obal);
      const s = svg('svg', {class:'kg-svg', role:'group',
        'aria-label':L('Tok peněz: příjmy vlevo se slévají do rozpočtu a odtékají do výdajů vpravo. Hodnoty jsou v tabulce pod grafem.', 'Money flow: revenue on the left runs into the budget and out to expenditure on the right. The values are in the table below the chart.')});
      const defs = svg('defs');
      s.append(defs);
      if (rozdil > prah) vlevo.push({code:'SCHODEK', name:L('Půjčky (schodek)', 'Borrowing (deficit)'), amount:rozdil, barva:B.schodek(), fill:srafa(defs, id + '-s', zesvetli(B.schodek(), .35), '#fbecec'), saldo:true});
      if (rozdil < -prah) vpravo.push({code:'PREBYTEK', name:L('Přebytek', 'Surplus'), amount:-rozdil, barva:B.prijmySoucet(), fill:srafa(defs, id + '-p', zesvetli(B.prijmySoucet(), .45), '#e8effc'), saldo:true});
      const sumL = vlevo.reduce((s, p) => s + p.amount, 0), sumR = vpravo.reduce((s, p) => s + p.amount, 0);
      const celkem = Math.max(sumL, sumR);
      const nazevStredu = model.centerLabel || L('Rozpočet', 'Budget');
      const pod = (p, strana) => procenta(p.amount / (strana === 'L' ? sumL : sumR) * 100);
      const popisPasu = (p, strana) => p.name + ': ' + castka(p.amount, model) + ', ' + pod(p, strana) + (strana === 'L' ? L(' zdrojů', ' of sources') : L(' použití', ' of uses'));
      const bubPas = (p, strana) => () => radkyBubliny(p.name, castka(p.amount, model) + ' · ' + pod(p, strana) + (strana === 'L' ? L(' všech zdrojů', ' of all sources') : L(' všech výdajů', ' of all expenditure')),
        p.clenove ? p.clenove.map((c) => c.name).join(', ') : null,
        p.saldo && platna(model.balance) ? L('Saldo podle EDP: ', 'EDP balance: ') + castka(model.balance, model) : null,
        p.href ? L('Klepnutím otevřeš rozpis', 'Select to open the breakdown') : null);
      const pas = (d, p, strana) => {
        const path = svg('path', {d, class:'kg-pas', fill:p.fill || (p.ostatni ? B.zbytek() : strana === 'L' ? barvaP : barvaV), 'fill-opacity':p.fill ? .9 : .28, stroke:POVRCH, 'stroke-width':1});
        path.append(svg('title', {}, popisPasu(p, strana)));
        if (!p.href) { bub.napoj(path, bubPas(p, strana)); return path; }
        const a = odkaz(p.href, popisPasu(p, strana) + L('. Otevřít rozpis.', '. Open the breakdown.'));
        a.append(path);
        bub.napoj(a, bubPas(p, strana));
        return a;
      };
      const uzel = (x, y, w, h, p) => svg('rect', {x, y, width:Math.max(1, w), height:Math.max(1, h), fill:p.fill || p.barva,
        stroke:p.saldo ? p.barva : null, 'stroke-width':p.saldo ? 1 : null});

      const uzke = W < 600;
      if (!uzke) {
        const popisW = Math.round(Math.max(140, Math.min(W * .28, 290)));
        const nW = 12, sW = 18, mez = 8, horni = 44, dolni = 10;
        const n = Math.max(vlevo.length, vpravo.length);
        const tokH = Math.round(Math.max(n * 42, Math.min(W * .44, 520)));
        const k = (tokH - mez * (n - 1)) / celkem;
        const H = horni + tokH + dolni;
        const xL = popisW + 18, xS = Math.round(W / 2 - sW / 2), xR = W - popisW - 18 - nW;
        s.setAttribute('viewBox', '0 0 ' + W + ' ' + H); s.setAttribute('width', W); s.setAttribute('height', H);
        const yS0 = horni + (tokH - celkem * k) / 2;
        const strana = (uzly, xU, kotva, xText) => {
          const vyskaSloupce = uzly.reduce((a, p) => a + p.amount * k, 0) + mez * (uzly.length - 1);
          let y = horni + (tokH - vyskaSloupce) / 2, yS = yS0;
          const geom = uzly.map((p) => { const h = p.amount * k, g = {p, y, h, yS}; y += h + mez; yS += h; return g; });
          const vlevoStrana = kotva === 'end';
          for (const g of geom) {
            const xa = vlevoStrana ? xU + nW : xS + sW, xb = vlevoStrana ? xS : xU;
            const ya0 = vlevoStrana ? g.y : g.yS, ya1 = ya0 + g.h, yb0 = vlevoStrana ? g.yS : g.y, yb1 = yb0 + g.h, xm = (xa + xb) / 2;
            s.append(pas('M' + xa + ' ' + ya0 + 'C' + xm + ' ' + ya0 + ' ' + xm + ' ' + yb0 + ' ' + xb + ' ' + yb0 +
              'L' + xb + ' ' + yb1 + 'C' + xm + ' ' + yb1 + ' ' + xm + ' ' + ya1 + ' ' + xa + ' ' + ya1 + 'Z', g.p, vlevoStrana ? 'L' : 'R'));
            s.append(uzel(xU, g.y, nW, g.h, g.p));
          }
          const ys = rozprostri(geom.map((g) => g.y + g.h / 2), 40, horni + 12, horni + tokH - 12);
          geom.forEach((g, i) => {
            const yc = ys[i], gt = svg('g', {class:'kg-popisek', 'aria-hidden':'true'});
            gt.append(text(xText, yc - 2, zkrat(g.p.name, popisW - 4, 13, 600) || g.p.name.slice(0, 3) + '…', {kotva, barva:INKOUST, vaha:600}),
              text(xText, yc + 13, castka(g.p.amount, model) + ' · ' + pod(g.p, vlevoStrana ? 'L' : 'R'), {kotva, barva:'#304f75', velikost:12}));
            if (Math.abs(yc - (g.y + g.h / 2)) > 6) {
              const x1 = vlevoStrana ? xText + 3 : xText - 3, x2 = vlevoStrana ? xU - 2 : xU + nW + 2;
              gt.append(svg('path', {d:'M' + x1 + ' ' + (yc + 4) + 'L' + x2 + ' ' + (g.y + g.h / 2), stroke:'#7f99bb', fill:'none', 'stroke-width':1}));
            }
            s.append(gt);
          });
        };
        strana(vlevo, xL, 'end', xL - 16);
        strana(vpravo, xR, 'start', xR + nW + 16);
        s.append(svg('rect', {x:xS, y:yS0, width:sW, height:celkem * k, fill:'#0e3085', class:'kg-stred'}));
        s.append(text(W / 2, horni - 22, nazevStredu, {kotva:'middle', barva:'#0e3085', velikost:16, vaha:600}),
          text(W / 2, horni - 6, castka(celkem, model), {kotva:'middle', barva:'#304f75', velikost:12}));
        s.append(text(xL + nW, 14, L('Z čeho', 'From'), {kotva:'end', barva:'#304f75', velikost:12, vaha:600}),
          text(xR, 14, L('Na co', 'To'), {kotva:'start', barva:'#304f75', velikost:12, vaha:600}));
      } else {
        // Úzký kontejner: tok shora dolů. Příjmy nahoře, rozpočet uprostřed, výdaje dole;
        // čísla nad úseky odkazují na seznamy nad a pod grafem.
        const okraj = 6, uH = 14, mez = 3, horni = 24, stredH = 16, prechod = 70;
        const sirka = W - 2 * okraj;
        const kx = (n) => (sirka - mez * (n - 1)) / celkem;
        const H = horni + uH + prechod + stredH + prechod + uH + 24;
        s.setAttribute('viewBox', '0 0 ' + W + ' ' + H); s.setAttribute('width', W); s.setAttribute('height', H);
        const yStred = horni + uH + prechod;
        const xS0 = okraj + (sirka - celkem * Math.min(kx(vlevo.length), kx(vpravo.length))) / 2;
        const kk = Math.min(kx(vlevo.length), kx(vpravo.length));
        const rada = (uzly, yU, nahore) => {
          const delka = uzly.reduce((a, p) => a + p.amount * kk, 0) + mez * (uzly.length - 1);
          let x = okraj + (sirka - delka) / 2, xs = xS0;
          uzly.forEach((p, i) => {
            const w = p.amount * kk;
            const ya = nahore ? yU + uH : yStred + stredH, yb = nahore ? yStred : yU;
            const xa0 = nahore ? x : xs, xb0 = nahore ? xs : x, ym = (ya + yb) / 2;
            s.append(pas('M' + xa0 + ' ' + ya + 'C' + xa0 + ' ' + ym + ' ' + xb0 + ' ' + ym + ' ' + xb0 + ' ' + yb +
              'L' + (xb0 + w) + ' ' + yb + 'C' + (xb0 + w) + ' ' + ym + ' ' + (xa0 + w) + ' ' + ym + ' ' + (xa0 + w) + ' ' + ya + 'Z', p, nahore ? 'L' : 'R'));
            s.append(uzel(x, yU, w, uH, p));
            if (w >= 13) s.append(text(x + w / 2, nahore ? yU - 5 : yU + uH + 15, String(i + 1), {kotva:'middle', barva:INKOUST, velikost:12, vaha:600}));
            x += w + mez; xs += w;
          });
        };
        rada(vlevo, horni, true);
        rada(vpravo, yStred + stredH + prechod, false);
        s.append(svg('rect', {x:xS0, y:yStred, width:celkem * kk, height:stredH, fill:'#0e3085', class:'kg-stred'}));
        const st = text(W / 2, yStred + 12, nazevStredu + ' ' + castka(celkem, model), {kotva:'middle', barva:'#ffffff', velikost:12, vaha:600});
        s.append(st);
      }
      const seznam = (uzly, strana, nadpis) => {
        const ol = html('ol', 'kg-tok-seznam');
        ol.setAttribute('aria-label', nadpis);
        for (const p of uzly) {
          const li = html('li');
          const klic = html('span', 'kg-klic' + (p.saldo ? ' kg-klic-srafa' : ''));
          klic.style.setProperty('--barva', p.barva);
          const nazev = p.href ? html('a', 'kg-nazev', p.name) : html('span', 'kg-nazev', p.name);
          if (p.href) nazev.href = p.href;
          li.append(klic, nazev, html('span', 'kg-hodnota', castka(p.amount, model) + ' · ' + pod(p, strana)));
          ol.append(li);
        }
        const d = html('div', 'kg-tok-strana');
        d.append(html('p', 'kg-tok-nadpis', nadpis), ol);
        return d;
      };
      if (uzke) {
        obal.append(seznam(vlevo, 'L', L('Z čeho (příjmy)', 'From (revenue)')), s, seznam(vpravo, 'R', L('Na co (výdaje)', 'To (expenditure)')));
      } else obal.append(s);
      const poznamky = [L('Peníze se v rozpočtu slévají. Graf neukazuje, která daň platí který výdaj.', 'All money is pooled in the budget. The chart does not show which tax pays for which expenditure.')];
      if (rozdil > prah) poznamky.push(L('Výdaje převyšují příjmy o ', 'Expenditure exceeds revenue by ') + castka(rozdil, model) + L('; rozdíl stát dorovnává půjčkou (šrafovaný pás).', '. The gap is covered by borrowing (hatched band).'));
      if (rozdil < -prah) poznamky.push(L('Příjmy převyšují výdaje o ', 'Revenue exceeds expenditure by ') + castka(-rozdil, model) + L(' (šrafovaný pás Přebytek).', ' (hatched band labelled Surplus).'));
      if (platna(model.balance) && Math.abs(model.balance + rozdil) > Math.max(prah, Math.abs(rozdil) * .005))
        poznamky.push(L('Saldo podle EDP je ', 'The EDP balance is ') + castka(model.balance, model) + L('; pás počítá rozdíl výdajů a příjmů ze stejné tabulky.', '. The band shows expenditure minus revenue from the same table.'));
      const ostatni = [...vlevo, ...vpravo].filter((p) => p.clenove);
      if (ostatni.length) poznamky.push(L('Položky pod 2 % strany jsou sečtené: ', 'Items below 2% of their side are added together: ') + ostatni.map((p) => p.name.replace(/ \(\d+\)$/, '') + ' = ' + p.clenove.map((c) => c.name).join(', ')).join('; ') + '.');
      const zap = [...P.zaporne, ...V.zaporne];
      if (zap.length) poznamky.push(L('Záporné položky nemají pás: ', 'Negative items have no band: ') + zap.map((p) => p.name + ' ' + castka(p.amount, model)).join(', ') + '.');
      fig.append(html('p', 'kg-poznamka', poznamky.join(' ')));
      fig.append(tabulka(L('Tok peněz (', 'Money flow (') + jednotka(model) + ')', L(['Položka', 'Strana', 'Částka', 'Podíl'], ['Item', 'Side', 'Amount', 'Share']),
        [...vlevo.map((p) => [p.name, p.saldo ? L('zdroj', 'source') : L('příjem', 'revenue'), castka(p.amount, model), pod(p, 'L')]),
          [nazevStredu, L('celkem', 'total'), castka(celkem, model), ''],
          ...vpravo.map((p) => [p.name, p.saldo ? L('zbývá', 'left over') : L('výdaj', 'expenditure'), castka(p.amount, model), pod(p, 'R')])]));
      kontejner.replaceChildren(fig);
    });
  }

  // ---------- Kam jde 100 Kč ----------
  function ucely(model) {
    let sede = 0;
    const polozky = (model.items || []).filter((p) => platna(p.amount) && p.amount > 0).map((p) => {
      const u = UCELY[p.code];
      return {...p, kratce:p.short || u?.kratce || p.name, na:p.phrase || u?.na || L('na „' + p.name + '“', 'to “' + p.name + '”'),
        barva:p.color || (u ? u.barva() : POTLACENE[sede++ % POTLACENE.length])};
    }).sort((a, b) => b.amount - a.amount);
    const soucet = polozky.reduce((s, p) => s + p.amount, 0);
    const korun = nejvetsiZbytek(polozky.map((p) => p.amount), 100);
    polozky.forEach((p, i) => { p.korun = korun[i]; p.podil = p.amount / soucet * 100; });
    return {polozky, soucet};
  }
  const vycet = (casti) => casti.length < 2 ? casti.join('') : casti.slice(0, -1).join(', ') + L(' a ', ' and ') + casti[casti.length - 1];
  const veta100 = (polozky, m) => {
    const kolik = (p) => (p.korun ? p.korun + ' ' : L('méně než 1', 'less than 1') + ' ') + (mena(m.currency) || KC);
    return L('Ze 100 ', 'Out of every 100 ') + (mena(m.currency) || KC) + L(' veřejných výdajů jde ', ' of public expenditure, ') +
      vycet(polozky.map((p, i) => kolik(p) + L(' ', i ? ' ' : ' goes ') + p.na)) + '.';
  };

  function sto(kontejner, model) {
    return napoj(kontejner, 'kg-sto', () => {
      const {polozky} = ucely(model);
      const fig = html('figure', 'kg-figura');
      const cap = html('figcaption', 'kg-hlava');
      cap.append(html('span', 'kg-nadpis', model.title || L('Kam jde 100 ' + (mena(model.currency) || KC), 'Where 100 ' + (mena(model.currency) || KC) + ' goes')));
      if (model.year) cap.append(html('span', 'kg-celek', L('Výdaje podle účelu (COFOG) · ', 'Expenditure by function (COFOG) · ') + model.year));
      if (!model.strucne) fig.append(cap);
      if (!polozky.length) { fig.append(html('p', 'kg-poznamka', L('Rozpis výdajů podle účelu chybí.', 'No breakdown of expenditure by function is available.'))); kontejner.replaceChildren(fig); return; }
      const veta = veta100(polozky, model);
      if (!model.strucne) fig.append(html('p', 'kg-veta', veta));
      const telo = html('div', 'kg-sto-telo');
      fig.append(telo);
      const W = vnitrni(kontejner, fig, telo);
      const obal = html('div', 'kg-plocha'), bub = bublina(obal);
      const strana = Math.floor(Math.min(W < 560 ? W : W * .42, 340));
      const mez = 2, bunka = (strana - 9 * mez) / 10;
      const s = svg('svg', {class:'kg-svg kg-mrizka', viewBox:'0 0 ' + strana + ' ' + strana, width:strana, height:strana, role:'img', 'aria-label':veta});
      let i = 0;
      for (const p of polozky) {
        const g = svg('g', {'data-kod':p.code});
        for (let j = 0; j < p.korun; j++, i++) {
          const r = Math.floor(i / 10), c = i % 10;
          g.append(svg('rect', {x:(c * (bunka + mez)).toFixed(2), y:(r * (bunka + mez)).toFixed(2), width:bunka.toFixed(2), height:bunka.toFixed(2), rx:2, fill:p.barva}));
        }
        g.append(svg('title', {}, p.name + ': ' + p.korun + ' ' + (mena(model.currency) || KC) + L(' ze 100', ' out of 100')));
        bub.napoj(g, () => radkyBubliny(p.name, p.korun + ' ' + (mena(model.currency) || KC) + L(' ze 100 · přesně ', ' out of 100 · exactly ') + procenta(p.podil)));
        s.append(g);
      }
      obal.append(s);
      telo.append(obal);
      const ol = html('ol', 'kg-legenda');
      for (const p of polozky) {
        const li = html('li');
        const klic = html('span', 'kg-klic'); klic.style.setProperty('--barva', p.barva);
        li.append(klic, html('span', 'kg-nazev', p.kratce), html('span', 'kg-hodnota', p.korun + ' ' + (mena(model.currency) || KC)));
        li.title = p.name + ' · ' + procenta(p.podil);
        ol.append(li);
      }
      telo.append(ol);
      fig.append(html('p', 'kg-poznamka', L('Každý čtvereček je 1 ', 'Each square is 1 ') + (mena(model.currency) || KC) +
        L(' ze 100. Podíly jsou zaokrouhlené na celá čísla metodou největšího zbytku, aby součet dal přesně 100.', ' out of 100. Shares are rounded to whole numbers with the largest remainder method so that they add up to exactly 100.')));
      kontejner.replaceChildren(fig);
    });
  }

  // ---------- Kalkulačka ----------
  const precti = (s) => {
    const bez = String(s).replace(/[\s  ]/g, '');
    // Česky je čárka desetinná, anglicky odděluje tisíce.
    const t = L(bez.replace(/Kč$/i, '').replace(',', '.'), bez.replace(/[a-z]{3}$/i, '').replace(/,/g, ''));
    if (!/^\d+(\.\d+)?$/.test(t)) return NaN;
    return Number(t);
  };
  function kalkulacka(kontejner, model) {
    const id = 'kg' + (++poradi);
    let hodnota = platna(model.value) ? model.value : 120000, zadano = cele(hodnota), vystup = null;
    const m = mena(model.currency) || KC;
    const prepocti = () => {
      const {polozky} = ucely(model);
      const v = precti(zadano);
      vystup.replaceChildren();
      if (!polozky.length) { vystup.append(html('p', 'kg-poznamka', L('Rozpis výdajů podle účelu chybí.', 'No breakdown of expenditure by function is available.'))); return; }
      if (!(v > 0) || v > 1e10) {
        vystup.append(html('p', 'kg-chyba', L('Zadej kladnou částku v korunách, například 120 000.', 'Enter a positive amount, for example 120,000.')));
        return;
      }
      hodnota = v;
      const celkem = Math.round(v), rozpis = nejvetsiZbytek(polozky.map((p) => p.amount), celkem);
      const max = Math.max(...rozpis);
      vystup.append(html('p', 'kg-veta', L('Z tvých ', 'Out of your ') + cele(celkem) + ' ' + m + L(' jde ', ', ') +
        vycet(polozky.slice(0, 3).map((p, i) => cele(rozpis[i]) + ' ' + m + L(' ', i ? ' ' : ' goes ') + p.na)) + (polozky.length > 3 ? L(' a zbytek na další účely.', '. The rest goes to other purposes.') : '.')));
      const t = html('table', 'kg-kalk-tabulka');
      t.append(html('caption', 'kg-sr-text', L('Rozpočítání částky ', 'Breakdown of ') + cele(celkem) + ' ' + m + L(' podle účelu', ' by function')));
      const hl = html('tr');
      for (const [h, c] of [[L('Účel', 'Function'), ''], [L('Částka', 'Amount'), 'cislo'], [L('Podíl', 'Share'), 'cislo']]) { const th = html('th', c, h); th.scope = 'col'; hl.append(th); }
      const thead = html('thead'); thead.append(hl);
      const tbody = html('tbody');
      polozky.forEach((p, i) => {
        const tr = html('tr');
        const th = html('th', 'kg-kalk-ucel'); th.scope = 'row';
        const klic = html('span', 'kg-klic'); klic.style.setProperty('--barva', p.barva);
        const pruh = html('span', 'kg-pruh'); pruh.setAttribute('aria-hidden', 'true');
        pruh.style.setProperty('--barva', p.barva); pruh.style.setProperty('--delka', (max ? rozpis[i] / max * 100 : 0).toFixed(1) + '%');
        const nazev = html('span', 'kg-kalk-nazev');
        nazev.append(klic, html('span', '', p.kratce));
        th.append(nazev, pruh);
        tr.append(th, html('td', 'cislo', cele(rozpis[i]) + ' ' + m), html('td', 'cislo', procenta(p.podil)));
        tbody.append(tr);
      });
      t.append(thead, tbody);
      vystup.append(t);
    };
    return napoj(kontejner, 'kg-kalkulacka', () => {
      const fig = html('section', 'kg-figura');
      fig.setAttribute('aria-labelledby', id + '-n');
      const cap = html('div', 'kg-hlava');
      const n = html('span', 'kg-nadpis', model.title || L('Kam jdou mé daně', 'Where my taxes go'));
      n.id = id + '-n';
      cap.append(n);
      if (model.year) cap.append(html('span', 'kg-celek', L('Podle výdajů ', 'Based on expenditure in ') + model.year));
      fig.append(cap);
      const form = html('form', 'kg-kalk-pole');
      form.addEventListener('submit', (e) => { e.preventDefault(); prepocti(); });
      const label = html('label', '', L('Kolik ročně zaplatím na daních a pojistném (', 'What I pay a year in taxes and social contributions (') + m + ')');
      label.htmlFor = id + '-v';
      const input = html('input');
      Object.assign(input, {id:id + '-v', type:'text', inputMode:'numeric', autocomplete:'off', value:zadano, spellcheck:false});
      input.setAttribute('aria-describedby', id + '-h');
      input.addEventListener('input', () => { zadano = input.value; prepocti(); });
      const napoveda = html('small', '', L('Najdeš na výplatní pásce: daň z příjmů plus sociální a zdravotní pojištění, za 12 měsíců. Částka se nikam neukládá ani neodesílá.', 'Your payslip shows it: income tax plus social and health insurance, over 12 months. The amount is not stored or sent anywhere.'));
      napoveda.id = id + '-h';
      form.append(label, input, napoveda);
      fig.append(form);
      vystup = html('div', 'kg-kalk-vystup');
      vystup.setAttribute('aria-live', 'polite');
      fig.append(vystup);
      fig.append(html('p', 'kg-poznamka', L('Jde o průměrné rozdělení veřejných výdajů, ne o přesné využití tvých konkrétních peněz. ' +
        'Daně nejsou účelově vázané: kalkulačka jen rozpočítá tvou částku ve stejném poměru, v jakém stát utrácí. Nepočítá s DPH, kterou platíš v obchodě.',
      'This is the average split of public expenditure, not the exact use of your own money. ' +
        'Taxes are not earmarked: the calculator only divides your amount in the same proportions in which the state spends. It leaves out the VAT you pay in shops.')));
      const meloFokus = kontejner.contains(document.activeElement) && document.activeElement.tagName === 'INPUT';
      kontejner.replaceChildren(fig);
      prepocti();
      if (meloFokus) input.focus();
    });
  }

  window.KnihaGrafy = Object.freeze({dlazdice, tok, sto, kalkulacka,
    // Pomocné funkce vystavené kvůli testům a opětovnému použití.
    _pomoc:{nejvetsiZbytek, ctverce, cislo, veta100:(model) => veta100(ucely(model).polozky, model)}});
})();
