'use strict';

// Dlaždicová mapa (kartogram ze stejně velkých šestiúhelníků nebo čtverců):
// každý stát je jedna dlaždice s dvoupísmenným kódem, takže Malta, Lucembursko
// nebo Kypr jsou vidět stejně jako Německo. Barvy, třídy a střed stupnice
// sdílí s mapou hodnot (StatGrafy.mapa.stupnice) i parametry v adrese.
//
// Rozložení
// ---------
// Mřížka je „odd-r“: liché řádky jsou posunuté o půl dlaždice doprava, takže
// každá dlaždice má šest sousedů (dva vlevo a vpravo, po dvou nahoře a dole).
// Řádek textu = řádek mřížky, „..“ = prázdné místo (moře). Evropa je ruční;
// svět vznikl přiřazením středů států z podkladu mapa.json (Equal Earth)
// k buňkám mřížky – po kontinentech, s minimem součtu čtverců posunů –
// a pak byl ručně dotažen (sousedství, Středomoří, Kavkaz, západní Afrika).
//
// Volby v adrese: vyrez (svet | evropa | asie | afrika | amerika | oceanie),
// dlazdice-tvar (sestiuhelniky | ctverce), dlazdice-popisky (hodnoty | kody),
// mapa-stupnice, mapa-tridy, mapa-stred, mapa-smer, mapa-rozsah, mapa-trida (+ rok).
(() => {
  const S = StatGrafy, M = StatGrafy.mapa;
  const {L, locale, mnozne} = StatJazyk;

  const EVROPA = `
IS .. .. .. NO SE FI EE
.. IE GB .. DK .. LV RU
.. .. .. NL DE PL LT BY
.. .. BE LU CZ SK UA MD
.. .. FR CH LI AT HU RO
.. AD MC IT SI HR RS BG GE AZ
PT ES .. SM .. BA ME MK TR AM
.. .. .. MT .. .. AL EL CY`;

  const SVET = `
.. .. .. .. .. .. .. .. IS .. .. .. NO SE FI EE
.. .. CA .. .. .. .. .. .. IE GB .. DK .. LV RU .. KZ
.. .. US .. .. .. .. .. .. .. .. NL DE PL LT BY .. UZ KG MN KP
.. MX .. .. .. .. .. .. .. .. BE LU CZ SK UA MD .. TM TJ CN KR JP
.. GT BZ .. .. .. .. .. .. .. FR CH LI AT HU RO .. .. AF NP BT
.. SV HN .. .. .. .. .. .. AD MC IT SI HR RS BG GE AZ PK IN BD MM
.. .. NI .. .. .. .. .. PT ES .. SM .. BA ME MK TR AM IR .. .. TH LA
.. CR PA .. .. .. .. .. .. .. .. MT .. .. AL EL CY SY IQ .. .. KH VN
.. .. .. CO VE GY SR .. .. .. .. .. .. .. .. .. LB JO KW .. .. MY .. PH
.. .. EC PE BR .. .. .. .. .. MA DZ TN LY EG IL SA QA AE OM .. ID
.. .. .. BO PY .. .. .. .. .. MR ML NE TD SD ER YE
.. .. CL AR UY .. .. .. GM SN BF BJ NG CF SS ET DJ .. .. .. .. AU
.. .. .. .. .. .. .. .. GW GN CI GH TG CM UG KE SO
.. .. .. .. .. .. .. .. SL LR .. GQ GA CG CD RW .. .. .. .. .. .. NZ
.. .. .. .. .. .. .. .. .. .. .. .. .. AO ZM BI TZ
.. .. .. .. .. .. .. .. .. .. .. .. NA BW ZW MW MZ
.. .. .. .. .. .. .. .. .. .. .. .. .. ZA LS SZ`;

  // Popisky kontinentů ve světovém rozložení (sloupec, řádek mřížky).
  const KONTINENTY = [['amerika', L('Amerika', 'Americas'), 5, 2.2], ['evropa', L('Evropa', 'Europe'), 10.2, -.95], ['asie', L('Asie', 'Asia'), 21.6, .6],
    ['afrika', L('Afrika', 'Africa'), 10, 15.4], ['oceanie', L('Oceánie', 'Oceania'), 21.9, 10.05]];

  function mrizka(text) {
    const vysledek = new Map();
    text.trim().split('\n').forEach((radek, r) => radek.trim().split(/\s+/).forEach((kod, c) => {
      if (kod !== '..') vysledek.set(kod, {c, r});
    }));
    return vysledek;
  }
  const ROZLOZENI = {evropa:mrizka(EVROPA), svet:mrizka(SVET)};
  const VYREZY = [['svet', L('Svět', 'World')], ['evropa', L('Evropa', 'Europe')], ['asie', L('Asie', 'Asia')], ['afrika', L('Afrika', 'Africa')], ['amerika', L('Amerika', 'Americas')], ['oceanie', L('Oceánie', 'Oceania')]];

  // ---------- Geometrie dlaždic ----------
  // Šestiúhelník „špičkou nahoru“ o poloměru R: krok vodorovně √3·R, svisle 1,5·R.
  const R = 10, KROK_X = Math.sqrt(3) * R, KROK_Y = 1.5 * R, CTVEREC = 16;
  const geometrie = (tvar) => tvar === 'ctverce'
    ? {dx:CTVEREC + 1.2, dy:CTVEREC + 1.2, sirka:CTVEREC + 1.2,
      cesta:(k = 1) => { const p = CTVEREC / 2 * k, z = 1.6 * k; return 'M' + (-p + z) + ' ' + -p + 'H' + (p - z) + 'Q' + p + ' ' + -p + ' ' + p + ' ' + (-p + z) +
        'V' + (p - z) + 'Q' + p + ' ' + p + ' ' + (p - z) + ' ' + p + 'H' + (-p + z) + 'Q' + -p + ' ' + p + ' ' + -p + ' ' + (p - z) +
        'V' + (-p + z) + 'Q' + -p + ' ' + -p + ' ' + (-p + z) + ' ' + -p + 'Z'; }}
    : {dx:KROK_X, dy:KROK_Y, sirka:KROK_X,
      cesta:(k = 1) => 'M' + Array.from({length:6}, (_, i) => {
        const a = Math.PI / 3 * i - Math.PI / 2;
        return (R * k * Math.cos(a)).toFixed(2) + ' ' + (R * k * Math.sin(a)).toFixed(2);
      }).join('L') + 'Z'};
  const stredBunky = (g, {c, r}) => [(c + (r & 1) * .5) * g.dx, r * g.dy];

  // ---------- Barvy a text ----------
  // Relativní jas barvy 'rgb(r,g,b)' nebo '#rrggbb' (WCAG).
  function jas(barva) {
    let rgb = /^rgb/.test(barva) ? barva.match(/\d+/g).slice(0, 3).map(Number)
      : /^#[0-9a-f]{6}$/i.test(barva) ? [1, 3, 5].map((i) => parseInt(barva.slice(i, i + 2), 16)) : null;
    if (!rgb) return 1;
    rgb = rgb.map((v) => v / 255).map((c) => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
    return .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2];
  }
  // Tmavé písmo (#13233b, jas ≈ 0,016) nebo bílé – podle vyššího kontrastu.
  const tmavyText = (barva) => {
    const j = jas(barva);
    return (j + .05) / (.016 + .05) >= (1.05) / (j + .05);
  };
  const kratke = new Intl.NumberFormat(locale, {maximumSignificantDigits:3});
  const kompaktni = new Intl.NumberFormat(locale, {maximumSignificantDigits:3, notation:'compact'});
  const kratkeCislo = (v) => (Math.abs(v) >= 10000 ? kompaktni.format(v) : kratke.format(v)).replace(/^-/, '−').replace(/ /g, ' ');
  const statu = (n) => n + ' ' + mnozne(n, ['stát', 'státy', 'států'], ['country', 'countries']);

  // Úklid předchozí mapy v témže panelu (přehrávání, sledování šířky).
  const zniceniPanelu = new WeakMap();

  async function kresli(panel, ctx) {
    zniceniPanelu.get(panel)?.();
    zniceniPanelu.delete(panel);
    const {params, item, deps} = ctx, href = deps.href, el = S.html;
    const rezim = ctx.rezim === 'pohled' ? 'pohled' : 'graf';
    const vychoziVyrez = M.vychoziVyrez(ctx);
    const vyrez = VYREZY.some(([k]) => k === params.get('vyrez')) ? params.get('vyrez') : vychoziVyrez;
    const rozlozeni = vyrez === 'evropa' ? 'evropa' : 'svet';
    const tvar = params.get('dlazdice-tvar') === 'ctverce' ? 'ctverce' : 'sestiuhelniky';
    const jenKody = params.get('dlazdice-popisky') === 'kody';
    const typStupnice = ['kvantily', 'intervaly'].includes(params.get('mapa-stupnice')) ? params.get('mapa-stupnice') : 'spojita';
    const pocetTrid = Math.max(3, Math.min(7, Number(params.get('mapa-tridy')) || 5));
    const rezimStredu = ['nula', 'median', 'ne'].includes(params.get('mapa-stred')) ? params.get('mapa-stred') : 'auto';
    const obracene = params.get('mapa-smer') === 'obracene';
    const rozsahVse = params.get('mapa-rozsah') === 'vse';
    const vybraneTridy = new Set((params.get('mapa-trida') || '').split(',').filter((t) => /^\d$/.test(t)).map(Number));
    const jednotka = item.unit || '%';
    const g = geometrie(tvar);
    const mrizkaStatu = ROZLOZENI[rozlozeni];
    const nazevVyrezu = VYREZY.find(([k]) => k === vyrez)[1];

    // Roky: z ctx.series (vsechnyRoky:true), jinak jen zvolený rok.
    const radkyRoku = (rok) => rok === ctx.year ? ctx.rows : ctx.series?.get(rok)?.rows;
    const roky = [...(ctx.series?.keys() || [])].filter((r) => ctx.series.get(r)?.available?.length)
      .sort((a, b) => Number(a) - Number(b));
    if (!roky.includes(ctx.year)) roky.push(ctx.year), roky.sort((a, b) => Number(a) - Number(b));
    const medianRoku = (rok) => {
      const s = ctx.series?.get(rok);
      if (s && 'median' in s) return s.median;
      const eu = (radkyRoku(rok) || []).filter((r) => r.value != null && r.country.eu !== false).map((r) => r.value);
      return S.souhrn(eu)?.median ?? null;
    };
    // Barvy se počítají ze států, které má rozložení (v Evropě jen evropské dlaždice).
    const naMape = (kod) => mrizkaStatu.has(kod) && ctx.visible.has(kod);
    const vsechnyHodnoty = rozsahVse ? roky.flatMap((r) => (radkyRoku(r) || []).filter((e) => naMape(e.country.code)).map((e) => e.value))
      .filter(Number.isFinite) : null;

    ctx.heading(L('Dlaždicová mapa', 'Tile map'), [item.name, jednotka, nazevVyrezu].join(' · '));

    // --- Ovládání ---
    const hlavniLista = S.lista(
      S.prepinac(L('Výřez', 'Area'), 'vyrez', VYREZY, vyrez, href, {'mapa-pohled':null}),
      S.prepinac(L('Dlaždice', 'Tiles'), 'dlazdice-tvar', [[null, L('Šestiúhelníky', 'Hexagons')], ['ctverce', L('Čtverce', 'Squares')]], tvar === 'ctverce' ? 'ctverce' : null, href),
      S.prepinac(L('Popisky', 'Labels'), 'dlazdice-popisky', [[null, L('Kód a hodnota', 'Code and value')], ['kody', L('Jen kód', 'Code only')]], jenKody ? 'kody' : null, href));
    hlavniLista.querySelectorAll('[aria-label="' + L('Výřez', 'Area') + '"] a')[VYREZY.findIndex(([k]) => k === vychoziVyrez)].dataset.vychozi = '';
    panel.append(hlavniLista);

    const volby = el('details', 'mapa-volby');
    volby.append(el('summary', '', L('Stupnice a střed', 'Scale and midpoint')));
    volby.open = ['mapa-stupnice', 'mapa-tridy', 'mapa-stred', 'mapa-smer', 'mapa-rozsah'].some((k) => params.has(k));
    const radaVoleb = [
      S.prepinac(L('Stupnice', 'Scale'), 'mapa-stupnice', [[null, L('Spojitá', 'Continuous')], ['kvantily', L('Kvantily', 'Quantiles')], ['intervaly', L('Stejné intervaly', 'Equal intervals')]],
        typStupnice === 'spojita' ? null : typStupnice, href, {'mapa-trida':null})];
    if (typStupnice !== 'spojita') radaVoleb.push(S.prepinac(L('Počet tříd', 'Number of classes'), 'mapa-tridy',
      [3, 4, 5, 6, 7].map((n) => [n === 5 ? null : String(n), String(n)]), pocetTrid === 5 ? null : String(pocetTrid), href, {'mapa-trida':null}));
    radaVoleb.push(S.prepinac(L('Střed', 'Midpoint'), 'mapa-stred', [[null, L('Automaticky', 'Automatic')], ['nula', L('Nula', 'Zero')], ['median', L('Medián EU', 'EU median')], ['ne', L('Bez středu', 'No midpoint')]],
      rezimStredu === 'auto' ? null : rezimStredu, href, {'mapa-trida':null}));
    radaVoleb.push(S.prepinac(L('Směr barev', 'Colour direction'), 'mapa-smer', [[null, L('Běžný', 'Normal')], ['obracene', L('Obrácený', 'Reversed')]], obracene ? 'obracene' : null, href));
    radaVoleb.push(S.prepinac(L('Rozsah stupnice', 'Scale range'), 'mapa-rozsah', [[null, L('Zvolený rok', 'Selected year')], ['vse', L('Všechny roky', 'All years')]], rozsahVse ? 'vse' : null, href, {'mapa-trida':null}));
    volby.append(S.lista(...radaVoleb));
    panel.append(volby);

    // Posuvník roku a přehrávání
    const casova = el('div', 'mapa-cas');
    const prehrat = el('button', 'mapa-prehrat', L('Přehrát', 'Play'));
    prehrat.type = 'button';
    const posuvnik = document.createElement('input');
    posuvnik.type = 'range'; posuvnik.min = 0; posuvnik.max = Math.max(0, roky.length - 1); posuvnik.step = 1;
    posuvnik.value = Math.max(0, roky.indexOf(ctx.year));
    posuvnik.setAttribute('aria-label', L('Rok dlaždicové mapy', 'Tile map year'));
    const rokText = el('output', 'mapa-rok', String(ctx.year));
    const krajeRoku = el('span', 'mapa-roky', roky.length > 1 ? roky[0] + '–' + roky.at(-1) : '');
    casova.append(prehrat, rokText, posuvnik, krajeRoku);
    if (roky.length > 1) panel.append(casova);

    const plocha = el('div', 'mapa-plocha dlazdice-plocha');
    const legenda = el('div', 'mapa-legenda dlazdice-legenda');
    panel.append(plocha, legenda);

    // --- Stav roku ---
    let rok = ctx.year, stav = null;
    const csvRadky = [];
    function pripravRok(r) {
      const radky = radkyRoku(r) || [];
      const podleKodu = new Map(radky.map((e) => [e.country.code, e]));
      const sHodnotou = radky.filter((e) => e.value != null && naMape(e.country.code)).sort((a, b) => b.value - a.value);
      const poradi = new Map();
      sHodnotou.forEach((e, i) => poradi.set(e.country.code, i && e.value === sHodnotou[i - 1].value ? poradi.get(sHodnotou[i - 1].country.code) : i + 1));
      const hodnoty = vsechnyHodnoty || sHodnotou.map((e) => e.value);
      const median = medianRoku(r);
      const mn = Math.min(...hodnoty), mx = Math.max(...hodnoty);
      const stred = rezimStredu === 'nula' ? 0 : rezimStredu === 'median' ? median : rezimStredu === 'ne' ? null : (mn < 0 && mx > 0 ? 0 : null);
      const skala = M.stupnice(hodnoty, {typ:typStupnice, tridy:pocetTrid, stred, obracene, orez:true});
      return {rok:r, radky, podleKodu, poradi, pocet:sHodnotou.length, viditelne:sHodnotou, skala, median};
    }

    // --- Rozměry a plátno ---
    const bunky = [...mrizkaStatu.entries()].sort(([, a], [, b]) => a.r - b.r || a.c - b.c);
    const body = new Map(bunky.map(([kod, b]) => [kod, stredBunky(g, b)]));
    const okraj = g.sirka * .75;
    const obrys = (kody) => {
      const xs = kody.map((k) => body.get(k)[0]), ys = kody.map((k) => body.get(k)[1]);
      const x0 = Math.min(...xs) - okraj, y0 = Math.min(...ys) - okraj;
      return [x0, y0, Math.max(...xs) + okraj - x0, Math.max(...ys) + okraj - y0];
    };
    const celek = obrys([...body.keys()]);
    if (rozlozeni === 'svet') { celek[1] -= g.dy * .9; celek[3] += g.dy * 1.6; }
    const kodyVyrezu = rozlozeni === 'svet' && vyrez !== 'svet' ? [...body.keys()].filter((k) => S.oblast(k) === vyrez) : [];
    let box = kodyVyrezu.length ? obrys(kodyVyrezu) : celek;
    const W = Math.max(280, plocha.clientWidth || panel.clientWidth || 600);
    const strop = rozlozeni === 'evropa' ? 640 : 600;
    // V samostatném pohledu nesmí mapa klesnout pod přirozený poměr výřezu (dlaždice by byly drobné).
    let H = Math.max(M.vyskaMapy({W, box, plocha, panel, rezim, strop}), Math.round(Math.min(strop, W * box[3] / box[2], innerHeight * .8)));
    if (rozlozeni === 'svet' && vyrez === 'svet' && W < 640) {
      // Úzký displej: celý svět by měl dlaždice po ~14 px. Mapa je vyšší a výchozí výřez
      // vyplní výšku (střed na Evropě a Africe); posunem nebo oddálením je vidět zbytek.
      H = Math.round(Math.max(H, Math.min(W * 1.2, innerHeight * .72)));
      const sirka = celek[3] * W / H, stredX = 12.6 * g.dx;
      const x0 = Math.max(celek[0], Math.min(celek[0] + celek[2] - sirka, stredX - sirka / 2));
      box = [x0, celek[1], sirka, celek[3]];
    }
    const platno = M.platno({W, H, box, svet:celek, predpona:'dlazdice',
      popis:item.name + ' · ' + ctx.year + L(' · dlaždicová mapa ', ' · tile map: ') + nazevVyrezu,
      popisObalu:L('Dlaždicová mapa · šipky posouvají, + a − přibližují, 0 vrátí výřez, Enter vstoupí na státy (šipkami mezi nimi, Esc zpět)', 'Tile map · arrow keys move, + and − zoom, 0 resets the view, Enter moves to the countries (arrow keys between them, Esc to go back)'),
      srafa:{pozadi:'#f4f6fb', cara:'#7a8ca5', tloustka:.4},
      pamet:{skupina:'dlazdice', klic:[vyrez, tvar, W, H].join('|')}});
    const {svg, zeme, obal, geoNaObraz} = platno;
    svg.classList.add('dlazdice-' + tvar);
    svg.classList.toggle('dlazdice-jen-kody', jenKody);

    // Podklad: ve světě obrys kontinentů, v Evropě obrys EU27 (rozšířené dlaždice pod mapou).
    const podklad = S.svg('g', {class:'dlazdice-podklad', 'aria-hidden':'true'});
    const nadpisy = S.svg('g', {class:'dlazdice-kontinenty', 'aria-hidden':'true'});
    const vrstva = S.svg('g', {class:'dlazdice-vrstva'});
    zeme.append(podklad, vrstva, nadpisy);
    const euKody = new Set((ctx.db?.countries || []).filter((c) => c.eu).map((c) => c.code));
    if (!euKody.size) for (const e of ctx.rows) if (e.country.eu) euKody.add(e.country.code);
    const halo = g.cesta(1.17);
    for (const [kod, [x, y]] of body) {
      const skupina = rozlozeni === 'svet' ? S.oblast(kod) : euKody.has(kod) ? 'eu' : null;
      if (!skupina) continue;
      podklad.append(S.svg('path', {d:halo, transform:'translate(' + x.toFixed(2) + ' ' + y.toFixed(2) + ')', class:'dlazdice-halo dlazdice-halo-' + skupina}));
    }
    if (rozlozeni === 'svet') {
      for (const [oblast, nazev, c, r] of KONTINENTY) {
        const t = S.svg('text', {x:((c) * g.dx).toFixed(1), y:(r * g.dy).toFixed(1), 'text-anchor':'middle', class:'dlazdice-kontinent dlazdice-kontinent-' + oblast}, nazev.toUpperCase());
        nadpisy.append(t);
      }
    }

    // --- Dlaždice ---
    const odkaz = (kod) => href({porovnat:kod === ctx.primary.country.code ? ctx.peer?.code : kod, rok:String(rok)});
    const prvky = new Map(); // kód → {a, tvar, kod, hodnota, trida}
    const cesta = g.cesta(tvar === 'ctverce' ? 1 : .955);
    for (const [kod] of bunky) {
      const [x, y] = body.get(kod);
      const vybrany = ctx.visible.has(kod) && ctx.rows.some((e) => e.country.code === kod);
      const obalDl = vybrany ? S.svg('a', {href:odkaz(kod), 'data-kod':kod, 'data-geo':kod, class:'dlazdice'}) :
        S.svg('g', {class:'dlazdice dlazdice-mimo', 'data-mimo':kod, 'aria-hidden':'true'});
      obalDl.setAttribute('transform', 'translate(' + x.toFixed(2) + ' ' + y.toFixed(2) + ')');
      const vnitrek = S.svg('g', {class:'dlazdice-vnitrek'});
      const tvarDl = S.svg('path', {d:cesta, class:'dlazdice-tvar'});
      const textKod = S.svg('text', {class:'dlazdice-kod', 'text-anchor':'middle', y:jenKody ? 2.3 : .2}, kod);
      const textHodnota = S.svg('text', {class:'dlazdice-hodnota', 'text-anchor':'middle', y:5.9});
      vnitrek.append(tvarDl, textKod, textHodnota);
      obalDl.append(vnitrek);
      if (vybrany) {
        if (kod === ctx.primary.country.code) obalDl.classList.add('dlazdice-prvni');
        if (kod === ctx.peer?.code) obalDl.classList.add('dlazdice-druhy');
      }
      vrstva.append(obalDl);
      prvky.set(kod, {a:obalDl, tvar:tvarDl, kod:textKod, hodnota:textHodnota, vybrany, trida:null});
    }
    // vybrané státy navrch, aby jejich obrys nezakryli sousedé
    for (const kod of [ctx.peer?.code, ctx.primary.country.code]) { const z = prvky.get(kod); if (z?.vybrany) vrstva.append(z.a); }

    // Hodnoty v dlaždicích jen tehdy, když je dlaždice dost velká.
    platno.onUmisteni((t) => {
      const px = t.k * g.sirka;
      svg.classList.toggle('dlazdice-male', px < 23);
      svg.classList.toggle('dlazdice-s-hodnotou', !jenKody && px >= 34);
    });

    function popisStatu(e) {
      const p = stav.poradi.get(e.country.code);
      return [e.country.name, deps.chartValue(e.value, item), p ? L('pořadí ' + p + ' z ' + stav.pocet, 'rank ' + p + ' of ' + stav.pocet) : null, String(stav.rok), e.note]
        .filter(Boolean).join(' · ');
    }

    // --- Obarvení pro rok ---
    function obarvi(r) {
      rok = r;
      stav = pripravRok(r);
      const {podleKodu, skala} = stav;
      rokText.textContent = String(r);
      posuvnik.value = Math.max(0, roky.indexOf(r));
      posuvnik.setAttribute('aria-valuetext', String(r));
      for (const [kod, z] of prvky) {
        if (!z.vybrany) { z.hodnota.textContent = ''; continue; }
        const e = podleKodu.get(kod), v = e?.value;
        const chybi = !Number.isFinite(v) || !skala;
        const barva = chybi ? platno.bezUdaje : skala.barva(v);
        const trida = chybi ? null : skala.trida(v);
        z.trida = trida;
        z.tvar.setAttribute('fill', barva);
        z.a.classList.toggle('dlazdice-chybi', chybi);
        z.a.classList.toggle('je-svetly-text', !chybi && !tmavyText(barva));
        z.a.classList.toggle('dlazdice-ztlumena', vybraneTridy.size > 0 && !vybraneTridy.has(trida));
        z.a.dataset.trida = trida ?? '';
        z.a.setAttribute('href', odkaz(kod));
        z.a.setAttribute('aria-label', e ? popisStatu(e) : kod + L(' · bez údaje', ' · no data'));
        z.hodnota.textContent = chybi ? '—' : kratkeCislo(v);
      }
      kresliLegendu();
      csvRadky.length = 0;
      csvRadky.push(L(['Rok', 'Kód státu', 'Stát', item.name, 'Jednotka', 'Pořadí', 'Třída', 'Od', 'Do', 'Rozložení', 'Sloupec dlaždice', 'Řádek dlaždice', 'Poznámka'],
        ['Year', 'Country code', 'Country', item.name, 'Unit', 'Rank', 'Class', 'From', 'To', 'Layout', 'Tile column', 'Tile row', 'Note']));
      for (const e of stav.radky.filter((x) => naMape(x.country.code))) {
        const tr = Number.isFinite(e.value) && skala?.tridy ? skala.trida(e.value) : null;
        const t2 = tr != null ? skala.tridy[tr] : null;
        const b = mrizkaStatu.get(e.country.code);
        csvRadky.push([r, e.country.code, e.country.name, e.value, jednotka, stav.poradi.get(e.country.code) ?? '', tr != null ? tr + 1 : '',
          t2?.od ?? '', t2?.do ?? '', rozlozeni === 'evropa' ? L('Evropa', 'Europe') : L('Svět', 'World'), b.c + 1, b.r + 1, e.note || '']);
      }
      svg.setAttribute('aria-label', item.name + ' · ' + r + L(' · dlaždicová mapa ', ' · tile map: ') + nazevVyrezu + ' · ' + statu(stav.pocet) + L(' s údajem', ' with data'));
    }

    // --- Legenda (stejná logika jako mapa hodnot) ---
    function zvyrazni(test) {
      svg.classList.toggle('dlazdice-zvyrazneni', Boolean(test));
      for (const [kod, z] of prvky) if (z.vybrany) z.a.classList.toggle('je-zvyraznena', Boolean(test && test(z, stav.podleKodu.get(kod))));
    }
    function kresliLegendu() {
      legenda.replaceChildren();
      const {skala} = stav;
      const krokTrid = skala ? (skala.max - skala.min) / (skala.tridy?.length || 5) : 1;
      const mista = Math.max(0, Math.min(3, 1 - Math.floor(Math.log10(krokTrid || 1))));
      const fmt = new Intl.NumberFormat(locale, {maximumFractionDigits:mista});
      const cislo = {format:(v) => fmt.format(v).replace('-', '−')};
      const stredText = skala?.divergentni ? L(' · střed ', ' · midpoint ') + cislo.format(skala.stred) + (rezimStredu === 'median' ? L(' (medián EU)', ' (EU median)') : '') : '';
      if (!skala) legenda.append(el('p', 'mapa-prazdno', L('Ve výběru nejsou státy s dostupným údajem za rok ' + rok + '.', 'There are no countries with data for ' + rok + ' in the selection.')));
      else if (skala.tridy) {
        const seznam = el('div', 'mapa-tridy');
        seznam.setAttribute('role', 'group');
        seznam.setAttribute('aria-label', L('Třídy hodnot · najetím zvýrazníš dlaždice, kliknutím je ponecháš zvýrazněné', 'Value classes · hover to highlight tiles, click to keep them highlighted'));
        const pocty = skala.tridy.map(() => 0);
        for (const e of stav.viditelne) pocty[skala.trida(e.value)] += 1;
        skala.tridy.forEach((tr, i) => {
          const zapnuta = vybraneTridy.has(i);
          const nove = new Set(vybraneTridy);
          if (zapnuta) nove.delete(i); else nove.add(i);
          const a = document.createElement('a');
          a.className = 'mapa-trida';
          a.href = href({'mapa-trida':nove.size ? [...nove].sort().join(',') : null});
          if (zapnuta) a.setAttribute('aria-pressed', 'true');
          if (vybraneTridy.size && !zapnuta) a.classList.add('je-vypnuta');
          const vzor = el('i', 'mapa-vzor dlazdice-vzor'); vzor.style.background = tr.barva;
          const text = cislo.format(tr.od) + ' – ' + cislo.format(tr.do);
          a.append(vzor, el('span', '', text), el('small', '', pocty[i] + '×'));
          a.title = M.sJednotkou(text, jednotka) + ' · ' + statu(pocty[i]);
          a.setAttribute('aria-label', a.title + (zapnuta ? L(' · zvýrazněno', ' · highlighted') : ''));
          const ukaz = () => zvyrazni((z) => z.trida === i);
          a.addEventListener('pointerenter', ukaz); a.addEventListener('focus', ukaz);
          a.addEventListener('pointerleave', () => zvyrazni(null)); a.addEventListener('blur', () => zvyrazni(null));
          seznam.append(a);
        });
        if (vybraneTridy.size) {
          const zrus = document.createElement('a');
          zrus.className = 'mapa-trida-zrus'; zrus.href = href({'mapa-trida':null}); zrus.textContent = L('Zrušit zvýraznění', 'Clear highlighting');
          seznam.append(zrus);
        }
        legenda.append(el('span', 'mapa-klic-nazev', (typStupnice === 'kvantily' ? L('Kvantilové třídy', 'Quantile classes') : L('Stejně široké třídy', 'Equal-width classes')) + ' · ' + jednotka + stredText), seznam);
      } else {
        const klic = el('div', 'mapa-spojita');
        const pruh = el('div', 'mapa-pruh');
        const {vzorky} = skala;
        const pozice = (v) => (v - skala.min) / ((skala.max - skala.min) || 1) * 100;
        pruh.style.background = 'linear-gradient(90deg,' + Array.from({length:11}, (_, i) =>
          skala.barva(skala.min + (skala.max - skala.min) * i / 10) + ' ' + i * 10 + '%').join(',') + ')';
        const znacky = el('div', 'mapa-znacky');
        for (const v of vzorky) { const s = el('span', '', (v === skala.min && skala.dole ? '≤ ' : v === skala.max && skala.nahore ? '≥ ' : '') + cislo.format(v)); s.style.left = pozice(v) + '%'; znacky.append(s); }
        // značky států ve výběru (primární a srovnávaný) nad pruhem
        for (const [kod, trida] of [[ctx.primary.country.code, 'je-prvni'], [ctx.peer?.code, 'je-druhy']]) {
          const v = kod && stav.podleKodu.get(kod)?.value;
          if (!Number.isFinite(v) || !naMape(kod)) continue;
          const z = el('span', 'dlazdice-pruh-stat ' + trida, kod);
          z.style.left = Math.max(0, Math.min(100, pozice(v))) + '%';
          z.title = stav.podleKodu.get(kod).country.name + ' · ' + deps.chartValue(v, item);
          pruh.append(z);
        }
        const ukazatel = el('i', 'mapa-pruh-ukazatel'); ukazatel.hidden = true;
        pruh.append(ukazatel);
        const stitek = el('span', 'mapa-pruh-stitek');
        pruh.addEventListener('pointermove', (ev) => {
          const bx = pruh.getBoundingClientRect(), p = Math.max(0, Math.min(1, (ev.clientX - bx.left) / bx.width));
          const v = skala.min + p * (skala.max - skala.min), d = (skala.max - skala.min) / 10;
          ukazatel.hidden = false; ukazatel.style.left = p * 100 + '%';
          const zaDole = skala.dole && p <= .05, zaNahore = skala.nahore && p >= .95;
          const v0 = zaDole ? -Infinity : v - d / 2, v1 = zaNahore ? Infinity : v + d / 2;
          zvyrazni((z, e) => e && Number.isFinite(e.value) && e.value >= v0 && e.value <= v1);
          const n = stav.viditelne.filter((e) => e.value >= v0 && e.value <= v1).length;
          stitek.textContent = M.sJednotkou(zaDole ? '≤ ' + cislo.format(v1) : zaNahore ? '≥ ' + cislo.format(v0) : cislo.format(v0) + ' – ' + cislo.format(v1), jednotka) + ' · ' + statu(n);
        });
        pruh.addEventListener('pointerleave', () => { ukazatel.hidden = true; stitek.textContent = ''; zvyrazni(null); });
        klic.append(el('span', 'mapa-klic-nazev', L('Spojitá stupnice · ', 'Continuous scale · ') + jednotka + stredText), pruh, znacky, stitek);
        legenda.append(klic);
      }
      const pata = el('div', 'mapa-pata');
      pata.append(el('span', 'mapa-klic-chybi', L('Bez údaje', 'No data')),
        ...(svg.querySelector('.dlazdice-mimo') ? [el('span', 'mapa-klic-mimo', L('Mimo výběr', 'Not in selection'))] : []),
        el('span', 'dlazdice-klic-halo' + (rozlozeni === 'evropa' ? ' je-eu' : ''),
          rozlozeni === 'evropa' ? L('Podklad: členské státy EU', 'Background: EU member states') : L('Podklad: kontinenty', 'Background: continents')),
        el('span', 'dlazdice-klic-pocet', statu(stav.pocet) + L(' s údajem · každý stát jedna dlaždice', ' with data · one tile per country')));
      legenda.append(pata);
    }

    // --- Plátno na stránce ---
    plocha.replaceChildren(obal);
    const bublina = S.bublina(plocha);
    platno.onTah(() => bublina.skryj());
    const obsahBubliny = (kod) => {
      const e = stav.podleKodu.get(kod);
      if (!e) return null;
      const p = stav.poradi.get(kod);
      const silne = document.createElement('strong'); silne.textContent = e.country.name + ' ';
      const d = document.createElement('div');
      d.append(silne, el('span', 'mono', deps.chartValue(e.value, item)), document.createElement('br'),
        el('small', '', [p ? L('pořadí ' + p + ' z ' + stav.pocet, 'rank ' + p + ' of ' + stav.pocet) : L('bez údaje', 'no data'), String(stav.rok)].join(' · ')));
      if (e.note) d.append(document.createElement('br'), el('small', '', e.note));
      return d;
    };
    svg.addEventListener('pointerover', (ev) => {
      if (platno.tahne() && platno.tazeno()) return;
      const a = ev.target.closest('a[data-kod]');
      if (!a) { bublina.skryj(); return; }
      vrstva.append(a); // najetá dlaždice navrch (zvětšení a obrys nepřekryjí sousedé)
      const o = obsahBubliny(a.dataset.kod);
      if (o) bublina.ukazU(o, ev);
    });
    svg.addEventListener('pointermove', (ev) => {
      if (platno.tazeno() || ev.pointerType === 'touch') return;
      const a = ev.target.closest('a[data-kod]');
      if (a) { const o = obsahBubliny(a.dataset.kod); if (o) bublina.ukazU(o, ev); }
    });
    svg.addEventListener('pointerleave', () => bublina.skryj());
    svg.addEventListener('focusin', (ev) => {
      const a = ev.target.closest('a[data-kod]'), bod = a && body.get(a.dataset.kod);
      if (!bod) return;
      let [x, y] = geoNaObraz(bod);
      if (x < 0 || x > W || y < 0 || y > H) {
        const t = platno.t;
        platno.nastavPohled({tx:t.tx + W / 2 - x, ty:t.ty + H / 2 - y});
        [x, y] = geoNaObraz(bod);
      }
      const bx = svg.getBoundingClientRect(), pb = plocha.getBoundingClientRect(), m = bx.width / W;
      const o = obsahBubliny(a.dataset.kod);
      if (o) bublina.ukaz(o, bx.left - pb.left + x * m, bx.top - pb.top + (y - platno.t.k * g.dy * .55) * m);
    });
    svg.addEventListener('focusout', () => bublina.skryj());

    // --- Přehrávání ---
    let zastavPrehravani = null;
    const zapisRok = () => { if (String(rok) !== String(ctx.year)) location.hash = href({rok:String(rok)}); };
    posuvnik.addEventListener('input', () => { zastav(false); obarvi(roky[Number(posuvnik.value)]); });
    posuvnik.addEventListener('change', () => zapisRok());
    function zastav(zapsat) {
      if (!zastavPrehravani) return;
      zastavPrehravani(); zastavPrehravani = null;
      prehrat.textContent = L('Přehrát', 'Play'); prehrat.removeAttribute('aria-pressed');
      if (zapsat) zapisRok();
    }
    prehrat.onclick = () => {
      if (zastavPrehravani) { zastav(true); return; }
      prehrat.textContent = L('Zastavit', 'Stop'); prehrat.setAttribute('aria-pressed', 'true');
      zastavPrehravani = S.prehravej(roky, rok, 900, (r) => {
        if (!svg.isConnected) { znic(); return; }
        obarvi(r);
      }, () => { zastavPrehravani = null; if (svg.isConnected) { prehrat.textContent = L('Přehrát', 'Play'); prehrat.removeAttribute('aria-pressed'); zapisRok(); } });
    };

    // --- Zničení (překreslení panelu nebo odpojení plochy) ---
    let sledovac = null, znicena = false;
    function znic() {
      if (znicena) return;
      znicena = true;
      zastavPrehravani?.(); zastavPrehravani = null;
      sledovac?.disconnect(); sledovac = null;
      bublina.skryj();
      if (zniceniPanelu.get(panel) === znic) zniceniPanelu.delete(panel);
    }
    zniceniPanelu.set(panel, znic);

    obarvi(ctx.year);
    platno.umisti();
    ctx.csvButton(csvRadky, [L('dlazdicova-mapa', 'tile-map'), L(rozlozeni, rozlozeni === 'evropa' ? 'europe' : 'world'), item.code, ctx.year].join('-'));

    M.putovniFokus(obal, svg, {vychozi:ctx.focusedGeo || ctx.primary.country.code});
    if (ctx.focusedGeo) svg.querySelector('a[data-geo="' + ctx.focusedGeo + '"]')?.focus({preventScroll:true});

    sledovac = new ResizeObserver(() => {
      if (!plocha.isConnected) { znic(); return; }
      const w = plocha.clientWidth;
      if (w && Math.abs(w - W) > 40 && !zastavPrehravani) { sledovac.disconnect(); S.prekresli(); }
    });
    sledovac.observe(plocha);
  }

  S.registruj({
    id:'mapa-dlazdice', rodina:'mapa', nazev:L('Dlaždicová mapa', 'Tile map'), poradi:24,
    ikona:'M6 2l3 1.75v3.5L6 9 3 7.25v-3.5z M12 2l3 1.75v3.5L12 9 9 7.25v-3.5z M9 7.25l3 1.75v3.5l-3 1.75-3-1.75v-3.5z M15 7.25l3 1.75v3.5l-3 1.75-3-1.75v-3.5z',
    filtr:true, vsechnyRoky:true,
    kresli,
    rozlozeni:ROZLOZENI,
    metoda:L('Každý stát je jedna stejně velká dlaždice s dvoupísmenným kódem, takže malé státy jako Malta, Lucembursko nebo Kypr jsou vidět stejně jako velké. ', 'Each country is one tile of the same size with a two-letter code, so small countries such as Malta, Luxembourg or Cyprus are as visible as large ones. ') +
      L('Plocha tu tedy neodpovídá rozloze ani počtu obyvatel; poloha dlaždic je jen přibližně zeměpisná. Evropa má ručně sestavené rozložení, svět vychází ze středů států na mapě v projekci Equal Earth, přiřazených k nejbližším volným dlaždicím po kontinentech, a je ručně dotažen. ', 'The area therefore does not reflect land area or population, and the position of the tiles is only roughly geographical. The layout of Europe was arranged by hand. The world layout starts from the centres of countries on an Equal Earth map, assigned to the nearest free tiles by continent, and was then adjusted by hand. ') +
      L('Barva odpovídá hodnotě na stejné stupnici jako u mapy hodnot: spojité, kvantilové nebo se stejně širokými třídami, případně divergentní kolem nuly nebo mediánu EU27. Text v dlaždici je tmavý nebo bílý podle kontrastu s barvou. ', 'The colour shows the value on the same scale as the map of values: continuous, quantile or equal-width classes, optionally diverging around zero or the EU27 median. The text in a tile is dark or white, depending on the contrast with the colour. ') +
      L('Najetím nebo fokusem zobrazíš přesnou hodnotu a pořadí, najetím na třídu v legendě zvýrazníš její státy. Šrafa znamená chybějící údaj, šedá stát mimo výběr filtrů. Posuvník a tlačítko Přehrát ukazují jiné roky. Kliknutím na dlaždici vybereš stát ke srovnání.', 'Hover over or focus a tile to see the exact value and rank, hover over a class in the legend to highlight its countries. Hatching means missing data, grey means a country outside the filter selection. The slider and the Play button show other years. Click a tile to select the country for comparison.')
  });
})();
