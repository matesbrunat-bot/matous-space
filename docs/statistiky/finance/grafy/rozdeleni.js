'use strict';

// Rozdělení hodnot v jednom roce: histogram, roj států a krabicové grafy.
// Volby v adrese (prefix roz-):
//   roz-meritko=log|linearni osa hodnot (log jen pro kladné hodnoty; bez volby automaticky, při velkých extrémech log)
//   roz-tridy=5|10|20        přibližný počet intervalů histogramu (výchozí automaticky)
//   roz-krok=<číslo>         vlastní šířka intervalu histogramu (lineární osa)
//   roz-oblasti=skladat|eu|evropa|asie|afrika|amerika|oceanie   skládání nebo zvýraznění oblasti
//   roz-cary=ne              skryje čáry mediánů a vybraných států v histogramu
//   roz-radky=oblasti|eu     rozdělení roje / krabic do řádků
//   roz-popisky=vybrane|zadne  popisky v roji (výchozí vybrané a krajní státy)
//   roz-body=ne              krabicové grafy bez bodů jednotlivých států
(() => {
  const G = StatGrafy;
  const {L, locale, mnozne, jednotkaCs} = StatJazyk;
  const OBLASTI = ['evropa', 'asie', 'afrika', 'amerika', 'oceanie'];
  // Mezera mezi číslem a jednotkou („5 % HDP“, anglicky „5% of GDP“).
  const mezi = (jednotka) => L(' ', jednotka.startsWith('%') ? '' : ' ');
  const NAZVY = {...G.oblastiNazvy, eu:'EU', mimo:L('Mimo EU', 'Outside the EU'), svet:L('Svět', 'World')};
  const BARVA_ZVYR = G.barvyRad[2];
  const BARVA_PRVNI = G.barvyRad[0], BARVA_DRUHY = G.barvyRad[1];
  const INK = '#102d53';
  const uzky = () => window.matchMedia('(max-width: 40rem)').matches;
  const ODSTINY = OBLASTI.map((_, i) => G.mix(G.sekvencni[0], G.sekvencni[1], .12 + i * .22));
  const zvyrazneniNazev = L({eu:'EU', evropa:'Evropu', asie:'Asii', afrika:'Afriku', amerika:'Ameriku', oceanie:'Oceánii'}, {eu:'EU', ...G.oblastiNazvy});

  const patri = (entry, skupina) => skupina === 'eu' ? entry.country.eu === true : skupina === 'mimo' ? entry.country.eu !== true :
    skupina === 'svet' ? true : G.oblast(entry.country.code) === skupina;
  const nazevOblasti = (entry) => NAZVY[G.oblast(entry.country.code)] || L('Jiné', 'Other');

  // ---------- Společné pomůcky ----------
  function median(hodnoty) {
    const s = hodnoty.filter(Number.isFinite).sort((a, b) => a - b);
    return s.length ? G.kvantil(s, .5) : null;
  }
  // Mediány a vybrané státy, které se kreslí jako svislé čáry nebo zvýrazněné body.
  function reference(ctx) {
    const eu = ctx.available.filter((e) => e.country.eu === true).map((e) => e.value);
    const svet = ctx.available.map((e) => e.value);
    const out = [];
    if (eu.length) out.push({id:'eu', nazev:L('medián EU', 'EU median'), kratky:'EU', value:median(eu), barva:G.slovnik.median, carkovane:true, pocet:eu.length});
    if (svet.length) out.push({id:'svet', nazev:L('medián světa', 'world median'), kratky:L('svět', 'world'), value:median(svet), barva:'#5d7ba3', carkovane:true, pocet:svet.length});
    const prvni = ctx.primary?.value != null ? ctx.primary : null;
    if (prvni) out.push({id:'prvni', nazev:prvni.country.name, kratky:prvni.country.code, value:prvni.value, barva:BARVA_PRVNI, entry:prvni});
    const druhy = ctx.peer && ctx.rows.find((e) => e.country.code === ctx.peer.code && e.value != null);
    if (druhy) out.push({id:'druhy', nazev:druhy.country.name, kratky:druhy.country.code, value:druhy.value, barva:BARVA_DRUHY, entry:druhy});
    return out;
  }
  const jeVybrany = (ctx, entry) => entry.country.code === ctx.primary?.country.code ? 'prvni' :
    ctx.peer && entry.country.code === ctx.peer.code ? 'druhy' : null;

  // Log osa se nabízí jen pro kladné hodnoty.
  function osaLog(ctx, hodnoty) {
    const kladne = hodnoty.length > 0 && hodnoty.every((v) => v > 0);
    const volba = ctx.params.get('roz-meritko'), mez = G.mezOsy(hodnoty);
    const auto = kladne && mez != null && !ctx.params.has('roz-krok');
    // Kde jsou i záporné hodnoty, osa místo toho skončí před extrémy (mez) a krajní státy stojí na jejím okraji.
    return {mozna:kladne, auto, log:kladne && (volba === 'log' || (auto && volba !== 'linearni')), chce:volba === 'log', mez:kladne ? null : mez};
  }
  function prepinacOsy(ctx, osa) {
    if (!osa.mozna) return osa.chce ? G.html('span', 'roz-pozn', L('Logaritmická osa jen pro kladné hodnoty', 'A logarithmic axis needs positive values')) : null;
    return G.prepinac(L('Osa hodnot', 'Value axis'), 'roz-meritko', [[osa.auto ? 'linearni' : null, L('Lineární', 'Linear')], [osa.auto ? null : 'log', L('Logaritmická', 'Logarithmic')]],
      osa.log === osa.auto ? null : osa.log ? 'log' : 'linearni', ctx.deps.href);
  }

  // Svislá mřížka a popisky osy x. znacky = hodnoty, f = měřítko.
  function osaX(svg, f, znacky, y0, y1, ctx, {nula = true} = {}) {
    const mrizka = G.svg('g', {class:'graf-mrizka', 'aria-hidden':'true'});
    const osa = G.svg('g', {class:'graf-osa', 'aria-hidden':'true'});
    let posledni = -Infinity;
    for (const v of znacky) {
      const x = f(v);
      if (f.popsat && !f.popsat.has(v)) continue;
      mrizka.append(G.svg('line', {x1:x, x2:x, y1:y0, y2:y1, class:nula && v === 0 && !f.log ? 'nula' : null}));
      if (x - posledni < 34) continue;
      posledni = x;
      osa.append(G.svg('text', {x, y:y1 + 16, 'text-anchor':'middle'}, G.popisOsy(v, jednotkaCs(ctx.item))));
    }
    osa.append(G.svg('line', {x1:f(znacky[0]), x2:f(znacky.at(-1)), y1:y1, y2:y1}));
    svg.append(mrizka, osa);
    const jednotka = ctx.item.unit || '%';
    svg.append(G.svg('text', {x:f(znacky.at(-1)), y:y1 + 32, 'text-anchor':'end', class:'roz-jednotka'}, jednotka + (f.log ? ' · log' : '')));
  }
  // Značky osy, prořídlé tak, aby se popisky nepřekrývaly.
  // Logaritmická osa se těsným rozsahem (ne celé řády), aby úzké rozpětí nezabralo jen kousek šířky.
  function meritkoX(log, min, max, x0, x1) {
    if (!log || !(min > 0)) return G.meritko(false, min, max, [x0, x1], {pocet:x1 - x0 < 360 ? 4 : 7});
    const lo = Math.log10(min) - .04, hi = Math.log10(Math.max(max, min * 1.01)) + .04;
    const f = (v) => x0 + (Math.log10(Math.max(v, 1e-12)) - lo) / (hi - lo) * (x1 - x0);
    const uvnitr = (v) => v >= 10 ** lo && v <= 10 ** hi;
    let znacky = G.logaritmicka(10 ** lo, 10 ** hi, [0, 1]).znacky.filter(uvnitr);
    if (znacky.length < 4) {
      const jemne = [];
      for (let e = Math.floor(lo); e <= Math.ceil(hi); e++) for (const m of [1, 1.5, 2, 3, 5, 7]) jemne.push(Number((m * 10 ** e).toPrecision(6)));
      znacky = jemne.filter(uvnitr);
    }
    f.znacky = [10 ** lo, ...znacky, 10 ** hi];
    f.popsat = new Set(znacky);
    f.log = true;
    return f;
  }

  // Popisky nad čarami (jednoduché skládání do řádků, aby se nepřekrývaly).
  function rozmistiPopisky(polozky, sirka, znak = 7.2) {
    const radky = [];
    for (const p of [...polozky].sort((a, b) => a.x - b.x)) {
      const w = p.text.length * znak + 8;
      let x = Math.max(w / 2, Math.min(sirka - w / 2, p.x));
      let r = radky.findIndex((konec) => konec < x - w / 2);
      if (r < 0) { r = radky.length; radky.push(0); }
      radky[r] = x + w / 2;
      p.radek = r; p.tx = x;
    }
    return radky.length;
  }

  // Vrstva bodů rozmístěných tak, aby se nepřekrývaly (roj). Vrací offset y pro každý bod.
  function roj(body, r, mezera = 1) {
    const d = 2 * r + mezera, umisteno = [];
    const serazene = [...body].sort((a, b) => a.x - b.x);
    for (const b of serazene) {
      const sousede = umisteno.filter((u) => Math.abs(u.x - b.x) < d);
      const kandidati = [0];
      for (const s of sousede) {
        const dy = Math.sqrt(d * d - (s.x - b.x) ** 2);
        kandidati.push(s.dy + dy, s.dy - dy);
      }
      kandidati.sort((a, c) => Math.abs(a) - Math.abs(c) || a - c);
      b.dy = kandidati.find((y) => sousede.every((s) => (s.x - b.x) ** 2 + (s.dy - y) ** 2 >= d * d - 1e-6)) ?? 0;
      umisteno.push(b);
    }
    return Math.max(0, ...body.map((b) => Math.abs(b.dy)));
  }

  function popisStatu(ctx, e) {
    return [e.country.name, ctx.deps.chartValue(e.value, ctx.item), nazevOblasti(e) + (e.country.eu ? ' · EU' : ''), e.note].filter(Boolean).join(' · ');
  }
  function obsahBubliny(ctx, e) {
    const s = G.html('strong', '', e.country.name);
    const m = G.html('span', 'mono', ctx.deps.chartValue(e.value, ctx.item));
    const o = G.html('small', '', ' · ' + [nazevOblasti(e), e.country.eu ? 'EU' : null, e.note].filter(Boolean).join(' · '));
    return [s, m, o];
  }
  // Odkaz bodu státu: klik vybere stát ke srovnání.
  function odkazStatu(ctx, e) {
    const code = e.country.code;
    const a = G.svg('a', {href:ctx.deps.href({porovnat:code === ctx.primary.country.code ? ctx.peer?.code : code}),
      'data-geo':code, 'aria-label':popisStatu(ctx, e) + L(' · vybrat ke srovnání', ' · select to compare'), class:'roz-stat'});
    return a;
  }
  function napojBublinu(prvek, bublina, obsah, bod) {
    prvek.addEventListener('pointerenter', (u) => bublina.ukazU(obsah(), u));
    prvek.addEventListener('pointermove', (u) => bublina.ukazU(obsah(), u));
    prvek.addEventListener('pointerleave', () => bublina.skryj());
    prvek.addEventListener('focus', () => { const [x, y] = bod(); bublina.ukaz(obsah(), x, y); });
    prvek.addEventListener('blur', () => bublina.skryj());
  }
  // Plocha grafu, která se při změně šířky překreslí.
  function plocha(panel, kresli) {
    const obal = G.html('div', 'roz-plocha');
    panel.append(obal);
    let sirka = 0;
    const prekresli = () => {
      const w = Math.max(280, Math.floor(obal.clientWidth));
      if (Math.abs(w - sirka) < 4) return;
      sirka = w;
      const fokus = obal.contains(document.activeElement) ? document.activeElement.dataset?.geo || document.activeElement.dataset?.klic : null;
      obal.replaceChildren();
      kresli(obal, w);
      if (fokus) obal.querySelector('[data-geo="' + fokus + '"],[data-klic="' + fokus + '"]')?.focus({preventScroll:true});
    };
    prekresli();
    const ro = new ResizeObserver(() => { if (!obal.isConnected) { ro.disconnect(); return; } prekresli(); });
    ro.observe(obal);
    return obal;
  }
  function legenda(polozky) {
    const d = G.html('div', 'roz-legenda');
    for (const {nazev, barva, tvar = 'ctverec'} of polozky) {
      const s = G.html('span', 'roz-klic roz-klic-' + tvar, nazev);
      s.style.setProperty('--barva', barva);
      d.append(s);
    }
    return d;
  }
  const prazdne = (panel) => panel.append(G.html('p', '', L('Ve výběru není žádná číselná hodnota.', 'The selection contains no numeric values.')));
  const zaokrouhli = (v) => Number(v.toPrecision(12));
  const cislo = new Intl.NumberFormat(locale, {maximumSignificantDigits:4});

  // ---------- Histogram ----------
  const vybranyInterval = new Map();

  // Hezký krok (1, 2, 2,5, 5 × 10^n), se kterým vyjde počet intervalů nejblíž cíli.
  function hezkyKrok(rozpeti, cil) {
    const rad = 10 ** Math.floor(Math.log10(rozpeti / cil));
    const moznosti = [.5, 1, 2, 2.5, 5, 10, 20].map((m) => m * rad);
    return moznosti.reduce((a, b) => Math.abs(rozpeti / b - cil) < Math.abs(rozpeti / a - cil) ? b : a);
  }
  function intervaly(hodnoty, log, tridy, krokVlastni) {
    const min = Math.min(...hodnoty), max = Math.max(...hodnoty), n = hodnoty.length;
    // Automaticky: větší z počtu podle Sturgese a Freedmana–Diaconise (odolné vůči odlehlým hodnotám), nejvýš 30.
    let cil = tridy;
    if (!cil) {
      const t = (log ? hodnoty.map(Math.log10) : hodnoty).sort((a, b) => a - b);
      const iqr = G.kvantil(t, .75) - G.kvantil(t, .25), sirka = 2 * iqr / Math.cbrt(n);
      const fd = sirka > 0 ? (t.at(-1) - t[0]) / sirka : 0;
      cil = Math.max(5, Math.min(30, Math.round(Math.max(Math.ceil(Math.log2(n)) + 1, fd))));
    }
    if (log) {
      const lo = Math.log10(min), hi = Math.log10(max), rozpeti = Math.max(hi - lo, .01);
      const naRad = [1, 2, 3, 4, 5, 10, 20, 40].reduce((a, b) => Math.abs(b * rozpeti - cil) < Math.abs(a * rozpeti - cil) ? b : a);
      const prvni = Math.floor(lo * naRad + 1e-9);
      let posledni = Math.ceil(hi * naRad - 1e-9);
      if (posledni <= prvni) posledni = prvni + 1;
      const meze = Array.from({length:posledni - prvni + 1}, (_, i) => zaokrouhli(10 ** ((prvni + i) / naRad)));
      const index = (v) => Math.max(0, Math.min(meze.length - 2, Math.floor(Math.log10(v) * naRad + 1e-9) - prvni));
      return {meze, index, popis:L('po ' + (naRad === 1 ? 'řádech' : naRad + ' na řád'), naRad + ' per ×10')};
    }
    let krok;
    if (krokVlastni > 0 && (max - min) / krokVlastni <= 200) krok = krokVlastni;
    else if (min === max) krok = Math.abs(min) * .1 || 1;
    else krok = hezkyKrok(max - min, cil);
    const prvni = Math.floor(min / krok + 1e-9);
    let posledni = Math.ceil(max / krok - 1e-9);
    if (posledni <= prvni) posledni = prvni + 1;
    const meze = Array.from({length:posledni - prvni + 1}, (_, i) => zaokrouhli((prvni + i) * krok));
    const index = (v) => Math.max(0, Math.min(meze.length - 2, Math.floor(v / krok + 1e-9) - prvni));
    return {meze, index, krok, popis:L('šířka ', 'width ') + cislo.format(krok)};
  }

  function histogram(panel, ctx) {
    const {entries, item, params, deps} = ctx;
    const hodnoty = entries.map((e) => e.value);
    const osa = osaLog(ctx, hodnoty);
    const tridy = ['5', '10', '20'].includes(params.get('roz-tridy')) ? params.get('roz-tridy') : null;
    const krokVlastni = Number(String(params.get('roz-krok') || '').replace(',', '.'));
    const oblasti = params.get('roz-oblasti');
    const skladat = oblasti === 'skladat', zvyraznit = zvyrazneniNazev[oblasti] ? oblasti : null;
    const cary = params.get('roz-cary') !== 'ne';
    ctx.heading(L('Rozdělení hodnot', 'Distribution of values'), L('Státy ve výběru · ', 'Countries in the selection · ') + entries.length + ' · ' + ctx.year);

    const krokVstup = G.html('label', 'graf-vyber roz-krok');
    const vstup = document.createElement('input');
    vstup.type = 'number'; vstup.step = 'any'; vstup.min = '0'; vstup.inputMode = 'decimal';
    vstup.placeholder = 'auto';
    vstup.setAttribute('aria-label', L('Vlastní šířka intervalu v jednotkách ukazatele', 'Custom bin width in the units of the indicator'));
    if (krokVlastni > 0) vstup.value = krokVlastni;
    vstup.onchange = () => { const v = Number(vstup.value); location.hash = deps.href({'roz-krok':v > 0 ? String(v) : null, 'roz-tridy':null}); };
    krokVstup.append(L('Šířka intervalu', 'Bin width'), vstup);
    krokVstup.hidden = osa.log;

    panel.append(G.lista(
      G.prepinac(L('Intervaly', 'Bins'), 'roz-tridy', [[null, 'Auto'], ['5', '≈ 5'], ['10', '≈ 10'], ['20', '≈ 20']], krokVlastni > 0 && !osa.log ? 'vlastni' : tridy, deps.href, {'roz-krok':null}),
      krokVstup,
      prepinacOsy(ctx, osa),
      G.vyber(L('Oblasti', 'Regions'), 'roz-oblasti', [[null, L('Bez rozlišení', 'No grouping')], ['skladat', L('Skládat podle oblastí', 'Stack by region')],
        ...Object.entries(zvyrazneniNazev).map(([k, n]) => [k, L('Zvýraznit ', 'Highlight ') + n])], oblasti, deps.href),
      G.prepinac(L('Čáry', 'Lines'), 'roz-cary', [[null, L('Mediány a státy', 'Medians and countries')], ['ne', L('Skrýt', 'Hide')]], cary ? null : 'ne', deps.href)));
    if (!entries.length) { prazdne(panel); return; }

    const mez = krokVlastni > 0 ? null : osa.mez;
    const {meze, index, popis} = intervaly(mez == null ? hodnoty : hodnoty.map((v) => Math.max(-mez, Math.min(mez, v))), osa.log, Number(tridy), osa.log ? 0 : krokVlastni);
    // Krajní interval, do kterého patří i extrémy za koncem osy, je otevřený.
    const podOsou = Math.min(...hodnoty) < meze[0], nadOsou = Math.max(...hodnoty) > meze.at(-1);
    const kose = Array.from({length:meze.length - 1}, (_, i) => ({i, od:meze[i], do:meze[i + 1], staty:[]}));
    for (const e of entries) kose[index(e.value)].staty.push(e);
    for (const k of kose) k.staty.sort((a, b) => b.value - a.value);
    const vrchol = Math.max(1, ...kose.map((k) => k.staty.length));
    const ref = cary ? reference(ctx).filter((r) => r.value != null && (!osa.log || r.value > 0)) : [];
    const mezText = (v) => new Intl.NumberFormat(locale, {maximumSignificantDigits:osa.log ? 3 : 6}).format(v);
    const jednotka = item.unit || '%';
    const kosText = (k) => k.i === 0 && podOsou ? 'x < ' + mezText(k.do) + mezi(jednotka) + jednotka : k.i === kose.length - 1 && nadOsou ? 'x ≥ ' + mezText(k.od) + mezi(jednotka) + jednotka : mezText(k.od) + (k.i === kose.length - 1 ? ' ≤ x ≤ ' : ' ≤ x < ') + mezText(k.do) + mezi(jednotka) + jednotka;
    const klicPamet = [item.code, ctx.year, meze[0], meze.length].join('|');
    const vychozi = () => {
      const vybrany = entries.find((e) => e.country === ctx.peer) || entries.find((e) => e.country === ctx.primary.country);
      return vybrany ? index(vybrany.value) : kose.findIndex((k) => k.staty.length === vrchol);
    };
    let aktivni = vybranyInterval.get(klicPamet) ?? vychozi();
    if (!(aktivni >= 0 && aktivni < kose.length)) aktivni = vychozi();

    const detail = G.html('div', 'roz-detail');
    let prekreslitVyber = () => {};
    function ukazInterval(i) {
      aktivni = i;
      vybranyInterval.set(klicPamet, i);
      const k = kose[i], seznam = G.html('div', 'roz-staty');
      for (const e of k.staty) {
        const a = ctx.countryLink(e);
        a.append(' · ' + deps.chartValue(e.value, item));
        const vyb = jeVybrany(ctx, e);
        if (vyb) a.classList.add('roz-' + vyb);
        seznam.append(a);
      }
      detail.replaceChildren(G.html('strong', 'roz-detail-nazev', kosText(k) + L(' · počet států ', ' · number of countries: ') + k.staty.length), seznam);
      prekreslitVyber();
    }

    plocha(panel, (obal, W) => {
      const narrow = W < 520;
      const pocetRadku = ref.length ? rozmistiPopisky(ref.map((r) => (r.text = narrow ? r.kratky : r.nazev, r.x = 0, r)), W) : 0;
      const levy = 34, pravy = 10, horni = 24 + pocetRadku * 15, dolni = 40;
      const H = G.vyska(narrow ? 250 : 320, obal);
      const x0 = levy, x1 = W - pravy, y0 = horni, y1 = H - dolni;
      const lo = meze[0], hi = meze.at(-1);
      const fx = osa.log ? (v) => x0 + (Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)) * (x1 - x0)
        : (v) => x0 + (Math.max(lo, Math.min(hi, v)) - lo) / ((hi - lo) || 1) * (x1 - x0);
      fx.log = osa.log;
      const fy = G.linearni(0, vrchol, [y1, y0], {nula:true, pocet:Math.min(5, vrchol)});
      const fyKrok = fy.znacky.filter((v) => Number.isInteger(v));
      const svg = G.svg('svg', {class:'graf-hlavni roz-svg', width:W, height:H, viewBox:'0 0 ' + W + ' ' + H, role:'group',
        'aria-label':'Histogram · ' + item.name + ' · ' + ctx.year + L(' · počet států v intervalech', ' · number of countries in each bin')});
      // Vodorovná mřížka počtu států.
      const my = G.svg('g', {class:'graf-mrizka', 'aria-hidden':'true'}), oy = G.svg('g', {class:'graf-osa', 'aria-hidden':'true'});
      for (const v of fyKrok) {
        my.append(G.svg('line', {x1:x0, x2:x1, y1:fy(v), y2:fy(v)}));
        oy.append(G.svg('text', {x:x0 - 6, y:fy(v) + 4, 'text-anchor':'end'}, String(v)));
      }
      svg.append(my, oy);
      // Popisky osy x na hranicích intervalů (prořídlé).
      const znacky = osa.log ? G.logaritmicka(lo, hi, [0, 1]).znacky.filter((v) => v >= lo * .999 && v <= hi * 1.001) : meze;
      const ox = G.svg('g', {class:'graf-osa', 'aria-hidden':'true'});
      let posledni = -Infinity;
      const minRozestup = narrow ? 42 : 52;
      const zobrazene = znacky.filter((v, i) => {
        const x = fx(v);
        if (x - posledni < minRozestup && i !== znacky.length - 1) return false;
        if (i === znacky.length - 1 && x - posledni < minRozestup) return false;
        posledni = x; return true;
      });
      // Otevřený konec osy má popisek vždy, ustoupí mu předposlední.
      if (nadOsou && zobrazene.at(-1) !== hi) zobrazene.splice(-1, 1, hi);
      for (const v of zobrazene) {
        ox.append(G.svg('line', {x1:fx(v), x2:fx(v), y1:y1, y2:y1 + 4}));
        ox.append(G.svg('text', {x:fx(v), y:y1 + 17, 'text-anchor':'middle'}, (v === lo && podOsou ? '< ' : v === hi && nadOsou ? '> ' : '') + G.popisOsy(v, jednotkaCs(item))));
      }
      ox.append(G.svg('line', {x1:x0, x2:x1, y1, y2:y1}));
      ox.append(G.svg('text', {x:x1, y:y1 + 34, 'text-anchor':'end', class:'roz-jednotka'}, jednotka + ' · ' + popis + L(' · svisle počet států', ' · height = countries')));
      svg.append(ox);

      const sloupce = G.svg('g', {class:'roz-sloupce'});
      const bublina = G.bublina(obal), pocty = [];
      const prvky = [];
      for (const k of kose) {
        const xa = fx(k.od) + 1, xb = fx(k.do) - 1, w = Math.max(1, xb - xa);
        const g = G.svg('g', {class:'roz-kos', tabindex:'-1', role:'button', 'data-klic':'kos' + k.i,
          'aria-label':kosText(k) + L(' · počet států ', ' · number of countries: ') + k.staty.length + L(' · zobrazit státy', ' · show countries')});
        g.append(G.svg('rect', {x:xa - 1, y:y0, width:w + 2, height:y1 - y0, class:'roz-zasah'}));
        const casti = skladat ? OBLASTI.map((o, j) => ({n:k.staty.filter((e) => G.oblast(e.country.code) === o).length, barva:ODSTINY[j]}))
          : zvyraznit ? [{n:k.staty.filter((e) => patri(e, zvyraznit)).length, barva:BARVA_ZVYR}, {n:k.staty.filter((e) => !patri(e, zvyraznit)).length, barva:G.kontext}]
            : [{n:k.staty.length, barva:'#6e93cf'}];
        let zaklad = 0;
        for (const c of casti) {
          if (!c.n) continue;
          const ya = fy(zaklad + c.n), yb = fy(zaklad);
          g.append(G.svg('rect', {x:xa, y:ya, width:w, height:Math.max(0, yb - ya), fill:c.barva, class:'roz-cast'}));
          zaklad += c.n;
        }
        g.append(G.svg('rect', {x:xa - 1, y:fy(k.staty.length) - 1, width:w + 2, height:Math.max(0, y1 - fy(k.staty.length)) + 1, class:'roz-ram'}));
        const pocet = G.svg('text', {x:(xa + xb) / 2, y:fy(k.staty.length) - 5, 'text-anchor':'middle', class:'roz-pocet'}, String(k.staty.length));
        g.append(pocet);
        pocty.push({pocet, stred:(xa + xb) / 2, sirka:String(k.staty.length).length * 7});
        const obsah = () => {
          const radky = [G.html('strong', '', kosText(k)), G.html('span', 'mono', L('počet států ', 'number of countries: ') + k.staty.length)];
          if (skladat) radky.push(G.html('small', '', ' · ' + OBLASTI.map((o) => NAZVY[o] + ' ' + k.staty.filter((e) => G.oblast(e.country.code) === o).length).join(' · ')));
          else if (zvyraznit) radky.push(G.html('small', '', L(' · z toho ', ' · of which ') + NAZVY[zvyraznit] + ' ' + k.staty.filter((e) => patri(e, zvyraznit)).length));
          if (k.staty.length) radky.push(G.html('small', '', ' · ' + k.staty.slice(0, 6).map((e) => e.country.name).join(', ') + (k.staty.length > 6 ? ' …' : '')));
          return radky;
        };
        napojBublinu(g, bublina, obsah, () => [(xa + xb) / 2, fy(k.staty.length)]);
        g.addEventListener('click', () => ukazInterval(k.i));
        g.addEventListener('keydown', (u) => {
          if (u.key === 'Enter' || u.key === ' ') { u.preventDefault(); ukazInterval(k.i); }
          const posun = {ArrowRight:1, ArrowLeft:-1, Home:-Infinity, End:Infinity}[u.key];
          if (posun) {
            u.preventDefault();
            const j = Math.max(0, Math.min(kose.length - 1, k.i + posun));
            ukazInterval(j);
            prvky[j].focus();
          }
        });
        prvky.push(g);
        sloupce.append(g);
      }
      svg.append(sloupce);
      prekreslitVyber = () => prvky.forEach((g, i) => {
        g.setAttribute('aria-pressed', String(i === aktivni));
        g.setAttribute('tabindex', i === aktivni ? '0' : '-1');
      });
      prekreslitVyber();

      // Čáry mediánů a vybraných států s popisky nad grafem.
      if (ref.length) {
        const vrstva = G.svg('g', {class:'roz-reference'});
        for (const r of ref) r.x = fx(r.value);
        // Počet nad sloupcem nesmí křížit svislou čáru: posune se vedle ní.
        for (const p of pocty) {
          const cara = ref.find((r) => Math.abs(r.x - p.stred) < p.sirka / 2 + 3);
          if (!cara) continue;
          const dalsi = ref.filter((r) => Math.abs(r.x - cara.x) < p.sirka + 8).map((r) => r.x);
          const vlevo = p.stred <= cara.x && dalsi.length < 2;
          p.pocet.setAttribute('x', vlevo ? cara.x - 4 : Math.max(...dalsi) + 4);
          p.pocet.setAttribute('text-anchor', vlevo ? 'end' : 'start');
        }
        rozmistiPopisky(ref, W);
        for (const r of ref) {
          const ytext = 12 + r.radek * 15;
          vrstva.append(G.svg('line', {x1:r.tx, x2:r.x, y1:ytext + 3, y2:y0 - 6, class:'roz-voditko'}));
          vrstva.append(G.svg('line', {x1:r.x, x2:r.x, y1:y0 - 6, y2:y1, stroke:r.barva, 'stroke-width':2,
            'stroke-dasharray':r.carkovane ? '5 4' : null, class:'roz-cara'}));
        }
        for (const r of ref) {
          const ytext = 12 + r.radek * 15;
          const t = G.svg('text', {x:r.tx, y:ytext, 'text-anchor':'middle', class:'roz-popisek'}, r.text);
          t.append(G.svg('title', {}, r.nazev + ' · ' + deps.chartValue(r.value, item)));
          vrstva.append(t);
        }
        svg.append(vrstva);
      }
      obal.append(svg);
    });

    const leg = [];
    if (skladat) OBLASTI.forEach((o, i) => leg.push({nazev:NAZVY[o], barva:ODSTINY[i]}));
    else if (zvyraznit) leg.push({nazev:NAZVY[zvyraznit], barva:BARVA_ZVYR}, {nazev:L('Ostatní státy', 'Other countries'), barva:G.kontext});
    for (const r of ref) leg.push({nazev:r.nazev + ' · ' + deps.chartValue(r.value, item), barva:r.barva, tvar:r.carkovane ? 'carka' : 'cara'});
    if (leg.length) panel.append(legenda(leg));
    panel.append(detail);
    ukazInterval(aktivni);
    ctx.csvButton([[L('Rok', 'Year'), L('Ukazatel', 'Indicator'), L('Jednotka', 'Unit'), L('Interval od', 'Bin from'), L('Interval do', 'Bin to'), L('Počet států', 'Number of countries'), ...OBLASTI.map((o) => NAZVY[o]), L('Státy', 'Countries')],
      ...kose.map((k) => [ctx.year, item.name, jednotka, k.i === 0 && podOsou ? null : k.od, k.i === kose.length - 1 && nadOsou ? null : k.do, k.staty.length,
        ...OBLASTI.map((o) => k.staty.filter((e) => G.oblast(e.country.code) === o).length), k.staty.map((e) => e.country.name).join('; ')])],
    'histogram-' + item.code + '-' + ctx.year);
  }

  // ---------- Řádky (oblasti, EU) ----------
  function skupiny(rezim, svet) {
    if (rezim === 'oblasti') return [...(svet ? ['svet'] : []), ...OBLASTI];
    if (rezim === 'eu') return [...(svet ? ['svet'] : []), 'eu', 'mimo'];
    return ['svet'];
  }

  // ---------- Roj států ----------
  function rojStatu(panel, ctx) {
    const {entries, item, params, deps} = ctx;
    const osa = osaLog(ctx, entries.map((e) => e.value));
    const rezim = ['oblasti', 'eu'].includes(params.get('roz-radky')) ? params.get('roz-radky') : null;
    const popisky = ['vybrane', 'zadne'].includes(params.get('roz-popisky')) ? params.get('roz-popisky') : null;
    const zvyraznit = zvyrazneniNazev[params.get('roz-oblasti')] ? params.get('roz-oblasti') : null;
    ctx.heading(L('Roj států', 'Beeswarm'), L('Každý bod je jeden stát · ', 'Each dot is one country · ') + entries.length + ' · ' + ctx.year);
    panel.append(G.lista(
      G.prepinac(L('Řádky', 'Rows'), 'roz-radky', [[null, L('Jeden', 'One')], ['oblasti', L('Oblasti světa', 'World regions')], ['eu', L('EU a mimo EU', 'EU and non-EU')]], rezim, deps.href),
      prepinacOsy(ctx, osa),
      G.vyber(L('Zvýraznit', 'Highlight'), 'roz-oblasti', [[null, L('Nic', 'None')], ...Object.entries(zvyrazneniNazev).map(([k]) => [k, NAZVY[k]])], zvyraznit, deps.href),
      G.prepinac(L('Popisky', 'Labels'), 'roz-popisky', [[null, L('Vybrané a krajní', 'Selected and extreme')], ['vybrane', L('Jen vybrané', 'Selected only')], ['zadne', L('Žádné', 'None')]], popisky, deps.href)));
    if (!entries.length) { prazdne(panel); return; }
    const radky = skupiny(rezim, false).map((s) => ({id:s, staty:entries.filter((e) => patri(e, s))})).filter((r) => r.staty.length);
    const hodnoty = entries.map((e) => e.value);
    const ref = reference(ctx).filter((r) => r.id === 'eu' || r.id === 'svet').filter((r) => r.value != null && (!osa.log || r.value > 0));

    plocha(panel, (obal, W) => {
      const narrow = W < 520, r = narrow ? 4.5 : 5.5;
      const levy = 12, pravy = 14, dolni = 42;
      const orez = (v) => osa.mez == null ? v : Math.max(-osa.mez, Math.min(osa.mez, v));
      const meze = [...hodnoty.map(orez), ...ref.map((x) => x.value)];
      const fx = meritkoX(osa.log, Math.min(...meze), Math.max(...meze), levy + r, W - pravy - r);
      const popiskyRef = rezim ? [] : ref.map((m) => ({x:fx(m.value), text:m.nazev}));
      const horni = rezim ? 6 : 8 + Math.max(1, rozmistiPopisky(popiskyRef, W)) * 14;
      const vyskaZaklad = G.vyska(narrow ? 260 : 300, obal);
      // Rozložení bodů v každém řádku.
      const rozlozeni = radky.map((radek) => {
        const body = radek.staty.map((e) => ({e, x:fx(orez(e.value))}));
        const rozptyl = roj(body, r);
        return {radek, body, rozptyl};
      });
      const titulek = rezim ? 20 : 0, popisekMisto = popisky === 'zadne' ? 6 : 30;
      const nutne = rozlozeni.map((l) => titulek + 2 * l.rozptyl + 2 * r + popisekMisto);
      const volne = (vyskaZaklad - horni - dolni) / rozlozeni.length;
      const vysky = nutne.map((n) => Math.max(n, rezim ? Math.min(volne, n * 1.6) : volne));
      const H = horni + dolni + vysky.reduce((a, b) => a + b, 0);
      const y1 = H - dolni;
      const svg = G.svg('svg', {class:'graf-hlavni roz-svg', width:W, height:H, viewBox:'0 0 ' + W + ' ' + H, role:'group',
        'aria-label':L('Roj států · ', 'Beeswarm · ') + item.name + ' · ' + ctx.year});
      osaX(svg, fx, fx.znacky, horni - (rezim ? 0 : 8), y1, ctx);
      // Mediány přes celou výšku.
      const refVrstva = G.svg('g', {class:'roz-reference', 'aria-hidden':'true'});
      for (const m of ref) {
        refVrstva.append(G.svg('line', {x1:fx(m.value), x2:fx(m.value), y1:horni - (rezim ? 0 : 8), y2:y1, stroke:m.barva, 'stroke-width':1.5, 'stroke-dasharray':'5 4'}));
      }
      const obsazene = [];
      for (const p of popiskyRef) {
        const w = p.text.length * 7 + 6, py = 10 + p.radek * 14;
        obsazene.push([p.tx - w / 2, py - 11, p.tx + w / 2, py + 3]);
        refVrstva.append(G.svg('text', {x:p.tx, y:py, 'text-anchor':'middle', class:'roz-popisek'}, p.text));
      }
      svg.append(refVrstva);
      const bublina = G.bublina(obal);
      const bodyVrstva = G.svg('g', {class:'roz-body'}), popiskyVrstva = G.svg('g', {class:'roz-popisky', 'aria-hidden':'true'});
      let y = horni;
      rozlozeni.forEach((l, ri) => {
        const vys = vysky[ri], stred = y + titulek + (vys - titulek - popisekMisto) / 2 + (popisky === 'zadne' ? 0 : 8);
        if (rezim) {
          svg.insertBefore(G.svg('line', {x1:levy, x2:W - pravy, y1:y, y2:y, class:'roz-oddelovac'}), svg.firstChild);
          const med = median(l.radek.staty.map((e) => e.value));
          const nazev = NAZVY[l.radek.id] + ' · ' + l.radek.staty.length + (narrow ? '' : L(' · medián ', ' · median ') + deps.chartValue(med, item));
          popiskyVrstva.append(G.svg('text', {x:levy, y:y + 14, class:'roz-radek-nazev'}, nazev));
          obsazene.push([levy, y, levy + nazev.length * 7, y + 18]);
          popiskyVrstva.append(G.svg('line', {x1:fx(med), x2:fx(med), y1:stred - l.rozptyl - r - 4, y2:stred + l.rozptyl + r + 4, class:'roz-median-radku'}));
        }
        // Body: nejdřív ostatní, vybrané navrch.
        const serazene = [...l.body].sort((a, b) => (jeVybrany(ctx, a.e) ? 1 : 0) - (jeVybrany(ctx, b.e) ? 1 : 0) || a.x - b.x);
        for (const b of serazene) {
          const vyb = jeVybrany(ctx, b.e), cy = stred + b.dy;
          b.cy = cy;
          const a = odkazStatu(ctx, b.e);
          const fill = vyb === 'prvni' ? BARVA_PRVNI : vyb === 'druhy' ? BARVA_DRUHY : zvyraznit && patri(b.e, zvyraznit) ? BARVA_ZVYR : zvyraznit ? '#c3d0e2' : '#7d9cc8';
          a.append(G.svg('circle', {cx:b.x, cy, r:r + 2, class:'roz-zasah'}));
          const smer = Math.sign(b.e.value - orez(b.e.value)), trida = 'roz-bod' + (vyb ? ' roz-bod-vybrany' : '');
          // Hodnota za koncem osy: šipka na okraji místo kolečka.
          a.append(smer ? G.svg('path', {d:'M' + (b.x + smer * (r + 1)) + ' ' + cy + 'L' + (b.x - smer * r) + ' ' + (cy - r) + 'V' + (cy + r) + 'Z', fill, class:trida})
            : G.svg('circle', {cx:b.x, cy, r:vyb ? r + 1 : r, fill, class:trida}));
          napojBublinu(a, bublina, () => obsahBubliny(ctx, b.e), () => [b.x, cy - r]);
          bodyVrstva.append(a);
        }
        // Popisky: vybrané státy vždy, krajní (min a max řádku) podle volby.
        if (popisky !== 'zadne') {
          const kandidati = l.body.filter((b) => jeVybrany(ctx, b.e));
          if (!popisky) {
            const podle = [...l.body].sort((a, b) => a.e.value - b.e.value);
            const pocetKraju = rezim ? 1 : narrow ? 1 : 2;
            kandidati.push(...podle.slice(0, pocetKraju), ...podle.slice(-pocetKraju));
          }
          const unikatni = [...new Set(kandidati)];
          unikatni.sort((a, b) => (jeVybrany(ctx, b.e) ? 1 : 0) - (jeVybrany(ctx, a.e) ? 1 : 0));
          for (const b of unikatni) {
            const text = narrow && !jeVybrany(ctx, b.e) ? b.e.country.code : b.e.country.name + (orez(b.e.value) !== b.e.value ? ' ' + deps.chartValue(b.e.value, item) : '');
            const w = text.length * 7 + 6;
            const pozice = [-1, 1].flatMap((smer) => [[smer, 'nad'], [smer, 'pod']]);
            for (const [, kde] of [[0, 'nad'], [0, 'pod'], ...pozice]) {
              let tx = Math.max(w / 2 + 2, Math.min(W - w / 2 - 2, b.x));
              const ty = kde === 'nad' ? stred - l.rozptyl - r - 6 : stred + l.rozptyl + r + 15;
              const box = [tx - w / 2, ty - 11, tx + w / 2, ty + 3];
              if (obsazene.some((o) => o[0] < box[2] && box[0] < o[2] && o[1] < box[3] && box[1] < o[3])) continue;
              obsazene.push(box);
              popiskyVrstva.append(G.svg('line', {x1:b.x, x2:tx, y1:kde === 'nad' ? b.cy - r - 1 : b.cy + r + 1, y2:kde === 'nad' ? ty + 2 : ty - 11, class:'roz-voditko'}));
              popiskyVrstva.append(G.svg('text', {x:tx, y:ty, 'text-anchor':'middle', class:'roz-popisek' + (jeVybrany(ctx, b.e) ? ' roz-popisek-vybrany' : '')}, text));
              break;
            }
          }
        }
        y += vys;
      });
      svg.append(popiskyVrstva, bodyVrstva);
      obal.append(svg);
      if (ctx.focusedGeo) svg.querySelector('a[data-geo="' + ctx.focusedGeo + '"]')?.focus({preventScroll:true});
    });

    const leg = [];
    if (ctx.primary?.value != null && entries.includes(ctx.primary)) leg.push({nazev:ctx.primary.country.name, barva:BARVA_PRVNI, tvar:'bod'});
    const druhy = ctx.peer && entries.find((e) => e.country.code === ctx.peer.code);
    if (druhy) leg.push({nazev:druhy.country.name, barva:BARVA_DRUHY, tvar:'bod'});
    if (zvyraznit) leg.push({nazev:NAZVY[zvyraznit], barva:BARVA_ZVYR, tvar:'bod'});
    leg.push({nazev:zvyraznit ? L('Ostatní státy', 'Other countries') : L('Státy', 'Countries'), barva:zvyraznit ? '#c3d0e2' : '#7d9cc8', tvar:'bod'});
    if (osa.mez != null) leg.push({nazev:L('◄ ► hodnota za koncem osy', '◄ ► value beyond the end of the axis'), tvar:'text'});
    for (const m of ref) leg.push({nazev:m.nazev + ' · ' + deps.chartValue(m.value, item), barva:m.barva, tvar:'carka'});
    if (rezim) leg.push({nazev:L('medián řádku', 'row median'), barva:INK, tvar:'svisla'});
    panel.append(legenda(leg));
    ctx.csvButton([[L('Rok', 'Year'), L('Ukazatel', 'Indicator'), L('Jednotka', 'Unit'), L('Kód', 'Code'), L('Stát', 'Country'), L('Oblast', 'Region'), 'EU', L('Hodnota', 'Value'), L('Poznámka', 'Note')],
      ...[...entries].sort((a, b) => b.value - a.value).map((e) => [ctx.year, item.name, item.unit || '%', e.country.code, e.country.name,
        nazevOblasti(e), e.country.eu ? L('ano', 'yes') : L('ne', 'no'), e.value, e.note || ''])], 'roj-' + item.code + '-' + ctx.year);
  }

  // ---------- Krabicové grafy ----------
  function statistika(hodnoty, log) {
    const t = log ? hodnoty.map(Math.log10) : hodnoty;
    const s = G.souhrn(t);
    if (!s) return null;
    const zpet = log ? (v) => 10 ** v : (v) => v;
    const iqr = s.q3 - s.q1, dolniMez = s.q1 - 1.5 * iqr, horniMez = s.q3 + 1.5 * iqr;
    const uvnitr = t.filter((v) => v >= dolniMez - 1e-12 && v <= horniMez + 1e-12);
    return {n:s.n, min:zpet(s.min), max:zpet(s.max), q1:zpet(s.q1), median:zpet(s.median), q3:zpet(s.q3),
      fousDolni:zpet(Math.min(...uvnitr)), fousHorni:zpet(Math.max(...uvnitr)),
      odlehle:(v) => { const x = log ? Math.log10(v) : v; return x < dolniMez - 1e-12 || x > horniMez + 1e-12; }};
  }

  function krabice(panel, ctx) {
    const {entries, item, params, deps} = ctx;
    const osa = osaLog(ctx, entries.map((e) => e.value));
    const rezim = params.get('roz-radky') === 'eu' ? 'eu' : 'oblasti';
    const body = params.get('roz-body') !== 'ne';
    ctx.heading(L('Krabicové grafy', 'Box plots'), (rezim === 'eu' ? L('EU a mimo EU', 'EU and non-EU') : L('Oblasti světa', 'World regions')) + L(' · státy ve výběru · ', ' · countries in the selection · ') + entries.length + ' · ' + ctx.year);
    panel.append(G.lista(
      G.prepinac(L('Skupiny', 'Groups'), 'roz-radky', [[null, L('Oblasti světa', 'World regions')], ['eu', L('EU a mimo EU', 'EU and non-EU')]], rezim === 'eu' ? 'eu' : null, deps.href),
      prepinacOsy(ctx, osa),
      G.prepinac(L('Body států', 'Country dots'), 'roz-body', [[null, L('Zobrazit', 'Show')], ['ne', L('Jen odlehlé', 'Outliers only')]], body ? null : 'ne', deps.href)));
    if (!entries.length) { prazdne(panel); return; }
    const radky = skupiny(rezim, true).map((s) => {
      const staty = entries.filter((e) => patri(e, s));
      return {id:s, staty, stat:statistika(staty.map((e) => e.value), osa.log)};
    }).filter((r) => r.staty.length);
    const hodnoty = entries.map((e) => e.value);
    const formatuj = (v) => deps.chartValue(v, item);
    const popisSkupiny = (r) => NAZVY[r.id] + ' · ' + r.stat.n + L(' st.', mnozne(r.stat.n, [], [' country', ' countries'])) + ' · min ' + formatuj(r.stat.min) + ' · Q1 ' + formatuj(r.stat.q1) +
      L(' · medián ', ' · median ') + formatuj(r.stat.median) + ' · Q3 ' + formatuj(r.stat.q3) + ' · max ' + formatuj(r.stat.max);

    plocha(panel, (obal, W) => {
      const narrow = W < 520, r = 4;
      const levy = narrow ? 12 : 118, pravy = 14, horni = 8, dolni = 42;
      const orez = (v) => osa.mez == null ? v : Math.max(-osa.mez, Math.min(osa.mez, v));
      const meritko = meritkoX(osa.log, Math.min(...hodnoty.map(orez)), Math.max(...hodnoty.map(orez)), levy + r, W - pravy - r);
      const fx = (v) => meritko(orez(v));
      const nazevNad = narrow ? 18 : 0;
      const zaklad = G.vyska(narrow ? 330 : 340, obal);
      const vysRadku = Math.max(narrow ? 62 : 46, (zaklad - horni - dolni) / radky.length);
      const H = horni + dolni + vysRadku * radky.length, y1 = H - dolni;
      const svg = G.svg('svg', {class:'graf-hlavni roz-svg', width:W, height:H, viewBox:'0 0 ' + W + ' ' + H, role:'group',
        'aria-label':L('Krabicové grafy · ', 'Box plots · ') + item.name + ' · ' + ctx.year});
      osaX(svg, meritko, meritko.znacky, horni, y1, ctx);
      const bublina = G.bublina(obal);
      const vrstvaKrabic = G.svg('g', {class:'roz-krabice'}), vrstvaBodu = G.svg('g', {class:'roz-body'}), vrstvaPopisku = G.svg('g', {'aria-hidden':'true'});
      const vrstvaMedianu = G.svg('g', {'aria-hidden':'true', class:'roz-cara'});
      radky.forEach((rd, i) => {
        const yt = horni + i * vysRadku, stred = yt + nazevNad + (vysRadku - nazevNad) / 2;
        const vk = Math.min(26, (vysRadku - nazevNad) * .48);
        if (i) svg.insertBefore(G.svg('line', {x1:narrow ? levy : 8, x2:W - pravy, y1:yt, y2:yt, class:'roz-oddelovac'}), svg.firstChild);
        const nazev = NAZVY[rd.id] + ' · ' + rd.stat.n;
        vrstvaPopisku.append(G.svg('text', narrow ? {x:levy, y:yt + 14, class:'roz-radek-nazev'} : {x:8, y:stred + 4, class:'roz-radek-nazev'}, nazev));
        const s = rd.stat;
        const g = G.svg('g', {class:'roz-krabice-skupina' + (rd.id === 'svet' ? ' roz-svet' : ''), tabindex:'0', role:'img', 'data-klic':'krabice-' + rd.id,
          'aria-label':popisSkupiny(rd)});
        g.append(G.svg('rect', {x:fx(s.min) - 4, y:stred - vk / 2 - 4, width:fx(s.max) - fx(s.min) + 8, height:vk + 8, class:'roz-zasah'}));
        if (s.n >= 5) {
          g.append(G.svg('line', {x1:fx(s.fousDolni), x2:fx(s.q1), y1:stred, y2:stred, class:'roz-fous'}));
          g.append(G.svg('line', {x1:fx(s.q3), x2:fx(s.fousHorni), y1:stred, y2:stred, class:'roz-fous'}));
          for (const v of [s.fousDolni, s.fousHorni]) g.append(G.svg('line', {x1:fx(v), x2:fx(v), y1:stred - vk / 4, y2:stred + vk / 4, class:'roz-fous'}));
          g.append(G.svg('rect', {x:fx(s.q1), y:stred - vk / 2, width:Math.max(1, fx(s.q3) - fx(s.q1)), height:vk, class:'roz-box'}));
        }
        if (s.n >= 5) vrstvaMedianu.append(G.svg('rect', {x:fx(s.q1), y:stred - vk / 2, width:Math.max(1, fx(s.q3) - fx(s.q1)), height:vk, class:'roz-box-obrys'}));
        vrstvaMedianu.append(G.svg('line', {x1:fx(s.median), x2:fx(s.median), y1:stred - vk / 2 - 3, y2:stred + vk / 2 + 3, class:'roz-median'}));
        napojBublinu(g, bublina, () => [G.html('strong', '', NAZVY[rd.id] + ' · ' + s.n + mnozne(s.n, [' států', ' států', ' států'], [' country', ' countries'])),
          G.html('span', 'mono', L('medián ', 'median ') + formatuj(s.median)),
          G.html('small', '', ' · Q1 ' + formatuj(s.q1) + ' · Q3 ' + formatuj(s.q3) + ' · min ' + formatuj(s.min) + ' · max ' + formatuj(s.max) +
            (s.n < 5 ? L(' · málo států na krabici', ' · too few countries for a box') : ''))], () => [fx(s.median), stred - vk / 2]);
        vrstvaKrabic.append(g);
        // Body států: všechny (malý roj kolem středu) nebo jen odlehlé a vybrané.
        const viditelne = rd.staty.filter((e) => body || s.n < 5 || s.odlehle(e.value) || jeVybrany(ctx, e));
        const bb = viditelne.map((e) => ({e, x:fx(e.value)}));
        roj(bb, r, .5);
        const limit = (vysRadku - nazevNad) / 2 - r - 2;
        const maxDy = Math.max(1, ...bb.map((b) => Math.abs(b.dy)));
        const skala = maxDy > limit ? limit / maxDy : 1;
        bb.sort((a, b) => (jeVybrany(ctx, a.e) ? 1 : 0) - (jeVybrany(ctx, b.e) ? 1 : 0));
        for (const b of bb) {
          const vyb = jeVybrany(ctx, b.e), cy = stred + b.dy * skala;
          const a = odkazStatu(ctx, b.e);
          a.setAttribute('data-geo', b.e.country.code + (rd.id === 'svet' ? '' : '-' + rd.id));
          if (rd.id !== 'svet') a.setAttribute('tabindex', '-1');
          const odl = s.n >= 5 && s.odlehle(b.e.value);
          a.append(G.svg('circle', {cx:b.x, cy, r:r + 2, class:'roz-zasah'}));
          const fill = vyb === 'prvni' ? BARVA_PRVNI : vyb === 'druhy' ? BARVA_DRUHY : odl && !body ? '#f3f8ff' : '#7d9cc8';
          const trida = 'roz-bod' + (vyb ? ' roz-bod-vybrany' : '') + (odl ? ' roz-odlehly' : ''), smer = Math.sign(b.e.value - orez(b.e.value));
          // Hodnota za koncem osy: šipka na okraji místo kolečka, stejně jako v roji.
          a.append(smer ? G.svg('path', {d:'M' + (b.x + smer * (r + 1)) + ' ' + cy + 'L' + (b.x - smer * r) + ' ' + (cy - r) + 'V' + (cy + r) + 'Z', fill, class:trida})
            : G.svg('circle', {cx:b.x, cy, r:vyb ? r + 1.5 : r, class:trida, fill}));
          napojBublinu(a, bublina, () => [...obsahBubliny(ctx, b.e), ...(odl ? [G.html('small', '', L(' · odlehlá hodnota', ' · outlier'))] : [])], () => [b.x, cy - r]);
          vrstvaBodu.append(a);
        }
      });
      svg.append(vrstvaKrabic, vrstvaBodu, vrstvaMedianu, vrstvaPopisku);
      obal.append(svg);
    });

    const leg = [{nazev:L('Q1–Q3 (polovina států)', 'Q1–Q3 (middle half of countries)'), barva:'#c6dbf5'}, {nazev:L('medián', 'median'), barva:INK, tvar:'svisla'}];
    if (ctx.primary?.value != null && entries.includes(ctx.primary)) leg.push({nazev:ctx.primary.country.name, barva:BARVA_PRVNI, tvar:'bod'});
    const druhy = ctx.peer && entries.find((e) => e.country.code === ctx.peer.code);
    if (druhy) leg.push({nazev:druhy.country.name, barva:BARVA_DRUHY, tvar:'bod'});
    leg.push({nazev:body ? L('Ostatní státy', 'Other countries') : L('Odlehlé státy', 'Outlying countries'), barva:body ? '#7d9cc8' : '#f3f8ff', tvar:'bod'});
    if (osa.mez != null) leg.push({nazev:L('◄ ► hodnota za koncem osy', '◄ ► value beyond the end of the axis'), tvar:'text'});
    panel.append(legenda(leg));
    ctx.csvButton([[L('Rok', 'Year'), L('Ukazatel', 'Indicator'), L('Jednotka', 'Unit'), L('Skupina', 'Group'), L('Počet států', 'Number of countries'), 'Minimum', 'Q1', L('Medián', 'Median'), 'Q3', 'Maximum', L('Odlehlé státy', 'Outlying countries')],
      ...radky.map((r) => [ctx.year, item.name, item.unit || '%', NAZVY[r.id], r.stat.n, r.stat.min, r.stat.q1, r.stat.median, r.stat.q3, r.stat.max,
        r.stat.n >= 5 ? r.staty.filter((e) => r.stat.odlehle(e.value)).map((e) => e.country.name).join('; ') : ''])],
    'krabice-' + item.code + '-' + ctx.year);
  }

  // ---------- Registrace ----------
  const nabizet = ({section, time}) => !time && section.id !== 'vek';
  G.registruj({id:'histogram', nazev:'Histogram', filtr:true, poradi:30,
    ikona:'M2 16h18 M4 15v-5h4v5 M8 15V4h4v11 M12 15V7h4v8',
    kdy:nabizet, kresli:histogram,
    metoda:L('Výška sloupce udává počet států v intervalu. Počet nebo šířku intervalů zvolíš nad grafem, na logaritmické ose jsou intervaly stejně široké v poměru (po řádech). Sloupce lze skládat podle oblastí světa nebo zvýraznit jednu oblast. Čárkované čáry ukazují medián států EU a medián všech států s údajem (bez ohledu na filtr), plné čáry vybrané státy. Kliknutím nebo klávesou Enter na intervalu zobrazíš jeho státy, šipkami se posuneš na sousední interval.', 'The height of a bar shows how many countries fall into the bin. Set the number or width of bins above the chart; on a logarithmic axis the bins have equal width as ratios (powers of ten). Bars can be stacked by world region, or one region can be highlighted. Dashed lines mark the EU median and the median of all countries with data (regardless of the filter), solid lines the selected countries. Click a bin or press Enter to list its countries; use the arrow keys to move to the next bin.')});
  G.registruj({id:'roj', nazev:L('Roj států', 'Beeswarm'), filtr:true, poradi:32, tecky:true,
    ikona:'M3 10h.1 M6 10h.1 M6 6.5h.1 M9 10h.1 M9 13.5h.1 M9 6.5h.1 M12 10h.1 M12 13.5h.1 M15 10h.1 M18 10h.1',
    kdy:nabizet, kresli:rojStatu,
    metoda:L('Každý bod je jeden stát, jeho poloha na vodorovné ose je hodnota ukazatele. Body se rozestupují nahoru a dolů jen proto, aby se nepřekrývaly; svislá poloha nic neznamená. Řádky mohou oddělit oblasti světa nebo státy EU; svislá čárka je medián řádku, čárkované čáry medián EU a světa. Popsané jsou vybrané státy a nejnižší a nejvyšší hodnoty. Kliknutím na bod vybereš stát ke srovnání.', 'Each dot is one country and its position on the horizontal axis is the value of the indicator. Dots spread up and down only to avoid overlapping; the vertical position has no meaning. Rows can separate world regions or EU countries; the short vertical line is the row median and the dashed lines are the EU and world medians. Labels show the selected countries and the lowest and highest values. Click a dot to choose a country for comparison.')});
  G.registruj({id:'krabice', nazev:L('Krabicové grafy', 'Box plots'), filtr:true, poradi:36,
    ikona:'M2 5h4 M4 3v4 M6 3h8v4H6z M10 3v4 M14 5h5 M19 3v4 M2 14h3 M5 12h6v4H5z M8 12v4 M11 14h7',
    kdy:nabizet, kresli:krabice,
    metoda:L('Krabice sahá od prvního do třetího kvartilu, obsahuje tedy prostřední polovinu států skupiny; tmavá čárka je medián. Vousy končí u nejkrajnějšího státu, který není dál než 1,5násobek šířky krabice (na logaritmické ose se počítá v poměrech). Státy za vousy jsou odlehlé. Skupina s méně než pěti státy má jen medián a body. Řádek Svět zahrnuje všechny státy ve výběru. Kliknutím na bod vybereš stát ke srovnání.', 'The box runs from the first to the third quartile, so it holds the middle half of the countries in the group; the dark line is the median. The whiskers end at the furthest country within 1.5 times the box width (measured as ratios on a logarithmic axis). Countries beyond the whiskers are outliers. A group with fewer than five countries shows only the median and the dots. The World row covers all countries in the selection. Click a dot to choose a country for comparison.')});
})();
