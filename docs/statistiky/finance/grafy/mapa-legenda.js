'use strict';

// Legenda mapy hodnot (grafy/mapa.js): spojitá stupnice s histogramem a sondou,
// třídy s počty států, klíč kruhů a pata se vzorky „Bez údaje“, „Mimo výběr“
// a „Nesledovaný stát“. V režimu 'pohled' je legenda plovoucí karta v levém
// dolním rohu mapy (sbalitelná do pilulky, na úzkém displeji a nízké mapě zpočátku sbalená), v režimu 'graf'
// zůstává pod mapou.
//
// StatGrafy.mapa.legendaMapy(o) → {kresli()}; o:
//   legenda       kořenový prvek (třída mapa-legenda zůstává)
//   rezim         'graf' | 'pohled'
//   platno        ovladač plátna (rohy pro plovoucí kartu)
//   ctx, item, deps, href, jednotka, kruhy, typStupnice, rezimStredu, vybraneTridy
//   prvky         Map kód → záznam mapy (vybrany, trida)
//   stav(), rok() aktuální stav roku a zobrazený rok
//   zvyrazni(test) zvýrazní státy na mapě (test(záznam, řádek) → bool; null zruší)
//   udalosti      vysílač událostí mapy ('hover' ukáže stát na stupnici)
//   maxR()        poloměr největšího kruhu (shodný s mapou)
(() => {
  const S = StatGrafy, M = StatGrafy.mapa;
  const {L, locale, mnozne} = StatJazyk;
  const el = (tag, trida, text) => S.html(tag, trida, text);
  const minus = (s) => s.replace(/-/g, '−');
  const PRUHU = 20;               // sloupců histogramu
  const KROKU = 40;               // kroků sondy na klávesnici
  let citac = 0;
  // Sbalení plovoucí karty přežije překreslení (null = podle šířky okna).
  let sbaleno = null;

  // Počet desetinných míst podle kroku stupnice.
  function formatovac(krok, maxAbs) {
    const mista = Math.max(0, Math.min(3, 1 - Math.floor(Math.log10(Math.abs(krok) || 1))));
    const zakladni = new Intl.NumberFormat(locale, {maximumFractionDigits:mista});
    const kompaktni = maxAbs >= 1e5 ? new Intl.NumberFormat(locale, {notation:'compact', maximumFractionDigits:1}) : null;
    return (v) => minus((kompaktni && Math.abs(v) >= 1e5 ? kompaktni : zakladni).format(v));
  }

  function legendaMapy(o) {
    const {legenda, rezim, platno, ctx, item, deps, href, jednotka, kruhy, typStupnice, rezimStredu, vybraneTridy, prvky} = o;
    const plovouci = rezim === 'pohled';
    const id = 'mapa-legenda-' + (++citac);
    const prvni = ctx.primary?.country;
    const hodnota = (v) => minus(deps.chartValue(v, item));
    let sonda = null;  // {ukazStat(kod)} aktivní stupnice – reaguje na najetí na stát

    legenda.classList.add(plovouci ? 'je-plovouci' : 'je-pod-mapou');
    if (plovouci && platno?.rohy?.['vlevo-dole']) platno.rohy['vlevo-dole'].append(legenda);

    o.udalosti?.on('hover', ({kod}) => sonda?.ukazStat(kod));

    // ---------- Hlavička (titulek s jednotkou a rokem, na mapě i přepínač) ----------
    function hlavicka(popisStupnice, nahled) {
      const titulek = el('span', 'mapa-legenda-titulek');
      titulek.append(el('strong', 'mapa-legenda-jednotka', jednotka), el('span', 'mapa-legenda-rok', String(o.rok())));
      const podtitul = el('span', 'mapa-legenda-stupnice', popisStupnice);
      if (!plovouci) {
        const h = el('div', 'mapa-legenda-hlava');
        h.append(titulek, podtitul);
        return h;
      }
      const b = el('button', 'mapa-legenda-hlava mapa-legenda-prepinac');
      b.type = 'button';
      b.setAttribute('aria-controls', id);
      // výchozí stav: sbalená na mobilu a na nízké mapě, kde by karta zakryla velkou část států
      const jeSbalena = sbaleno ?? (matchMedia('(max-width: 60rem)').matches || (platno?.H ?? Infinity) < 520);
      b.setAttribute('aria-expanded', String(!jeSbalena));
      legenda.classList.toggle('je-sbalena', jeSbalena);
      const stitek = el('span', 'mapa-legenda-pilulka', L('Legenda', 'Legend'));
      if (nahled) stitek.prepend(nahled);
      b.append(stitek, titulek, podtitul, el('span', 'mapa-legenda-sipka'));
      b.title = L('Sbalit nebo rozbalit legendu', 'Collapse or expand the legend');
      b.onclick = () => {
        sbaleno = b.getAttribute('aria-expanded') === 'true';
        b.setAttribute('aria-expanded', String(!sbaleno));
        legenda.classList.toggle('je-sbalena', sbaleno);
      };
      return b;
    }

    // ---------- Spojitá stupnice ----------
    function spojita(stav, telo, fmt) {
      const {skala} = stav;
      const rozsah = (skala.max - skala.min) || 1;
      // Poloha na pruhu podle stupnice (u logaritmické není lineární).
      const podil = (v) => Math.max(0, Math.min(1, skala.podil ? skala.podil(v) : (v - skala.min) / rozsah));
      const zPodilu = (p) => skala.zPodilu ? skala.zPodilu(p) : skala.min + p * rozsah;
      const pozice = (v) => podil(v) * 100;
      const klic = el('div', 'mapa-spojita');

      // Histogram viditelných států
      const pocty = Array(PRUHU).fill(0);
      for (const e of stav.viditelne) pocty[Math.min(PRUHU - 1, Math.floor(podil(e.value) * PRUHU))] += 1;
      const nejvic = Math.max(1, ...pocty);
      const hist = S.svg('svg', {class:'mapa-histogram', viewBox:'0 0 ' + PRUHU + ' 24', preserveAspectRatio:'none', 'aria-hidden':'true'});
      pocty.forEach((n, i) => {
        if (!n) return;
        const v = Math.max(1.6, 24 * n / nejvic);
        hist.append(S.svg('rect', {x:i + .08, width:.84, y:24 - v, height:v, fill:skala.barva(zPodilu((i + .5) / PRUHU))}));
      });

      const pruh = el('div', 'mapa-pruh');
      pruh.style.background = 'linear-gradient(90deg,' + Array.from({length:21}, (_, i) =>
        skala.barva(zPodilu(i / 20)) + ' ' + i * 5 + '%').join(',') + ')';

      // Značky: první stát a medián EU
      const vrstva = el('div', 'mapa-sonda-znacky');
      const legendaZnacek = el('div', 'mapa-legenda-znacky');
      const eP = prvni && stav.podleKodu.get(prvni.code);
      if (eP && Number.isFinite(eP.value)) {
        const z = el('i', 'mapa-znacka-prvni'); z.style.left = pozice(eP.value) + '%';
        vrstva.append(z);
        legendaZnacek.append(el('span', 'mapa-klic-prvni', prvni.name + ' ' + hodnota(eP.value)));
      }
      if (Number.isFinite(stav.median)) {
        const z = el('i', 'mapa-znacka-median'); z.style.left = pozice(stav.median) + '%';
        vrstva.append(z);
        legendaZnacek.append(el('span', 'mapa-klic-median', L('medián EU ', 'EU median ') + hodnota(stav.median)));
      }
      const ukazatel = el('i', 'mapa-pruh-ukazatel'); ukazatel.hidden = true;
      vrstva.append(ukazatel);

      // Sonda: najetí myší nebo šipky na klávesnici zvýrazní státy s blízkou hodnotou
      const oblast = el('div', 'mapa-sonda');
      oblast.append(hist, pruh, vrstva);
      oblast.tabIndex = 0;
      oblast.setAttribute('role', 'slider');
      oblast.setAttribute('aria-label', L('Sonda stupnice · šipkami vybereš rozmezí hodnot a zvýrazníš jeho státy', 'Scale probe · use the arrow keys to select a range of values and highlight its countries'));
      oblast.setAttribute('aria-valuemin', '0');
      oblast.setAttribute('aria-valuemax', String(KROKU));
      oblast.setAttribute('aria-orientation', 'horizontal');

      const znacky = el('div', 'mapa-znacky');
      const vzorky = skala.znacky || skala.vzorky;
      for (const v of vzorky) {
        const s = el('span', '', (v === skala.min && skala.dole ? '≤ ' : v === skala.max && skala.nahore ? '≥ ' : '') + fmt(v));
        s.style.left = pozice(v) + '%';
        znacky.append(s);
      }
      const stitek = el('span', 'mapa-pruh-stitek');
      stitek.setAttribute('aria-live', 'polite');
      stitek.dataset.napoveda = L('Najetím nebo šipkami na stupnici zvýrazníš státy', 'Hover or use the arrow keys on the scale to highlight countries');

      let krok = null;
      function ukaz(p) {
        krok = Math.round(p * KROKU);
        // u oříznutého kraje patří do rozmezí i všechny hodnoty za ním
        const zaDole = skala.dole && p <= .05, zaNahore = skala.nahore && p >= .95;
        const v0 = zaDole ? -Infinity : zPodilu(Math.max(0, p - .05)), v1 = zaNahore ? Infinity : zPodilu(Math.min(1, p + .05));
        ukazatel.hidden = false; ukazatel.style.left = p * 100 + '%';
        ukazatel.classList.remove('je-stat');
        o.zvyrazni((z, e) => e && Number.isFinite(e.value) && e.value >= v0 && e.value <= v1 && ctx.visible.has(e.country.code));
        const n = stav.viditelne.filter((e) => e.value >= v0 && e.value <= v1).length;
        const text = M.sJednotkou(zaDole ? '≤ ' + fmt(v1) : zaNahore ? '≥ ' + fmt(v0) : fmt(v0) + ' – ' + fmt(v1), jednotka) + ' · ' + pocetStatu(n);
        stitek.textContent = text;
        oblast.setAttribute('aria-valuenow', String(krok));
        oblast.setAttribute('aria-valuetext', text);
      }
      function skryj() {
        krok = null; ukazatel.hidden = true; stitek.textContent = '';
        oblast.removeAttribute('aria-valuenow'); oblast.removeAttribute('aria-valuetext');
        o.zvyrazni(null);
      }
      oblast.addEventListener('pointermove', (ev) => {
        const bx = pruh.getBoundingClientRect();
        ukaz(Math.max(0, Math.min(1, (ev.clientX - bx.left) / bx.width)));
      });
      oblast.addEventListener('pointerleave', () => { if (document.activeElement !== oblast) skryj(); });
      oblast.addEventListener('focus', () => {
        const start = eP && Number.isFinite(eP.value) ? pozice(eP.value) / 100 : .5;
        ukaz(start);
      });
      oblast.addEventListener('blur', skryj);
      oblast.addEventListener('keydown', (ev) => {
        const k = krok ?? KROKU / 2, velky = KROKU / 5;
        const novy = {ArrowLeft:k - 1, ArrowDown:k - 1, ArrowRight:k + 1, ArrowUp:k + 1, PageDown:k - velky, PageUp:k + velky,
          Home:0, End:KROKU}[ev.key];
        if (ev.key === 'Escape') { skryj(); ev.preventDefault(); return; }
        if (novy == null) return;
        ev.preventDefault();
        ukaz(Math.max(0, Math.min(KROKU, novy)) / KROKU);
      });

      // Najetí na stát ukáže jeho polohu na stupnici
      sonda = {ukazStat(kod) {
        if (krok != null && document.activeElement === oblast) return;
        const e = kod && stav.podleKodu.get(kod);
        if (!e || !Number.isFinite(e.value) || !ctx.visible.has(kod)) {
          if (krok == null) { ukazatel.hidden = true; stitek.textContent = ''; }
          return;
        }
        krok = null;
        ukazatel.hidden = false; ukazatel.classList.add('je-stat'); ukazatel.style.left = pozice(e.value) + '%';
        stitek.textContent = e.country.name + ' · ' + hodnota(e.value);
      }};

      klic.append(oblast, znacky);
      if (legendaZnacek.childElementCount) klic.append(legendaZnacek);
      klic.append(stitek);
      telo.append(klic);
    }

    // ---------- Třídy ----------
    function tridy(stav, telo, fmt) {
      const {skala} = stav;
      const seznam = el('div', 'mapa-tridy');
      seznam.setAttribute('role', 'group');
      seznam.setAttribute('aria-label', L('Třídy hodnot · najetím zvýrazníš státy, kliknutím je ponecháš zvýrazněné', 'Value classes · hover to highlight countries, click to keep them highlighted'));
      const pocty = skala.tridy.map(() => 0);
      for (const e of stav.viditelne) pocty[skala.trida(e.value)] += 1;
      const nejvic = Math.max(1, ...pocty);
      const eP = prvni && stav.podleKodu.get(prvni.code);
      const tridaPrvniho = eP && Number.isFinite(eP.value) && ctx.visible.has(prvni.code) ? skala.trida(eP.value) : null;
      const radky = [];
      skala.tridy.forEach((tr, i) => {
        const zapnuta = vybraneTridy.has(i);
        const nove = new Set(vybraneTridy);
        if (zapnuta) nove.delete(i); else nove.add(i);
        const a = el('a', 'mapa-trida');
        a.href = href({'mapa-trida':nove.size ? [...nove].sort().join(',') : null});
        if (zapnuta) a.setAttribute('aria-pressed', 'true');
        if (vybraneTridy.size && !zapnuta) a.classList.add('je-vypnuta');
        const vzor = el('i', 'mapa-vzor'); vzor.style.background = tr.barva;
        const text = fmt(tr.od) + ' – ' + fmt(tr.do);
        const rozpeti = el('span', 'mapa-trida-rozpeti', text);
        if (i === tridaPrvniho) {
          const z = el('b', 'mapa-trida-prvni', '●');
          z.title = prvni.name;
          rozpeti.append(z);
        }
        const graf = el('span', 'mapa-trida-pocet');
        const sloupec = el('i'); sloupec.style.width = pocty[i] ? 'max(2px, ' + (pocty[i] / nejvic * 100) + '%)' : '0';
        graf.append(sloupec);
        a.append(vzor, rozpeti, graf, el('small', '', String(pocty[i])));
        a.title = M.sJednotkou(text, jednotka) + ' · ' + pocetStatu(pocty[i]) + (i === tridaPrvniho ? L(' · včetně: ', ' · including ') + prvni.name : '');
        a.setAttribute('aria-label', a.title + (zapnuta ? L(' · připnuto', ' · pinned') : ''));
        const ukaz = () => o.zvyrazni((z) => z?.trida === i);
        a.addEventListener('pointerenter', ukaz); a.addEventListener('focus', ukaz);
        a.addEventListener('pointerleave', () => o.zvyrazni(null)); a.addEventListener('blur', () => o.zvyrazni(null));
        seznam.append(a);
        radky.push(a);
      });
      sonda = {ukazStat(kod) {
        const z = kod && prvky.get(kod);
        radky.forEach((a, i) => a.classList.toggle('je-aktivni', Boolean(z && z.trida === i)));
      }};
      telo.append(seznam);
      if (vybraneTridy.size) {
        const zrus = el('a', 'mapa-trida-zrus', L('Zrušit připnutí (', 'Clear pinned (') + vybraneTridy.size + ')');
        zrus.href = href({'mapa-trida':null});
        telo.append(zrus);
      }
    }

    // ---------- Kruhy ----------
    function klicKruhu(stav, telo) {
      const {maxAbs} = stav;
      const maxR = o.maxR();
      const vzorky = maxAbs > 0 ? [maxAbs, maxAbs / 4, maxAbs / 25].map((v) => Number(v.toPrecision(2))) : [];
      const sirka = 2 * maxR + 120, vyska = 2 * maxR + 6;
      const s = S.svg('svg', {class:'mapa-kruhy-klic', width:sirka, height:vyska, viewBox:'0 0 ' + sirka + ' ' + vyska, role:'img',
        'aria-label':L('Velikost kruhu: ', 'Circle size: ') + vzorky.map(hodnota).join(', ')});
      for (const v of vzorky) {
        const r = maxR * Math.sqrt(v / maxAbs), cy = vyska - 3 - r;
        s.append(S.svg('circle', {cx:maxR + 2, cy, r, class:'mapa-kruh-vzor'}));
        s.append(S.svg('line', {x1:maxR + 2, x2:2 * maxR + 12, y1:cy - r, y2:cy - r, class:'mapa-kruh-voditko'}));
        s.append(S.svg('text', {x:2 * maxR + 16, y:cy - r + 4}, hodnota(v)));
      }
      const klic = el('div', 'mapa-klic-kruhy');
      klic.append(s);
      if (stav.viditelne.some((e) => e.value < 0)) {
        klic.append(el('span', 'mapa-klic-kladne', L('Kladná hodnota', 'Positive value')), el('span', 'mapa-klic-zaporne', L('Záporná hodnota · plocha podle absolutní velikosti', 'Negative value · area shows the absolute size')));
      }
      telo.append(klic);
    }

    // ---------- Pata ----------
    function pata(stav) {
      const p = el('div', 'mapa-pata');
      const vzorky = el('div', 'mapa-pata-vzorky');
      const chybi = [...prvky.entries()].some(([kod, z]) => z.vybrany && !Number.isFinite(stav.podleKodu.get(kod)?.value));
      const sledovane = new Set(ctx.rows.map((e) => e.country.code));
      const mimo = ctx.rows.some((e) => !ctx.visible.has(e.country.code));
      const nesledovano = [...prvky.keys()].some((kod) => !sledovane.has(kod));
      const vzorek = (trida, text, popis) => { const s = el('span', trida, text); s.title = popis; vzorky.append(s); };
      if (chybi) vzorek('mapa-klic-chybi', L('Bez údaje', 'No data'), L('Sledovaný stát bez údaje za rok ', 'Covered country with no data for ') + o.rok());
      if (mimo) vzorek('mapa-klic-mimo', L('Mimo výběr', 'Not in selection'), L('Stát vyřazený filtry', 'Country excluded by the filters'));
      if (nesledovano) vzorek('mapa-klic-nesledovano', L('Nesledovaný stát', 'Not covered'), L('Území, pro které Statistiky údaje nesledují', 'Territory not covered by these statistics'));
      const ne = el('a', 'mapa-pata-zdroj', L('Podklad · Natural Earth', 'Base map · Natural Earth'));
      ne.href = 'https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries-2/';
      p.append(vzorky, ne);
      return p;
    }

    function popisStupnice(skala, fmt) {
      const stred = skala?.divergentni ? L(' · střed ', ' · midpoint ') + fmt(skala.stred) + (skala.popisStredu ? ' (' + skala.popisStredu + ')' : rezimStredu === 'median' ? L(' (medián EU)', ' (EU median)') : '') : '';
      if (kruhy) return L('Plocha kruhu odpovídá hodnotě', 'The area of the circle shows the value');
      if (!skala) return '';
      if (skala.tridy) return (typStupnice === 'kvantily' ? L('Kvantilové třídy', 'Quantile classes') : L('Stejně široké třídy', 'Equal-width classes')) + stred;
      return (skala.typ === 'log' ? L('Logaritmická stupnice', 'Logarithmic scale') : L('Spojitá stupnice', 'Continuous scale')) + stred;
    }

    function nahledStupnice(skala) {
      const i = el('i', 'mapa-legenda-nahled');
      if (kruhy) i.classList.add('je-kruh');
      else if (skala) i.style.background = 'linear-gradient(90deg,' + [0, .5, 1].map((t) => skala.barva(skala.zPodilu ? skala.zPodilu(t) : skala.min + (skala.max - skala.min) * t)).join(',') + ')';
      return i;
    }

    function kresli() {
      const stav = o.stav();
      const {skala} = stav;
      sonda = null;
      o.zvyrazni(null);
      legenda.replaceChildren();
      const krok = skala ? (skala.max - skala.min) / (skala.tridy?.length || 10) : 1;
      const fmt = formatovac(krok, skala ? Math.max(Math.abs(skala.min), Math.abs(skala.max)) : 0);
      const fmtLog = (v) => minus(new Intl.NumberFormat(locale, {maximumSignificantDigits:Math.abs(v) < 1 ? 2 : 3}).format(v));
      legenda.setAttribute('role', 'region');
      legenda.setAttribute('aria-label', L('Legenda mapy · ', 'Map legend · ') + jednotka + ' · ' + o.rok());
      const telo = el('div', 'mapa-legenda-telo');
      telo.id = id;
      legenda.append(hlavicka(popisStupnice(skala, fmt), nahledStupnice(skala)), telo);
      if (!skala) telo.append(el('p', 'mapa-prazdno', L('Ve výběru nejsou státy s dostupným údajem za rok ' + o.rok() + '.', 'There are no countries with data for ' + o.rok() + ' in the selection.')));
      else if (kruhy) klicKruhu(stav, telo);
      else if (skala.tridy) tridy(stav, telo, fmt);
      else spojita(stav, telo, skala.typ === 'log' ? fmtLog : fmt);
      telo.append(pata(stav));
    }

    return {kresli};
  }

  function pocetStatu(n) {
    return n + ' ' + mnozne(n, ['stát', 'státy', 'států'], ['country', 'countries']);
  }

  M.legendaMapy = legendaMapy;
})();
