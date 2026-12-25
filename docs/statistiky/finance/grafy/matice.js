'use strict';

// Matice bodových grafů (SPLOM): 3 až 5 ukazatelů proti sobě v mřížce N×N.
// Pod diagonálou malé bodové grafy (bod = stát), na diagonále název a histogram,
// nad diagonálou korelační koeficient s počtem států.
// Volby v adrese:
//   mat-ukazatele  kódy dalších ukazatelů oddělené čárkou (první je vždy hlavní ukazatel)
//   mat-koef       spearman = Spearmanovo ρ místo Pearsonova r
//   mat-log        ne = všechny osy lineární (jinak se šikmé kladné ukazatele kreslí logaritmicky)
(() => {
  const G = StatGrafy;
  const {L, locale} = StatJazyk;
  const MIN = 3, MAX = 5;
  // Výchozí doplňkové ukazatele podle tématu (první je vždy vybraný ukazatel).
  const VYCHOZI = {
    dluh:['dluh-hdp', 'saldo-hdp', 'uroky-prijmy', 'hdp-obyvatele'],
    ekonomika:['hdp-obyvatele', 'rust-hdp', 'inflace', 'nezamestnanost'],
    demografie:['plodnost', 'median-vek', 'hdp-obyvatele', 'mesta'],
    zdravi:['doziti', 'hdp-obyvatele', 'vydaje-zdravi', 'umrtnost-do-peti'],
    podminky:['internet', 'elektrina', 'hdp-obyvatele', 'doziti'],
    prace:['zamestnanost', 'nezamestnanost-mladych', 'zamestnanost-zen', 'hdp-obyvatele'],
    vzdelavani:['prumerne-vzdelani', 'vyzkum', 'vydaje-vzdelavani', 'hdp-obyvatele'],
    prostredi:['co2', 'obnovitelne', 'hdp-obyvatele', 'pm25'],
    spolecnost:['hdi', 'gini', 'zeny-parlament', 'hdp-obyvatele']
  };
  const ZALOHA = ['hdp-obyvatele', 'doziti', 'plodnost', 'internet', 'nezamestnanost'];
  const cislo = new Intl.NumberFormat(locale, {maximumSignificantDigits:3});
  const koefText = (r) => r == null ? '—' : (r < 0 ? '−' : '') + Math.abs(r).toFixed(2).replace('.', L(',', '.'));
  const sila = (r) => { const a = Math.abs(r); return a < .1 ? L('žádný vztah', 'no relationship') : a < .3 ? L('slabý', 'weak') : a < .5 ? L('střední', 'moderate') : a < .7 ? L('silný', 'strong') : L('velmi silný', 'very strong'); };
  const cesky = new Intl.Collator(locale);

  // Seznam kódů: hlavní ukazatel + další z adresy (nebo výchozí podle tématu).
  // platny(kod) ověří kód v katalogu; bez katalogu (klice) se nic nevyřazuje.
  function vyberKodu(params, row, platny = () => true) {
    const hlavni = row.code;
    const zAdresy = (params.get('mat-ukazatele') || '').split(',').map((k) => k.trim()).filter(Boolean);
    const dalsi = [];
    for (const k of zAdresy) if (k !== hlavni && !dalsi.includes(k) && platny(k) && dalsi.length < MAX - 1) dalsi.push(k);
    const zasoba = [...(VYCHOZI[row.topic] || []), ...ZALOHA].filter((k) => k !== hlavni);
    const cil = zAdresy.length ? MIN - 1 : 3;
    for (const k of zasoba) { if (dalsi.length >= cil) break; if (!dalsi.includes(k) && platny(k)) dalsi.push(k); }
    return [hlavni, ...dalsi];
  }
  const vychoziDalsi = (row, platny) => vyberKodu(new URLSearchParams(), row, platny).slice(1);

  // Šířka obsahu panelu; když je panel skrytý nebo se změní šířka, překreslí se.
  let sledovac;
  function sirkaPanelu(panel) {
    const cs = getComputedStyle(panel);
    const zmer = () => panel.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
    const W = Math.max(280, Math.floor(zmer() > 0 ? zmer() : Math.min(1000, document.documentElement.clientWidth - 40)));
    sledovac?.disconnect();
    if (typeof ResizeObserver === 'function') {
      sledovac = new ResizeObserver(() => {
        if (!panel.isConnected || panel.dataset.type !== 'matice') { sledovac.disconnect(); return; }
        const nove = zmer();
        if (nove > 0 && Math.abs(Math.max(280, Math.floor(nove)) - W) > 20) { sledovac.disconnect(); G.prekresli(); }
      });
      sledovac.observe(panel);
    }
    return W;
  }

  // ---------- Statistika ----------
  function pearson(xs, ys) {
    const n = xs.length;
    if (n < 3) return null;
    const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
    return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
  }
  // Pořadí s průměrem pro shodné hodnoty.
  function poradi(hodnoty) {
    const idx = hodnoty.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
    const out = new Array(hodnoty.length);
    for (let i = 0; i < idx.length;) {
      let j = i;
      while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
      for (let k = i; k <= j; k++) out[idx[k][1]] = (i + j) / 2 + 1;
      i = j + 1;
    }
    return out;
  }
  const spearman = (xs, ys) => pearson(poradi(xs), poradi(ys));

  // Šikmé kladné rozdělení (HDP, obyvatelé, hustota…) se lépe čte na logaritmické ose.
  function sikme(hodnoty) {
    const s = hodnoty.filter(Number.isFinite).sort((a, b) => a - b);
    if (s.length < 5 || !(s[0] > 0)) return false;
    const q1 = G.kvantil(s, .25), q3 = G.kvantil(s, .75), med = G.kvantil(s, .5);
    return s.at(-1) / s[0] >= 30 && (s.at(-1) - med) > 3 * (med - s[0]) && q3 / q1 >= 2.2;
  }

  // Barva pozadí podle koeficientu (divergentní škála, šedý střed) a čitelná barva textu.
  function barvaKoef(r) {
    const {zaporne, stred, kladne} = G.divergentni;
    return r == null ? '#eef2f6' : r < 0 ? G.mix(stred, zaporne, -r) : G.mix(stred, kladne, r);
  }
  function jas(rgb) {
    const c = (rgb.match(/\d+/g) || [255, 255, 255]).map((v) => { v = v / 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
    return .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
  }
  const barvaTextu = (pozadi) => { const j = jas(pozadi); return (1.05) / (j + .05) > (j + .05) / (jas('rgb(14,43,99)') + .05) ? '#ffffff' : '#0e2b63'; };

  // Rozdělí název do řádků podle odhadu šířky písma.
  function radkyTextu(text, sirka, px, maxRadku) {
    const znaku = Math.max(4, Math.floor(sirka / (px * .6)));
    const slova = text.split(/\s+/), out = [];
    let r = '';
    for (const s of slova) {
      if (!r) r = s;
      else if ((r + ' ' + s).length <= znaku) r += ' ' + s;
      else { out.push(r); r = s; }
    }
    if (r) out.push(r);
    if (out.length > maxRadku) {
      const posledni = out.slice(maxRadku - 1).join(' ');
      out.length = maxRadku - 1;
      out.push(posledni.length > znaku ? posledni.slice(0, znaku - 1).trimEnd() + '…' : posledni);
    }
    return out.map((t) => t.length > znaku ? t.slice(0, znaku - 1) + '…' : t);
  }

  // Značky osy: nejvýš max kusů uvnitř rozsahu.
  function znacky(m, max) {
    const [a, b] = m.domena, lo = Math.min(a, b), hi = Math.max(a, b);
    const z = m.znacky.filter((v) => v >= lo - 1e-9 && v <= hi + 1e-9);
    if (z.length <= max) return z;
    const krok = Math.ceil((z.length - 1) / (max - 1));
    // Při prořezání ponecháme nulu, pokud na ose je.
    const nula = z.indexOf(0), posun = nula >= 0 ? nula % krok : 0;
    return z.filter((_, i) => i % krok === posun);
  }

  function kresli(panel, ctx) {
    const {params, item, db, deps} = ctx;
    const href = deps.href;
    const katalog = new Map(db.indicators.items.filter((i) => i.topic !== 'vek').map((i) => [i.code, i]));
    const kody = vyberKodu(params, item, (k) => katalog.has(k));
    const ukazatele = kody.map((k) => k === item.code ? {...katalog.get(k), ...item} : {...katalog.get(k)});
    const N = ukazatele.length;
    const spear = params.get('mat-koef') === 'spearman';
    const bezLog = params.get('mat-log') === 'ne';
    const znak = spear ? 'ρ' : 'r';
    const prvni = ctx.country?.code || ctx.primary?.country?.code, druhy = ctx.peer?.code;
    const hodnota = (v, u) => deps.chartValue(v, u);

    // ---------- Data ----------
    const bunka = (rok, geo, kod) => { const c = db.indicatorData?.[rok]?.[geo]?.[kod]; return c && Number.isFinite(c[0]) ? c[0] : null; };
    const staty = db.countries.filter((c) => !ctx.visible || ctx.visible.has(c.code));
    // Pro každý ukazatel nejbližší rok ≤ ctx.year, za který má údaj aspoň jeden stát ve výběru.
    for (const u of ukazatele) {
      const roky = [...new Set((u.years || []).map(Number))].sort((a, b) => b - a);
            // Rok s dostatečným pokrytím: aspoň 60 % států nejlépe pokrytého roku (poslední rok bývá neúplný).
      const pocet = new Map(roky.map((y) => [y, staty.filter((c) => bunka(y, c.code, u.code) != null).length]));
      const dosud = roky.filter((y) => y <= +ctx.year && pocet.get(y) > 0);
      const nejvic = Math.max(0, ...dosud.map((y) => pocet.get(y)));
      u.rok = dosud.find((y) => pocet.get(y) >= nejvic * .6) ?? [...roky].reverse().find((y) => pocet.get(y) > 0) ?? null;
    }
    const zaznamy = staty.map((c) => ({country:c, v:ukazatele.map((u) => u.rok == null ? null : bunka(u.rok, c.code, u.code))}))
      .filter((z) => z.v.some((v) => v != null));
    const uplne = zaznamy.filter((z) => z.v.every((v) => v != null)).length;
    for (const [i, u] of ukazatele.entries()) {
      const h = zaznamy.map((z) => z.v[i]).filter((v) => v != null);
      u.log = !bezLog && sikme(h);
      u.min = Math.min(...h); u.max = Math.max(...h); u.n = h.length;
    }
    const t = (u, v) => u.log ? Math.log10(v) : v;

    // Koeficienty všech dvojic (z hodnot na osách, tedy u logaritmické osy z logaritmů).
    const dvojice = new Map();
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      if (i === j || dvojice.has(j + ':' + i)) continue;
      const body = zaznamy.filter((z) => z.v[i] != null && z.v[j] != null);
      const xs = body.map((z) => t(ukazatele[j], z.v[j])), ys = body.map((z) => t(ukazatele[i], z.v[i]));
      const d = {n:body.length, chybi:zaznamy.length - body.length, r:spear ? spearman(xs, ys) : pearson(xs, ys)};
      dvojice.set(i + ':' + j, d); dvojice.set(j + ':' + i, d);
    }

    // ---------- Ovládání ----------
    const dalsi = kody.slice(1);
    const zapis = (seznam) => {
      const vych = vychoziDalsi(item, (k) => katalog.has(k));
      return seznam.join(',') === vych.join(',') ? null : seznam.join(',');
    };
    const temata = db.indicators.topics || {};
    const vyberUkazatele = (slot) => {
      const label = G.html('label', 'graf-vyber mat-vyber');
      const pick = G.html('span', 'pick'), select = document.createElement('select');
      const aktualni = dalsi[slot - 1] || '';
      if (slot > MIN - 1) select.append(new Option(aktualni ? L('— odebrat —', '(remove)') : L('— přidat ukazatel —', '(add an indicator)'), ''));
      const skupiny = new Map();
      for (const u of katalog.values()) {
        if (u.code === item.code || (dalsi.includes(u.code) && u.code !== aktualni)) continue;
        if (!skupiny.has(u.topic)) skupiny.set(u.topic, []);
        skupiny.get(u.topic).push(u);
      }
      for (const [tema, polozky] of skupiny) {
        const og = document.createElement('optgroup');
        og.label = temata[tema] || tema;
        for (const u of polozky.sort((a, b) => cesky.compare(a.name, b.name))) og.append(new Option(u.name, u.code));
        select.append(og);
      }
      select.value = aktualni;
      select.onchange = () => {
        const nove = [...dalsi];
        if (select.value) nove[slot - 1] = select.value; else nove.splice(slot - 1, 1);
        location.hash = href({'mat-ukazatele':zapis(nove.filter(Boolean))});
      };
      pick.append(select);
      label.append(L((slot + 1) + '. ukazatel ', 'Indicator ' + (slot + 1) + ' '), pick);
      return label;
    };
    const sloty = [];
    for (let s = 1; s <= Math.min(MAX - 1, dalsi.length + 1); s++) sloty.push(vyberUkazatele(s));
    panel.append(G.lista(...sloty), G.lista(
      G.prepinac(L('Koeficient', 'Coefficient'), 'mat-koef', [[null, L('Pearsonovo r', 'Pearson’s r')], ['spearman', L('Spearmanovo ρ', 'Spearman’s ρ')]], spear ? 'spearman' : null, href),
      G.prepinac(L('Osy', 'Axes'), 'mat-log', [[null, L('Logaritmické u šikmých', 'Logarithmic if skewed')], ['ne', L('Vždy lineární', 'Always linear')]], bezLog ? 'ne' : null, href)));
    const roky = [...new Set(ukazatele.map((u) => u.rok).filter(Boolean))];
    ctx.heading(L('Matice bodových grafů', 'Scatterplot matrix'), [N + L(N < 5 ? ' ukazatele' : ' ukazatelů', ' indicators'), roky.length === 1 ? L('rok ', 'year ') + roky[0] : L('roky ', 'years ') + roky.sort().join(', '),
      zaznamy.length + L(' států', ' countries')].join(' · '));
    if (zaznamy.length < 3) { panel.append(G.html('p', '', L('Ve výběru nejsou aspoň tři státy s údaji.', 'The selection needs at least three countries with data.'))); return; }

    // ---------- Rozměry ----------
    const W = sirkaPanelu(panel), uzky = W < 540;
    const kompaktni = new Intl.NumberFormat(locale, {maximumSignificantDigits:3, notation:'compact'});
    const popis = (v) => uzky && Math.abs(v) >= 1000 ? kompaktni.format(v).replace(/^-/, '−') : G.popisOsy(v);
    const sirkaPopisu = (text) => String(text).length * (uzky ? 5.6 : 6.1);
    const dolni = uzky ? 18 : 22, mezera = uzky ? 3 : 6, horni = 2;
    const cela = document.fullscreenElement?.contains(panel);
    const maxC = cela ? (G.vyska(0, panel) - dolni) / N : G.vyska(uzky ? 100 : 185);
    // Šířka levého okraje podle nejdelšího popisku svislé osy.
    const levyOkraj = 6 + Math.max(uzky ? 18 : 24, ...ukazatele.slice(1).flatMap((u) =>
      znacky(G.meritko(u.log, u.log || u.min >= 0 ? u.min : u.min * 1.04, u.max, [100, 0], {pocet:5}), uzky ? 2 : 3)
        .map((v) => sirkaPopisu(popis(v)))));
    const levy = Math.ceil(levyOkraj);
    const C = Math.floor(Math.max(uzky ? 68 : 90, Math.min(maxC, (W - levy - (N - 1) * mezera - 2) / N)));
    const SW = levy + N * C + (N - 1) * mezera + 2, SH = horni + N * C + (N - 1) * mezera + dolni;
    const p = uzky ? 5 : 7;
    const polomer = uzky ? 2.1 : 2.8, polomerVyb = uzky ? 3.4 : 4.2;
    const fx = (j) => levy + j * (C + mezera), fy = (i) => horni + i * (C + mezera);
    for (const u of ukazatele) {
      const rozsah = u.max - u.min || Math.abs(u.max) || 1;
      // Kladná data nepřetečou pod nulu, záporná nad nulu.
      const lo = u.log ? u.min : u.min >= 0 ? Math.max(0, u.min - rozsah * .04) : u.min - rozsah * .04;
      const hi = u.log ? u.max : u.max <= 0 ? Math.min(0, u.max + rozsah * .04) : u.max + rozsah * .04;
      u.sx = G.meritko(u.log, lo, hi, [p, C - p], {pocet:5});
      u.sy = G.meritko(u.log, lo, hi, [C - p, p], {pocet:5});
    }

    // ---------- Kreslení ----------
    const ram = G.html('div', 'mat-ram');
    const posuv = G.html('div', 'mat-posuv');
    const svg = G.svg('svg', {class:'graf-hlavni mat-svg', viewBox:'0 0 ' + SW + ' ' + SH, width:SW, height:SH, role:'group',
      'aria-label':L('Matice bodových grafů · ', 'Scatterplot matrix · ') + ukazatele.map((u) => u.name).join(', ')});
    const bublina = G.bublina(ram);
    const bodyBunek = [];          // [{g, i, j, body:[{z, x, y}]}]
    const zvyrazneni = [];         // vrstvy pro zvýraznění státu
    const odkazy = new Map();      // 'i:j' → <a>

    const osy = G.svg('g', {class:'mat-osy'});
    svg.append(osy);
    // Popisky os jen na okrajích: x pod spodní řadou, y vlevo od prvního sloupce.
    let pravyOkraj = -Infinity;
    ukazatele.forEach((u, k) => {
      for (const v of znacky(u.sx, uzky ? 2 : 3)) {
        // Popisky u okraje buňky se zarovnají dovnitř; překrývající se popisek vynecháme.
        const x = u.sx(v), text = popis(v), sir = sirkaPopisu(text), pul = sir / 2;
        const [kotva, xx, od] = x < pul ? ['start', Math.max(0, x), Math.max(0, x)] : x > C - pul ? ['end', Math.min(C, x), Math.min(C, x) - sir] : ['middle', x, x - pul];
        if (fx(k) + od < pravyOkraj + 5) continue;
        pravyOkraj = fx(k) + od + sir;
        osy.append(G.svg('text', {x:fx(k) + xx, y:SH - dolni + (uzky ? 12 : 15), 'text-anchor':kotva}, text));
      }
      if (k > 0) for (const v of znacky(u.sy, uzky ? 2 : 3)) {
        const y = Math.max(8, Math.min(C - 1, u.sy(v) + 3.5));
        osy.append(G.svg('text', {x:levy - 4, y:fy(k) + y, 'text-anchor':'end'}, popis(v)));
      }
    });

    const vlastni = (kod) => kod === prvni ? 0 : kod === druhy ? 1 : -1;
    const odkazBody = (i, j) => href({typ:'body', 'osa-y':ukazatele[i].code, ukazatel:ukazatele[j].topic + '.' + ukazatele[j].code});
    const popisDvojice = (i, j) => {
      const d = dvojice.get(i + ':' + j);
      return ukazatele[j].name + ' × ' + ukazatele[i].name + ' · ' + znak + ' = ' + koefText(d.r) + ' (' + (d.r == null ? L('nelze spočítat', 'cannot be calculated') : sila(d.r)) + ') · ' + d.n + L(' států', ' countries');
    };
    const obsahDvojice = (i, j) => {
      const d = dvojice.get(i + ':' + j);
      const out = [G.html('strong', '', ukazatele[j].name + ' × ' + ukazatele[i].name),
        G.html('span', 'mat-tip-radek', znak + ' = ' + koefText(d.r) + (d.r == null ? '' : ' · ' + sila(d.r)) + ' · ' + d.n + L(' států', ' countries')
          + (d.chybi ? ' (' + d.chybi + L(' bez obou hodnot)', ' missing one or both values)') : ''))];
      out.push(G.html('small', '', L('Klikni pro velký bodový graf', 'Click for a large scatterplot')));
      return out;
    };
    const obsahBodu = (z, i, j) => [G.html('strong', '', z.country.name),
      ...[j, i].map((k) => G.html('span', 'mat-tip-radek', ukazatele[k].name + ': ' + hodnota(z.v[k], ukazatele[k]) + ' (' + ukazatele[k].rok + ')'))];

    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const x0 = fx(j), y0 = fy(i), ux = ukazatele[j], uy = ukazatele[i];
      if (i === j) {
        // Diagonála: název, rok a histogram.
        const g = G.svg('g', {class:'mat-diag', transform:'translate(' + x0 + ',' + y0 + ')'});
        g.append(G.svg('rect', {class:'mat-pozadi-diag', width:C, height:C}));
        const orez = G.svg('clipPath', {id:'mat-orez-' + i});
        orez.append(G.svg('rect', {width:C - 3, height:C}));
        g.append(orez);
        g.append(G.svg('title', {}, ux.name + ' (' + (ux.unit || '%') + ') · ' + ux.rok + (ux.log ? L(' · logaritmická osa', ' · logarithmic axis') : '')));
        const px = uzky ? 9.5 : C > 140 ? 12 : 11, maxR = C < 100 ? 2 : 3;
        const radky = radkyTextu(ux.name, C - 10, px, maxR);
        const txt = G.svg('text', {class:'mat-nazev', x:5, y:4 + px, 'font-size':px, 'clip-path':'url(#mat-orez-' + i + ')'});
        radky.forEach((r, k) => txt.append(G.svg('tspan', {x:5, dy:k ? px * 1.15 : 0}, r)));
        g.append(txt);
        const yRok = 4 + px + radky.length * px * 1.15 + 3;
        g.append(G.svg('text', {class:'mat-rok', x:5, y:yRok}, ux.rok + (ux.log ? ' · log' : '')));
        // Histogram v prostoru osy (lineární nebo logaritmický).
        const [d0, d1] = ux.sx.domena.map((v) => ux.log ? Math.log10(v) : v);
        const kosu = uzky ? 8 : C > 140 ? 12 : 10, k0 = Math.min(d0, d1), sirKos = (Math.max(d0, d1) - k0) / kosu || 1;
        const pocty = new Array(kosu).fill(0);
        for (const z of zaznamy) if (z.v[i] != null) pocty[Math.max(0, Math.min(kosu - 1, Math.floor((t(ux, z.v[i]) - k0) / sirKos)))]++;
        const vrch = Math.max(...pocty) || 1, zaklad = C - 3, vyskaH = Math.max(C * .25, Math.min(C * .42, zaklad - yRok - 9));
        const doX = (tv) => ux.log ? ux.sx(10 ** tv) : ux.sx(tv);
        pocty.forEach((n, k) => {
          if (!n) return;
          const a = doX(k0 + k * sirKos), b = doX(k0 + (k + 1) * sirKos), h = Math.max(1.5, n / vrch * vyskaH);
          g.append(G.svg('rect', {class:'mat-sloupec', x:a + .6, y:zaklad - h, width:Math.max(.8, b - a - 1.2), height:h}));
        });
        g.append(G.svg('line', {class:'mat-zaklad', x1:p, x2:C - p, y1:zaklad + .5, y2:zaklad + .5}));
        // Vybraný a porovnávaný stát jako svislá značka.
        for (const z of zaznamy) {
          const o = vlastni(z.country.code);
          if (o < 0 || z.v[i] == null) continue;
          const x = ux.sx(z.v[i]);
          g.append(G.svg('line', {x1:x, x2:x, y1:zaklad - vyskaH - 3, y2:zaklad, stroke:G.barvyRad[o], 'stroke-width':2}));
        }
        const vrstva = G.svg('g', {class:'mat-zvyrazneni'});
        g.append(vrstva);
        zvyrazneni.push({vrstva, diag:true, i, x0, y0, zaklad, vyskaH});
        svg.append(g);
        continue;
      }
      const a = G.svg('a', {href:odkazBody(i, j), class:'mat-bunka ' + (i > j ? 'mat-body' : 'mat-koef'), 'data-i':i, 'data-j':j,
        'aria-label':popisDvojice(i, j) + L(' · otevřít velký bodový graf', ' · open a large scatterplot')});
      const g = G.svg('g', {transform:'translate(' + x0 + ',' + y0 + ')'});
      a.append(g);
      odkazy.set(i + ':' + j, a);
      if (i < j) {
        // Nad diagonálou: koeficient s pozadím podle síly vztahu.
        const d = dvojice.get(i + ':' + j), pozadi = barvaKoef(d.r), barva = barvaTextu(pozadi);
        g.append(G.svg('rect', {class:'mat-pozadi-koef', width:C, height:C, fill:pozadi}));
        const vel = Math.max(13, Math.min(28, C * .19));
        g.append(G.svg('text', {class:'mat-r', x:C / 2, y:C / 2 + vel * .2, 'text-anchor':'middle', 'font-size':vel, style:'fill:' + barva},
          (C < 100 ? '' : znak + ' = ') + koefText(d.r)));
        g.append(G.svg('text', {class:'mat-n', x:C / 2, y:C / 2 + vel * .2 + (uzky ? 13 : 17), 'text-anchor':'middle', style:'fill:' + barva},
          'n = ' + d.n));
        if (C >= 110 && d.r != null) g.append(G.svg('text', {class:'mat-n', x:C / 2, y:C / 2 - vel * .75, 'text-anchor':'middle', style:'fill:' + barva}, sila(d.r)));
        svg.append(a);
        continue;
      }
      // Pod diagonálou: bodový graf.
      g.append(G.svg('rect', {class:'mat-pozadi', width:C, height:C}));
      const mrizka = G.svg('g', {class:'graf-mrizka'});
      for (const v of znacky(ux.sx, 3)) mrizka.append(G.svg('line', {x1:ux.sx(v), x2:ux.sx(v), y1:0, y2:C}));
      for (const v of znacky(uy.sy, 3)) mrizka.append(G.svg('line', {x1:0, x2:C, y1:uy.sy(v), y2:uy.sy(v)}));
      g.append(mrizka);
      const body = [], ostatni = G.svg('g', {class:'mat-ostatni'}), vybrane = [];
      for (const z of zaznamy) {
        if (z.v[i] == null || z.v[j] == null) continue;
        const b = {z, x:ux.sx(z.v[j]), y:uy.sy(z.v[i])};
        body.push(b);
        const o = vlastni(z.country.code);
        if (o >= 0) vybrane[o] = b;
        else ostatni.append(G.svg('circle', {cx:b.x, cy:b.y, r:polomer}));
      }
      g.append(ostatni);
      for (const o of [1, 0]) if (vybrane[o]) g.append(G.svg('circle', {class:'mat-vybrany', cx:vybrane[o].x, cy:vybrane[o].y, r:polomerVyb, fill:G.barvyRad[o]}));
      const vrstva = G.svg('g', {class:'mat-zvyrazneni'});
      g.append(vrstva);
      zvyrazneni.push({vrstva, i, j, body});
      bodyBunek.push({a, i, j, x0, y0, body});
      svg.append(a);
    }

    // ---------- Propojené zvýraznění ----------
    let zvyrazneny = null;
    function zvyrazni(geo) {
      if (geo === zvyrazneny) return;
      zvyrazneny = geo;
      svg.classList.toggle('mat-hover', Boolean(geo));
      for (const z of zvyrazneni) {
        z.vrstva.replaceChildren();
        if (!geo) continue;
        const o = vlastni(geo), barva = o >= 0 ? G.barvyRad[o] : '#0e2b63';
        if (z.diag) {
          const zz = zaznamy.find((r) => r.country.code === geo);
          if (zz?.v[z.i] == null) continue;
          const x = ukazatele[z.i].sx(zz.v[z.i]);
          z.vrstva.append(G.svg('line', {x1:x, x2:x, y1:z.zaklad - z.vyskaH - 6, y2:z.zaklad, stroke:barva, 'stroke-width':2.5}));
          continue;
        }
        const b = z.body.find((bb) => bb.z.country.code === geo);
        if (b) z.vrstva.append(G.svg('circle', {class:'mat-aktivni', cx:b.x, cy:b.y, r:polomerVyb + 1, style:'fill:' + barva}));
      }
    }
    // Nejbližší bod v buňce (zásahová oblast větší než samotný bod).
    const meritkoSvg = () => { const r = svg.getBoundingClientRect(); return r.width ? SW / r.width : 1; };
    function nejblizsi(bb, udalost) {
      const r = svg.getBoundingClientRect(), m = meritkoSvg();
      const x = (udalost.clientX - r.left) * m - bb.x0, y = (udalost.clientY - r.top) * m - bb.y0;
      let nej = null, vzd = (uzky ? 16 : 14) ** 2;
      for (const b of bb.body) { const d = (b.x - x) ** 2 + (b.y - y) ** 2; if (d < vzd) { vzd = d; nej = b; } }
      return nej;
    }
    let aktivniBunka = null, dotyk = false;
    for (const bb of bodyBunek) {
      const ukazBod = (e) => {
        const b = nejblizsi(bb, e);
        if (b) { zvyrazni(b.z.country.code); bublina.ukazU(obsahBodu(b.z, bb.i, bb.j), e); }
        else { zvyrazni(null); bublina.ukazU(obsahDvojice(bb.i, bb.j), e); }
      };
      bb.a.addEventListener('pointermove', ukazBod);
      bb.a.addEventListener('pointerdown', (e) => { dotyk = e.pointerType === 'touch'; if (dotyk) ukazBod(e); });
    }
    for (const a of odkazy.values()) {
      const i = +a.dataset.i, j = +a.dataset.j;
      if (i < j) a.addEventListener('pointermove', (e) => { zvyrazni(null); bublina.ukazU(obsahDvojice(i, j), e); });
      if (i < j) a.addEventListener('pointerdown', (e) => { dotyk = e.pointerType === 'touch'; if (dotyk) bublina.ukazU(obsahDvojice(i, j), e); });
      a.addEventListener('pointerleave', () => { if (!dotyk) { bublina.skryj(); zvyrazni(null); } });
      // Na dotykovém displeji první klepnutí ukáže údaj, druhé otevře velký graf.
      a.addEventListener('click', (e) => { if (dotyk && aktivniBunka !== a) { e.preventDefault(); aktivniBunka = a; } });
      a.addEventListener('focus', () => {
        const k = ram.getBoundingClientRect(), c = a.getBoundingClientRect();
        const z = zaznamy.find((r) => r.country.code === prvni);
        zvyrazni(null);
        const obsah = obsahDvojice(i, j);
        if (z && i > j && z.v[i] != null && z.v[j] != null) obsah.splice(2, 0, ...obsahBodu(z, i, j).map((e, n) => n ? e : G.html('span', 'mat-tip-radek', z.country.name + ':')));
        bublina.ukaz(obsah, c.left - k.left + c.width / 2, c.top - k.top);
      });
      a.addEventListener('blur', () => { bublina.skryj(); });
      // Šipkami se přechází mezi buňkami mřížky (diagonálu přeskočí).
      a.addEventListener('keydown', (e) => {
        const smer = {ArrowLeft:[0, -1], ArrowRight:[0, 1], ArrowUp:[-1, 0], ArrowDown:[1, 0]}[e.key];
        if (!smer) return;
        e.preventDefault();
        let ni = i, nj = j;
        do { ni += smer[0]; nj += smer[1]; } while (ni === nj && ni >= 0 && ni < N);
        odkazy.get(ni + ':' + nj)?.focus();
      });
    }
    svg.addEventListener('pointerleave', () => { if (!dotyk) zvyrazni(null); });
    document.addEventListener('pointerdown', function mimo(e) {
      if (!svg.isConnected) { document.removeEventListener('pointerdown', mimo); return; }
      if (!svg.contains(e.target)) { aktivniBunka = null; bublina.skryj(); zvyrazni(null); }
    });

    posuv.append(svg);
    ram.append(posuv);
    panel.append(ram);

    // ---------- Legenda ----------
    const leg = G.html('div', 'mat-legenda');
    const skala = G.html('span', 'mat-skala');
    const pruh = G.html('span', 'mat-prechod');
    pruh.style.background = 'linear-gradient(90deg,' + [-1, -.5, 0, .5, 1].map(barvaKoef).join(',') + ')';
    const meze = G.html('span', 'mat-meze');
    meze.append(G.html('span', '', L('−1 opačný', '−1 inverse')), G.html('span', '', '0'), G.html('span', '', L('+1 souběžný', '+1 direct')));
    skala.append(G.html('span', 'mat-legenda-nazev', spear ? L('Spearmanovo ρ', 'Spearman’s ρ') : L('Pearsonovo r', 'Pearson’s r')), pruh, meze);
    leg.append(skala);
    for (const [kod, o] of [[prvni, 0], [druhy, 1]]) {
      const s = kod && db.countries.find((c) => c.code === kod);
      if (!s) continue;
      const pol = G.html('span', 'mat-polozka'), i = G.html('i');
      i.style.background = G.barvyRad[o];
      pol.append(i, s.name);
      leg.append(pol);
    }
    const ost = G.html('span', 'mat-polozka'), io = G.html('i', 'mat-ostatni-vzorek');
    ost.append(io, L('ostatní státy', 'other countries'));
    leg.append(ost);
    panel.append(leg);

    // Seznam ukazatelů s plným názvem, jednotkou a rokem (diagonála bývá zkrácená).
    const seznam = G.html('ol', 'mat-seznam');
    for (const u of ukazatele) {
      const li = G.html('li');
      li.append(G.html('strong', '', u.name), ' · ' + (u.unit || '%') + ' · ' + (u.rok ?? L('bez údajů', 'no data')) + (u.rok && u.rok !== +ctx.year ? L(' (nejbližší dostupný rok)', ' (nearest available year)') : '')
        + (u.log ? L(' · logaritmická osa', ' · logarithmic axis') : '') + ' · ' + u.n + L(' států', ' countries'));
      seznam.append(li);
    }
    panel.append(seznam);
    const nejvic = Math.max(...[...dvojice.values()].map((d) => d.chybi));
    const pozn = [L(uplne + ' z ' + zaznamy.length + ' států má všech ' + N + ' hodnot', uplne + ' of ' + zaznamy.length + ' countries have all ' + N + ' values'),
      nejvic ? L('ve dvojicích chybí nejvýš ' + nejvic + ' států bez obou hodnot', 'up to ' + nejvic + ' countries lack one of the two values in a pair') : null,
      L('klikni na buňku pro velký bodový graf', 'click a cell for a large scatterplot') + (uzky ? L(' (na dotyku klepni dvakrát)', ' (tap twice on a touchscreen)') : ''), L('šipkami se přesouváš mezi buňkami', 'use the arrow keys to move between cells')];
    panel.append(G.html('p', 'mat-poznamka', pozn.filter(Boolean).join(' · ')));

    ctx.csvButton([[L('Stát', 'Country'), L('Kód', 'Code'), ...ukazatele.map((u) => u.name + ' (' + (u.unit || '%') + ', ' + u.rok + ')')],
      ...zaznamy.sort((a, b) => cesky.compare(a.country.name, b.country.name)).map((z) => [z.country.name, z.country.code, ...z.v])],
    'matice-' + kody.join('-') + '-' + ctx.year);
  }

  G.registruj({
    id:'matice', nazev:L('Matice grafů', 'Scatterplot matrix'), poradi:62, filtr:true, tecky:true,
    ikona:'M3 3h.1 M8 3h.1 M3 9h.1 M8 8h.1 M14 9h.1 M3 15h.1 M8 15h.1 M14 14h.1 M19 15h.1',
    kdy:({section, row}) => Boolean(section.indicatorTopic && row?.unit) && section.id !== 'vek',
    klice:(params, row) => [...new Set([...vyberKodu(params, row), ...(VYCHOZI[row.topic] || []), ...ZALOHA])],
    kresli,
    metoda:L('Každý malý graf pod diagonálou porovnává dva ukazatele: bod je stát, vodorovná osa patří ukazateli ve sloupci, svislá ukazateli v řádku. Na diagonále je název ukazatele a histogram jeho hodnot. Nad diagonálou je korelační koeficient: +1 znamená, že obě hodnoty rostou spolu, −1 že jedna roste a druhá klesá, kolem 0 vztah chybí; n je počet států s oběma hodnotami. U šikmých ukazatelů (např. HDP) se osa i koeficient počítají logaritmicky. Korelace neznamená příčinu.', 'Each small chart below the diagonal compares two indicators: a dot is a country, the horizontal axis belongs to the indicator in the column and the vertical axis to the indicator in the row. The diagonal holds the name of the indicator and a histogram of its values. Above the diagonal is the correlation coefficient: +1 means that both values rise together, −1 that one rises as the other falls, and around 0 there is no relationship; n is the number of countries with both values. For skewed indicators (such as GDP) the axis and the coefficient are logarithmic. Correlation does not mean causation.')
  });
})();
