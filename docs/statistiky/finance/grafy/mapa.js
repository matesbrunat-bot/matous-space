'use strict';

// Mapa: kartogram nebo proporcionální kruhy na podkladu Natural Earth.
// Volby v adrese: vyrez, mapa-znacka (kruhy/barvy), mapa-stupnice (kvantily/intervaly/log), mapa-tridy,
// mapa-stred (nula/median/reference/ne),
// mapa-smer, mapa-rozsah, mapa-trida, mapa-popisky (+ rok).
(() => {
  const S = StatGrafy, M = StatGrafy.mapa;
  const {L, jednotkaCs} = StatJazyk;
  const {vyrezy, stupnice} = M;
  // Kruhy dávají smysl jen u absolutních veličin (součty, ne podíly ani hodnoty na obyvatele):
  // celkové HDP, počet obyvatel, věkové skupiny a částky v mil./mld. měny ('mil. EUR', 'mld. USD').
  const absolutni = (item) => ['hdp', 'obyvatele'].includes(item.code) || item.topic === 'vek' ||
    /^(tis|mil|mld)\.\s/.test(jednotkaCs(item) || '') || jednotkaCs(item) === 'osob';

  // Úklid předchozí mapy v témže panelu (přehrávání, sledování šířky, rozšíření).
  const zniceniPanelu = new WeakMap();

  // ---------- Výška v pohledu #mapa ----------
  // Mapa sahá od své horní hrany ke spodku okna; pod ní zbude místo na to, co panel pod mapou
  // ještě ukazuje (časová osa .mapa-cas, okraje). --mapa-strop (px, úzký displej) omezí horní hranu,
  // aby mapa po posunu vyplnila skoro celé okno pod lepivou lištou webu.
  function vyskaPohledu(panel, plocha) {
    const p = plocha.getBoundingClientRect(), b = panel.getBoundingClientRect();
    if (document.fullscreenElement?.contains(panel)) {
      const pod = [...panel.children].filter((e) => e !== plocha && e.getBoundingClientRect().top >= p.bottom - 1)
        .reduce((s, e) => s + e.getBoundingClientRect().height, 0);
      return Math.max(300, Math.round(innerHeight - p.top - pod - 24));
    }
    const strop = Number.parseFloat(getComputedStyle(plocha).getPropertyValue('--mapa-strop')) || Infinity;
    return Math.max(300, Math.round(innerHeight - Math.min(p.top + scrollY, strop) - (b.bottom - p.bottom) - 6));
  }

  // ---------- Hlavní kreslení ----------
  async function kresli(panel, vstup) {
    // Transformace dat před kreslením (StatGrafy.mapa.transformace: [(ctx) => nový ctx | null], např. grafy/mapa-vrstvy.js).
    // Původní kontext zůstává ve `vstup`, aby opakované kreslení netransformovalo dvakrát.
    const ctx = (M.transformace || []).reduce((c, t) => t(c) || c, vstup);
    // Rok změněný na časové ose (grafy/mapa-cas.js) převezme živá mapa bez nového kreslení.
    if (M.cas?.prevezmi(panel, ctx)) return;
    zniceniPanelu.get(panel)?.();
    zniceniPanelu.delete(panel);
    const {params, item, deps} = ctx, href = deps.href, el = S.html;
    const rezim = ctx.rezim === 'pohled' ? 'pohled' : 'graf';
    const vychoziVyrez = M.vychoziVyrez(ctx);
    const vyrez = vyrezy[params.get('vyrez')] ? params.get('vyrez') : vychoziVyrez;
    const lzeKruhy = ctx.absolutni ?? absolutni(item);
    const vychoziZnacka = lzeKruhy ? 'kruhy' : 'barvy';
    const znacka = lzeKruhy && ['kruhy', 'barvy'].includes(params.get('mapa-znacka')) ? params.get('mapa-znacka') : vychoziZnacka;
    // Logaritmickou stupnici nabídni, jen když jsou všechny hodnoty (všech roků) kladné.
    const vsechnyKladne = (() => {
      const zdroje = ctx.series ? [...ctx.series.values()].map((x) => x?.rows || []) : [ctx.rows];
      const h = zdroje.flat().map((e) => e.value).filter(Number.isFinite);
      return h.length > 0 && h.every((v) => v > 0);
    })();
    const typy = ['kvantily', 'intervaly', ...(vsechnyKladne ? ['log'] : [])];
    const typStupnice = typy.includes(params.get('mapa-stupnice')) ? params.get('mapa-stupnice') : 'spojita';
    const pocetTrid = Math.max(3, Math.min(7, Number(params.get('mapa-tridy')) || 5));
    // Přirozená reference (Maastricht 60 % …) platí jen pro hodnotu ukazatele, ne pro vrstvy pořadí, odchylky či změny.
    const kodReference = ctx.vrstvaMapy?.vrstva ? null : item.code;
    const reference = M.referencni[kodReference] || null;
    const rezimStredu = ['nula', 'median', 'ne', ...(reference ? ['reference'] : [])].includes(params.get('mapa-stred')) ? params.get('mapa-stred') : 'auto';
    const obracene = (params.get('mapa-smer') === 'obracene') !== Boolean(ctx.obratitBarvy);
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

    ctx.heading(kruhy ? L('Mapa proporcionálních kruhů', 'Proportional circle map') : L('Mapa hodnot', 'Map of values'), [item.name, jednotka].join(' · '));

    // --- Ovládání ---
    const vyrezNav = S.prepinac(L('Výřez', 'Area'), 'vyrez', Object.entries(vyrezy).map(([k, v]) => [k, v.nazev]), vyrez, href, {'mapa-pohled':null});
    vyrezNav.querySelectorAll('a')[Object.keys(vyrezy).indexOf(vychoziVyrez)].dataset.vychozi = '';
    const znackaNav = lzeKruhy ? S.prepinac(L('Znázornění', 'Display'), 'mapa-znacka', [[null, L('Kruhy', 'Circles')], ['barvy', L('Barvy', 'Colours')]],
      znacka === vychoziZnacka ? null : znacka, href) : null;
    // V pohledu #mapa jde ovládání do plovoucího panelu nad mapou (vlevo nahoře, na mobilu do spodního
    // listu, viz grafy/mapa-rozvrzeni.js); třída .graf-lista by ho sbalila pod „Nastavení grafu“.
    const pohled = rezim === 'pohled';
    const hlavniLista = pohled ? el('div', 'mapa-lista') : S.lista(...[vyrezNav, znackaNav].filter(Boolean));
    if (pohled) hlavniLista.append(...[vyrezNav, znackaNav].filter(Boolean));
    const ovladaniPohledu = pohled ? el('div', 'mapa-ovladani') : null;
    if (pohled) ovladaniPohledu.append(hlavniLista);
    else panel.append(hlavniLista);

    const volby = el('details', 'mapa-volby');
    const souhrnVoleb = el('summary', '');
    if (pohled) {
      souhrnVoleb.append(el('span', 'mapa-volby-ikona', '⚙'), el('span', 'mapa-volby-text', L('Stupnice, střed a popisky', 'Scale, midpoint and labels')));
      souhrnVoleb.title = L('Stupnice, střed a popisky', 'Scale, midpoint and labels');
      souhrnVoleb.querySelector('.mapa-volby-ikona').setAttribute('aria-hidden', 'true');
    } else souhrnVoleb.textContent = L('Stupnice, střed a popisky', 'Scale, midpoint and labels');
    volby.append(souhrnVoleb);
    volby.open = !pohled && ['mapa-stupnice', 'mapa-tridy', 'mapa-stred', 'mapa-smer', 'mapa-rozsah', 'mapa-popisky'].some((k) => params.has(k));
    const radaVoleb = [];
    if (!kruhy) {
      radaVoleb.push(S.prepinac(L('Stupnice', 'Scale'), 'mapa-stupnice', [[null, L('Spojitá', 'Continuous')], ['kvantily', L('Kvantily', 'Quantiles')], ['intervaly', L('Stejné intervaly', 'Equal intervals')],
        ...(vsechnyKladne ? [['log', L('Logaritmická', 'Logarithmic')]] : [])], typStupnice === 'spojita' ? null : typStupnice, href, {'mapa-trida':null}));
      if (typStupnice === 'kvantily' || typStupnice === 'intervaly') radaVoleb.push(S.prepinac(L('Počet tříd', 'Number of classes'), 'mapa-tridy',
        [3, 4, 5, 6, 7].map((n) => [n === 5 ? null : String(n), String(n)]), pocetTrid === 5 ? null : String(pocetTrid), href, {'mapa-trida':null}));
      radaVoleb.push(S.prepinac(L('Střed', 'Midpoint'), 'mapa-stred', [[null, L('Automaticky', 'Automatic')], ['nula', L('Nula', 'Zero')], ['median', L('Medián EU', 'EU median')],
        ...(reference ? [['reference', reference.kratce]] : []), ['ne', L('Bez středu', 'No midpoint')]],
        rezimStredu === 'auto' ? null : rezimStredu, href, {'mapa-trida':null}));
      radaVoleb.push(S.prepinac(L('Směr barev', 'Colour direction'), 'mapa-smer', [[null, L('Běžný', 'Normal')], ['obracene', L('Obrácený', 'Reversed')]], obracene ? 'obracene' : null, href));
    }
    radaVoleb.push(S.prepinac(L('Rozsah stupnice', 'Scale range'), 'mapa-rozsah', [[null, L('Zvolený rok', 'Selected year')], ['vse', L('Všechny roky', 'All years')]], rozsahVse ? 'vse' : null, href, {'mapa-trida':null}));
    radaVoleb.push(S.prepinac(L('Popisky', 'Labels'), 'mapa-popisky', [[null, L('Vybrané státy', 'Selected countries')], ['krajni', L('Krajní hodnoty', 'Highest and lowest')], ['zadne', L('Žádné', 'None')]],
      popisky === 'vybrane' ? null : popisky, href));
    const listaVoleb = S.lista(...radaVoleb);
    if (pohled) {
      const obsahVoleb = el('div', 'mapa-volby-obsah');
      obsahVoleb.append(listaVoleb);
      volby.append(obsahVoleb);
      ovladaniPohledu.append(volby);
    } else {
      volby.append(listaVoleb);
      panel.append(volby);
    }

    // Posuvník roku a přehrávání: časovou osu pod mapou plní grafy/mapa-cas.js.
    const casova = el('div', 'mapa-cas');

    const plocha = el('div', 'mapa-plocha');
    const legenda = el('div', 'mapa-legenda');
    panel.append(plocha, ...(roky.length > 1 ? [casova] : []), legenda);
    plocha.textContent = L('Načítání mapy…', 'Loading map…');

    let data;
    try { data = await M.nactiPodklad(); }
    catch {
      if (!plocha.isConnected) return;
      const znovu = el('button', 'visual-download', L('Načíst znovu', 'Try again'));
      znovu.type = 'button';
      znovu.onclick = () => { panel.replaceChildren(); kresli(panel, vstup).then(() => S.nastroje(panel)); };
      plocha.replaceChildren(el('p', '', L('Mapový podklad se nepodařilo načíst.', 'The base map could not be loaded.')), znovu);
      return;
    }
    if (!plocha.isConnected) return;
    M.doplnVyrezy(data);

    // --- Stav roku ---
    let rok = ctx.year, stav = null;
    const csvRadky = [];
    function pripravRok(r) {
      const radky = radkyRoku(r) || [];
      const podleKodu = new Map(radky.map((e) => [e.country.code, e]));
      // ctx.poradiVzestupne: pořadí od nejnižší hodnoty (např. vrstva Pořadí, kde 1 je nejlepší).
      const sHodnotou = radky.filter((e) => e.value != null).sort((a, b) => ctx.poradiVzestupne ? a.value - b.value : b.value - a.value);
      const poradi = new Map();
      sHodnotou.forEach((e, i) => poradi.set(e.country.code, i && e.value === sHodnotou[i - 1].value ? poradi.get(sHodnotou[i - 1].country.code) : i + 1));
      const viditelne = sHodnotou.filter((e) => ctx.visible.has(e.country.code));
      const hodnoty = vsechnyHodnoty || viditelne.map((e) => e.value);
      const median = medianRoku(r);
      const {stred, popis:popisStredu} = M.zvolStred(rezimStredu, {hodnoty, median, kod:kodReference});
      const skala = stupnice(hodnoty, {typ:typStupnice, tridy:pocetTrid, stred, obracene, orez:!ctx.poradiVzestupne});
      if (skala) skala.popisStredu = popisStredu;
      const maxAbs = Math.max(0, ...hodnoty.map(Math.abs));
      return {rok:r, radky, podleKodu, poradi, pocet:sHodnotou.length, viditelne, skala, median, maxAbs};
    }

    // --- Rozměry a plátno ---
    const W = Math.max(280, plocha.clientWidth || panel.clientWidth || 600);
    const box = vyrezy[vyrez].box;
    // Na úzkém displeji (na výšku) by mapa světa v plné výšce okna byla úzký pruh uprostřed moře:
    // výška nejvýš ~1,7× přirozené výšky výřezu (místo na přiblížení a ovládání), aspoň 320 px.
    const uzky = matchMedia('(max-width: 60rem)').matches;
    const H = pohled ? Math.min(vyskaPohledu(panel, plocha), uzky ? Math.max(320, Math.round(W * box[3] / box[2] * 1.7)) : Infinity) :
      M.vyskaMapy({W, box, plocha, panel, rezim});
    // Na širokém displeji leží přes horní okraj mapy lišta: výchozí pohled začíná až pod ní.
    const platno = M.platno({W, H, box, svet:data.world, predpona:'mapa', odsazeni:pohled && !uzky ? 42 : 0,
      popis:item.name + ' · ' + ctx.year + L(' · mapa ', ' · map: ') + vyrezy[vyrez].nazev,
      pamet:{skupina:'mapa', klic:[vyrez, W, H].join('|')}});
    const {svg, zeme, body, popis, obal, geoNaObraz} = platno;
    if (pohled) platno.rohy['vlevo-nahore'].prepend(ovladaniPohledu);
    const udalosti = M.udalosti();

    const prvky = new Map(); // kód → {f, tvar, odkaz, bod}
    const odkaz = (kod) => href({porovnat:kod === ctx.primary.country.code ? ctx.peer?.code : kod, rok:String(rok)});
    for (const f of data.features) {
      const tvar = S.svg('path', {class:'mapa-stat', d:f.path, 'fill-rule':'evenodd'});
      const vybrany = ctx.visible.has(f.code) && ctx.rows.some((e) => e.country.code === f.code);
      const zaznam = {f, tvar, vybrany, odkaz:null};
      if (vybrany) {
        const a = S.svg('a', {href:odkaz(f.code), tabindex:'-1', 'data-geo':f.code, 'data-kod':f.code});
        a.append(tvar);
        if (f.code === ctx.primary.country.code) a.classList.add('mapa-prvni');
        if (f.code === ctx.peer?.code) a.classList.add('mapa-druhy');
        zaznam.odkaz = a;
        zeme.append(a);
      } else {
        // mapa-mimo: vyřazený filtry; mapa-nesledovano: území, které data neznají (Grónsko, Tchaj-wan…)
        tvar.classList.add(ctx.rows.some((e) => e.country.code === f.code) ? 'mapa-mimo' : 'mapa-nesledovano');
        zeme.append(tvar);
      }
      prvky.set(f.code, zaznam);
    }

    let kruhyPrvky = [], popiskyPrvky = [];
    platno.onUmisteni((t) => {
      for (const {e, bod, tecka} of kruhyPrvky) {
        const [x, y] = geoNaObraz(bod);
        e.setAttribute('cx', x.toFixed(1)); e.setAttribute('cy', y.toFixed(1));
        if (!tecka) continue;
        const {r, klik} = tecka(t.k);
        e.setAttribute('r', r.toFixed(1));
        e.setAttribute('pointer-events', klik ? 'auto' : 'none');
      }
      rozmistiPopisky();
      udalosti.emit('umisteni', t);
    });
    const umisti = platno.umisti;

    // --- Obarvení pro rok ---
    // Pořadí v bublině a popisu; u vrstvy Pořadí (ctx.poradiVzestupne) už hodnota pořadí nese („25. místo“).
    const textPoradi = (p) => !p ? null : ctx.poradiVzestupne ? L('z ' + stav.pocet + ' států', 'of ' + stav.pocet + ' countries') :
      L('pořadí ' + p + ' z ' + stav.pocet, 'rank ' + p + ' of ' + stav.pocet);
    function popisStatu(e) {
      const p = stav.poradi.get(e.country.code);
      return [e.country.name, deps.chartValue(e.value, item), textPoradi(p), String(stav.rok), e.note]
        .filter(Boolean).join(' · ');
    }
    function obarvi(r) {
      rok = r;
      stav = pripravRok(r);
      const {podleKodu, skala, maxAbs} = stav;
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
        const barva = chybi ? platno.bezUdaje : kruhy ? M.paleta.podkladKruhu : skala.barva(v);
        z.tvar.setAttribute('fill', barva);
        // podklad pod kruhy má barvu z CSS; tmavé výplně nesou bílé popisky, světlé tmavší obrys
        const jasVyplne = chybi || kruhy ? 1 : M.svetlost(barva);
        z.tvar.classList.toggle('mapa-podklad', kruhy && !chybi);
        z.tvar.classList.toggle('je-svetla', !chybi && jasVyplne >= .78);
        z.tmava = jasVyplne < .6;
        z.trida = trida;
        z.odkaz.dataset.trida = trida ?? '';
        z.odkaz.classList.toggle('mapa-chybi', chybi);
        z.odkaz.classList.toggle('mapa-ztlumeny', vybraneTridy.size > 0 && !kruhy && !vybraneTridy.has(trida));
        z.odkaz.setAttribute('href', odkaz(kod));
        z.odkaz.setAttribute('aria-label', e ? popisStatu(e) : kod);
        if (kruhy && !chybi) {
          const rr = maxAbs > 0 ? maxR * Math.sqrt(Math.abs(v) / maxAbs) : 0;
          kruhySeznam.push({kod, rr: Math.max(rr, 2), v});
        } else if (!z.f.path || z.f.maly) {
          male.push({kod, barva});
        }
      }
      // malé státy (maly:true v mapa.json) jako tečky, kruhy od největšího (menší navrch)
      for (const {kod, barva} of male) {
        const z = prvky.get(kod);
        const a = S.svg('a', {href:odkaz(kod), tabindex:'-1', 'data-kod':kod, 'data-geo':z.f.path ? null : kod,
          'aria-label':podleKodu.get(kod) ? popisStatu(podleKodu.get(kod)) : kod, class:z.odkaz.getAttribute('class')});
        const c = S.svg('circle', {fill:barva, class:'mapa-tecka'});
        a.append(c);
        body.append(a);
        kruhyPrvky.push({e:c, bod:z.f.point, tecka:M.tecka(data, z.f)});
        if (!z.f.path) { z.odkaz.remove(); z.odkaz = a; }
      }
      kruhySeznam.sort((a, b) => b.rr - a.rr);
      const smisene = kruhySeznam.some((k) => k.v < 0);
      for (const {kod, rr, v} of kruhySeznam) {
        const z = prvky.get(kod);
        const a = S.svg('a', {href:odkaz(kod), tabindex:'-1', 'data-kod':kod, class:z.odkaz.getAttribute('class'),
          'aria-label':podleKodu.get(kod) ? popisStatu(podleKodu.get(kod)) : kod});
        const c = S.svg('circle', {r:rr.toFixed(1), class:'mapa-kruh' + (v < 0 ? ' je-zaporny' : smisene ? ' je-kladny' : '')});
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
      csvRadky.push([...L(['Rok', 'Kód státu', 'Stát', item.name, 'Jednotka', 'Pořadí', 'Třída', 'Od', 'Do', 'Poznámka'],
        ['Year', 'Country code', 'Country', item.name, 'Unit', 'Rank', 'Class', 'From', 'To', 'Note']), ...(ctx.csvNavic?.hlavicka || [])]);
      for (const e of stav.radky.filter((x) => ctx.visible.has(x.country.code))) {
        const tr = !kruhy && Number.isFinite(e.value) && skala?.tridy ? skala.trida(e.value) : null;
        const t2 = tr != null ? skala.tridy[tr] : null;
        csvRadky.push([r, e.country.code, e.country.name, e.value, jednotka, stav.poradi.get(e.country.code) ?? '', tr != null ? tr + 1 : '',
          t2?.od ?? '', t2?.do ?? '', e.note || '', ...(ctx.csvNavic?.radek(e) || [])]);
      }
      svg.setAttribute('aria-label', item.name + ' · ' + r + L(' · mapa ', ' · map: ') + vyrezy[vyrez].nazev);
      udalosti.emit('obarveno', r);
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
        const hodnota = e.value == null ? L('bez údaje', 'no data') : item.unit && item.unit.length > 9 ? deps.number(e.value) : deps.chartValue(e.value, item);
        text.append(S.svg('tspan', {x:0, dy:'1.15em', class:'mapa-popisek-hodnota'}, hodnota));
        g.append(text);
        popis.append(g);
        popiskyPrvky.push({g, bod:z.f.point, prednost:vybrane.includes(e.country.code), sirka:Math.max(e.country.name.length * 7, hodnota.length * 6.4) + 8});
      }
    }
    // Výplň pod středem popisku (stát, který ho obsahuje): na tmavé výplni je písmo bílé.
    function naTmave(x, y) {
      const [gx, gy] = platno.obrazNaGeo([x, y]);
      const bod = new DOMPoint(gx, gy);
      for (const z of prvky.values()) {
        if (!z.f.path || !z.tvar.isPointInFill) continue;
        try { if (z.tvar.isPointInFill(bod)) return Boolean(z.tmava); } catch { return false; }
      }
      return false;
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
        p.g.classList.toggle('na-tmave', naTmave(volba.xx, volba.yy + 2));
      }
    }

    // --- Legenda (grafy/mapa-legenda.js) ---
    let zvyrazneni = null;
    function zvyrazni(test) {
      zvyrazneni = test;
      svg.classList.toggle('mapa-zvyrazneni', Boolean(test));
      for (const a of svg.querySelectorAll('a[data-kod]')) {
        const z = prvky.get(a.dataset.kod);
        a.classList.toggle('je-zvyrazneny', Boolean(test && test(z, stav.podleKodu.get(a.dataset.kod))));
      }
    }
    const legendaMapy = M.legendaMapy?.({legenda, rezim, platno, ctx, item, deps, href, jednotka, kruhy, typStupnice, rezimStredu,
      vybraneTridy, prvky, udalosti, zvyrazni, stav:() => stav, rok:() => rok, maxR:() => Math.max(10, Math.min(38, Math.min(W, H) * .075))});
    function kresliLegendu() { legendaMapy?.kresli(); }

    // --- Plátno na stránce ---
    plocha.replaceChildren(obal);
    const bublina = S.bublina(plocha);
    platno.onTah(() => bublina.skryj());

    // bublina
    const obsahBubliny = (kod) => {
      const e = stav.podleKodu.get(kod);
      if (!e) return null;
      const p = stav.poradi.get(kod);
      const silne = document.createElement('strong'); silne.textContent = e.country.name;
      const d = document.createElement('div');
      d.append(silne, el('span', 'mono', deps.chartValue(e.value, item)), document.createElement('br'),
        el('small', '', [textPoradi(p) || L('bez údaje', 'no data'), String(stav.rok)].join(' · ')));
      if (e.note) d.append(document.createElement('br'), el('small', '', e.note));
      return d;
    };
    let najety = null;
    const najed = (kod) => { if (kod !== najety) { najety = kod; udalosti.emit('hover', {kod}); } };
    svg.addEventListener('pointerover', (ev) => {
      if (platno.tahne() && platno.tazeno()) return;
      const a = ev.target.closest('a[data-kod]');
      najed(a?.dataset.kod ?? null);
      if (!a) { bublina.skryj(); return; }
      const o = obsahBubliny(a.dataset.kod);
      if (o) bublina.ukazU(o, ev);
    });
    svg.addEventListener('pointermove', (ev) => {
      if (platno.tazeno() || ev.pointerType === 'touch') return;
      const a = ev.target.closest('a[data-kod]');
      if (a) { const o = obsahBubliny(a.dataset.kod); if (o) bublina.ukazU(o, ev); }
    });
    svg.addEventListener('pointerleave', () => { bublina.skryj(); najed(null); });
    svg.addEventListener('focusin', (ev) => {
      const a = ev.target.closest('a[data-kod]'), z = a && prvky.get(a.dataset.kod);
      if (!z) return;
      let [x, y] = geoNaObraz(z.f.point);
      if (x < 0 || x > W || y < 0 || y > H) {
        const t = platno.t;
        platno.nastavPohled({tx:t.tx + W / 2 - x, ty:t.ty + H / 2 - y});
        [x, y] = geoNaObraz(z.f.point);
      }
      const bx = svg.getBoundingClientRect(), pb = plocha.getBoundingClientRect(), m = bx.width / W;
      const o = obsahBubliny(a.dataset.kod);
      if (o) bublina.ukaz(o, bx.left - pb.left + x * m, bx.top - pb.top + y * m);
    });
    svg.addEventListener('focusout', () => bublina.skryj());
    // klik na stát: výchozí akcí je odkaz; posluchač 'klik' ho může zrušit (event.preventDefault())
    svg.addEventListener('click', (ev) => {
      const a = ev.target.closest('a[data-kod]');
      if (a) udalosti.emit('klik', {kod:a.dataset.kod, event:ev});
    });

    // --- Přehrávání --- (grafy/mapa-cas.js; během přehrávání nese časová osa třídu je-prehravani)

    // --- Zničení (překreslení panelu nebo odpojení plochy) ---
    let sledovac = null, uklid = [], znicena = false;
    function znic() {
      if (znicena) return;
      znicena = true;
      sledovac?.disconnect(); sledovac = null;
      bublina.skryj();
      udalosti.emit('zniceni');
      for (const u of uklid) { try { u(); } catch (e) { console.error(e); } }
      udalosti.zrus();
      if (zniceniPanelu.get(panel) === znic) zniceniPanelu.delete(panel);
    }
    zniceniPanelu.set(panel, znic);

    obarvi(ctx.year);
    ctx.csvButton(csvRadky, [L('mapa', 'map'), item.code, ctx.year].join('-'));

    // --- Rozšíření ---
    const rohy = platno.rohy;
    const api = {ctx, item, params, href, deps, panel, plocha, obal, svg, platno, prvky, roky, legenda, W, H, rezim, vyrez, vychoziVyrez,
      casova:roky.length > 1 ? casova : null,
      ovladani:platno.ovladani,
      stav:() => stav,
      rok:() => rok,
      obarvi:(r) => obarvi(r),
      on:udalosti.on,
      pridejDoListy:(prvek) => { hlavniLista.append(prvek); return prvek; },
      pridejNaMapu:(prvek, roh = 'vlevo-nahore') => {
        if (!rohy[roh]) throw new Error('Neznámý roh mapy: ' + roh);
        rohy[roh].append(prvek);
        return prvek;
      }};
    uklid = M.spustRozsireni(api);

    if (ctx.focusedGeo) svg.querySelector('a[data-geo="' + ctx.focusedGeo + '"]')?.focus({preventScroll:true});

    // překreslení při výrazné změně šířky
    sledovac = new ResizeObserver(() => {
      if (!plocha.isConnected) { znic(); return; }
      const w = plocha.clientWidth;
      if (w && Math.abs(w - W) > 40 && !casova.classList.contains('je-prehravani')) {
        sledovac.disconnect();
        S.prekresli();
      }
    });
    sledovac.observe(plocha);
  }

  S.registruj({
    id:'mapa', rodina:'mapa', nazev:L('Mapa', 'Map'), ikona:'M2 5l5-3 6 3 6-2v11l-6 3-6-3-5 2z M7 2v12 M13 5v12', poradi:20,
    filtr:true, vsechnyRoky:true, kresli,
    // Další ukazatele, které potřebují transformace mapy: StatGrafy.mapa.dalsiKlice = [(params, row) => [kódy]].
    klice:(params, row) => [...new Set((M.dalsiKlice || []).flatMap((f) => f(params, row) || []))],
    metoda:L('Barva státu odpovídá hodnotě na stupnici. Spojitá stupnice ukazuje jemné rozdíly a ořízne 2 % nejkrajnějších hodnot, u velmi vychýlených údajů 5 % (v legendě ≤ a ≥), kvantilové třídy mají zhruba stejný počet států a stejně široké třídy stejný rozsah hodnot (při zvoleném středu zvlášť pod ním a nad ním); hranice tříd jsou zaokrouhlené na hezká čísla. ', 'The colour of a country shows its value on the scale. The continuous scale shows fine differences and cuts off the 2% most extreme values, or 5% for very skewed data (≤ and ≥ in the legend). Quantile classes contain roughly the same number of countries, equal-width classes cover the same range of values (with a midpoint, separately below and above it). Class limits are rounded to convenient numbers. ') +
      L('Logaritmická stupnice (jen pro kladné hodnoty) rozliší státy i u silně zešikmených údajů, např. hustoty zalidnění. ', 'The logarithmic scale (positive values only) separates countries even in strongly skewed data such as population density. ') +
      L('Divergentní stupnice odděluje hodnoty pod a nad nulou, mediánem EU27 nebo přirozenou referencí ukazatele (např. Maastricht 60 % HDP, hranice obnovy 2,1 dítěte). U absolutních veličin (celkové HDP, počet obyvatel, věkové skupiny, částky) je hodnotě úměrná plocha kruhu; znázornění lze přepnout. ', 'The diverging scale separates values below and above zero, the EU27 median or a natural reference for the indicator (such as the Maastricht limit of 60% of GDP or the replacement level of 2.1 children). For absolute quantities (total GDP, population, age groups, amounts) the area of the circle is proportional to the value. The display can be switched. ') +
      L('Najetím na třídu v legendě zvýrazníš její státy, kliknutím je ponecháš zvýrazněné. Šrafování znamená chybějící údaj, šedá stát mimo výběr filtrů. ', 'Hover over a class in the legend to highlight its countries, click to keep them highlighted. Hatching means missing data, grey means a country outside the filter selection. ') +
      L('Kolečkem, gesty nebo tlačítky mapu přiblížíš, tažením posuneš. Časová osa pod mapou a tlačítko ▶ ukazují jiné roky (roky s malým pokrytím přehrávání přeskočí); stupnice „Všechny roky“ drží stejné barvy po celou dobu. Kliknutím na stát ho vybereš ke srovnání.', 'Zoom the map with the mouse wheel, gestures or buttons, drag to move it. The timeline below the map and the ▶ button show other years (playback skips years with low coverage). The “All years” scale keeps the same colours throughout. Click a country to select it for comparison.')
  });
})();
