'use strict';

// Mapa: kartogram nebo proporcionální kruhy na podkladu Natural Earth.
// Volby v adrese: vyrez, mapa-znacka, mapa-stupnice, mapa-tridy, mapa-stred,
// mapa-smer, mapa-rozsah, mapa-trida, mapa-popisky (+ rok).
(() => {
  const S = StatGrafy;

  // Výřezy v souřadnicích podkladu mapa.json (svět 0 −12 1000 444).
  const vyrezy = {
    svet:{nazev:'Svět', box:null},
    evropa:{nazev:'Evropa', box:null},
    asie:{nazev:'Asie', box:[555, 0, 345, 255]},
    'blizky-vychod':{nazev:'Blízký východ', box:[540, 72, 135, 105]},
    afrika:{nazev:'Afrika', box:[425, 95, 230, 305]},
    amerika:{nazev:'Amerika', box:[60, -10, 360, 432]},
    oceanie:{nazev:'Oceánie', box:[750, 200, 245, 225]}
  };
  const absolutni = (item) => ['hdp', 'obyvatele'].includes(item.code) || item.topic === 'vek';

  let podklad = null;
  function nactiPodklad() {
    if (!podklad) {
      const vlozeny = document.getElementById('map-snapshot');
      podklad = (vlozeny ? Promise.resolve().then(() => JSON.parse(vlozeny.textContent)) :
        fetch('mapa.json?v=1').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }))
        .catch((e) => { podklad = null; throw e; });
    }
    return podklad;
  }

  // Stav, který přežije překreslení (přiblížení není v adrese).
  let pohled = null;        // {klic, k, tx, ty}
  let zastavPrehravani = null;
  let sledovac = null;

  const cislo = new Intl.NumberFormat('cs-CZ', {maximumSignificantDigits:4});

  // ---------- Barevná stupnice ----------
  function stupnice(hodnoty, {typ, tridy, stred, obracene}) {
    const s = hodnoty.filter(Number.isFinite).sort((a, b) => a - b);
    if (!s.length) return null;
    const min = s[0], max = s.at(-1);
    const c = stred != null && stred > min && stred < max ? stred : null;
    const {zaporne, stred:sedy, kladne} = S.divergentni;
    const [svetla, tmava] = S.sekvencni;
    const otoc = (t) => obracene ? (c != null ? -t : 1 - t) : t;
    // t v [0,1] (sekvenční) nebo [−1,1] (divergentní)
    const poloha = (v) => {
      if (c != null) return v < c ? -(c - v) / (c - min) : (v - c) / ((max - c) || 1);
      return max === min ? .65 : (v - min) / (max - min);
    };
    const barvaT = (t) => c != null ? (t < 0 ? S.mix(sedy, zaporne, -t) : S.mix(sedy, kladne, t)) : S.mix(svetla, tmava, t);
    const spojita = (v) => barvaT(otoc(poloha(v)));
    const vysledek = {min, max, stred:c, divergentni:c != null, typ};
    if (typ !== 'kvantily' && typ !== 'intervaly') return {...vysledek, barva:spojita, trida:() => null, tridy:null};

    let hranice;
    if (typ === 'kvantily') {
      hranice = Array.from({length:tridy - 1}, (_, i) => S.kvantil(s, (i + 1) / tridy));
    } else if (c != null) {
      // Stejně široké třídy na každé straně středu, střed je vždy hranicí.
      const dole = Math.max(1, Math.min(tridy - 1, Math.round(tridy * (c - min) / (max - min)))), nahore = tridy - dole;
      hranice = [...Array.from({length:dole - 1}, (_, i) => min + (c - min) * (i + 1) / dole), c,
        ...Array.from({length:nahore - 1}, (_, i) => c + (max - c) * (i + 1) / nahore)];
    } else {
      hranice = Array.from({length:tridy - 1}, (_, i) => min + (max - min) * (i + 1) / tridy);
    }
    hranice = [...new Set(hranice.map((v) => Number(v.toPrecision(12))))].filter((v) => v > min && v < max);
    const meze = [min, ...hranice, max];
    const seznam = meze.slice(0, -1).map((od, i) => ({od, do:meze[i + 1], posledni:i === meze.length - 2}));
    const pod = seznam.filter((t) => c != null && t.do <= c), nad = seznam.filter((t) => c != null && t.od >= c);
    seznam.forEach((t, i) => {
      let tt;
      if (c == null) tt = seznam.length === 1 ? .65 : .08 + .92 * i / (seznam.length - 1);
      else if (pod.includes(t)) tt = -(pod.length - pod.indexOf(t)) / pod.length;
      else if (nad.includes(t)) tt = (nad.indexOf(t) + 1) / nad.length;
      else tt = 0;
      t.barva = barvaT(otoc(tt));
    });
    const trida = (v) => {
      if (!Number.isFinite(v)) return null;
      const i = seznam.findIndex((t) => v < t.do || t.posledni);
      return i < 0 ? seznam.length - 1 : i;
    };
    return {...vysledek, barva:(v) => seznam[trida(v)].barva, trida, tridy:seznam};
  }

  // ---------- Hlavní kreslení ----------
  async function kresli(panel, ctx) {
    zastavPrehravani?.(); zastavPrehravani = null;
    sledovac?.disconnect(); sledovac = null;
    const {params, item, deps} = ctx, href = deps.href, el = S.html;
    const vyrez = vyrezy[params.get('vyrez')] ? params.get('vyrez') : 'svet';
    const vychoziZnacka = absolutni(item) ? 'kruhy' : 'barvy';
    const znacka = ['kruhy', 'barvy'].includes(params.get('mapa-znacka')) ? params.get('mapa-znacka') : vychoziZnacka;
    const typStupnice = ['kvantily', 'intervaly'].includes(params.get('mapa-stupnice')) ? params.get('mapa-stupnice') : 'spojita';
    const pocetTrid = Math.max(3, Math.min(7, Number(params.get('mapa-tridy')) || 5));
    const rezimStredu = ['nula', 'median', 'ne'].includes(params.get('mapa-stred')) ? params.get('mapa-stred') : 'auto';
    const obracene = params.get('mapa-smer') === 'obracene';
    const rozsahVse = params.get('mapa-rozsah') === 'vse';
    const popisky = ['krajni', 'zadne'].includes(params.get('mapa-popisky')) ? params.get('mapa-popisky') : 'vybrane';
    const vybraneTridy = new Set((params.get('mapa-trida') || '').split(',').filter((t) => /^\d$/.test(t)).map(Number));
    const kruhy = znacka === 'kruhy';
    const jednotka = item.unit || '%';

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
    const vsechnyHodnoty = rozsahVse ? roky.flatMap((r) => (radkyRoku(r) || []).filter((e) => ctx.visible.has(e.country.code)).map((e) => e.value))
      .filter(Number.isFinite) : null;

    ctx.heading(kruhy ? 'Mapa proporcionálních kruhů' : 'Mapa hodnot', [item.name, jednotka].join(' · '));

    // --- Ovládání ---
    const vyrezNav = S.prepinac('Výřez', 'vyrez', Object.entries(vyrezy).map(([k, v]) => [k === 'svet' ? null : k, v.nazev]),
      vyrez === 'svet' ? null : vyrez, href);
    const znackaNav = S.prepinac('Znázornění', 'mapa-znacka', vychoziZnacka === 'kruhy' ? [[null, 'Kruhy'], ['barvy', 'Barvy']] :
      [[null, 'Barvy'], ['kruhy', 'Kruhy']], znacka === vychoziZnacka ? null : znacka, href);
    panel.append(S.lista(vyrezNav, znackaNav));

    const volby = el('details', 'mapa-volby');
    const souhrnVoleb = el('summary', '', 'Stupnice, střed a popisky');
    volby.append(souhrnVoleb);
    volby.open = ['mapa-stupnice', 'mapa-tridy', 'mapa-stred', 'mapa-smer', 'mapa-rozsah', 'mapa-popisky'].some((k) => params.has(k));
    const radaVoleb = [];
    if (!kruhy) {
      radaVoleb.push(S.prepinac('Stupnice', 'mapa-stupnice', [[null, 'Spojitá'], ['kvantily', 'Kvantily'], ['intervaly', 'Stejné intervaly']],
        typStupnice === 'spojita' ? null : typStupnice, href, {'mapa-trida':null}));
      if (typStupnice !== 'spojita') radaVoleb.push(S.prepinac('Počet tříd', 'mapa-tridy',
        [3, 4, 5, 6, 7].map((n) => [n === 5 ? null : String(n), String(n)]), pocetTrid === 5 ? null : String(pocetTrid), href, {'mapa-trida':null}));
      radaVoleb.push(S.prepinac('Střed', 'mapa-stred', [[null, 'Automaticky'], ['nula', 'Nula'], ['median', 'Medián EU'], ['ne', 'Bez středu']],
        rezimStredu === 'auto' ? null : rezimStredu, href, {'mapa-trida':null}));
      radaVoleb.push(S.prepinac('Směr barev', 'mapa-smer', [[null, 'Běžný'], ['obracene', 'Obrácený']], obracene ? 'obracene' : null, href));
    }
    radaVoleb.push(S.prepinac('Rozsah stupnice', 'mapa-rozsah', [[null, 'Zvolený rok'], ['vse', 'Všechny roky']], rozsahVse ? 'vse' : null, href, {'mapa-trida':null}));
    radaVoleb.push(S.prepinac('Popisky', 'mapa-popisky', [[null, 'Vybrané státy'], ['krajni', 'Krajní hodnoty'], ['zadne', 'Žádné']],
      popisky === 'vybrane' ? null : popisky, href));
    volby.append(S.lista(...radaVoleb));
    panel.append(volby);

    // Posuvník roku a přehrávání
    const casova = el('div', 'mapa-cas');
    const prehrat = el('button', 'mapa-prehrat', 'Přehrát');
    prehrat.type = 'button';
    const posuvnik = document.createElement('input');
    posuvnik.type = 'range'; posuvnik.min = 0; posuvnik.max = Math.max(0, roky.length - 1); posuvnik.step = 1;
    posuvnik.value = Math.max(0, roky.indexOf(ctx.year));
    posuvnik.setAttribute('aria-label', 'Rok mapy');
    const rokText = el('output', 'mapa-rok', String(ctx.year));
    const krajeRoku = el('span', 'mapa-roky', roky.length > 1 ? roky[0] + '–' + roky.at(-1) : '');
    casova.append(prehrat, rokText, posuvnik, krajeRoku);
    if (roky.length > 1) panel.append(casova);

    const plocha = el('div', 'mapa-plocha');
    const legenda = el('div', 'mapa-legenda');
    panel.append(plocha, legenda);
    plocha.textContent = 'Načítání mapy…';

    let data;
    try { data = await nactiPodklad(); }
    catch {
      if (!plocha.isConnected) return;
      const znovu = el('button', 'visual-download', 'Načíst znovu');
      znovu.type = 'button';
      znovu.onclick = () => { panel.replaceChildren(); kresli(panel, ctx).then(() => S.nastroje(panel)); };
      plocha.replaceChildren(el('p', '', 'Mapový podklad se nepodařilo načíst.'), znovu);
      return;
    }
    if (!plocha.isConnected) return;
    vyrezy.svet.box = data.world; vyrezy.evropa.box = data.europe;

    // --- Stav roku ---
    let rok = ctx.year, stav = null;
    const csvRadky = [];
    function pripravRok(r) {
      const radky = radkyRoku(r) || [];
      const podleKodu = new Map(radky.map((e) => [e.country.code, e]));
      const sHodnotou = radky.filter((e) => e.value != null).sort((a, b) => b.value - a.value);
      const poradi = new Map();
      sHodnotou.forEach((e, i) => poradi.set(e.country.code, i && e.value === sHodnotou[i - 1].value ? poradi.get(sHodnotou[i - 1].country.code) : i + 1));
      const viditelne = sHodnotou.filter((e) => ctx.visible.has(e.country.code));
      const hodnoty = vsechnyHodnoty || viditelne.map((e) => e.value);
      const median = medianRoku(r);
      const mn = Math.min(...hodnoty), mx = Math.max(...hodnoty);
      const stred = rezimStredu === 'nula' ? 0 : rezimStredu === 'median' ? median : rezimStredu === 'ne' ? null : (mn < 0 && mx > 0 ? 0 : null);
      const skala = stupnice(hodnoty, {typ:typStupnice, tridy:pocetTrid, stred, obracene});
      const maxAbs = Math.max(0, ...hodnoty.map(Math.abs));
      return {rok:r, radky, podleKodu, poradi, pocet:sHodnotou.length, viditelne, skala, median, maxAbs};
    }

    // --- Rozměry a přiblížení ---
    const W = Math.max(280, plocha.clientWidth || panel.clientWidth || 600);
    const box = vyrezy[vyrez].box;
    const zakladVysky = Math.round(Math.min(560, Math.max(W < 520 ? 200 : 260, W * box[3] / box[2])));
    const H = S.vyska(zakladVysky, panel);
    const prilozeni = (b) => {
      const k = Math.min(W / b[2], H / b[3]);
      return {k, tx:(W - b[2] * k) / 2 - b[0] * k, ty:(H - b[3] * k) / 2 - b[1] * k};
    };
    const vychozi = prilozeni(box), svet = prilozeni(data.world);
    const kMin = Math.min(vychozi.k, svet.k) * .8, kMax = vychozi.k * 24;
    const klic = [vyrez, W, H].join('|');
    let t = pohled?.klic === klic ? {...pohled} : {...vychozi};
    const omez = () => {
      t.k = Math.max(kMin, Math.min(kMax, t.k));
      const [wx, wy, ww, wh] = data.world, okraj = 60;
      t.tx = Math.min(W - okraj - wx * t.k, Math.max(okraj - (wx + ww) * t.k, t.tx));
      t.ty = Math.min(H - okraj - wy * t.k, Math.max(okraj - (wy + wh) * t.k, t.ty));
    };
    omez();

    const svg = S.svg('svg', {class:'graf-hlavni mapa-svg', viewBox:'0 0 ' + W + ' ' + H, width:W, height:H, role:'group',
      'aria-label':item.name + ' · ' + ctx.year + ' · mapa ' + vyrezy[vyrez].nazev});
    const defs = S.svg('defs');
    const srafa = S.svg('pattern', {id:'mapa-bez-udaje', width:4, height:4, patternUnits:'userSpaceOnUse', patternTransform:'rotate(40)'});
    const srafaPozadi = S.svg('rect', {width:4, height:4, fill:'#f4f6fb'}), srafaCara = S.svg('path', {d:'M0 0V4', stroke:'#71839c', 'stroke-width':2});
    srafa.append(srafaPozadi, srafaCara);
    defs.append(srafa);
    const more = S.svg('rect', {class:'mapa-more', x:0, y:0, width:W, height:H});
    const zeme = S.svg('g', {class:'mapa-zeme'});
    const body = S.svg('g', {class:'mapa-body'});
    const popis = S.svg('g', {class:'mapa-popisky', 'aria-hidden':'true'});
    svg.append(defs, more, zeme, body, popis);

    const prvky = new Map(); // kód → {f, tvar, odkaz, bod}
    const odkaz = (kod) => href({porovnat:kod === ctx.primary.country.code ? ctx.peer?.code : kod, rok:String(rok)});
    for (const f of data.features) {
      const tvar = S.svg('path', {class:'mapa-stat', d:f.path, 'fill-rule':'evenodd'});
      const vybrany = ctx.visible.has(f.code) && ctx.rows.some((e) => e.country.code === f.code);
      const zaznam = {f, tvar, vybrany, odkaz:null};
      if (vybrany) {
        const a = S.svg('a', {href:odkaz(f.code), 'data-geo':f.code, 'data-kod':f.code});
        a.append(tvar);
        if (f.code === ctx.primary.country.code) a.classList.add('mapa-prvni');
        if (f.code === ctx.peer?.code) a.classList.add('mapa-druhy');
        zaznam.odkaz = a;
        zeme.append(a);
      } else {
        tvar.classList.add('mapa-mimo');
        zeme.append(tvar);
      }
      prvky.set(f.code, zaznam);
    }

    const geoNaObraz = ([x, y]) => [x * t.k + t.tx, y * t.k + t.ty];
    let kruhyPrvky = [], popiskyPrvky = [];
    function umisti() {
      zeme.setAttribute('transform', 'matrix(' + [t.k, 0, 0, t.k, t.tx, t.ty].join(',') + ')');
      const s = 5 / t.k;
      for (const e of [srafa, srafaPozadi]) { e.setAttribute('width', s); e.setAttribute('height', s); }
      srafaCara.setAttribute('d', 'M0 0V' + s); srafaCara.setAttribute('stroke-width', s * .45);
      for (const {e, bod} of kruhyPrvky) { const [x, y] = geoNaObraz(bod); e.setAttribute('cx', x.toFixed(1)); e.setAttribute('cy', y.toFixed(1)); }
      rozmistiPopisky();
      tlacitkoVychozi.disabled = Math.abs(t.k - vychozi.k) < 1e-6 && Math.abs(t.tx - vychozi.tx) < .5 && Math.abs(t.ty - vychozi.ty) < .5;
      svg.classList.toggle('je-priblizena', t.k > vychozi.k * 1.05);
      pohled = {klic, ...t};
    }

    // --- Obarvení pro rok ---
    function popisStatu(e) {
      const p = stav.poradi.get(e.country.code);
      return [e.country.name, deps.chartValue(e.value, item), p ? 'pořadí ' + p + ' z ' + stav.pocet : null, String(stav.rok), e.note]
        .filter(Boolean).join(' · ');
    }
    function obarvi(r) {
      rok = r;
      stav = pripravRok(r);
      const {podleKodu, skala, maxAbs} = stav;
      rokText.textContent = String(r);
      posuvnik.value = Math.max(0, roky.indexOf(r));
      posuvnik.setAttribute('aria-valuetext', String(r));
      const maxR = Math.max(10, Math.min(38, Math.min(W, H) * .075));
      body.replaceChildren();
      kruhyPrvky = [];
      const male = [], kruhySeznam = [];
      for (const [kod, z] of prvky) {
        if (!z.vybrany) continue;
        const e = podleKodu.get(kod);
        const v = e?.value;
        const chybi = !Number.isFinite(v);
        const trida = chybi || kruhy ? null : skala?.trida(v);
        const barva = chybi ? 'url(#mapa-bez-udaje)' : kruhy ? '#cbdcf1' : skala.barva(v);
        z.tvar.setAttribute('fill', barva);
        z.trida = trida;
        z.odkaz.dataset.trida = trida ?? '';
        z.odkaz.classList.toggle('mapa-chybi', chybi);
        z.odkaz.classList.toggle('mapa-ztlumeny', vybraneTridy.size > 0 && !kruhy && !vybraneTridy.has(trida));
        z.odkaz.setAttribute('href', odkaz(kod));
        z.odkaz.setAttribute('aria-label', e ? popisStatu(e) : kod);
        if (kruhy && !chybi) {
          const rr = maxAbs > 0 ? maxR * Math.sqrt(Math.abs(v) / maxAbs) : 0;
          kruhySeznam.push({kod, rr: Math.max(rr, 2), v});
        } else if (!z.f.path || ['MT', 'LU'].includes(kod)) {
          male.push({kod, barva});
        }
      }
      // malé státy jako tečky, kruhy od největšího (menší navrch)
      for (const {kod, barva} of male) {
        const z = prvky.get(kod);
        const a = S.svg('a', {href:odkaz(kod), tabindex:z.f.path ? '-1' : null, 'data-kod':kod, 'data-geo':z.f.path ? null : kod,
          'aria-label':podleKodu.get(kod) ? popisStatu(podleKodu.get(kod)) : kod, class:z.odkaz.getAttribute('class')});
        const c = S.svg('circle', {r:4.5, fill:barva, class:'mapa-tecka'});
        a.append(c);
        body.append(a);
        kruhyPrvky.push({e:c, bod:z.f.point});
        if (!z.f.path) { z.odkaz.remove(); z.odkaz = a; }
      }
      kruhySeznam.sort((a, b) => b.rr - a.rr);
      for (const {kod, rr, v} of kruhySeznam) {
        const z = prvky.get(kod);
        const a = S.svg('a', {href:odkaz(kod), tabindex:'-1', 'data-kod':kod, class:z.odkaz.getAttribute('class')});
        const c = S.svg('circle', {r:rr.toFixed(1), class:'mapa-kruh' + (v < 0 ? ' je-zaporny' : '')});
        a.append(c);
        body.append(a);
        kruhyPrvky.push({e:c, bod:z.f.point});
      }
      // zachovat původní ARIA odkazy pro malé státy bez obrysu: odkaz v body
      pripravPopisky();
      umisti();
      kresliLegendu();
      // CSV pro aktuální rok
      csvRadky.length = 0;
      csvRadky.push(['Rok', 'Kód státu', 'Stát', item.name, 'Jednotka', 'Pořadí', 'Třída', 'Od', 'Do', 'Poznámka']);
      for (const e of stav.radky.filter((x) => ctx.visible.has(x.country.code))) {
        const tr = !kruhy && Number.isFinite(e.value) && skala?.tridy ? skala.trida(e.value) : null;
        const t2 = tr != null ? skala.tridy[tr] : null;
        csvRadky.push([r, e.country.code, e.country.name, e.value, jednotka, stav.poradi.get(e.country.code) ?? '', tr != null ? tr + 1 : '',
          t2?.od ?? '', t2?.do ?? '', e.note || '']);
      }
      svg.setAttribute('aria-label', item.name + ' · ' + r + ' · mapa ' + vyrezy[vyrez].nazev);
    }

    // --- Popisky ---
    function pripravPopisky() {
      popis.replaceChildren();
      popiskyPrvky = [];
      if (popisky === 'zadne') return;
      const kody = [];
      if (popisky === 'krajni') {
        const v = stav.viditelne;
        kody.push(...v.slice(0, 3), ...v.slice(-3).filter((e) => !v.slice(0, 3).includes(e)));
      }
      const vybrane = [ctx.primary.country.code, ctx.peer?.code].filter(Boolean);
      const seznam = [...vybrane.map((k) => stav.podleKodu.get(k)).filter(Boolean), ...kody.filter((e) => !vybrane.includes(e.country.code))];
      for (const e of seznam) {
        const z = prvky.get(e.country.code);
        if (!z?.vybrany) continue;
        const g = S.svg('g', {class:'mapa-popisek' + (vybrane.includes(e.country.code) ? ' je-vybrany' : '')});
        const text = S.svg('text', {'text-anchor':'middle'});
        text.append(S.svg('tspan', {class:'mapa-popisek-jmeno'}, e.country.name));
        const hodnota = e.value == null ? 'bez údaje' : item.unit && item.unit.length > 9 ? deps.number(e.value) : deps.chartValue(e.value, item);
        text.append(S.svg('tspan', {x:0, dy:'1.15em', class:'mapa-popisek-hodnota'}, hodnota));
        g.append(text);
        popis.append(g);
        popiskyPrvky.push({g, bod:z.f.point, prednost:vybrane.includes(e.country.code), sirka:Math.max(e.country.name.length * 7, hodnota.length * 6.4) + 8});
      }
    }
    function rozmistiPopisky() {
      const obsazeno = [];
      for (const p of popiskyPrvky) {
        const [x, y] = geoNaObraz(p.bod);
        const venku = x < -20 || x > W + 20 || y < -10 || y > H + 10;
        const pul = p.sirka / 2;
        // kandidáti: nad bodem, pod ním, vpravo, vlevo
        const moznosti = [[x, y - 20], [x, y + 16], [x + pul + 8, y - 4], [x - pul - 8, y - 4]].map(([cx, cy]) => {
          const xx = Math.max(pul, Math.min(W - pul, cx)), yy = Math.max(12, Math.min(H - 18, cy));
          return {xx, yy, r:{x0:xx - pul, x1:xx + pul, y0:yy - 11, y1:yy + 16}};
        });
        const volna = moznosti.find((m) => !obsazeno.some((o) => m.r.x0 < o.x1 && m.r.x1 > o.x0 && m.r.y0 < o.y1 && m.r.y1 > o.y0));
        const volba = volna || (p.prednost ? moznosti[0] : null);
        p.g.setAttribute('display', venku || !volba ? 'none' : 'inline');
        if (venku || !volba) continue;
        obsazeno.push(volba.r);
        p.g.setAttribute('transform', 'translate(' + volba.xx.toFixed(1) + ',' + volba.yy.toFixed(1) + ')');
      }
    }

    // --- Legenda ---
    let zvyrazneni = null;
    function zvyrazni(test) {
      zvyrazneni = test;
      svg.classList.toggle('mapa-zvyrazneni', Boolean(test));
      for (const a of svg.querySelectorAll('a[data-kod]')) {
        const z = prvky.get(a.dataset.kod);
        a.classList.toggle('je-zvyrazneny', Boolean(test && test(z, stav.podleKodu.get(a.dataset.kod))));
      }
    }
    function kresliLegendu() {
      legenda.replaceChildren();
      const {skala, maxAbs} = stav;
      const krokTrid = skala ? (skala.max - skala.min) / (skala.tridy?.length || 5) : 1;
      const mista = Math.max(0, Math.min(3, 1 - Math.floor(Math.log10(krokTrid || 1))));
      const fmt = new Intl.NumberFormat('cs-CZ', {maximumFractionDigits:mista});
      const cislo = {format:(v) => fmt.format(v).replace('-', '−')};
      if (!skala) { legenda.append(el('p', 'mapa-prazdno', 'Ve výběru nejsou státy s dostupným údajem za rok ' + rok + '.')); }
      else if (kruhy) {
        const maxR = Math.max(10, Math.min(38, Math.min(W, H) * .075));
        const vzorky = maxAbs > 0 ? [maxAbs, maxAbs / 4, maxAbs / 25].map((v) => Number(v.toPrecision(2))) : [];
        const sirka = 2 * maxR + 150, vyska = 2 * maxR + 6;
        const s = S.svg('svg', {class:'mapa-kruhy-klic', width:sirka, height:vyska, viewBox:'0 0 ' + sirka + ' ' + vyska, role:'img',
          'aria-label':'Velikost kruhu: ' + vzorky.map((v) => deps.chartValue(v, item)).join(', ')});
        for (const v of vzorky) {
          const r = maxR * Math.sqrt(v / maxAbs), cy = vyska - 3 - r;
          s.append(S.svg('circle', {cx:maxR + 2, cy, r, class:'mapa-kruh-vzor'}));
          s.append(S.svg('line', {x1:maxR + 2, x2:2 * maxR + 12, y1:cy - r, y2:cy - r, class:'mapa-kruh-voditko'}));
          s.append(S.svg('text', {x:2 * maxR + 16, y:cy - r + 4}, deps.chartValue(v, item)));
        }
        const klic = el('div', 'mapa-klic-kruhy');
        klic.append(el('span', 'mapa-klic-nazev', 'Plocha kruhu odpovídá hodnotě'), s);
        if (stav.viditelne.some((e) => e.value < 0)) klic.append(el('span', 'mapa-klic-zaporne', 'záporná hodnota'));
        legenda.append(klic);
      } else if (skala.tridy) {
        const seznam = el('div', 'mapa-tridy');
        seznam.setAttribute('role', 'group');
        seznam.setAttribute('aria-label', 'Třídy hodnot · najetím zvýrazníš státy, kliknutím je ponecháš zvýrazněné');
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
          const vzor = el('i', 'mapa-vzor'); vzor.style.background = tr.barva;
          const text = cislo.format(tr.od) + ' – ' + cislo.format(tr.do);
          a.append(vzor, el('span', '', text), el('small', '', pocty[i] + '×'));
          a.title = text + ' ' + jednotka + ' · států ' + pocty[i];
          a.setAttribute('aria-label', a.title + (zapnuta ? ' · zvýrazněno' : ''));
          const ukaz = () => zvyrazni((z) => z?.trida === i);
          a.addEventListener('pointerenter', ukaz); a.addEventListener('focus', ukaz);
          a.addEventListener('pointerleave', () => zvyrazni(null)); a.addEventListener('blur', () => zvyrazni(null));
          seznam.append(a);
        });
        if (vybraneTridy.size) {
          const zrus = document.createElement('a');
          zrus.className = 'mapa-trida-zrus'; zrus.href = href({'mapa-trida':null}); zrus.textContent = 'Zrušit zvýraznění';
          seznam.append(zrus);
        }
        legenda.append(el('span', 'mapa-klic-nazev', (typStupnice === 'kvantily' ? 'Kvantilové třídy' : 'Stejně široké třídy') + ' · ' + jednotka +
          (skala.divergentni ? ' · střed ' + cislo.format(skala.stred) + (rezimStredu === 'median' ? ' (medián EU)' : '') : '')), seznam);
      } else {
        // spojitá stupnice: najetím na pruh se zvýrazní státy s blízkou hodnotou
        const klic = el('div', 'mapa-spojita');
        const pruh = el('div', 'mapa-pruh');
        const vzorky = skala.divergentni ? [skala.min, skala.stred, skala.max] : [skala.min, (skala.min + skala.max) / 2, skala.max];
        const pozice = (v) => (v - skala.min) / ((skala.max - skala.min) || 1) * 100;
        pruh.style.background = 'linear-gradient(90deg,' + Array.from({length:11}, (_, i) => {
          const v = skala.min + (skala.max - skala.min) * i / 10; return skala.barva(v) + ' ' + i * 10 + '%';
        }).join(',') + ')';
        const znacky = el('div', 'mapa-znacky');
        for (const v of vzorky) {
          const s = el('span', '', cislo.format(v));
          s.style.left = pozice(v) + '%';
          znacky.append(s);
        }
        const ukazatel = el('i', 'mapa-pruh-ukazatel'); ukazatel.hidden = true;
        pruh.append(ukazatel);
        const stitek = el('span', 'mapa-pruh-stitek');
        pruh.addEventListener('pointermove', (ev) => {
          const bx = pruh.getBoundingClientRect(), p = Math.max(0, Math.min(1, (ev.clientX - bx.left) / bx.width));
          const v = skala.min + p * (skala.max - skala.min), d = (skala.max - skala.min) / 10;
          ukazatel.hidden = false; ukazatel.style.left = p * 100 + '%';
          const v0 = v - d / 2, v1 = v + d / 2;
          zvyrazni((z, e) => e && Number.isFinite(e.value) && e.value >= v0 && e.value <= v1);
          const n = stav.viditelne.filter((e) => e.value >= v0 && e.value <= v1).length;
          stitek.textContent = cislo.format(v0) + ' – ' + cislo.format(v1) + ' ' + jednotka + ' · států ' + n;
        });
        pruh.addEventListener('pointerleave', () => { ukazatel.hidden = true; stitek.textContent = ''; zvyrazni(null); });
        klic.append(el('span', 'mapa-klic-nazev', 'Spojitá stupnice · ' + jednotka +
          (skala.divergentni ? ' · střed ' + cislo.format(skala.stred) + (rezimStredu === 'median' ? ' (medián EU)' : '') : '')), pruh, znacky, stitek);
        legenda.append(klic);
      }
      const pata = el('div', 'mapa-pata');
      pata.append(el('span', 'mapa-klic-chybi', 'Bez údaje'), el('span', 'mapa-klic-mimo', 'Mimo výběr'));
      const ne = document.createElement('a');
      ne.href = 'https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries-2/';
      ne.textContent = 'Podklad · Natural Earth';
      pata.append(ne);
      legenda.append(pata);
    }

    // --- Ovládání přiblížení ---
    const ovladani = el('div', 'mapa-zoom');
    ovladani.setAttribute('role', 'toolbar');
    ovladani.setAttribute('aria-label', 'Přiblížení mapy');
    const tlacitko = (text, popisek, akce) => {
      const b = el('button', '', text); b.type = 'button'; b.title = popisek; b.setAttribute('aria-label', popisek);
      b.onclick = akce; ovladani.append(b); return b;
    };
    const priblizNa = (k, cx = W / 2, cy = H / 2) => {
      const nk = Math.max(kMin, Math.min(kMax, k));
      t.tx = cx - (cx - t.tx) * nk / t.k; t.ty = cy - (cy - t.ty) * nk / t.k; t.k = nk;
      omez(); umisti();
    };
    tlacitko('+', 'Přiblížit', () => priblizNa(t.k * 1.6));
    tlacitko('−', 'Oddálit', () => priblizNa(t.k / 1.6));
    const tlacitkoVychozi = tlacitko('⟲', 'Výchozí výřez', () => { t = {...vychozi}; omez(); umisti(); });

    const obal = el('div', 'mapa-obal');
    obal.tabIndex = 0;
    obal.setAttribute('aria-label', 'Mapa · šipky posouvají, + a − přibližují, 0 vrátí výřez');
    obal.append(svg, ovladani);
    plocha.replaceChildren(obal);
    const bublina = S.bublina(plocha);

    obal.addEventListener('keydown', (ev) => {
      if (ev.target !== obal) return;
      const posun = {ArrowLeft:[60, 0], ArrowRight:[-60, 0], ArrowUp:[0, 60], ArrowDown:[0, -60]}[ev.key];
      if (posun) { t.tx += posun[0]; t.ty += posun[1]; omez(); umisti(); }
      else if (ev.key === '+' || ev.key === '=') priblizNa(t.k * 1.4);
      else if (ev.key === '-') priblizNa(t.k / 1.4);
      else if (ev.key === '0') { t = {...vychozi}; omez(); umisti(); }
      else return;
      ev.preventDefault();
    });

    // kolečko
    svg.addEventListener('wheel', (ev) => {
      const nk = t.k * Math.exp(-ev.deltaY * (ev.deltaMode ? 0.05 : 0.0018));
      if ((nk < t.k && t.k <= kMin + 1e-9) || (nk > t.k && t.k >= kMax - 1e-9)) return;
      ev.preventDefault();
      const bx = svg.getBoundingClientRect(), m = W / bx.width;
      priblizNa(nk, (ev.clientX - bx.left) * m, (ev.clientY - bx.top) * m);
    }, {passive:false});

    // tažení a gesta
    const ukazatele = new Map();
    let tah = null, posunuto = false;
    const bodSvg = (ev) => { const bx = svg.getBoundingClientRect(), m = W / bx.width; return [(ev.clientX - bx.left) * m, (ev.clientY - bx.top) * m]; };
    svg.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      ukazatele.set(ev.pointerId, bodSvg(ev));
      posunuto = false;
      tah = {t:{...t}, body:new Map(ukazatele)};
    });
    svg.addEventListener('pointermove', (ev) => {
      if (!ukazatele.has(ev.pointerId) || !tah) return;
      ukazatele.set(ev.pointerId, bodSvg(ev));
      const pp = [...ukazatele.values()], pz = [...tah.body.values()];
      if (pp.length >= 2 && pz.length >= 2) {
        const d0 = Math.hypot(pz[0][0] - pz[1][0], pz[0][1] - pz[1][1]) || 1, d1 = Math.hypot(pp[0][0] - pp[1][0], pp[0][1] - pp[1][1]);
        const c0 = [(pz[0][0] + pz[1][0]) / 2, (pz[0][1] + pz[1][1]) / 2], c1 = [(pp[0][0] + pp[1][0]) / 2, (pp[0][1] + pp[1][1]) / 2];
        const nk = Math.max(kMin, Math.min(kMax, tah.t.k * d1 / d0));
        t = {k:nk, tx:c1[0] - (c0[0] - tah.t.tx) * nk / tah.t.k, ty:c1[1] - (c0[1] - tah.t.ty) * nk / tah.t.k};
        posunuto = true;
      } else {
        const id = ev.pointerId, a = tah.body.get(id), b = ukazatele.get(id);
        if (!a) return;
        const dx = b[0] - a[0], dy = b[1] - a[1];
        if (!posunuto && Math.hypot(dx, dy) < 5) return;
        if (!posunuto) { try { svg.setPointerCapture(id); } catch {} }
        posunuto = true;
        t = {k:tah.t.k, tx:tah.t.tx + dx, ty:tah.t.ty + dy};
        bublina.skryj();
      }
      svg.classList.add('je-tazena');
      omez(); umisti();
    });
    const konecTahu = (ev) => {
      ukazatele.delete(ev.pointerId);
      tah = ukazatele.size ? {t:{...t}, body:new Map(ukazatele)} : null;
      svg.classList.remove('je-tazena');
    };
    svg.addEventListener('dragstart', (ev) => ev.preventDefault());
    svg.addEventListener('pointerup', konecTahu);
    svg.addEventListener('pointercancel', konecTahu);
    svg.addEventListener('click', (ev) => { if (posunuto) { ev.preventDefault(); ev.stopPropagation(); posunuto = false; } }, true);

    // bublina
    const obsahBubliny = (kod) => {
      const e = stav.podleKodu.get(kod);
      if (!e) return null;
      const p = stav.poradi.get(kod);
      const silne = document.createElement('strong'); silne.textContent = e.country.name;
      const d = document.createElement('div');
      d.append(silne, el('span', 'mono', deps.chartValue(e.value, item)), document.createElement('br'),
        el('small', '', [p ? 'pořadí ' + p + ' z ' + stav.pocet : 'bez údaje', String(stav.rok)].join(' · ')));
      if (e.note) d.append(document.createElement('br'), el('small', '', e.note));
      return d;
    };
    svg.addEventListener('pointerover', (ev) => {
      if (tah && posunuto) return;
      const a = ev.target.closest('a[data-kod]');
      if (!a) { bublina.skryj(); return; }
      const o = obsahBubliny(a.dataset.kod);
      if (o) bublina.ukazU(o, ev);
    });
    svg.addEventListener('pointermove', (ev) => {
      if (posunuto || ev.pointerType === 'touch') return;
      const a = ev.target.closest('a[data-kod]');
      if (a) { const o = obsahBubliny(a.dataset.kod); if (o) bublina.ukazU(o, ev); }
    });
    svg.addEventListener('pointerleave', () => bublina.skryj());
    svg.addEventListener('focusin', (ev) => {
      const a = ev.target.closest('a[data-kod]'), z = a && prvky.get(a.dataset.kod);
      if (!z) return;
      let [x, y] = geoNaObraz(z.f.point);
      if (x < 0 || x > W || y < 0 || y > H) { t.tx += W / 2 - x; t.ty += H / 2 - y; omez(); umisti(); [x, y] = geoNaObraz(z.f.point); }
      const bx = svg.getBoundingClientRect(), pb = plocha.getBoundingClientRect(), m = bx.width / W;
      const o = obsahBubliny(a.dataset.kod);
      if (o) bublina.ukaz(o, bx.left - pb.left + x * m, bx.top - pb.top + y * m);
    });
    svg.addEventListener('focusout', () => bublina.skryj());

    // --- Přehrávání ---
    const zapisRok = () => { if (String(rok) !== String(ctx.year)) location.hash = href({rok:String(rok)}); };
    posuvnik.addEventListener('input', () => { zastav(false); obarvi(roky[Number(posuvnik.value)]); });
    posuvnik.addEventListener('change', () => zapisRok());
    function zastav(zapsat) {
      if (!zastavPrehravani) return;
      zastavPrehravani(); zastavPrehravani = null;
      prehrat.textContent = 'Přehrát'; prehrat.removeAttribute('aria-pressed');
      if (zapsat) zapisRok();
    }
    prehrat.onclick = () => {
      if (zastavPrehravani) { zastav(true); return; }
      prehrat.textContent = 'Zastavit'; prehrat.setAttribute('aria-pressed', 'true');
      const stop = S.prehravej(roky, rok, 900, (r) => {
        if (!svg.isConnected) { zastavPrehravani?.(); zastavPrehravani = null; return; }
        obarvi(r);
      }, () => { zastavPrehravani = null; if (svg.isConnected) { prehrat.textContent = 'Přehrát'; zapisRok(); } });
      zastavPrehravani = stop;
    };

    obarvi(ctx.year);
    ctx.csvButton(csvRadky, ['mapa', item.code, ctx.year].join('-'));

    if (ctx.focusedGeo) svg.querySelector('a[data-geo="' + ctx.focusedGeo + '"]')?.focus({preventScroll:true});

    // překreslení při výrazné změně šířky
    sledovac = new ResizeObserver(() => {
      if (!plocha.isConnected) { sledovac?.disconnect(); return; }
      const w = plocha.clientWidth;
      if (w && Math.abs(w - W) > 40 && !zastavPrehravani) {
        sledovac.disconnect();
        window.dispatchEvent(new CustomEvent('statgrafy:prekresli'));
      }
    });
    sledovac.observe(plocha);
  }

  S.registruj({
    id:'mapa', nazev:'Mapa', ikona:'M2 5l5-3 6 3 6-2v11l-6 3-6-3-5 2z M7 2v12 M13 5v12', poradi:20,
    filtr:true, vsechnyRoky:true, kresli,
    metoda:'Barva státu odpovídá hodnotě na stupnici. Spojitá stupnice ukazuje jemné rozdíly, kvantilové třídy mají zhruba stejný počet států a stejně široké třídy stejný rozsah hodnot (při zvoleném středu zvlášť pod ním a nad ním). ' +
      'Divergentní stupnice odděluje hodnoty pod a nad nulou nebo mediánem EU27. U celkového HDP, počtu obyvatel a věkových skupin je hodnotě úměrná plocha kruhu; znázornění lze přepnout. ' +
      'Najetím na třídu v legendě zvýrazníš její státy, kliknutím je ponecháš zvýrazněné. Šrafování znamená chybějící údaj, šedá stát mimo výběr filtrů. ' +
      'Kolečkem, gesty nebo tlačítky mapu přiblížíš, tažením posuneš. Posuvník a tlačítko Přehrát ukazují jiné roky; stupnice „Všechny roky“ drží stejné barvy po celou dobu. Kliknutím na stát ho vybereš ke srovnání.'
  });
})();
