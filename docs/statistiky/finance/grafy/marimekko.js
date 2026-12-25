'use strict';

// Sloupce s proměnnou šířkou (Marimekko): výška = hodnota ukazatele, šířka = váha státu
// (HDP v USD nebo počet obyvatel). Na úzkém displeji se graf otočí na vodorovné pruhy.
// Adresa: mar-sirka (hdp | obyvatele, výchozí podle jednotky), mar-mali=uzke (malé státy nesloučit),
// mar-razeni=vzestupne.
(() => {
  const G = StatGrafy;
  const {L, locale, jednotkaCs} = StatJazyk;
  const cislo = new Intl.NumberFormat(locale, {maximumSignificantDigits:3});
  const cele = new Intl.NumberFormat(locale, {maximumFractionDigits:0});
  const pct = new Intl.NumberFormat(locale, {maximumFractionDigits:1});
  const procentni = (m) => !m.unit || m.unit.startsWith('%');
  const znacka = (v, m) => G.popisOsy(v) + (procentni(m) ? L(' %', '%') : '');
  const zkrat = (t, n) => t.length > n ? t.slice(0, n - 1) + '…' : t;
  const minus = (t) => t.replace(/^-/, '−');
  const velke = (v) => minus(Math.abs(v) >= 100 ? cele.format(v) : cislo.format(v));

  const vahy = {
    hdp:{kod:'hdp', nazev:L('HDP v USD', 'GDP in USD'), kratce:L('HDP', 'GDP'), jednotka:L('mld. USD', 'bn USD'), osa:L('Podíl na HDP států ve výběru', 'Share of the total GDP of the selection')},
    obyvatele:{kod:'obyvatele', nazev:L('Počet obyvatel', 'Population'), kratce:L('obyvatel', 'population'), jednotka:L('mil. obyvatel', 'million'), osa:L('Podíl na obyvatelích států ve výběru', 'Share of the total population of the selection')}
  };
  // Poměrové ukazatele: procenta, hodnoty „na …“ a HDP na obyvatele.
  const pomerovy = (row) => Boolean(row?.unit) && (row.unit.startsWith('%') || /(^|\s)na\s/.test(jednotkaCs(row)) ||
    ['hdp-obyvatele', 'hdp-obyvatele-usd'].includes(row.code));
  const vychoziVaha = (row) => jednotkaCs(row) === '% HDP' ? 'hdp' : 'obyvatele';
  const zvolenaVaha = (params, row) => vahy[params.get('mar-sirka')] ? params.get('mar-sirka') : vychoziVaha(row);

  // Absolutní hodnota = ukazatel × váha, jen když to dává jednotkově správný výsledek.
  function absolutni(row, vaha) {
    const unit = jednotkaCs(row);
    if (vaha === 'hdp' && unit === '% HDP') return {f:(v, w) => v / 100 * w, jednotka:L('mld. USD', 'bn USD')};
    if (vaha !== 'obyvatele') return null;
    if (unit === '% obyvatel') return {f:(v, w) => v / 100 * w, jednotka:L('mil. lidí', 'million people')};
    if (unit === 'na 1 000 obyvatel') return {f:(v, w) => v * w, jednotka:L('tis. osob', 'thousand people')};
    if (unit === 'na 100 000 obyvatel') return {f:(v, w) => v * w * 10, jednotka:L('osob', 'people')};
    if (unit === 't CO₂ na obyvatele') return {f:(v, w) => v * w, jednotka:L('mil. t CO₂', 'million t CO₂')};
    if (row.code === 'hdp-obyvatele') return {f:(v, w) => v * w / 1000, jednotka:L('mld. mezinár. $', 'bn international $')};
    if (row.code === 'hdp-obyvatele-usd') return {f:(v, w) => v * w / 1000, jednotka:L('mld. USD', 'bn USD')};
    return null;
  }

  let sledovac;
  function sirkaPanelu(panel) {
    const cs = getComputedStyle(panel);
    const vnitrni = () => panel.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
    const W = Math.max(280, Math.floor(vnitrni()));
    sledovac?.disconnect();
    if (typeof ResizeObserver === 'function') {
      sledovac = new ResizeObserver(() => {
        if (!panel.isConnected || panel.dataset.type !== 'marimekko') { sledovac.disconnect(); return; }
        const nove = vnitrni();
        if (nove > 0 && Math.abs(Math.max(280, Math.floor(nove)) - W) > 20) { sledovac.disconnect(); G.prekresli(); }
      });
      sledovac.observe(panel);
    }
    return W;
  }

  function kresli(panel, ctx) {
    const {params, item, year, deps, db} = ctx;
    const {href, chartValue} = deps;
    const vaha = zvolenaVaha(params, item), V = vahy[vaha];
    const sloucit = params.get('mar-mali') !== 'uzke';
    const vzestupne = params.get('mar-razeni') === 'vzestupne';
    const abs = absolutni(item, vaha);
    const nazevVahy = L(V.nazev, vaha === 'hdp' ? V.nazev : V.kratce);   // uvnitř věty
    const uhrn = vaha === 'hdp' && jednotkaCs(item) === '% HDP';
    const prvni = ctx.primary?.country?.code || ctx.country?.code, druhy = ctx.peer?.code;

    // Váha státu: údaj za zvolený rok, případně nejbližší dřívější (nejvýš o dva roky).
    const vahaStatu = (geo) => {
      for (let i = 0; i <= 2; i++) {
        const r = String(Number(year) - i), c = db.indicatorData[r]?.[geo]?.[V.kod];
        if (c && Number.isFinite(c[0]) && c[0] > 0) return {w:c[0], rok:r};
      }
      return null;
    };
    const vstup = [...ctx.entries];
    for (const e of ctx.available || []) if ([prvni, druhy].includes(e.country.code) && !vstup.includes(e)) vstup.push(e);
    const bezVahy = [];
    const staty = [];
    for (const e of vstup) {
      if (e.value == null) continue;
      const v = vahaStatu(e.country.code);
      if (!v) { bezVahy.push(e.country.name); continue; }
      staty.push({country:e.country, geo:e.country.code, value:e.value, w:v.w, rokVahy:v.rok, note:e.note});
    }
    const jinyRok = staty.filter((s) => s.rokVahy !== String(year)).length;

    // ---------- Ovládání ----------
    const jina = vaha === 'hdp' ? 'obyvatele' : 'hdp';
    const volbySirky = [[null, vahy[vychoziVaha(item)].nazev], [jina === vychoziVaha(item) ? null : jina, vahy[jina].nazev]]
      .filter((v, i, a) => a.findIndex((x) => x[0] === v[0]) === i);
    ctx.heading(L('Sloupce s proměnnou šířkou', 'Variable-width bars'), [item.name, year, L('šířka = ', 'width = ') + nazevVahy, L('Státy · ', 'Countries · ') + staty.length].join(' · '));
    panel.append(G.lista(
      G.prepinac(L('Šířka sloupce', 'Bar width'), 'mar-sirka', volbySirky, vaha === vychoziVaha(item) ? null : vaha, href),
      G.prepinac(L('Malé státy', 'Small countries'), 'mar-mali', [[null, L('Sloučit', 'Merge')], ['uzke', L('Ponechat úzké', 'Keep narrow')]], sloucit ? null : 'uzke', href),
      G.prepinac(L('Řazení', 'Sort order'), 'mar-razeni', [[null, L('Od nejvyšší', 'Highest first')], ['vzestupne', L('Od nejnižší', 'Lowest first')]], vzestupne ? 'vzestupne' : null, href)));
    if (staty.length < 2) {
      panel.append(G.html('p', '', L('Ve výběru nejsou aspoň dva státy s hodnotou ukazatele a údajem „' + V.nazev + '“ za rok ' + year + '.',
        'The selection needs at least two countries with a value of the indicator and with “' + nazevVahy + '” for ' + year + '.')));
      return;
    }

    // ---------- Rozměry ----------
    const W = sirkaPanelu(panel), otoceny = W < 540;
    const plocha = G.html('div', 'mar-plocha');
    panel.append(plocha);
    const H = G.vyska(otoceny ? 560 : 440, plocha);
    const okraj = otoceny ? {l:96, r:14, t:30, b:12} : {l:52, r:12, t:30, b:46};
    const delkaVahy = otoceny ? H - okraj.t - okraj.b : W - okraj.l - okraj.r;
    const celkem = staty.reduce((s, d) => s + d.w, 0);

    // Řazení a sloučení malých států do „ostatní“.
    staty.sort((a, b) => vzestupne ? a.value - b.value : b.value - a.value);
    let sloupce = staty, slouceno = [];
    if (sloucit) {
      const mez = 2.5 / delkaVahy; // podíl, který dá méně než 2,5 px
      slouceno = staty.filter((d) => d.w / celkem < mez && d.geo !== prvni && d.geo !== druhy);
      if (slouceno.length >= 2) {
        const w = slouceno.reduce((s, d) => s + d.w, 0);
        const ostatni = {ostatni:true, geo:'', country:{name:L('Ostatní (', 'Other (') + slouceno.length + ')'}, w,
          value:slouceno.reduce((s, d) => s + d.value * d.w, 0) / w, rokVahy:String(year)};
        sloupce = [...staty.filter((d) => !slouceno.includes(d)), ostatni];
      } else slouceno = [];
    }
    let kum = 0;
    for (const d of sloupce) { d.p0 = kum / celkem; kum += d.w; d.p1 = kum / celkem; d.podil = d.w / celkem; }
    const prumer = staty.reduce((s, d) => s + d.value * d.w, 0) / celkem;
    const sAbs = abs ? staty.filter((d) => d.rokVahy === String(year)) : [];
    const soucet = sAbs.length ? sAbs.reduce((s, d) => s + abs.f(d.value, d.w), 0) : null;

    // Měřítka: hodnota (vždy od nuly) a kumulativní podíl váhy.
    const hodnoty = sloupce.map((d) => d.value).concat(prumer);
    const sv = otoceny
      ? G.linearni(Math.min(0, ...hodnoty), Math.max(0, ...hodnoty), [okraj.l, W - okraj.r], {nula:true, pocet:4})
      : G.linearni(Math.min(0, ...hodnoty), Math.max(0, ...hodnoty), [H - okraj.b, okraj.t], {nula:true, pocet:5});
    const pozice = (p) => (otoceny ? okraj.t : okraj.l) + p * delkaVahy;

    const svg = G.svg('svg', {class:'graf-hlavni mar-svg' + (otoceny ? ' otoceny' : ''), viewBox:'0 0 ' + W + ' ' + H, width:W, height:H, role:'group',
      'aria-label':L('Sloupce s proměnnou šířkou · ', 'Variable-width bars · ') + item.name + ' ' + year + L(' · šířka podle ', ' · width by ') + nazevVahy});
    plocha.append(svg);
    const mrizka = G.svg('g', {class:'graf-mrizka mar-mrizka'});
    for (const t of sv.znacky) {
      if (otoceny) {
        mrizka.append(G.svg('line', {x1:sv(t), x2:sv(t), y1:okraj.t - 4, y2:H - okraj.b, class:t === 0 ? 'nula' : null}));
        mrizka.append(G.svg('text', {x:sv(t), y:okraj.t - 8, 'text-anchor':'middle', class:'mar-znacka'}, znacka(t, item)));
      } else {
        mrizka.append(G.svg('line', {x1:okraj.l, x2:W - okraj.r, y1:sv(t), y2:sv(t), class:t === 0 ? 'nula' : null}));
        mrizka.append(G.svg('text', {x:okraj.l - 6, y:sv(t) + 4, 'text-anchor':'end', class:'mar-znacka'}, znacka(t, item)));
      }
    }
    svg.append(mrizka);
    if (!otoceny) {
      const osa = G.svg('g', {class:'mar-osa-vahy'});
      for (const p of [0, .25, .5, .75, 1]) {
        osa.append(G.svg('line', {x1:pozice(p), x2:pozice(p), y1:H - okraj.b, y2:H - okraj.b + 4}));
        osa.append(G.svg('text', {x:pozice(p), y:H - okraj.b + 16, 'text-anchor':p === 0 ? 'start' : p === 1 ? 'end' : 'middle', class:'mar-znacka'}, pct.format(p * 100) + L(' %', '%')));
      }
      osa.append(G.svg('text', {x:W - okraj.r, y:H - 6, 'text-anchor':'end', class:'mar-osa-nazev'}, '→ ' + V.osa + L(' (šířka sloupce)', ' (bar width)')));
      svg.append(osa);
    }

    // ---------- Sloupce ----------
    const bub = G.bublina(plocha);
    const barva = (d) => d.geo === prvni ? G.barvyRad[0] : d.geo === druhy ? G.barvyRad[1] : null;
    const vahaText = (d) => velke(d.w) + ' ' + V.jednotka + (d.rokVahy !== String(year) ? L(' (údaj ', ' (data for ') + d.rokVahy + ')' : '');
    const obsah = (d) => {
      const out = [G.html('strong', '', d.country.name), G.html('span', 'mono', item.name + ': ' + chartValue(d.value, item) + (d.ostatni ? L(' (vážený průměr)', ' (weighted average)') : '')), G.html('br'),
        G.html('span', 'mono', V.nazev + ': ' + vahaText(d) + ' · ' + pct.format(d.podil * 100) + L(' % výběru', '% of the selection'))];
      if (abs && d.rokVahy === String(year)) {
        const a = d.ostatni ? slouceno.filter((s) => s.rokVahy === String(year)).reduce((s, x) => s + abs.f(x.value, x.w), 0) : abs.f(d.value, d.w);
        out.push(G.html('br'), G.html('span', 'mono', L('Absolutně: ', 'Absolute value: ') + velke(a) + ' ' + abs.jednotka));
      }
      if (d.ostatni) out.push(G.html('br'), G.html('small', '', L('Úzké státy: ', 'Narrow countries: ') + slouceno.slice(0, 6).map((s) => s.country.name).join(', ') + (slouceno.length > 6 ? ' …' : '')));
      else if (d.note) out.push(G.html('br'), G.html('small', '', d.note));
      return out;
    };
    const vrstva = G.svg('g', {class:'mar-sloupce'}), zvyrazneneSloupce = [];
    const odkazy = [];
    const nula = sv(0);
    for (const d of sloupce) {
      const a0 = pozice(d.p0), a1 = pozice(d.p1), v = sv(d.value);
      const mezera = a1 - a0 > 3 ? .5 : 0;
      const rect = otoceny
        ? {x:Math.min(nula, v), y:a0 + mezera, width:Math.max(.6, Math.abs(v - nula)), height:Math.max(.4, a1 - a0 - 2 * mezera)}
        : {x:a0 + mezera, y:Math.min(nula, v), width:Math.max(.4, a1 - a0 - 2 * mezera), height:Math.max(.6, Math.abs(v - nula))};
      const b = barva(d);
      // Vybrané státy zůstanou vidět i jako velmi úzký sloupec.
      if (b && (otoceny ? rect.height : rect.width) < 2.5) {
        if (otoceny) { rect.y -= (2.5 - rect.height) / 2; rect.height = 2.5; } else { rect.x -= (2.5 - rect.width) / 2; rect.width = 2.5; }
      }
      const popis = d.country.name + ': ' + chartValue(d.value, item) + ', ' + V.kratce + ' ' + vahaText(d) + ' (' + pct.format(d.podil * 100) + L(' %)', '%)');
      const prvek = d.ostatni ? G.svg('g', {class:'mar-stat ostatni', tabindex:0, role:'img', 'aria-label':popis})
        : G.svg('a', {href:href({porovnat:d.geo === prvni ? druhy : d.geo}), class:'mar-stat' + (b ? ' zvyrazneny' : ''), 'aria-label':popis + L(' · vybrat ke srovnání', ' · select to compare')});
      if (!d.ostatni) prvek.dataset.geo = d.geo;
      prvek.append(G.svg('rect', {...rect, class:'mar-sloupec', style:b ? 'fill:' + b : null}));
      // Široké neviditelné pole pro ukázání i u velmi úzkých sloupců.
      const zasah = otoceny ? {x:okraj.l, y:a0, width:W - okraj.l - okraj.r, height:Math.max(1, a1 - a0)}
        : {x:a0, y:okraj.t, width:Math.max(1, a1 - a0), height:H - okraj.t - okraj.b};
      prvek.prepend(G.svg('rect', {...zasah, class:'mar-zasah'}));
      const ukaz = (e) => { for (const o of odkazy) o.prvek.classList.toggle('aktivni', o.prvek === prvek); svg.classList.add('ma-aktivni'); if (e?.clientX != null) bub.ukazU(obsah(d), e);
        else { const k = plocha.getBoundingClientRect(), s = svg.getBoundingClientRect(), m = s.width / W;
          bub.ukaz(obsah(d), s.left - k.left + (otoceny ? v : (a0 + a1) / 2) * m, s.top - k.top + (otoceny ? (a0 + a1) / 2 : Math.min(v, nula)) * m); } };
      const skryj = () => { prvek.classList.remove('aktivni'); svg.classList.remove('ma-aktivni'); bub.skryj(); };
      prvek.addEventListener('pointermove', ukaz);
      prvek.addEventListener('pointerleave', skryj);
      prvek.addEventListener('focus', () => ukaz());
      prvek.addEventListener('blur', skryj);
      odkazy.push({prvek, d});
      vrstva.append(prvek);
      if (b) zvyrazneneSloupce.push(prvek);
    }
    svg.append(vrstva);
    // Barevné sloupce kreslit navrch (sousední úzké sloupce je nepřekryjí); pořadí klávesnice drží seznam odkazy.
    for (const p of zvyrazneneSloupce) { const r = p.querySelector('.mar-sloupec').cloneNode(); r.classList.add('kopie'); r.setAttribute('aria-hidden', 'true'); vrstva.append(r); }
    odkazy.forEach(({prvek}, i) => prvek.addEventListener('keydown', (e) => {
      const dal = otoceny ? ['ArrowDown', 'ArrowRight'] : ['ArrowRight', 'ArrowDown'], zpet = otoceny ? ['ArrowUp', 'ArrowLeft'] : ['ArrowLeft', 'ArrowUp'];
      let j = null;
      if (dal.includes(e.key)) j = i + 1; else if (zpet.includes(e.key)) j = i - 1;
      else if (e.key === 'Home') j = 0; else if (e.key === 'End') j = odkazy.length - 1;
      if (j == null || !odkazy[j]) return;
      e.preventDefault();
      odkazy[j].prvek.focus();
    }));

    // Vážený průměr výběru.
    const vp = sv(prumer);
    const prumerText = (uhrn ? L('Úhrn výběru ', 'Selection overall ') : L('Vážený průměr ', 'Weighted average ')) + (procentni(item) ? minus(chartValue(prumer, item)) : velke(prumer) + ' ' + item.unit);
    svg.append(otoceny
      ? G.svg('line', {x1:vp, x2:vp, y1:okraj.t - 2, y2:H - okraj.b, class:'mar-prumer'})
      : G.svg('line', {x1:okraj.l, x2:W - okraj.r, y1:vp, y2:vp, class:'mar-prumer'}));

    // ---------- Popisky ----------
    const popisky = G.svg('g', {class:'mar-popisky', 'aria-hidden':'true'});
    const obsazeno = [];
    const volno = (b) => !obsazeno.some((o) => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y);
    const mereni = document.createElement('canvas').getContext('2d');
    mereni.font = '12.5px ' + getComputedStyle(plocha).fontFamily;
    const sirkaTextu = (t) => mereni.measureText(t).width + 4;
    if (otoceny) {
      // Názvy vlevo u pruhů, které jsou dost vysoké (vybrané státy vždy, případně s vodítkem).
      const poradi = [...sloupce].sort((a, b) => Number(Boolean(barva(b))) - Number(Boolean(barva(a))) || b.podil - a.podil);
      for (const d of poradi) {
        const a0 = pozice(d.p0), a1 = pozice(d.p1), stred = (a0 + a1) / 2, vyska = a1 - a0;
        const nutne = Boolean(barva(d));
        if (vyska < 11 && !nutne) continue;
        const text = zkrat(d.country.name, 14);
        let y = stred;
        let box = {x:0, y:y - 6, w:okraj.l - 4, h:12};
        if (!volno(box)) {
          if (!nutne) continue;
          for (const posun of [8, -8, 16, -16, 24, -24]) { const b = {...box, y:y - 6 + posun}; if (volno(b)) { box = b; y += posun; break; } }
        }
        obsazeno.push(box);
        popisky.append(G.svg('text', {x:okraj.l - 6, y:y + 4, 'text-anchor':'end', class:'mar-popisek' + (nutne ? ' silny' : ''), style:barva(d) ? 'fill:' + barva(d) : null}, text));
        if (Math.abs(y - stred) > 1) popisky.append(G.svg('path', {d:'M' + (okraj.l - 4) + ' ' + y + 'L' + okraj.l + ' ' + stred, class:'mar-voditko'}));
      }
    } else {
      // Název nad (pod) sloupcem, když se vejde do jeho šířky; jinak kód; vybrané státy vždy.
      const poradi = [...sloupce].sort((a, b) => Number(Boolean(barva(b))) - Number(Boolean(barva(a))) || b.podil - a.podil);
      for (const d of poradi) {
        const a0 = pozice(d.p0), a1 = pozice(d.p1), sirka = a1 - a0, stred = (a0 + a1) / 2;
        const nutne = Boolean(barva(d));
        const jmeno = d.ostatni ? L('ostatní', 'other') : d.country.name;
        const text = sirkaTextu(jmeno) <= sirka + 4 ? jmeno : !d.ostatni && sirkaTextu(d.geo) <= sirka + 4 ? d.geo : nutne ? d.geo : null;
        if (!text) continue;
        const nad = d.value >= 0;
        const v = sv(d.value);
        let y = nad ? v - 5 : v + 13;
        const w = sirkaTextu(text);
        let box = {x:stred - w / 2, y:y - 10, w, h:12};
        if (!volno(box)) {
          if (!nutne) continue;
          for (const posun of [-12, -24, -36]) { const b = {...box, y:box.y + (nad ? posun : -posun)}; if (volno(b)) { box = b; break; } }
          y = box.y + 10;
        }
        obsazeno.push(box);
        popisky.append(G.svg('text', {x:stred, y, 'text-anchor':'middle', class:'mar-popisek' + (nutne ? ' silny' : ''), style:barva(d) ? 'fill:' + barva(d) : null}, text));
      }
    }
    // Popisek průměru do volného místa. Na úzkém displeji je anglický text kratší, úplný stojí pod grafem.
    const popisPrumeru = otoceny ? L(prumerText, (uhrn ? 'Overall ' : 'Average ') + (procentni(item) ? pct.format(prumer) + '%' : velke(prumer))) : prumerText;
    const pw = sirkaTextu(popisPrumeru);
    const kandidatiPrumeru = otoceny
      ? [{x:vp + 4, y:H - okraj.b - 14, kotva:'start'}, {x:vp - 4 - pw, y:H - okraj.b - 14, kotva:'end'}]
      : [{x:W - okraj.r - pw, y:vp - 15, kotva:'end'}, {x:W - okraj.r - pw, y:vp + 3, kotva:'end'}];
    const mistoPrumeru = kandidatiPrumeru.find((k) => k.x >= 0 && volno({x:k.x, y:k.y, w:pw, h:12})) || kandidatiPrumeru[0];
    popisky.append(G.svg('text', {x:mistoPrumeru.kotva === 'start' ? mistoPrumeru.x : mistoPrumeru.x + pw, y:mistoPrumeru.y + 10,
      'text-anchor':mistoPrumeru.kotva, class:'mar-prumer-popisek'}, popisPrumeru));
    svg.append(popisky);
    if (ctx.focusedGeo) svg.querySelector('[data-geo="' + ctx.focusedGeo + '"]')?.focus({preventScroll:true});

    // ---------- Legenda, souhrn a poznámky ----------
    const leg = G.html('div', 'mar-legenda');
    const polozka = (b, text, trida = '') => { const p = G.html('span', 'mar-polozka ' + trida); const i = G.html('i'); if (b) i.style.background = b; p.append(i, text); leg.append(p); };
    for (const d of [prvni, druhy].map((c) => staty.find((x) => x.geo === c)).filter(Boolean)) polozka(barva(d), d.country.name + (d.geo === prvni ? L(' · vybraný', ' · selected') : L(' · porovnávaný', ' · comparison')));
    for (const c of [prvni, druhy].filter(Boolean)) if (!staty.some((d) => d.geo === c)) leg.append(G.html('span', 'mar-polozka tiche', (db.countries.find((x) => x.code === c)?.name || c) + L(' · bez údaje', ' · no data')));
    polozka(G.kontext, L('Ostatní státy', 'Other countries'));
    if (slouceno.length) polozka(null, L('Sloučené malé státy', 'Merged small countries'), 'slouceno');
    polozka(null, uhrn ? L('Úhrn výběru', 'Selection overall') : L('Vážený průměr', 'Weighted average'), 'prumer');
    panel.append(leg);
    const souhrn = [prumerText + (uhrn ? L(' (součet ukazatele ÷ součet HDP)', ' (sum of the indicator ÷ sum of GDP)') : L(' (váha: ', ' (weight: ') + nazevVahy + ')')];
    if (abs && soucet != null) souhrn.push(L('Součet ve výběru: ', 'Sum over the selection: ') + velke(soucet) + ' ' + abs.jednotka + L(' (hodnota × ', ' (value × ') + (vaha === 'hdp' ? L('HDP', 'GDP') : L('počet obyvatel', 'population')) +
      (sAbs.length < staty.length ? L(', ' + sAbs.length + ' z ' + staty.length + ' států', ', ' + sAbs.length + ' of ' + staty.length + ' countries') : '') + ')');
    panel.append(G.html('p', 'mar-souhrn', souhrn.join(' · ')));
    const pozn = [];
    if (jinyRok) pozn.push(L('státy s údajem „' + V.nazev + '“ jen za dřívější rok: ', 'countries with “' + nazevVahy + '” only for an earlier year: ') + jinyRok + (abs ? L(' (bez absolutní hodnoty)', ' (no absolute value)') : ''));
    if (bezVahy.length) pozn.push(L('bez údaje „' + V.nazev + '“: ', 'no “' + nazevVahy + '” data: ') + bezVahy.slice(0, 5).join(', ') + (bezVahy.length > 5 ? L(' a další (' + bezVahy.length + ')', ' and others (' + bezVahy.length + ' in total)') : ''));
    if (!abs) pozn.push(L('absolutní hodnota se pro tuto jednotku a šířku nepočítá', 'no absolute value is calculated for this unit and width'));
    pozn.push(otoceny ? L('výška pruhu = podíl na ' + (vaha === 'hdp' ? 'HDP' : 'obyvatelích') + ' výběru', 'bar height = share of the ' + (vaha === 'hdp' ? 'GDP' : 'population') + ' of the selection') : L('šipkami ← → procházíš státy', 'use ← → to move between countries'));
    panel.append(G.html('p', 'mar-poznamka', pozn.join(' · ')));

    ctx.csvButton([[L('Stát', 'Country'), L('Kód', 'Code'), L('Hodnota', 'Value'), L('Jednotka', 'Unit'), V.nazev, L('Jednotka váhy', 'Weight unit'), L('Rok váhy', 'Weight year'), L('Podíl váhy (%)', 'Share of weight (%)'), L('Absolutní hodnota', 'Absolute value'), L('Jednotka absolutní hodnoty', 'Unit of absolute value'), L('Sloučeno do ostatních', 'Merged into other')],
      ...staty.map((d) => [d.country.name, d.geo, d.value, item.unit, d.w, V.jednotka, d.rokVahy, d.w / celkem * 100,
        abs && d.rokVahy === String(year) ? abs.f(d.value, d.w) : null, abs ? abs.jednotka : '', slouceno.includes(d) ? L('ano', 'yes') : ''])],
    ['marimekko', item.code, vaha, year].join('-'));
  }

  G.registruj({
    id:'marimekko', nazev:L('Proměnná šířka', 'Variable-width bars'), poradi:66, filtr:true,
    ikona:'M2 17V6h7v11 M9 17V9h4v8 M13 17v-5h3v5 M16 17v-3h4v3',
    kdy:({section, row}) => section.id !== 'vek' && pomerovy(row),
    klice:(params, row) => [zvolenaVaha(params, row)],
    kresli,
    metoda:L('Výška sloupce je hodnota ukazatele, šířka vyjadřuje váhu státu: HDP v běžných dolarech u ukazatelů v % HDP, jinak počet obyvatel (přepnout jde nad grafem). Plocha sloupce je tak úměrná součinu obou údajů, například u dluhu v % HDP samotnému dluhu v dolarech. ', 'The height of a bar is the value of the indicator and its width is the weight of the country: GDP in current dollars for indicators in % of GDP, otherwise population (you can switch above the chart). The area of a bar is therefore proportional to the product of the two figures. For debt in % of GDP, for example, it corresponds to the debt itself in dollars. ') +
      L('Sloupce jsou seřazené podle hodnoty a výběr států odpovídá filtru tabulky. Státy užší než asi 2,5 px se sloučí do sloupce „ostatní“ s váženým průměrem. Čárkovaná čára je vážený průměr výběru (u % HDP úhrn: součet ÷ součet HDP). ', 'Bars are sorted by value and the countries shown follow the table filter. Countries narrower than about 2.5 px are merged into an “other” bar with a weighted average. The dashed line is the weighted average of the selection (for % of GDP the overall ratio: sum ÷ sum of GDP). ') +
      L('Absolutní hodnotu ukazujeme jen tam, kde je součin jednotkově správný a váha je ze stejného roku. Chybí-li váha za zvolený rok, použije se údaj nejvýš o dva roky starší. Na úzkém displeji jsou sloupce otočené do vodorovných pruhů.', 'An absolute value is shown only where the product has a meaningful unit and the weight is from the same year. If the weight is missing for the selected year, a figure up to two years older is used. On a narrow screen the bars are turned into horizontal strips.')
  });
})();
