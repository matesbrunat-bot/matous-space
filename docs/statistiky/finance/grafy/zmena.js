'use strict';

// Změna mezi dvěma roky: vodorovné pruhy (nebo činky) pro každý stát, řazené podle změny.
// Adresa: zm-od (výchozí rok), zm-mira=procenta, zm-vyber=rust|pokles|krajni, zm-n, zm-razeni=pokles|abeceda,
// zm-oblast (zvýrazněná oblast), zm-tvar=cinka.
(() => {
  const G = StatGrafy;
  const {L, locale} = StatJazyk;
  const osa = (v) => G.popisOsy(v).replace('-', '−');
  const cislo = new Intl.NumberFormat(locale, {maximumSignificantDigits:3});
  const procentni = (item) => !item.unit || item.unit.startsWith('%');
  const jednotkaZmeny = (item) => procentni(item) ? L('p. b.', 'pp') : item.unit;
  const znamenko = (v) => (v > 0 ? '+' : v < 0 ? '−' : '±') + cislo.format(Math.abs(v));
  const zkrat = (t, n) => t.length > n ? t.slice(0, n - 1) + '…' : t;
  const oblasti = [['eu', 'EU27'], ...Object.entries(G.oblastiNazvy)];
  const vOblasti = (country, oblast) => oblast === 'eu' ? country.eu === true : G.oblast(country.code) === oblast;

  function vychoziRok(ctx, roky) {
    const cil = ctx.series.get(ctx.year)?.available.length || 0;
    return roky.find((y) => ctx.series.get(y).available.length >= cil * .5) || roky[0];
  }

  // Šířka obsahu panelu; když je panel ještě skrytý (0 px), překreslí se po zobrazení nebo změně šířky.
  let sledovac;
  // Posun seznamu států, překreslení ho jinak ztratí (jako v žebříčku).
  const pamet = {klic:null, top:0};
  function sirkaPanelu(panel, typ) {
    const cs = getComputedStyle(panel);
    const w = panel.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
    const W = Math.max(280, Math.floor(w));
    sledovac?.disconnect();
    if (typeof ResizeObserver === 'function') {
      sledovac = new ResizeObserver(() => {
        if (!panel.isConnected || panel.dataset.type !== typ) { sledovac.disconnect(); return; }
        const nove = panel.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
        if (nove > 0 && Math.abs(Math.max(280, Math.floor(nove)) - W) > 20) { sledovac.disconnect(); G.prekresli(); }
      });
      sledovac.observe(panel);
    }
    return W;
  }

  function kresli(panel, ctx) {
    const {params, item, year, series, deps} = ctx;
    const W = sirkaPanelu(panel, 'zmena'), narrow = W < 540;
    const roky = (ctx.years || []).filter((y) => y < year && series?.get(y)?.available.length);
    if (!series || !roky.length) {
      ctx.heading(L('Změna', 'Change'), item.name);
      panel.append(G.html('p', '', L('Pro rok ' + year + ' není dřívější rok s údaji. Zvol pozdější rok.', 'There is no year with data before ' + year + '. Choose a later year.')));
      return;
    }
    const vychozi = vychoziRok(ctx, roky);
    const od = roky.includes(params.get('zm-od')) ? params.get('zm-od') : vychozi;
    const relativni = params.get('zm-mira') === 'procenta';
    const vyber = ['rust', 'pokles', 'krajni'].includes(params.get('zm-vyber')) ? params.get('zm-vyber') : null;
    const n = [5, 10, 20].includes(Number(params.get('zm-n'))) ? Number(params.get('zm-n')) : 10;
    const razeni = ['pokles', 'abeceda'].includes(params.get('zm-razeni')) ? params.get('zm-razeni') : null;
    const oblast = oblasti.some(([k]) => k === params.get('zm-oblast')) ? params.get('zm-oblast') : null;
    const cinka = params.get('zm-tvar') === 'cinka';
    const primaryCode = ctx.country.code, peerCode = ctx.peer?.code;

    const zacatek = new Map(series.get(od).available.map((r) => [r.country.code, r]));
    const zlomy = new Set(ctx.years.filter((y) => y > od && y <= year)
      .flatMap((y) => series.get(y).rows.filter((x) => x.breakBefore).map((x) => x.country.code)));
    let bezZakladu = 0;
    const vse = series.get(year).available.filter((r) => zacatek.has(r.country.code) &&
      (ctx.visible.has(r.country.code) || r.country.code === primaryCode || r.country.code === peerCode))
      .map((r) => {
        const v0 = zacatek.get(r.country.code).value, v1 = r.value;
        const abs = v1 - v0, pct = v0 > 0 ? (v1 / v0 - 1) * 100 : null;
        return {country:r.country, v0, v1, abs, pct, zmena:relativni ? pct : abs, zlom:zlomy.has(r.country.code), note:r.note};
      }).filter((d) => {
        if (d.zmena == null) { bezZakladu += 1; return false; }
        return true;
      });
    vse.sort((a, b) => b.zmena - a.zmena);
    vse.forEach((d, i) => { d.poradi = i + 1; });
    let staty = vse;
    if (vyber) {
      const hore = vyber !== 'pokles' ? vse.slice(0, n) : [], dole = vyber !== 'rust' ? vse.slice(-n) : [];
      const vybrane = new Set([...hore, ...dole, ...vse.filter((d) => d.country.code === primaryCode || d.country.code === peerCode)]);
      staty = vse.filter((d) => vybrane.has(d));
    }
    if (razeni === 'pokles') staty = [...staty].reverse();
    if (razeni === 'abeceda') staty = [...staty].sort((a, b) => a.country.name.localeCompare(b.country.name, locale));
    // Na telefonu prvních 20 států a tlačítko pro zbytek (bez vnitřního posuvu).
    const M = G.mobilVypis, klicVypisu = ['zmena', item.code, year, od, relativni, vyber, n, razeni].join('.');
    const celkemStatu = staty.length;
    const vypis = M ? M.zkrat(staty, klicVypisu, (d) => d.country.code === primaryCode || d.country.code === peerCode) : {polozky:staty, zkraceno:false};
    const dalsiGeo = vypis.zkraceno ? staty.find((d) => !vypis.polozky.includes(d))?.country.code : null;
    staty = vypis.polozky;

    const jednotka = relativni ? '%' : jednotkaZmeny(item);
    const zmenaText = (v) => znamenko(v) + (relativni ? L(' ', '') : ' ') + jednotka;
    ctx.heading(L('Změna', 'Change'), [item.name, od + ' → ' + year, L('Státy · ', 'Countries · ') + celkemStatu].join(' · '));
    const ovladani = [
      G.vyber(L('Výchozí rok', 'Base year'), 'zm-od', roky.map((y) => [y === vychozi ? null : y, y]), od === vychozi ? null : od, deps.href),
      G.prepinac(L('Změna', 'Change'), 'zm-mira', [[null, procentni(item) ? L('v p. b.', 'in pp') : L('v jednotce', 'in units')], ['procenta', L('v %', 'in %')]], relativni ? 'procenta' : null, deps.href),
      G.prepinac(L('Tvar', 'Shape'), 'zm-tvar', [[null, L('Pruhy', 'Bars')], ['cinka', L('Činky', 'Dumbbells')]], cinka ? 'cinka' : null, deps.href),
      G.prepinac(L('Řadit', 'Sort by'), 'zm-razeni', [[null, L('Růst', 'Increase')], ['pokles', L('Pokles', 'Decrease')], ['abeceda', L('Abeceda', 'Name')]], razeni, deps.href),
      G.prepinac(L('Ukázat', 'Show'), 'zm-vyber', [[null, L('Vše', 'All')], ['rust', L('Nejvíc rostoucí', 'Largest increases')], ['pokles', L('Nejvíc klesající', 'Largest decreases')], ['krajni', L('Oba konce', 'Both ends')]], vyber, deps.href),
      vyber && G.prepinac(L('Počet', 'Number'), 'zm-n', [['5', '5'], [null, '10'], ['20', '20']], n === 10 ? null : String(n), deps.href),
      G.vyber(L('Zvýraznit oblast', 'Highlight region'), 'zm-oblast', [[null, L('Žádná', 'None')], ...oblasti], oblast, deps.href)];
    panel.append(G.lista(...ovladani));
    if (!staty.length) {
      panel.append(G.html('p', '', L('Mezi roky ' + od + ' a ' + year + ' nemá žádný stát ve výběru údaj v obou letech.', 'No country in the selection has data for both ' + od + ' and ' + year + '.')));
      return;
    }

    // Rozměry: řádek na stát, při mnoha státech se plocha posouvá.
    const plocha = G.html('div', 'zm-plocha');
    const posuv = G.html('div', 'zm-posuv');
    posuv.tabIndex = -1;
    plocha.append(posuv);
    panel.append(plocha);
    if (vypis.zkraceno) M.tlacitko(panel, klicVypisu, celkemStatu, dalsiGeo);
    M?.obnovFokus(panel);
    const H = G.vyska(narrow ? 420 : 500, plocha);
    const osaV = 26;
    const rh = Math.max(16, Math.min(24, (H - 2 * osaV) / staty.length));
    const vyskaSvg = 2 * osaV + staty.length * rh + 6;
    posuv.style.maxHeight = vyskaSvg > H + 40 && !M?.bezPosuvu() ? H + 'px' : 'none';
    const jmenoSirka = narrow ? 96 : 168, znaku = narrow ? 13 : 24;
    const x0 = jmenoSirka + (narrow ? 30 : 48), x1 = W - (narrow ? 40 : 66);
    const hodnoty = cinka ? staty.flatMap((d) => [d.v0, d.v1]) : staty.map((d) => d.zmena);
    const x = G.linearni(Math.min(...hodnoty), Math.max(...hodnoty), [x0, x1], {nula:!cinka, pocet:narrow ? 3 : 6});
    const svg = G.svg('svg', {class:'graf-hlavni zm-svg', viewBox:'0 0 ' + W + ' ' + vyskaSvg, width:W, height:vyskaSvg, role:'group',
      'aria-label':L((cinka ? 'Činkový graf' : 'Pruhový graf změny') + ' ' + item.name + ' mezi roky ' + od + ' a ' + year,
        (cinka ? 'Dumbbell chart of ' : 'Bar chart of the change in ') + item.name + ' between ' + od + ' and ' + year)});
    posuv.append(svg);
    const posouva = posuv.style.maxHeight !== 'none';

    const dno = osaV + staty.length * rh;
    const mrizka = G.svg('g', {class:'graf-mrizka'});
    for (const t of x.znacky) {
      const xx = x(t), popis = cinka ? osa(t) : t > 0 ? '+' + osa(t) : osa(t).replace('-', '−');
      mrizka.append(G.svg('line', {x1:xx, x2:xx, y1:osaV - 4, y2:dno + 4, class:t === 0 && !cinka ? 'nula' : null}));
      for (const yy of [osaV - 9, dno + 18]) mrizka.append(G.svg('text', {x:xx, y:yy, 'text-anchor':'middle', class:'zm-znacka'}, popis));
    }
    svg.append(mrizka);
    // Stupnice zůstane nahoře i po posunu seznamu.
    if (posouva) {
      const hlava = G.svg('svg', {class:'zm-hlava', viewBox:'0 0 ' + W + ' ' + osaV, width:W, height:osaV, 'aria-hidden':'true'});
      hlava.append(...[...mrizka.querySelectorAll('text')].filter((t) => Number(t.getAttribute('y')) < osaV).map((t) => t.cloneNode(true)));
      posuv.prepend(hlava);
    }

    // Medián změn států EU v zobrazení (jen pruhy).
    const eu = G.souhrn(vse.filter((d) => d.country.eu === true).map((d) => d.zmena));
    if (!cinka && eu && eu.n >= 5) {
      const mx = x(eu.median);
      svg.append(G.svg('line', {x1:mx, x2:mx, y1:osaV - 2, y2:dno + 2, class:'zm-median'}));
    }

    const bub = G.bublina(plocha);
    const barva = (c) => G.mix(G.divergentni.stred, c < 0 ? G.divergentni.zaporne : G.divergentni.kladne, .92);
    const zvyraznene = new Set([primaryCode, peerCode, staty[0].country.code, staty.at(-1).country.code]);
    const obsah = (d) => [G.html('strong', '', d.country.name),
      G.html('span', 'mono', od + ': ' + deps.chartValue(d.v0, item)), G.html('br'),
      G.html('span', 'mono', year + ': ' + deps.chartValue(d.v1, item)), G.html('br'),
      G.html('small', '', [znamenko(d.abs) + ' ' + jednotkaZmeny(item), d.pct == null ? '' : znamenko(d.pct) + L(' %', '%'),
        L(d.poradi + '. z ', 'rank ' + d.poradi + ' of ') + vse.length, d.zlom ? L('zlom v řadě', 'break in series') : ''].filter(Boolean).join(' · '))];
    const radky = G.svg('g', {class:'zm-radky'});
    staty.forEach((d, i) => {
      const y = osaV + i * rh, stred = y + rh / 2, kod = d.country.code;
      if (i && razeni !== 'abeceda' && Math.abs(d.poradi - staty[i - 1].poradi) > 1)
        radky.append(G.svg('line', {x1:8, x2:W - 8, y1:y, y2:y, class:'zm-predel'}));
      const tlumeny = oblast && !vOblasti(d.country, oblast);
      const a = G.svg('a', {href:deps.href({porovnat:kod === primaryCode ? peerCode : kod}),
        class:'zm-radek' + (kod === primaryCode ? ' prvni' : kod === peerCode ? ' druhy' : '') + (tlumeny ? ' tlumeny' : '') + (oblast && !tlumeny ? ' v-oblasti' : ''),
        'aria-label':d.country.name + ': ' + zmenaText(d.zmena) + ' (' + od + ' ' + deps.chartValue(d.v0, item) + ', ' + year + ' ' + deps.chartValue(d.v1, item) + ')'});
      a.dataset.geo = kod;
      a.append(G.svg('rect', {x:0, y, width:W, height:rh, class:'zm-pas'}));
      a.append(G.svg('text', {x:jmenoSirka, y:stred + 4, 'text-anchor':'end', class:'zm-jmeno'}, zkrat(d.country.name, znaku)));
      const znacky = G.svg('g', {class:'zm-znacky'});
      let konecX;
      if (cinka) {
        const a0 = x(d.v0), a1 = x(d.v1);
        znacky.append(G.svg('line', {x1:a0, x2:a1, y1:stred, y2:stred, stroke:barva(d.zmena), class:'zm-cinka' + (d.zlom ? ' zlom' : '')}),
          G.svg('circle', {cx:a0, cy:stred, r:4, class:'zm-od'}),
          G.svg('circle', {cx:a1, cy:stred, r:4.5, fill:barva(d.zmena), class:'zm-do'}));
        konecX = a1 + (d.v1 >= d.v0 ? 8 : -8);
      } else {
        const z = x(0), c = x(d.zmena), vyska = Math.max(6, rh * .62);
        znacky.append(G.svg('rect', {x:Math.min(z, c), y:stred - vyska / 2, width:Math.max(1.5, Math.abs(c - z)), height:vyska,
          fill:barva(d.zmena), class:'zm-pruh' + (d.zlom ? ' zlom' : '')}));
        konecX = c + (d.zmena >= 0 ? 5 : -5);
      }
      a.append(znacky);
      if (zvyraznene.has(kod) && !tlumeny) {
        const vpravo = cinka ? d.v1 >= d.v0 : d.zmena >= 0;
        a.append(G.svg('text', {x:konecX, y:stred + 4, 'text-anchor':vpravo ? 'start' : 'end', class:'zm-hodnota'}, znamenko(d.zmena) + (relativni ? L(' %', '%') : '')));
      }
      a.addEventListener('pointermove', (e) => bub.ukazU(obsah(d), e));
      a.addEventListener('pointerleave', () => bub.skryj());
      a.addEventListener('focus', () => {
        const box = posuv.getBoundingClientRect(), k = plocha.getBoundingClientRect();
        bub.ukaz(obsah(d), Math.min(W - 60, Math.max(60, konecX)), stred - posuv.scrollTop + box.top - k.top);
      });
      a.addEventListener('blur', () => bub.skryj());
      radky.append(a);
    });
    svg.append(radky);
    if (posouva) {
      const klic = [klicVypisu, primaryCode, staty.length].join('.');
      if (pamet.klic !== klic) {
        // Nový výpis: posunout okno (ne stránku) k vybranému státu, s porovnávaným, pokud se oba vejdou.
        const cile = [primaryCode, peerCode].map((kod) => staty.findIndex((d) => d.country.code === kod)).filter((i) => i >= 0).map((i) => osaV + (i + .5) * rh);
        const stred = cile.length === 2 && Math.abs(cile[1] - cile[0]) < H - osaV - 3 * rh ? (cile[0] + cile[1]) / 2 : cile[0];
        Object.assign(pamet, {klic, top:stred == null || stred < H * .6 ? 0 : Math.round(stred - H / 2)});
      }
      posuv.scrollTop = pamet.top;
      posuv.addEventListener('scroll', () => { pamet.top = posuv.scrollTop; }, {passive:true});
    }

    // Legenda.
    const legenda = G.html('ul', 'zm-legenda');
    const polozka = (trida, text, styl) => {
      const li = G.html('li');
      const s = G.html('span', 'zm-vzorek ' + trida);
      if (styl) s.style.background = styl;
      li.append(s, text);
      legenda.append(li);
    };
    if (cinka) {
      polozka('kruh', L('Rok ', 'Year ') + od);
      polozka('bod', L('Rok ', 'Year ') + year + L(' · pokles', ' · decrease'), barva(-1));
      polozka('bod', L('Rok ', 'Year ') + year + L(' · růst', ' · increase'), barva(1));
    } else {
      polozka('', L('Pokles', 'Decrease'), barva(-1));
      polozka('', L('Růst', 'Increase'), barva(1));
      if (eu && eu.n >= 5) polozka('median', L('Medián změny států EU (', 'Median change in EU countries (') + zmenaText(eu.median) + ')');
    }
    polozka('prvni', ctx.country.name + L(' · první stát', ' · first country'));
    if (oblast) polozka('oblast', L('Zvýrazněno · ', 'Highlighted · ') + oblasti.find(([k]) => k === oblast)[1]);
    panel.append(legenda);
    panel.append(G.html('p', 'visual-unit', [cinka ? L('Hodnoty · ', 'Values · ') + (item.unit || L('% podíl', '% share')) : L('Změna ', 'Change ') + od + ' → ' + year + ' · ' + jednotka,
      bezZakladu ? L('Bez relativní změny (nekladný výchozí údaj) · ', 'No relative change (base value not positive) · ') + bezZakladu : '',
      vyber ? L('Výběr ' + n + ' z ' + vse.length + ' států', 'Showing ' + n + ' of ' + vse.length + ' countries') : '', L('Klik nastaví porovnání', 'Click to set the comparison')].filter(Boolean).join(' · ')));

    ctx.csvButton([[L('Pořadí změny', 'Rank of change'), L('Stát', 'Country'), L('Kód', 'Code'), L('Ukazatel', 'Indicator'), L('Jednotka', 'Unit'), L('Hodnota ', 'Value ') + od, L('Hodnota ', 'Value ') + year, L('Změna', 'Change'), L('Jednotka změny', 'Unit of change'), L('Změna %', 'Change %'), L('Zlom v řadě', 'Break in series')],
      ...vse.map((d) => [d.poradi, d.country.name, d.country.code, item.name, item.unit || '%', d.v0, d.v1, d.abs, jednotkaZmeny(item), d.pct, d.zlom ? L('ano', 'yes') : ''])],
      ['zmena', item.code, od, year].join('-'));
    if (ctx.focusedGeo) svg.querySelector('[data-geo="' + ctx.focusedGeo + '"]')?.focus({preventScroll:true});
  }

  G.registruj({
    id:'zmena', nazev:L('Změna', 'Change'), poradi:61, vsechnyRoky:true, filtr:true,
    ikona:'M10 2v15 M10 4h8 M4 8h6 M10 12h5 M7 16h3',
    kdy:({section}) => section.id !== 'vek',
    kresli,
    metoda:L('Pruh ukazuje, o kolik se hodnota státu změnila mezi výchozím a zvoleným rokem: doprava (červeně) růst, doleva (modře) pokles. U procentních ukazatelů je změna v procentních bodech, volbou „v %“ ji přepočteš na relativní změnu (jen u kladného výchozího údaje). Svislá přerušovaná čára je medián změny států EU. Činky ukazují místo změny obě hodnoty: prázdný kroužek výchozí rok, plný bod zvolený rok. Přerušovaný obrys značí zlom v řadě mezi oběma roky.', 'A bar shows how much the value of a country changed between the base year and the selected year: an increase points right (red), a decrease left (blue). For percentage indicators the change is in percentage points; the “in %” option converts it to a relative change (only where the base value is positive). The vertical dashed line is the median change in EU countries. Dumbbells show both values instead of the change: a hollow circle for the base year, a solid dot for the selected year. A dashed outline marks a break in series between the two years.')
  });
})();
