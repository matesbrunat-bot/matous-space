'use strict';

// Export map jako sdílitelné „karty“ (PNG 1600 × 1000 ve dvojnásobném rozlišení, nebo SVG):
// nadpis (ukazatel, rok), mapa v aktuálním přiblížení, legenda (třídy, nebo pruh s minimem
// a maximem, jednotka), řádek zdrojů („Podklad Natural Earth“) a adresa stránky.
// Platí jen pro typy 'mapa' a 'bivariat' (StatGrafy.exportyTypu); ostatní grafy exportují jako dřív.
// Písma DM Sans a IBM Plex Mono se do karty vloží (data: URL); když se nenačtou,
// karta použije systémová písma.
(() => {
  const S = StatGrafy, NS = 'http://www.w3.org/2000/svg';
  const {L, locale, mnozne} = StatJazyk;
  const SIRKA = 1600, VYSKA = 1000, OKRAJ = 56, MERITKO = 2;
  const PISMO = '"DM Sans", system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  const MONO = '"IBM Plex Mono", Consolas, "Courier New", monospace';
  const BARVA = {pozadi:'#f3f8ff', text:'#102d53', tichy:'#304f75', linka:'#c3d5ec', mimo:'#e3ded5', nesledovano:'#edebe6', more:'#e4effa'};

  // svg mapy hodnot → api rozšíření (stav, legenda, ctx); panel bivariátní mapy → ctx
  const mapy = new WeakMap(), kontexty = new WeakMap();
  S.mapa.rozsir({id:'export', poradi:90, init(api) { mapy.set(api.svg, api); }});

  // Bivariátní mapa nemá registr rozšíření: kontext si zapamatujeme obalením jejího kresli().
  const obal = (def) => {
    if (def?.id !== 'bivariat' || def.kresli.kontext) return;
    const kresli = def.kresli;
    def.kresli = (panel, ctx) => { kontexty.set(panel, ctx); return kresli(panel, ctx); };
    def.kresli.kontext = true;
  };
  const registruj = S.registruj;
  S.registruj = (def) => { registruj(def); obal(S.typ(def.id)); };
  obal(S.typ('bivariat'));

  // ---------- Pomocníci ----------
  const svg = (tag, atributy = {}, text) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(atributy)) if (v != null) e.setAttribute(k, v);
    if (text != null) e.textContent = text;
    return e;
  };
  const merak = document.createElement('canvas').getContext('2d');
  const sirkaTextu = (text, pismo) => { merak.font = pismo; return merak.measureText(text).width; };
  // Zalomí text do nejvýš `max` řádků; poslední řádek případně zkrátí výpustkou.
  function zalom(text, sirka, pismo, max = 2) {
    const radky = [];
    let radek = '';
    for (const slovo of String(text).split(/\s+/).filter(Boolean)) {
      const zkus = radek ? radek + ' ' + slovo : slovo;
      if (radek && sirkaTextu(zkus, pismo) > sirka) { radky.push(radek); radek = slovo; } else radek = zkus;
    }
    if (radek) radky.push(radek);
    if (radky.length > max) { radky.length = max; radky[max - 1] += ' …'; }
    radky[radky.length - 1] = zkrat(radky.at(-1) || '', sirka, pismo);
    return radky;
  }
  function zkrat(text, sirka, pismo) {
    if (sirkaTextu(text, pismo) <= sirka) return text;
    let t = text;
    while (t.length > 1 && sirkaTextu(t + '…', pismo) > sirka) t = t.slice(0, -1);
    return t + '…';
  }
  const cisloLegendy = (skala) => {
    const krok = skala ? (skala.max - skala.min) / (skala.tridy?.length || 5) : 1;
    const mista = Math.max(0, Math.min(3, 1 - Math.floor(Math.log10(krok || 1))));
    const f = new Intl.NumberFormat(locale, {maximumFractionDigits:mista});
    return (v) => f.format(v).replace('-', '−');
  };

  // ---------- Vložená písma ----------
  let pisma = null;
  function vlozenaPisma() {
    if (pisma) return pisma;
    const pravidla = [];
    for (const list of document.styleSheets) {
      let seznam;
      try { seznam = list.cssRules; } catch { continue; }
      for (const r of seznam) {
        if (!(r instanceof CSSFontFaceRule)) continue;
        const rodina = r.style.getPropertyValue('font-family').replace(/["']/g, '').trim();
        const url = /url\(["']?([^"')]+)["']?\)/.exec(r.style.getPropertyValue('src'))?.[1];
        if (!['DM Sans', 'IBM Plex Mono'].includes(rodina) || !url) continue;
        pravidla.push({rodina, url:new URL(url, list.href || document.baseURI).href,
          vaha:r.style.getPropertyValue('font-weight') || '400', rozsah:r.style.getPropertyValue('unicode-range')});
      }
    }
    const naData = (url) => fetch(url).then((o) => { if (!o.ok) throw new Error(o.status); return o.blob(); })
      .then((b) => new Promise((hotovo, chyba) => { const fr = new FileReader(); fr.onload = () => hotovo(fr.result); fr.onerror = chyba; fr.readAsDataURL(b); }));
    pisma = Promise.all(pravidla.map((p) => naData(p.url).then((data) =>
      '@font-face{font-family:"' + p.rodina + '";font-weight:' + p.vaha + ';src:url(' + data + ') format("woff2")' +
      (p.rozsah ? ';unicode-range:' + p.rozsah : '') + '}').catch(() => '')))
      .then((css) => css.join('\n'))
      .catch(() => '');
    return pisma;
  }

  // ---------- Zdroje ----------
  function zdroje(ctx, polozky) {
    const db = ctx?.db;
    if (!db) return [];
    const katalog = {...db.sources, ...db.indicators?.sources};
    const staty = db.countries.filter((c) => ctx.visible.has(c.code));
    const klice = new Set();
    for (const item of polozky.filter(Boolean)) {
      for (const c of staty) {
        if (item.topic && typeof countryIndicators !== 'undefined') {
          for (const k of countryIndicators.sourceKeys(c, item, (stat, s) => db.sourceProfiles?.[stat.profile]?.[s.id] || s.source)) klice.add(k);
        } else if (ctx.section) {
          klice.add(db.sourceProfiles?.[c.profile]?.[ctx.section.id] || ctx.section.source);
        }
      }
      if (!staty.length && item.topic) klice.add(item.sourceCode);
    }
    const nazvy = [];
    for (const k of klice) {
      const m = katalog[k];
      if (!m) continue;
      const n = (m.provider || 'Eurostat') + (m.shortName ? ' (' + m.shortName + ')' : '');
      if (!nazvy.includes(n)) nazvy.push(n);
    }
    return nazvy;
  }

  // ---------- Kostra karty ----------
  // Vrátí {koren, defs, y} – y je první volná svislá pozice pod nadpisem.
  function kostra(nadpis, podnadpis) {
    const koren = svg('svg', {xmlns:NS, width:SIRKA, height:VYSKA, viewBox:'0 0 ' + SIRKA + ' ' + VYSKA,
      'font-family':PISMO, role:'img', 'aria-label':nadpis});
    koren.append(svg('title', {}, nadpis));
    const defs = svg('defs');
    koren.append(defs, svg('rect', {width:SIRKA, height:VYSKA, fill:BARVA.pozadi}));
    koren.append(svg('rect', {x:0, y:0, width:SIRKA, height:8, fill:'#173981'}));
    const sirka = SIRKA - 2 * OKRAJ, fNadpis = '700 38px ' + PISMO, fPod = '400 21px ' + PISMO;
    let y = OKRAJ + 22;
    for (const r of zalom(nadpis, sirka, fNadpis, 2)) {
      koren.append(svg('text', {x:OKRAJ, y, fill:BARVA.text, 'font-size':38, 'font-weight':700}, r));
      y += 46;
    }
    if (podnadpis) {
      y -= 6;
      for (const r of zalom(podnadpis, sirka, fPod, 2)) {
        koren.append(svg('text', {x:OKRAJ, y, fill:BARVA.tichy, 'font-size':21}, r));
        y += 28;
      }
    }
    return {koren, defs, y:y + 4};
  }

  function pata(koren, zdrojeNazvy) {
    const sirka = SIRKA - 2 * OKRAJ;
    koren.append(svg('line', {x1:OKRAJ, x2:SIRKA - OKRAJ, y1:VYSKA - 78, y2:VYSKA - 78, stroke:BARVA.linka, 'stroke-width':1}));
    const text = L('Zdroj: ', 'Source: ') + [...zdrojeNazvy, L('Podklad Natural Earth', 'Base map Natural Earth')].join(' · ');
    koren.append(svg('text', {x:OKRAJ, y:VYSKA - 48, fill:BARVA.text, 'font-size':18}, zkrat(text, sirka, '400 18px ' + PISMO)));
    const adresa = zkrat(location.href, sirka, '400 13px ' + MONO);
    koren.append(svg('text', {x:OKRAJ, y:VYSKA - 24, fill:BARVA.tichy, 'font-size':13, 'font-family':MONO}, adresa));
  }

  // Vloží mapu (samostatné svg se styly z obrazovky) do obdélníku; vrátí skutečné umístění.
  // rozsirit: místo prázdných okrajů ukáže kolem aktuálního výřezu víc mapy (při stejném přiblížení)
  // a moře protáhne do celé plochy; jinak se mapa jen vepíše.
  // meze [x0, y0, x1, y1]: obrys celého světa v souřadnicích svg – za něj se výřez nerozšíří.
  function vlozMapu(koren, puvodni, x, y, w, h, {rozsirit = false, more = null, meze = null} = {}) {
    const {text} = S.samostatneSvg(puvodni);
    const vnorene = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
    let [vx, vy, vw, vh] = (puvodni.getAttribute('viewBox') || '0 0 800 500').split(/\s+/).map(Number);
    if (rozsirit) {
      const [mx0, my0, mx1, my1] = meze || [-Infinity, -Infinity, Infinity, Infinity];
      // Rozšíří interval [a, a + d] na délku n kolem středu, ale ne za meze (původní interval zůstane celý).
      const roztahni = (a, d, n, m0, m1) => {
        const lo = Math.min(a, m0), hi = Math.max(a + d, m1);
        n = Math.min(n, hi - lo);
        let z = a - (n - d) / 2;
        z = Math.max(lo, Math.min(hi - n, z));
        return [z, n];
      };
      if (vw / vh > w / h) [vy, vh] = roztahni(vy, vh, vw * h / w, my0, my1);
      else [vx, vw] = roztahni(vx, vw, vh * w / h, mx0, mx1);
      vnorene.setAttribute('viewBox', [vx, vy, vw, vh].map((v) => +v.toFixed(2)).join(' '));
      if (more) vnorene.querySelector('rect[x="-100000"]')?.setAttribute('fill', more);
    }
    const k = Math.min(w / vw, h / vh), sw = vw * k, sh = vh * k;
    const mx = x + (w - sw) / 2, my = y + (h - sh) / 2;
    for (const a of ['class', 'role', 'aria-label']) vnorene.removeAttribute(a);
    vnorene.setAttribute('x', mx); vnorene.setAttribute('y', my);
    vnorene.setAttribute('width', sw); vnorene.setAttribute('height', sh);
    vnorene.querySelector('title')?.remove();
    koren.append(document.importNode(vnorene, true));
    return {x:mx, y:my, w:sw, h:sh, k};
  }

  function srafa(defs) {
    const p = svg('pattern', {id:'karta-bez-udaje', width:6, height:6, patternUnits:'userSpaceOnUse', patternTransform:'rotate(40)'});
    p.append(svg('rect', {width:6, height:6, fill:'#f4f6fb'}), svg('path', {d:'M0 0V6', stroke:'#71839c', 'stroke-width':2.6}));
    defs.append(p);
    return 'url(#karta-bez-udaje)';
  }
  // Vysvětlivky („Bez údaje“, „Nesledovaný stát“, „Mimo výběr“) zarovnané doprava na řádku y.
  function vysvetlivky(koren, defs, y, polozky) {
    let x = SIRKA - OKRAJ;
    for (const [popis, vypln] of polozky.reverse()) {
      const w = sirkaTextu(popis, '400 16px ' + PISMO);
      x -= w;
      koren.append(svg('text', {x, y:y + 14, fill:BARVA.tichy, 'font-size':16}, popis));
      x -= 30;
      koren.append(svg('rect', {x, y, width:22, height:16, fill:vypln === 'srafa' ? srafa(defs) : vypln, stroke:'#9faec0', 'stroke-width':1}));
      x -= 28;
    }
  }

  // ---------- Legenda mapy hodnot ----------
  function legendaMapy(koren, defs, api, y, mapa) {
    const st = api.stav(), skala = st?.skala, item = api.item, jednotka = item.unit || '%';
    const cislo = cisloLegendy(skala);
    const nazevKlice = api.legenda.querySelector('.mapa-klic-nazev')?.textContent || jednotka;
    const kruhy = Boolean(api.legenda.querySelector('.mapa-klic-kruhy'));
    // Barvy podkladu z proměnných grafy/mapa.css; vysvětlivka jen u území, která na mapě opravdu jsou.
    const promenna = (nazev, zaloha) => getComputedStyle(api.svg).getPropertyValue(nazev).trim() || zaloha;
    const je = (trida) => [...api.svg.querySelectorAll('.' + trida)].some((e) => getComputedStyle(e).display !== 'none');
    vysvetlivky(koren, defs, y + 2, [[L('Bez údaje', 'No data'), 'srafa'],
      ...(je('mapa-nesledovano') ? [[L('Nesledovaný stát', 'Not covered'), promenna('--mapa-nesledovano', BARVA.nesledovano)]] : []),
      ...(je('mapa-mimo') ? [[L('Mimo výběr', 'Not in selection'), promenna('--mapa-mimo', BARVA.mimo)]] : [])]);
    const malyText = (x, yy, text, kotva) => svg('text', {x, y:yy, fill:BARVA.tichy, 'font-size':15, 'font-family':MONO, 'text-anchor':kotva}, text);
    if (!skala) {
      koren.append(svg('text', {x:OKRAJ, y:y + 16, fill:BARVA.tichy, 'font-size':17}, L('Ve výběru nejsou státy s dostupným údajem.', 'There are no countries with data in the selection.')));
      return;
    }
    if (kruhy) {
      const maxR = Math.max(10, Math.min(38, Math.min(api.W, api.H) * .075)) * mapa.k;
      const vzorky = st.maxAbs > 0 ? [st.maxAbs, st.maxAbs / 4, st.maxAbs / 25].map((v) => Number(v.toPrecision(2))) : [];
      koren.append(svg('text', {x:OKRAJ, y:y + 14, fill:BARVA.tichy, 'font-size':16}, L('Plocha kruhu odpovídá hodnotě · ', 'The area of the circle shows the value · ') + jednotka));
      const cx = OKRAJ + maxR + 2, dno = y + 34 + 2 * maxR;
      for (const v of vzorky) {
        const r = maxR * Math.sqrt(v / st.maxAbs), cy = dno - r;
        koren.append(svg('circle', {cx, cy, r, fill:'#2357ad', 'fill-opacity':.25, stroke:'#2357ad', 'stroke-width':1.2}));
        koren.append(svg('line', {x1:cx, x2:cx + maxR + 14, y1:cy - r, y2:cy - r, stroke:'#7f99bb', 'stroke-dasharray':'3 3'}));
        koren.append(malyText(cx + maxR + 20, cy - r + 5, api.deps.chartValue(v, item), 'start'));
      }
      return;
    }
    koren.append(svg('text', {x:OKRAJ, y:y + 14, fill:BARVA.tichy, 'font-size':16}, nazevKlice));
    const y0 = y + 30;
    if (skala.tridy) {
      const pismo = '400 15px ' + MONO;
      let x = OKRAJ;
      const pocty = skala.tridy.map(() => 0);
      for (const e of st.viditelne) pocty[skala.trida(e.value)] += 1;
      skala.tridy.forEach((t, i) => {
        const popis = cislo(t.od) + ' – ' + cislo(t.do);
        const w = Math.max(96, sirkaTextu(popis, pismo) + 18);
        koren.append(svg('rect', {x, y:y0, width:w - 8, height:20, fill:t.barva, stroke:'#6f8db3', 'stroke-width':1}));
        koren.append(malyText(x, y0 + 40, popis, 'start'));
        koren.append(svg('text', {x, y:y0 + 60, fill:BARVA.tichy, 'font-size':13, 'font-family':MONO}, pocty[i] + ' ' + mnozne(pocty[i], ['stát', 'státy', 'států'], ['country', 'countries'])));
        x += w;
      });
      return;
    }
    const sirka = 560;
    const prechod = svg('linearGradient', {id:'karta-pruh', x1:0, x2:1, y1:0, y2:0});
    for (let i = 0; i <= 10; i += 1) prechod.append(svg('stop', {offset:i * 10 + '%', 'stop-color':skala.barva(skala.min + (skala.max - skala.min) * i / 10)}));
    defs.append(prechod);
    koren.append(svg('rect', {x:OKRAJ, y:y0, width:sirka, height:20, fill:'url(#karta-pruh)', stroke:'#7295bb', 'stroke-width':1}));
    const vzorky = skala.vzorky.map((v) => [v, v === skala.min ? 'start' : v === skala.max ? 'end' : 'middle']);
    for (const [v, kotva] of vzorky) {
      const x = OKRAJ + (v - skala.min) / ((skala.max - skala.min) || 1) * sirka;
      koren.append(svg('line', {x1:x, x2:x, y1:y0 + 20, y2:y0 + 26, stroke:'#7295bb'}));
      koren.append(malyText(x, y0 + 44, (kotva === 'start' && skala.dole ? '≤ ' : kotva === 'end' && skala.nahore ? '≥ ' : '') + cislo(v), kotva));
    }
    koren.append(svg('text', {x:OKRAJ + sirka + 16, y:y0 + 16, fill:BARVA.tichy, 'font-size':15, 'font-family':MONO},
      S.mapa.sJednotkou('min ' + cislo(skala.krajni[0]) + ' · max ' + cislo(skala.krajni[1]), jednotka)));
  }

  // ---------- Popis výběru ----------
  function popisVyberu(params) {
    const skupina = params?.get('poradi-uzemi');
    const nazev = skupina && (S.skupiny?.nazvy[skupina] || skupina);
    const dalsi = ['hledat', 'udaje', 'od', 'do'].some((k) => params?.get('poradi-' + k));
    return [nazev ? L('Skupina ', 'Group: ') + nazev : '', dalsi ? L('státy podle filtru', 'filtered countries') : ''].filter(Boolean).join(', ');
  }

  // ---------- Karty ----------
  const MISTO_LEGENDY = 118, MISTO_PATY = 96;
  function kartaMapy(api) {
    const {item, ctx, params} = api;
    const st = api.stav(), rok = api.rok();
    const vyrez = S.mapa.vyrezy[api.vyrez]?.nazev;
    const pod = [String(rok), item.unit || '%', popisVyberu(params), vyrez && api.vyrez !== 'svet' ? L('výřez ', 'area: ') + vyrez : '',
      st ? L('údaj má ', 'data for ') + st.viditelne.length + ' ' + mnozne(st.viditelne.length, ['stát', 'státy', 'států'], ['country', 'countries']) : '']
      .filter(Boolean).join(' · ');
    const {koren, defs, y} = kostra(item.name + ' · ' + rok, pod);
    // Kruhy v legendě mají stejné měřítko jako na mapě: podle odhadu zvětšení jim nech místo.
    const kruhy = Boolean(api.legenda.querySelector('.mapa-klic-kruhy'));
    const maxR = Math.max(10, Math.min(38, Math.min(api.W, api.H) * .075)) * (SIRKA - 2 * OKRAJ) / api.W;
    const mistoLegendy = kruhy ? Math.max(MISTO_LEGENDY, 2 * maxR + 50) : MISTO_LEGENDY;
    const vyskaMapy = VYSKA - MISTO_PATY - mistoLegendy - y - 14;
    const more = getComputedStyle(api.svg.querySelector('.mapa-more') || api.svg).fill;
    const svet = S.mapa.vyrezy.svet.box, g = api.platno.geoNaObraz;
    const meze = svet ? [...g([svet[0], svet[1]]), ...g([svet[0] + svet[2], svet[1] + svet[3]])] : null;
    const mapa = vlozMapu(koren, api.svg, OKRAJ, y + 6, SIRKA - 2 * OKRAJ, vyskaMapy,
      {rozsirit:true, more:more && more.startsWith('rgb') ? more : BARVA.more, meze});
    koren.append(svg('rect', {x:mapa.x, y:mapa.y, width:mapa.w, height:mapa.h, fill:'none', stroke:BARVA.linka, 'stroke-width':1}));
    legendaMapy(koren, defs, api, mapa.y + mapa.h + 22, mapa);
    pata(koren, zdroje(ctx, [item]));
    return koren;
  }

  function kartaBivariatu(s, ram) {
    const ctx = kontexty.get(ram);
    const titulek = ram.querySelector('.visual-caption')?.textContent || ram.querySelector('.visual-heading h3')?.textContent || L('Mapa dvou ukazatelů', 'Two-indicator map');
    const popis = ram.querySelector('.biv-popis')?.textContent?.replace(/\.$/, '') || '';
    const pod = [L('Mapa dvou ukazatelů', 'Two-indicator map'), popis, popisVyberu(ctx?.params)].filter(Boolean).join(' · ');
    const {koren, y} = kostra(titulek, pod);
    const mapa = vlozMapu(koren, s, OKRAJ, y + 6, SIRKA - 2 * OKRAJ, VYSKA - MISTO_PATY - y - 18);
    koren.append(svg('rect', {x:mapa.x, y:mapa.y, width:mapa.w, height:mapa.h, fill:'none', stroke:BARVA.linka, 'stroke-width':1}));
    const nazvy = titulek.split(' × ');
    const druhy = ctx?.db?.indicators?.items.find((i) => i.name === nazvy[1] && i.code !== ctx.item.code);
    pata(koren, zdroje(ctx, [ctx?.item, druhy]));
    return koren;
  }

  // ---------- Uložení ----------
  async function uloz(format, koren, soubor) {
    const css = await vlozenaPisma();
    if (css) koren.querySelector('defs').append(svg('style', {}, css));
    const text = '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(koren);
    if (format === 'svg') { S.stahni(new Blob([text], {type:'image/svg+xml'}), soubor + '.svg'); return; }
    const obr = new Image();
    await new Promise((hotovo, chyba) => {
      obr.onload = hotovo; obr.onerror = chyba;
      obr.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text);
    });
    const platno = document.createElement('canvas');
    platno.width = SIRKA * MERITKO; platno.height = VYSKA * MERITKO;
    const g = platno.getContext('2d');
    g.fillStyle = BARVA.pozadi; g.fillRect(0, 0, platno.width, platno.height);
    g.drawImage(obr, 0, 0, platno.width, platno.height);
    await new Promise((hotovo) => platno.toBlob((b) => { if (b) S.stahni(b, soubor + '.png'); hotovo(); }, 'image/png'));
  }

  function exportuj(format, s, {ram, soubor, nazev}) {
    let koren = null;
    try {
      const api = mapy.get(s);
      koren = ram.dataset.type === 'bivariat' ? kartaBivariatu(s, ram) : api ? kartaMapy(api) : null;
    } catch (e) { console.error('Karta mapy se nepodařila', e); }
    // Bez karty (např. nedokreslená mapa) uloží graf jako dřív.
    if (!koren) { (format === 'png' ? S.ulozPng : S.ulozSvg)(s, soubor, nazev); return Promise.resolve(); }
    return uloz(format, koren, soubor).catch((e) => {
      console.error('Export karty mapy selhal', e);
      (format === 'png' ? S.ulozPng : S.ulozSvg)(s, soubor, nazev);
    });
  }
  // Starší grafy-zaklad.js z mezipaměti háček nemá: pak zůstane běžný export.
  if (S.exportyTypu && S.samostatneSvg) for (const typ of ['mapa', 'bivariat']) S.exportyTypu.set(typ, exportuj);
  S.mapa.karta = {exportuj, SIRKA, VYSKA, MERITKO};
})();
