'use strict';

// Mapy srovnávající roky (rodina map v pohledu #mapa):
//   mapa-dva-roky   dvě mapy vedle sebe (na mobilu pod sebou), společná stupnice,
//                   sladěné přiblížení a společné zvýraznění státu
//   mapa-zmena      jedna mapa změny B − A (p. b. / jednotky, nebo relativně v %),
//                   divergentní stupnice se středem v nule
//   mapa-po-letech  malé násobky: mini mapa za každý rok, společná stupnice všech let
// Volby v adrese: roky-a, roky-b (roky A a B), vyrez (sdílený s typem Mapa),
// roky-stupnice=kvantily, zmena-mira=relativni, zmena-barvy=pokles-modre (výchozí: růst červeně)|rust-modre.
// Stavební kameny (podklad, výřezy, stupnice, plátno) jsou z grafy/mapa-zaklad.js.
(() => {
  const S = StatGrafy, M = StatGrafy.mapa;
  const {L, locale, mnozne} = StatJazyk;
  const el = S.html;
  const MALE = new Set(['MT', 'LU', 'SG', 'BH', 'MU', 'MV', 'CY']);
  const procentni = (item) => !item.unit || item.unit.startsWith('%');
  const jednotkaZmeny = (item) => procentni(item) ? L('p. b.', 'pp') : item.unit;
  const kratke = new Intl.NumberFormat(locale, {maximumSignificantDigits:3});
  const kompaktni = new Intl.NumberFormat(locale, {maximumSignificantDigits:3, notation:'compact'});
  const cislo = (v) => (Math.abs(v) >= 10000 ? kompaktni.format(v) : kratke.format(v)).replace('-', '−');
  const znamenko = (v) => v == null ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '±') + cislo(Math.abs(v));
  const statu = (n) => n + ' ' + mnozne(n, ['stát', 'státy', 'států'], ['country', 'countries']);
  const zniceniPanelu = new WeakMap();

  // ---------- Data všech let ----------
  function pripravData(ctx) {
    const series = ctx.series || new Map();
    const roky = [...new Set([...(ctx.years || []), ...series.keys()])]
      .filter((r) => series.get(r)?.available?.length).sort((a, b) => Number(a) - Number(b));
    const podleRoku = new Map(roky.map((r) => [r, new Map(series.get(r).rows.map((e) => [e.country.code, e]))]));
    const pokryti = (r) => series.get(r)?.available.length || 0;
    const max = Math.max(0, ...roky.map(pokryti));
    const dobre = roky.filter((r) => pokryti(r) >= max * .8);
    const zaznam = (rok, kod) => podleRoku.get(rok)?.get(kod) || null;
    const hodnota = (rok, kod) => { const v = zaznam(rok, kod)?.value; return Number.isFinite(v) ? v : null; };
    const staty = new Map();
    for (const radky of podleRoku.values()) for (const e of radky.values()) staty.set(e.country.code, e.country);
    const vybrane = new Set([...staty.keys()].filter((k) => ctx.visible.has(k)));
    return {roky, dobre, pokryti, max, zaznam, hodnota, staty, vybrane};
  }
  function zvolRoky(params, d) {
    const a = d.roky.includes(params.get('roky-a')) ? params.get('roky-a') : d.dobre[0] ?? d.roky[0];
    const b = d.roky.includes(params.get('roky-b')) ? params.get('roky-b') : d.dobre.at(-1) ?? d.roky.at(-1);
    return {a, b};
  }
  // Výřez: z adresy, jinak Evropa, když většina států s údajem leží v Evropě, jinak Svět.
  function zvolVyrez(params, d, rok) {
    if (M.vyrezy[params.get('vyrez')]) return params.get('vyrez');
    const kody = [...d.vybrane].filter((k) => d.hodnota(rok, k) != null);
    return kody.length && kody.filter((k) => S.oblast(k) === 'evropa').length / kody.length > .5 ? 'evropa' : 'svet';
  }
  const vyrezNav = (vyrez, href) => S.prepinac(L('Výřez', 'Area'), 'vyrez', Object.entries(M.vyrezy).map(([k, v]) => [k, v.nazev]), vyrez, href, {'mapa-pohled':null});
  const vyberRoku = (nazev, klic, d, rok, href) => S.vyber(nazev, klic,
    d.roky.map((r) => [r, r + (d.dobre.includes(r) ? '' : ' · ' + d.pokryti(r) + L(' států', d.pokryti(r) === 1 ? ' country' : ' countries'))]), rok, href);

  // Stupnice přes více let: spojitá s oříznutím 2 % krajních hodnot, nebo pět kvantilových tříd.
  function stupniceLet(hodnoty, typ) {
    const s = hodnoty.filter(Number.isFinite).sort((a, b) => a - b);
    if (!s.length) return null;
    if (typ === 'kvantily') return {skala:M.stupnice(s, {typ:'kvantily', tridy:5}), dole:false, nahore:false};
    const lo = s.length >= 30 ? S.kvantil(s, .02) : s[0], hi = s.length >= 30 ? S.kvantil(s, .98) : s.at(-1);
    const skala = M.stupnice(lo === hi ? [lo - 1, hi + 1] : [lo, hi], {typ:'spojita', stred:lo < 0 && hi > 0 ? 0 : null});
    return {skala, dole:lo > s[0], nahore:hi < s.at(-1)};
  }

  // ---------- Státy na plátně ----------
  // Vytvoří tvary všech států; vybrané dostanou odkaz (nebo skupinu) s data-kod.
  // Vrátí Map kód → {f, prvky:[a|g], tvary:[path|circle]}.
  // fokus: státy jsou v pořadí Tabu jednou zastávkou s putovním tabindexem (M.putovniFokus);
  // vychozi = kód státu, který ji dostane jako první.
  function kresliStaty(platno, data, {vybrane, sledovane = vybrane, odkaz = null, polomer = 4.5, fokus = true, vychozi = null}) {
    const prvky = new Map(), tecky = [];
    const obal = (kod) => odkaz ? S.svg('a', {href:odkaz(kod), 'data-kod':kod, 'data-geo':kod, tabindex:'-1'}) : S.svg('g', {'data-kod':kod});
    for (const f of data.features) {
      const tvar = f.path ? S.svg('path', {class:'mapa-stat', d:f.path, 'fill-rule':'evenodd'}) : null;
      if (!vybrane.has(f.code)) {
        // mapa-mimo: vyřazený filtry; mapa-nesledovano: území, pro které data nejsou (jako grafy/mapa.js)
        if (tvar) { tvar.classList.add(sledovane.has(f.code) ? 'mapa-mimo' : 'mapa-nesledovano'); platno.zeme.append(tvar); }
        continue;
      }
      const z = {f, prvky:[], tvary:[]};
      if (tvar) {
        const a = obal(f.code);
        a.append(tvar); platno.zeme.append(a);
        z.prvky.push(a); z.tvary.push(tvar);
      }
      if (!f.path || MALE.has(f.code)) {
        const a = obal(f.code);
        const c = S.svg('circle', {class:'mapa-tecka'});
        a.append(c); platno.body.append(a);
        z.prvky.push(a); z.tvary.push(c);
        tecky.push({c, bod:f.point, tecka:M.tecka(data, f, polomer)});
      }
      prvky.set(f.code, z);
    }
    const umistiTecky = () => {
      const {k} = platno.t;
      for (const {c, bod, tecka} of tecky) {
        const [x, y] = platno.geoNaObraz(bod);
        c.setAttribute('cx', x.toFixed(1)); c.setAttribute('cy', y.toFixed(1));
        const {r, klik} = tecka(k);
        c.setAttribute('r', r.toFixed(1)); c.setAttribute('pointer-events', klik ? 'auto' : 'none');
      }
    };
    platno.onUmisteni(umistiTecky);
    umistiTecky();
    if (odkaz && fokus) M.putovniFokus(platno.obal, platno.svg, {vychozi});
    return prvky;
  }
  function obarvi(z, barva) { for (const t of z.tvary) t.setAttribute('fill', barva); }
  function oznac(prvky, kod, trida, ano) { for (const a of prvky.get(kod)?.prvky || []) a.classList.toggle(trida, ano); }
  function vyznacVybrane(prvky, ctx) {
    oznac(prvky, ctx.primary?.country?.code, 'mapa-prvni', true);
    if (ctx.peer?.code) oznac(prvky, ctx.peer.code, 'mapa-druhy', true);
  }
  const odkazStatu = (ctx, href, rok) => (kod) =>
    href({porovnat:kod === ctx.primary?.country?.code ? ctx.peer?.code : kod, ...(rok ? {rok:String(rok)} : {})});

  // Souřadnice středu státu vůči kontejneru bubliny (pro bublinu při fokusu klávesnicí).
  function bodVKontejneru(platno, kod, prvky, kontejner) {
    const z = prvky.get(kod);
    if (!z) return null;
    const [x, y] = platno.geoNaObraz(z.f.point);
    const bx = platno.svg.getBoundingClientRect(), kb = kontejner.getBoundingClientRect(), m = bx.width / platno.W;
    return [bx.left - kb.left + x * m, bx.top - kb.top + y * m];
  }

  // ---------- Legendy ----------
  // Vzorky „Mimo výběr“ a „Nesledovaný stát“ jen u území, která jsou na mapách v `plocha`.
  function pata(legenda, plocha) {
    const p = el('div', 'mapa-pata');
    p.append(el('span', 'mapa-klic-chybi', L('Bez údaje', 'No data')));
    if (plocha.querySelector('.mapa-mimo')) p.append(el('span', 'mapa-klic-mimo', L('Mimo výběr', 'Not in selection')));
    if (plocha.querySelector('.mapa-nesledovano')) p.append(el('span', 'mapa-klic-nesledovano', L('Nesledovaný stát', 'Not covered')));
    const ne = document.createElement('a');
    ne.href = 'https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries-2/';
    ne.textContent = L('Podklad · Natural Earth', 'Base map · Natural Earth');
    p.append(ne);
    legenda.append(p);
  }
  // Spojitý pruh nebo třídy; znacky = [[hodnota, popisek], …]
  function legendaStupnice(legenda, {skala, dole, nahore}, nazev, {znacky, pocty} = {}) {
    if (skala.tridy) {
      const seznam = el('div', 'mapa-tridy');
      seznam.setAttribute('role', 'list');
      seznam.setAttribute('aria-label', nazev);
      skala.tridy.forEach((tr, i) => {
        const s = el('span', 'mapa-trida mroky-trida');
        s.setAttribute('role', 'listitem');
        const vzor = el('i', 'mapa-vzor'); vzor.style.background = tr.barva;
        s.append(vzor, el('span', '', cislo(tr.od) + ' – ' + cislo(tr.do)));
        if (pocty) s.append(el('small', '', pocty[i] + '×'));
        seznam.append(s);
      });
      legenda.append(el('span', 'mapa-klic-nazev', nazev), seznam);
      return;
    }
    const klic = el('div', 'mapa-spojita');
    const pruh = el('div', 'mapa-pruh mroky-pruh');
    const {min, max} = skala;
    pruh.style.background = 'linear-gradient(90deg,' + Array.from({length:11}, (_, i) =>
      skala.barva(min + (max - min) * i / 10) + ' ' + i * 10 + '%').join(',') + ')';
    pruh.setAttribute('role', 'img');
    // Prostřední značka jen tam, kde se nepřekryje s krajními.
    const stred = skala.divergentni ? skala.stred : (min + max) / 2, pomer = (stred - min) / ((max - min) || 1);
    const body = znacky || (pomer > .15 && pomer < .85 ? [[min], [stred], [max]] : [[min], [max]]);
    const texty = body.map(([v, popisek], i) => popisek ?? ((i === 0 && dole ? '≤ ' : i === body.length - 1 && nahore ? '≥ ' : '') + cislo(v)));
    pruh.setAttribute('aria-label', nazev + ': ' + texty.join(', '));
    const rada = el('div', 'mapa-znacky');
    body.forEach(([v], i) => {
      const s = el('span', '', texty[i]);
      s.style.left = (v - min) / ((max - min) || 1) * 100 + '%';
      rada.append(s);
    });
    klic.append(el('span', 'mapa-klic-nazev', nazev), pruh, rada);
    legenda.append(klic);
  }

  // ---------- Společná kostra kreslení ----------
  // Zruší předchozí kreslení v panelu, připraví data, nahraje podklad. Vrátí null, když nelze kreslit.
  async function zacni(panel, ctx, nadpis, {minRoku = 2} = {}) {
    zniceniPanelu.get(panel)?.();
    zniceniPanelu.delete(panel);
    const d = pripravData(ctx);
    if (d.roky.length < minRoku) {
      ctx.heading(nadpis, ctx.item.name);
      panel.append(el('p', 'mroky-prazdno', L('Ukazatel nemá údaje za více let, srovnání let proto nelze zobrazit.', 'The indicator has no data for more than one year, so years cannot be compared.')));
      return null;
    }
    return d;
  }
  async function podklad(panel, plocha, ctx, znovu) {
    plocha.textContent = L('Načítání mapy…', 'Loading map…');
    let data;
    try { data = await M.nactiPodklad(); }
    catch {
      if (!plocha.isConnected) return null;
      const b = el('button', 'visual-download', L('Načíst znovu', 'Try again'));
      b.type = 'button';
      b.onclick = () => { panel.replaceChildren(); Promise.resolve(znovu(panel, ctx)).then(() => S.nastroje(panel)); };
      plocha.replaceChildren(el('p', '', L('Mapový podklad se nepodařilo načíst.', 'The base map could not be loaded.')), b);
      return null;
    }
    if (!plocha.isConnected) return null;
    M.doplnVyrezy(data);
    plocha.replaceChildren();
    return data;
  }
  // Úklid a překreslení při výrazné změně šířky plochy.
  function hlidej(panel, plocha, W, dalsi = () => {}) {
    let sledovac = null, znicena = false;
    const znic = () => {
      if (znicena) return;
      znicena = true;
      sledovac?.disconnect();
      dalsi();
      if (zniceniPanelu.get(panel) === znic) zniceniPanelu.delete(panel);
    };
    zniceniPanelu.set(panel, znic);
    if (typeof ResizeObserver === 'function') {
      sledovac = new ResizeObserver(() => {
        if (!plocha.isConnected) { znic(); return; }
        const w = plocha.clientWidth;
        if (w && Math.abs(w - W) > 40) { znic(); S.prekresli(); }
      });
      sledovac.observe(plocha);
    }
    return znic;
  }
  // ---------- Velikost map vedle sebe ----------
  // Výřez Svět bez prázdného západního Pacifiku, aby pevnina vyplnila mapu. Celý zůstane, když tam leží sledovaný stát.
  const ZAPAD = 66;
  function vyrezMapy(vyrez, data, staty) {
    const box = M.vyrezy[vyrez].box;
    if (vyrez !== 'svet' || data.features.some((f) => staty.has(f.code) && f.point[0] < ZAPAD)) return box;
    return [ZAPAD, box[1], box[0] + box[2] - ZAPAD, box[3]];
  }
  // Výška pro mapy na celé obrazovce (pod plochou zbude místo na legendu), jinak null.
  const LEGENDA = 92;
  const vyskaCele = (panel, plocha) => document.fullscreenElement?.contains(panel) ?
    innerHeight - plocha.getBoundingClientRect().top - LEGENDA : null;
  // Mřížka pro n map s poměrem stran `pomer`: {sloupcu, W, H}. Na stránce mají mapy všech výřezů podobnou plochu
  // a stránka se posouvá; na celé obrazovce je počet sloupců takový, aby se všechny vešly a byly co největší.
  function mrizkaMap({n, Wp, pomer, mezeraX, mezeraY, popisek, vyska}) {
    const sirka = (s) => Math.floor((Wp - mezeraX * (s - 1)) / s);
    const nejmensi = 276 * Math.sqrt(pomer);
    if (vyska) {
      let nej = null;
      for (let s = 1; s <= n; s += 1) {
        const radku = Math.ceil(n / s);
        const H = Math.floor(Math.min(sirka(s) / pomer, (vyska - mezeraY * (radku - 1)) / radku - popisek));
        if (!nej || H > nej.H) nej = {sloupcu:s, H};
      }
      // Mapa vyplní celý sloupec; co je nad poměr výřezu, ukáže okolí.
      if (nej.H * pomer >= Math.min(Wp, nejmensi * .8)) return {...nej, W:sirka(nej.sloupcu)};
    }
    const sloupcu = Wp < 560 ? (pomer < 1 ? Math.min(2, n) : 1) :
      Math.min(n, Math.max(Wp < 640 ? 1 : 2, Math.floor((Wp + mezeraX) / (nejmensi + mezeraX))));
    return {sloupcu, W:sirka(sloupcu), H:Math.round(Math.min(sirka(sloupcu) / pomer, Math.max(240, innerHeight * .8)))};
  }
  const sirkaPlochy = (plocha, panel) => Math.max(280, plocha.clientWidth || panel.clientWidth || 600);

  // Obsah bubliny: stát, hodnoty obou let a změna.
  function bublinaDvou(item, d, a, b, kod, deps) {
    const stat = d.staty.get(kod);
    if (!stat) return null;
    const va = d.hodnota(a, kod), vb = d.hodnota(b, kod);
    const box = el('div');
    box.append(el('strong', '', stat.name));
    const radek = (popisek, text) => { box.append(el('small', '', popisek + ' '), el('span', 'mono', text), document.createElement('br')); };
    radek(a, va == null ? L('bez údaje', 'no data') : deps.chartValue(va, item));
    radek(b, vb == null ? L('bez údaje', 'no data') : deps.chartValue(vb, item));
    if (va != null && vb != null) {
      const rel = !procentni(item) && va > 0 ? ' (' + znamenko((vb - va) / va * 100) + L(' %', '%') + ')' : '';
      radek(L('Změna', 'Change'), M.sJednotkou(znamenko(vb - va), jednotkaZmeny(item)) + rel);
    }
    const pozn = [d.zaznam(a, kod)?.value != null && d.zaznam(a, kod)?.note, d.zaznam(b, kod)?.value != null && d.zaznam(b, kod)?.note]
      .filter(Boolean);
    if (pozn.length) box.append(el('small', '', [...new Set(pozn)].join(' · ')));
    return box;
  }
  // Výběr státu mapu překreslí: fokus se vrátí na stejný stát, a s ním i jeho bublina.
  function vratFokus(ctx, {svg}) {
    if (ctx.focusedGeo) svg.querySelector('a[data-geo="' + ctx.focusedGeo + '"]')?.focus({preventScroll:true});
  }
  // Bublina při najetí i fokusu; najed(kod|null) volá při změně státu.
  function pripojBublinu(kontejner, plocha, obsah, najed) {
    const bublina = S.bublina(kontejner);
    let najety = null;
    const nastav = (kod) => { if (kod !== najety) { najety = kod; najed(kod); } };
    for (const {platno, prvky} of plocha) {
      const svg = platno.svg;
      platno.onTah(() => bublina.skryj());
      svg.addEventListener('pointerover', (ev) => {
        if (platno.tahne() && platno.tazeno()) return;
        const a = ev.target.closest('[data-kod]');
        nastav(a?.dataset.kod ?? null);
        const o = a && obsah(a.dataset.kod);
        if (o) bublina.ukazU(o, ev); else bublina.skryj();
      });
      svg.addEventListener('pointermove', (ev) => {
        if (platno.tazeno() || ev.pointerType === 'touch') return;
        const a = ev.target.closest('[data-kod]');
        const o = a && obsah(a.dataset.kod);
        if (o) bublina.ukazU(o, ev);
      });
      svg.addEventListener('pointerleave', () => { bublina.skryj(); nastav(null); });
      svg.addEventListener('focusin', (ev) => {
        const a = ev.target.closest('[data-kod]');
        if (!a) return;
        nastav(a.dataset.kod);
        const bod = bodVKontejneru(platno, a.dataset.kod, prvky, kontejner), o = obsah(a.dataset.kod);
        if (bod && o) bublina.ukaz(o, bod[0], bod[1]);
      });
      svg.addEventListener('focusout', () => { bublina.skryj(); nastav(null); });
    }
    return bublina;
  }

  // ---------- 1. Dva roky ----------
  let mapaSFokusem = 0;
  async function kresliDvaRoky(panel, ctx) {
    const {params, item, deps} = ctx, href = deps.href;
    const d = await zacni(panel, ctx, L('Mapa · dva roky', 'Map · two years'));
    if (!d) return;
    const {a, b} = zvolRoky(params, d);
    const vyrez = zvolVyrez(params, d, b);
    const typStupnice = params.get('roky-stupnice') === 'kvantily' ? 'kvantily' : 'spojita';
    const jednotka = item.unit || '%';
    ctx.heading(L('Mapa · dva roky', 'Map · two years'), [item.name, jednotka, a + L(' a ', ' and ') + b].join(' · '));
    panel.append(S.lista(vyberRoku(L('Rok A', 'Year A'), 'roky-a', d, a, href), vyberRoku(L('Rok B', 'Year B'), 'roky-b', d, b, href), vyrezNav(vyrez, href),
      S.prepinac(L('Stupnice', 'Scale'), 'roky-stupnice', [[null, L('Spojitá', 'Continuous')], ['kvantily', L('Kvantily', 'Quantiles')]], typStupnice === 'kvantily' ? 'kvantily' : null, href)));

    const plocha = el('div', 'mroky-plocha');
    const legenda = el('div', 'mapa-legenda');
    panel.append(plocha, legenda);
    const data = await podklad(panel, plocha, ctx, kresliDvaRoky);
    if (!data) return;

    const kody = [...d.vybrane];
    const hodnotyA = kody.map((k) => d.hodnota(a, k)), hodnotyB = kody.map((k) => d.hodnota(b, k));
    const stup = stupniceLet([...hodnotyA, ...hodnotyB], typStupnice);

    const Wp = sirkaPlochy(plocha, panel), mezera = 14;
    const box = vyrezMapy(vyrez, data, d.staty), cela = Wp >= 680 ? vyskaCele(panel, plocha) : null;
    // Na celé obrazovce vedle sebe, nebo pod sebou podle toho, kdy jsou mapy větší.
    const vedle = Wp >= 680 && (!cela || mrizkaMap({n:2, Wp, pomer:box[2] / box[3], mezeraX:mezera, mezeraY:mezera, popisek:34, vyska:cela}).sloupcu === 2);
    const W = vedle ? Math.floor((Wp - mezera) / 2) : Wp;
    const strop = cela ? Math.max(200, vedle ? cela - 34 : (cela - mezera) / 2 - 34) : vedle ? Math.max(440, innerHeight * .7) : 330;
    const H = Math.round(Math.min(strop, Math.max(vedle ? 200 : 160, W * box[3] / box[2])));
    const dvojice = el('div', 'mroky-dvojice' + (vedle ? ' je-vedle' : ''));
    plocha.append(dvojice);

    const mapy = [a, b].map((rok, i) => {
      const platno = M.platno({W, H, box, svet:data.world, predpona:'mapa',
        popis:item.name + ' · ' + rok + L(' · mapa ', ' · map: ') + M.vyrezy[vyrez].nazev,
        popisObalu:L('Mapa roku ' + rok + ' · šipky posouvají, + a − přibližují, 0 vrátí výřez (obě mapy společně)',
          'Map for ' + rok + ' · arrow keys move, + and − zoom, 0 resets the view (both maps together)'),
        pamet:{skupina:'mapa-roky', klic:[vyrez, W, H].join('|')}});
      const prvky = kresliStaty(platno, data, {vybrane:d.vybrane, sledovane:d.staty, odkaz:odkazStatu(ctx, href), fokus:i === 0,
        vychozi:ctx.focusedGeo || ctx.primary?.country?.code});
      vyznacVybrane(prvky, ctx);
      let s = 0;
      for (const [kod, z] of prvky) {
        const v = d.hodnota(rok, kod);
        obarvi(z, v == null || !stup ? platno.bezUdaje : stup.skala.barva(v));
        if (v != null) s += 1;
        for (const p of z.prvky) {
          p.classList.toggle('mapa-chybi', v == null);
          p.setAttribute('aria-label', d.staty.get(kod).name + ' · ' + rok + ' · ' + (v == null ? L('bez údaje', 'no data') : deps.chartValue(v, item)));
        }
      }
      const fig = el('figure', 'mroky-mapa');
      const popisek = el('figcaption', 'mroky-titulek');
      popisek.append(el('span', 'mroky-rok', rok), el('span', 'mroky-pocet', (i ? L('Rok B', 'Year B') : L('Rok A', 'Year A')) + ' · ' + statu(s) + L(' s údajem', ' with data')));
      fig.append(popisek, platno.obal);
      dvojice.append(fig);
      return {rok, platno, prvky};
    });

    // Sladěné přiblížení a posun obou map.
    let ladim = false;
    for (const m of mapy) {
      m.platno.onUmisteni((t) => {
        if (ladim) return;
        ladim = true;
        for (const jina of mapy) if (jina !== m) jina.platno.nastavPohled(t);
        ladim = false;
      });
    }
    mapy[1].platno.nastavPohled(mapy[0].platno.t);
    // Která z obou map má fokus (klepnutí do druhé mapy ho po překreslení vrátí do ní).
    mapy.forEach((m, i) => m.platno.svg.addEventListener('focusin', () => { mapaSFokusem = i; }));

    // Společné zvýraznění státu a bublina s oběma hodnotami.
    const bublina = pripojBublinu(dvojice, mapy, (kod) => bublinaDvou(item, d, a, b, kod, deps), (kod) => {
      for (const m of mapy) {
        m.platno.svg.classList.toggle('mroky-najeto', Boolean(kod));
        for (const z of m.prvky.values()) for (const p of z.prvky) p.classList.toggle('je-najety', p.dataset.kod === kod);
      }
    });
    vratFokus(ctx, mapy[mapaSFokusem].platno);

    if (stup) {
      const pocty = stup.skala.tridy ? stup.skala.tridy.map(() => 0) : null;
      if (pocty) for (const v of [...hodnotyA, ...hodnotyB]) if (v != null) pocty[stup.skala.trida(v)] += 1;
      legendaStupnice(legenda, stup, (typStupnice === 'kvantily' ? L('Kvantilové třídy obou let', 'Quantile classes for both years') : L('Společná stupnice obou let', 'Common scale for both years')) + ' · ' + jednotka,
        {pocty});
    } else legenda.append(el('p', 'mapa-prazdno', L('Ve výběru nejsou státy s údajem za zvolené roky.', 'There are no countries with data for the selected years in the selection.')));
    pata(legenda, plocha);

    const csv = [[L('Kód státu', 'Country code'), L('Stát', 'Country'), item.name + ' ' + a, item.name + ' ' + b, L('Změna ', 'Change ') + b + ' − ' + a,
      L('Jednotka', 'Unit'), L('Jednotka změny', 'Unit of change')]];
    for (const kod of kody) {
      const va = d.hodnota(a, kod), vb = d.hodnota(b, kod);
      csv.push([kod, d.staty.get(kod).name, va ?? '', vb ?? '', va != null && vb != null ? Number((vb - va).toPrecision(12)) : '', jednotka, jednotkaZmeny(item)]);
    }
    ctx.csvButton(csv, [L('mapa-dva-roky', 'map-two-years'), item.code, a, b].join('-'));
    hlidej(panel, plocha, Wp, () => bublina.skryj());
  }

  // ---------- 2. Změna ----------
  async function kresliZmenu(panel, ctx) {
    const {params, item, deps} = ctx, href = deps.href;
    const d = await zacni(panel, ctx, L('Mapa změny', 'Change map'));
    if (!d) return;
    const {a, b} = zvolRoky(params, d);
    const vyrez = zvolVyrez(params, d, b);
    const lzeRelativne = !procentni(item);
    const relativni = lzeRelativne && params.get('zmena-mira') === 'relativni';
    const volbaBarev = ['rust-modre', 'pokles-modre'].includes(params.get('zmena-barvy')) ? params.get('zmena-barvy') : 'pokles-modre';
    const obracene = volbaBarev === 'rust-modre';
    const jednotka = relativni ? '%' : jednotkaZmeny(item);
    const rozdil = (kod) => {
      const va = d.hodnota(a, kod), vb = d.hodnota(b, kod);
      if (va == null || vb == null) return null;
      if (relativni) return va > 0 ? (vb - va) / va * 100 : null;
      return vb - va;
    };
    ctx.heading(L('Mapa změny', 'Change map'), [item.name, (relativni ? L('relativní změna v %', 'relative change in %') : L('změna v ', 'change in ') + jednotka), b + ' − ' + a].join(' · '));
    const ovladani = [vyberRoku(L('Od roku (A)', 'From year (A)'), 'roky-a', d, a, href), vyberRoku(L('Do roku (B)', 'To year (B)'), 'roky-b', d, b, href)];
    if (lzeRelativne) ovladani.push(S.prepinac(L('Míra', 'Measure'), 'zmena-mira', [[null, L('Rozdíl v jednotkách', 'Difference in units')], ['relativni', L('Relativně v %', 'Relative in %')]],
      relativni ? 'relativni' : null, href));
    ovladani.push(S.prepinac(L('Barvy', 'Colours'), 'zmena-barvy', [['pokles-modre', L('Růst červeně', 'Increase in red')], ['rust-modre', L('Růst modře', 'Increase in blue')]], volbaBarev, href));
    panel.append(S.lista(...ovladani), S.lista(vyrezNav(vyrez, href)));

    const souhrn = el('p', 'mroky-souhrn');
    const plocha = el('div', 'mapa-plocha mroky-zmena');
    const legenda = el('div', 'mapa-legenda');
    panel.append(souhrn, plocha, legenda);
    const data = await podklad(panel, plocha, ctx, kresliZmenu);
    if (!data) return;

    const kody = [...d.vybrane];
    const zmeny = new Map(kody.map((k) => [k, rozdil(k)]));
    const platne = [...zmeny.values()].filter((v) => v != null);
    const abs = platne.map(Math.abs).sort((x, y) => x - y);
    const m = Number(((abs.length >= 20 ? S.kvantil(abs, .95) : abs.at(-1)) || 1).toPrecision(2));
    const skala = M.stupnice([-m, m], {typ:'spojita', stred:0, obracene});

    const W = sirkaPlochy(plocha, panel), box = M.vyrezy[vyrez].box;
    const rezim = ctx.rezim === 'pohled' && W >= 600 ? 'pohled' : 'graf';
    const H = M.vyskaMapy({W, box, plocha, panel, rezim});
    const platno = M.platno({W, H, box, svet:data.world, predpona:'mapa',
      popis:item.name + L(' · změna ', ' · change ') + a + '–' + b + L(' · mapa ', ' · map: ') + M.vyrezy[vyrez].nazev,
      pamet:{skupina:'mapa-zmena', klic:[vyrez, W, H].join('|')}});
    const prvky = kresliStaty(platno, data, {vybrane:d.vybrane, sledovane:d.staty, odkaz:odkazStatu(ctx, href, b),
      vychozi:ctx.focusedGeo || ctx.primary?.country?.code});
    vyznacVybrane(prvky, ctx);
    for (const [kod, z] of prvky) {
      const v = zmeny.get(kod);
      obarvi(z, v == null ? platno.bezUdaje : skala.barva(v));
      for (const p of z.prvky) {
        p.classList.toggle('mapa-chybi', v == null);
        p.setAttribute('aria-label', d.staty.get(kod).name + L(' · změna ', ' · change ') + a + '–' + b + ' · ' + (v == null ? L('chybí údaj za některý rok', 'data missing for one of the years') : M.sJednotkou(znamenko(v), jednotka)));
      }
    }
    plocha.append(platno.obal);

    const obsah = (kod) => {
      const box = bublinaDvou(item, d, a, b, kod, deps);
      if (box && relativni && zmeny.get(kod) == null && d.hodnota(a, kod) != null && d.hodnota(b, kod) != null)
        box.append(el('small', '', L('Relativní změnu nelze spočítat (výchozí hodnota není kladná).', 'The relative change cannot be calculated (the starting value is not positive).')));
      if (box && (d.hodnota(a, kod) == null || d.hodnota(b, kod) == null)) box.append(el('small', '', L('Chybí údaj za některý z let.', 'Data are missing for one of the years.')));
      return box;
    };
    const bublina = pripojBublinu(plocha, [{platno, prvky}], obsah, () => {});
    vratFokus(ctx, platno);

    // Souhrn: kolik států rostlo a kolik kleslo, medián změny.
    const rust = platne.filter((v) => v > 0).length, pokles = platne.filter((v) => v < 0).length;
    const med = S.souhrn(platne)?.median;
    souhrn.textContent = platne.length ? L('Růst ', 'Increase in ') + statu(rust) + L(', pokles ', ', decrease in ') + statu(pokles) +
      (platne.length - rust - pokles ? L(', beze změny ', ', no change in ') + (platne.length - rust - pokles) : '') +
      L(' · medián změny ', ' · median change ') + M.sJednotkou(znamenko(med), jednotka) +
      L(' · údaj za oba roky má ' + statu(platne.length) + ' z ' + kody.length, ' · data for both years: ' + platne.length + ' of ' + statu(kody.length)) :
      L('Žádný stát ve výběru nemá údaj za oba roky.', 'No country in the selection has data for both years.');

    const presahuje = abs.length && abs.at(-1) > m;
    legendaStupnice(legenda, {skala, dole:presahuje, nahore:presahuje},
      L('Změna ', 'Change ') + b + ' − ' + a + ' · ' + jednotka + ' · ' + (obracene ? L('růst modře, pokles červeně', 'increase in blue, decrease in red') : L('růst červeně, pokles modře', 'increase in red, decrease in blue')),
      {znacky:[[-m, (presahuje ? '≤ ' : '') + znamenko(-m)], [0, '0'], [m, (presahuje ? '≥ ' : '') + znamenko(m)]]});
    pata(legenda, plocha);

    const csv = [L(['Kód státu', 'Stát', 'Rok A', 'Hodnota A', 'Rok B', 'Hodnota B', 'Jednotka', 'Změna B − A', 'Jednotka změny', 'Relativní změna (%)'],
      ['Country code', 'Country', 'Year A', 'Value A', 'Year B', 'Value B', 'Unit', 'Change B − A', 'Unit of change', 'Relative change (%)'])];
    for (const kod of kody) {
      const va = d.hodnota(a, kod), vb = d.hodnota(b, kod);
      const ok = va != null && vb != null;
      csv.push([kod, d.staty.get(kod).name, a, va ?? '', b, vb ?? '', item.unit || '%', ok ? Number((vb - va).toPrecision(12)) : '', jednotkaZmeny(item),
        ok && va > 0 ? Number(((vb - va) / va * 100).toPrecision(6)) : '']);
    }
    ctx.csvButton(csv, [L('mapa-zmena', 'map-change'), item.code, a, b].join('-'));
    hlidej(panel, plocha, W, () => bublina.skryj());
  }

  // ---------- 3. Po letech ----------
  // Malý graf řady státu do bubliny.
  function krivka(roky, hodnoty, zvyrazneny) {
    const w = 150, h = 40, p = 4;
    const body = roky.map((r, i) => ({r, i, v:hodnoty[i]})).filter((b) => b.v != null);
    const s = S.svg('svg', {width:w, height:h, viewBox:'0 0 ' + w + ' ' + h, class:'mroky-krivka', 'aria-hidden':'true'});
    if (body.length < 1) return s;
    const lo = Math.min(...body.map((b) => b.v)), hi = Math.max(...body.map((b) => b.v));
    const x = (i) => p + i / Math.max(1, roky.length - 1) * (w - 2 * p), y = (v) => h - p - (v - lo) / ((hi - lo) || 1) * (h - 2 * p);
    s.append(S.svg('polyline', {points:body.map((b) => x(b.i).toFixed(1) + ',' + y(b.v).toFixed(1)).join(' '), class:'mroky-krivka-cara'}));
    const z = body.find((b) => b.r === zvyrazneny);
    if (z) s.append(S.svg('circle', {cx:x(z.i), cy:y(z.v), r:3, class:'mroky-krivka-bod'}));
    return s;
  }

  async function kresliPoLetech(panel, ctx) {
    const {params, item, deps} = ctx, href = deps.href;
    const d = await zacni(panel, ctx, L('Mapa po letech', 'Maps by year'));
    if (!d) return;
    // Roky s aspoň polovičním pokrytím (ojedinělé prognózy vynechá).
    const roky = d.roky.filter((r) => d.pokryti(r) >= d.max * .5);
    const vyrez = zvolVyrez(params, d, roky.at(-1));
    const typStupnice = params.get('roky-stupnice') === 'kvantily' ? 'kvantily' : 'spojita';
    const jednotka = item.unit || '%';
    ctx.heading(L('Mapa po letech', 'Maps by year'), [item.name, jednotka, roky[0] + '–' + roky.at(-1)].join(' · '));
    panel.append(S.lista(vyrezNav(vyrez, href),
      S.prepinac(L('Stupnice', 'Scale'), 'roky-stupnice', [[null, L('Spojitá', 'Continuous')], ['kvantily', L('Kvantily', 'Quantiles')]], typStupnice === 'kvantily' ? 'kvantily' : null, href)));
    const plocha = el('div', 'mroky-plocha');
    const legenda = el('div', 'mapa-legenda');
    panel.append(el('p', 'mroky-souhrn', L('Najetím na stát ho zvýrazníš ve všech letech, kliknutím na mapu roku ji otevřeš v pohledu Mapa.', 'Hover over a country to highlight it in all years, click the map for a year to open it in the Map view.')), plocha, legenda);
    const data = await podklad(panel, plocha, ctx, kresliPoLetech);
    if (!data) return;

    const kody = [...d.vybrane];
    const stup = stupniceLet(roky.flatMap((r) => kody.map((k) => d.hodnota(r, k))), typStupnice);

    const Wp = sirkaPlochy(plocha, panel), box = vyrezMapy(vyrez, data, d.staty);
    const {sloupcu, W, H} = mrizkaMap({n:roky.length, Wp, pomer:box[2] / box[3], mezeraX:14, mezeraY:14, popisek:28, vyska:vyskaCele(panel, plocha)});
    const mrizka = el('div', 'mroky-mrizka');
    mrizka.style.setProperty('--sloupcu', sloupcu);
    plocha.append(mrizka);

    const odkazRoku = (rok) => href({zobrazeni:'mapa', typ:'mapa', rok:String(rok)});
    const mini = roky.map((rok) => {
      const platno = M.platno({W, H, box, svet:data.world, predpona:'mapa', priblizeni:false,
        popis:item.name + ' · ' + rok + L(' · mapa ', ' · map: ') + M.vyrezy[vyrez].nazev});
      platno.svg.classList.add('mroky-mini-svg');
      const prvky = kresliStaty(platno, data, {vybrane:d.vybrane, sledovane:d.staty, polomer:3});
      vyznacVybrane(prvky, ctx);
      let s = 0;
      for (const [kod, z] of prvky) {
        const v = d.hodnota(rok, kod);
        obarvi(z, v == null || !stup ? platno.bezUdaje : stup.skala.barva(v));
        if (v != null) s += 1;
      }
      const fig = el('figure', 'mroky-mini');
      fig.dataset.rok = rok;
      const odkaz = document.createElement('a');
      odkaz.className = 'mroky-mini-odkaz';
      odkaz.href = odkazRoku(rok);
      odkaz.append(el('span', 'mroky-rok', rok), el('span', 'mroky-pocet', statu(s)));
      odkaz.setAttribute('aria-label', L('Otevřít mapu roku ', 'Open the map for ') + rok + ' · ' + statu(s) + L(' s údajem', ' with data'));
      if (rok === ctx.year) { fig.classList.add('je-aktualni'); odkaz.setAttribute('aria-current', 'true'); }
      const cap = el('figcaption');
      cap.append(odkaz);
      fig.append(cap, platno.obal);
      platno.svg.addEventListener('click', () => { location.hash = odkazRoku(rok); });
      mrizka.append(fig);
      return {rok, platno, prvky};
    });

    // Společné zvýraznění a bublina s řadou státu.
    const bublina = S.bublina(mrizka);
    let najety = null;
    const zvyrazni = (kod) => {
      if (kod === najety) return;
      najety = kod;
      mrizka.classList.toggle('mroky-najeto', Boolean(kod));
      for (const m of mini) for (const z of m.prvky.values()) for (const p of z.prvky) p.classList.toggle('je-najety', p.dataset.kod === kod);
    };
    const obsah = (kod, rok) => {
      const stat = d.staty.get(kod);
      if (!stat) return null;
      const hodnoty = roky.map((r) => d.hodnota(r, kod));
      const v = d.hodnota(rok, kod);
      const box = el('div');
      box.append(el('strong', '', stat.name), el('small', '', rok + ' '), el('span', 'mono', v == null ? L('bez údaje', 'no data') : deps.chartValue(v, item)),
        document.createElement('br'), krivka(roky, hodnoty, rok), document.createElement('br'));
      const prvni = hodnoty.findIndex((x) => x != null), posledni = hodnoty.findLastIndex((x) => x != null);
      if (prvni >= 0) box.append(el('small', '', roky[prvni] + ' ' + cislo(hodnoty[prvni]) + ' → ' + roky[posledni] + ' ' + cislo(hodnoty[posledni]) +
        (posledni > prvni ? ' (' + M.sJednotkou(znamenko(hodnoty[posledni] - hodnoty[prvni]), jednotkaZmeny(item)) + ')' : '')));
      return box;
    };
    mrizka.addEventListener('pointerover', (ev) => {
      const a = ev.target.closest('[data-kod]'), fig = ev.target.closest('.mroky-mini');
      zvyrazni(a?.dataset.kod ?? null);
      const o = a && fig && obsah(a.dataset.kod, fig.dataset.rok);
      if (o) bublina.ukazU(o, ev); else bublina.skryj();
    });
    mrizka.addEventListener('pointermove', (ev) => {
      if (ev.pointerType === 'touch') return;
      const a = ev.target.closest('[data-kod]'), fig = ev.target.closest('.mroky-mini');
      if (a && fig) { const o = obsah(a.dataset.kod, fig.dataset.rok); if (o) bublina.ukazU(o, ev); }
    });
    mrizka.addEventListener('pointerleave', () => { bublina.skryj(); zvyrazni(null); });

    if (stup) {
      legendaStupnice(legenda, stup, (typStupnice === 'kvantily' ? L('Kvantilové třídy všech let', 'Quantile classes for all years') : L('Společná stupnice všech let', 'Common scale for all years')) + ' · ' + jednotka);
    } else legenda.append(el('p', 'mapa-prazdno', L('Ve výběru nejsou státy s údajem.', 'There are no countries with data in the selection.')));
    pata(legenda, plocha);

    const csv = [[...L(['Kód státu', 'Stát', 'Jednotka'], ['Country code', 'Country', 'Unit']), ...roky]];
    for (const kod of kody) csv.push([kod, d.staty.get(kod).name, jednotka, ...roky.map((r) => d.hodnota(r, kod) ?? '')]);
    ctx.csvButton(csv, [L('mapa-po-letech', 'map-by-year'), item.code, roky[0], roky.at(-1)].join('-'));
    hlidej(panel, plocha, Wp, () => bublina.skryj());
  }

  // ---------- Registrace ----------
  const kdy = ({section, row, time}) => !time && Boolean(section?.indicatorTopic) && Boolean(row?.unit) && section.id !== 'vek' &&
    (row.years?.length ?? 0) > 1;
  S.registruj({
    id:'mapa-dva-roky', rodina:'mapa', nazev:L('Dva roky', 'Two years'), poradi:63, filtr:true, vsechnyRoky:true, kdy, kresli:kresliDvaRoky,
    ikona:'M1 5l3-2 3 2 3-1v10l-3 1-3-2-3 1z M12 5l3-2 3 2 3-1v10l-3 1-3-2-3 1z',
    metoda:L('Dvě mapy ukazují stejný ukazatel ve dvou letech (rok A a rok B, výchozí je nejstarší a nejnovější rok s údaji aspoň u 80 % států). ', 'Two maps show the same indicator in two years (year A and year B, by default the earliest and latest years with data for at least 80% of countries). ') +
      L('Obě mapy mají společnou stupnici spočtenou z hodnot obou let, takže stejná barva znamená stejnou hodnotu. Spojitá stupnice ořízne 2 % nejkrajnějších hodnot (v legendě ≤ a ≥), kvantily dělí hodnoty obou let na pět stejně početných tříd. ', 'Both maps share a scale calculated from the values of both years, so the same colour means the same value. The continuous scale cuts off the 2% most extreme values (≤ and ≥ in the legend), quantiles divide the values of both years into five classes of equal size. ') +
      L('Přiblížení a posun se přenáší mezi mapami, najetím na stát ho zvýrazníš v obou a uvidíš obě hodnoty i změnu. Šrafa znamená chybějící údaj, šedá stát mimo výběr filtrů.', 'Zooming and moving apply to both maps. Hover over a country to highlight it in both and see the two values and the change. Hatching means missing data, grey means a country outside the filter selection.')
  });
  S.registruj({
    id:'mapa-zmena', rodina:'mapa', nazev:L('Změna', 'Change'), poradi:64, filtr:true, vsechnyRoky:true, kdy, kresli:kresliZmenu,
    ikona:'M2 5l5-3 6 3 6-2v11l-6 3-6-3-5 2z M10 6v6 M7 9h6',
    metoda:L('Barva státu ukazuje změnu mezi rokem A a rokem B (B − A). U ukazatelů v procentech je změna v procentních bodech, u ostatních v jednotkách ukazatele; relativní změna v % se počítá jen ze kladné výchozí hodnoty. ', 'The colour of a country shows the change between year A and year B (B − A). For indicators in per cent the change is in percentage points, for others in the units of the indicator. The relative change in % is calculated only from a positive starting value. ') +
      L('Stupnice je divergentní se středem v nule a souměrná: konce odpovídají 95. percentilu absolutních změn, větší změny mají plnou barvu. Červená značí růst a modrá pokles, směr lze přepnout. ', 'The scale is diverging and symmetrical, with zero as the midpoint: its ends correspond to the 95th percentile of absolute changes, and larger changes have the full colour. Red means an increase and blue a decrease, and the direction can be switched. ') +
      L('Šrafa znamená, že chybí údaj aspoň za jeden z obou let. Bublina ukazuje obě hodnoty a změnu.', 'Hatching means that data are missing for at least one of the two years. The tooltip shows both values and the change.')
  });
  S.registruj({
    id:'mapa-po-letech', rodina:'mapa', nazev:L('Po letech', 'By year'), poradi:65, filtr:true, vsechnyRoky:true, kdy, kresli:kresliPoLetech,
    ikona:'M1 2h9v7H1z M12 2h9v7h-9z M1 11h9v7H1z M12 11h9v7h-9z',
    metoda:L('Malé mapy ukazují ukazatel v každém roce s údaji aspoň u poloviny států. Všechny mapy mají jednu stupnici spočtenou ze všech let, takže změna barvy znamená změnu hodnoty. ', 'Small maps show the indicator in every year with data for at least half of the countries. All maps share one scale calculated from all years, so a change of colour means a change of value. ') +
      L('Výchozí výřez je Evropa, když většina států s údajem leží v Evropě, jinak svět. Najetím na stát ho zvýrazníš ve všech mapách a uvidíš jeho vývoj; kliknutím na mapu roku ji otevřeš v hlavní mapě.', 'The default area is Europe if most countries with data are in Europe, otherwise the world. Hover over a country to highlight it in all maps and see its trend. Click the map for a year to open it in the main map.')
  });
})();
