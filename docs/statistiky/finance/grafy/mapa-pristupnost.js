'use strict';

// Přístupnost mapy hodnot (rozšíření StatGrafy.mapa, viz API v grafy/mapa-zaklad.js).
//
// Klávesnice (putovní tabindex): mapa je v pořadí Tabu jen rám (posun, přiblížení)
// a jeden „aktuální“ stát. Na rámu: šipky posouvají, + a − přibližují, 0 vrátí výřez,
// Enter nebo J/K vstoupí na stát. Na státu: ← → (J K, ↑ ↓) předchozí / další stát,
// Home/End první / poslední, PageUp/PageDown o deset, R přepne pořadí procházení
// (abecedně ↔ podle hodnoty), Enter vybere stát (jako klik), Esc vrátí fokus na rám,
// ? ukáže nápovědu. Fokus má vlastní kontrastní obrys (tmavá čára se světlým lemem).
//
// Dále: bublina při najetí myší je pro čtečky skrytá (fokus čte aria-label státu),
// pod mapou je jednořádkové shrnutí roku (nejvyšší, nejnižší, vybraný stát) s hlášením
// aria-live a přepínač „Zobrazit jako tabulku“ s řaditelnou tabulkou viditelných států.
(() => {
  const S = window.StatGrafy, M = S?.mapa;
  if (!M?.rozsir) return;
  const {L, locale} = StatJazyk;

  // Stav sdílený napříč překreslením (změna ukazatele, filtru, výřezu).
  const uloz = (k, v) => { try { sessionStorage.setItem(k, v); } catch {} };
  const nacti = (k) => { try { return sessionStorage.getItem(k); } catch { return null; } };
  let sestup = nacti('mapa-pr-sestup') === 'hodnota' ? 'hodnota' : 'nazev';
  let tabulkaZapnuta = nacti('mapa-pr-tabulka') === '1';
  let razeni = {sloupec:'poradi', smer:1};
  let posledniSouhrn = null;
  let pocitadlo = 0;

  const KLAVESY = [
    ['Tab', L('z rámu mapy přejde na aktuální stát, další Tab mapu opustí', 'from the map frame moves to the current country, another Tab leaves the map')],
    [L('Šipky, + −, 0', 'Arrow keys, + −, 0'), L('na rámu mapy posun, přiblížení a výchozí výřez', 'on the map frame: move, zoom and reset the view')],
    ['Enter, J, K', L('na rámu mapy vstoupí na státy', 'on the map frame: move to the countries')],
    ['← → (J K, ↑ ↓)', L('předchozí / další stát', 'previous / next country')],
    ['Home, End, PageUp, PageDown', L('první, poslední stát, skok o deset', 'first or last country, jump by ten')],
    ['R', L('pořadí procházení: abecedně ↔ podle hodnoty', 'order of movement: alphabetical ↔ by value')],
    ['Enter', L('na státu ho vybere ke srovnání (jako kliknutí)', 'on a country: select it for comparison (same as a click)')],
    ['Esc', L('zpět na rám mapy', 'back to the map frame')],
    ['?', L('zobrazí nebo skryje tuto nápovědu', 'show or hide this help')]
  ];

  M.rozsir({id:'pristupnost', poradi:5, init(api) {
    const {ctx, item, deps, svg, obal, plocha, platno, prvky, legenda} = api;
    const el = S.html;
    const cislo = ++pocitadlo;
    const uklid = [];
    const posluchac = (cil, typ, fn, volby) => { cil.addEventListener(typ, fn, volby); uklid.push(() => cil.removeEventListener(typ, fn, volby)); };

    // ---------- Bublina: jen pro oči, čtečka čte aria-label státu ----------
    // Chrome jinak bere přetékající <svg> jako samostatnou zastávku Tabu.
    svg.setAttribute('tabindex', '-1');
    const bublina = plocha.querySelector('.graf-bublina');
    if (bublina) { bublina.removeAttribute('role'); bublina.setAttribute('aria-hidden', 'true'); }

    // ---------- Pomůcky ----------
    const jmeno = (kod) => api.stav().podleKodu.get(kod)?.country.name || kod;
    const cilPro = (kod) => platno.body.querySelector('a[data-kod="' + kod + '"]') || prvky.get(kod)?.odkaz || null;
    const kolator = new Intl.Collator(locale);
    function seznam() {
      const st = api.stav();
      const kody = [...prvky].filter(([, z]) => z.vybrany && z.odkaz).map(([k]) => k);
      if (sestup === 'nazev') return kody.sort((a, b) => kolator.compare(jmeno(a), jmeno(b)));
      const p = (k) => st.poradi.get(k) ?? Infinity;
      return kody.sort((a, b) => p(a) - p(b) || kolator.compare(jmeno(a), jmeno(b)));
    }
    const hodnota = (e) => e && Number.isFinite(e.value) ? deps.chartValue(e.value, item) : L('bez údaje', 'no data');

    // ---------- Hlášení pro čtečky (zdržené, aby přehrávání nezahltilo frontu) ----------
    const zivy = el('div', 'mapa-pr-skryte');
    zivy.setAttribute('aria-live', 'polite');
    zivy.setAttribute('aria-atomic', 'true');
    let casovacHlaseni = 0;
    const oznam = (text, zpozdeni = 700) => {
      clearTimeout(casovacHlaseni);
      casovacHlaseni = setTimeout(() => { zivy.textContent = text; }, zpozdeni);
    };
    uklid.push(() => clearTimeout(casovacHlaseni));

    // ---------- Putovní tabindex ----------
    let aktualni = null;
    const platny = (kod) => kod && prvky.get(kod)?.vybrany && cilPro(kod);
    function vychoziStat() {
      if (platny(ctx.focusedGeo)) return ctx.focusedGeo;
      if (platny(ctx.primary?.country?.code)) return ctx.primary.country.code;
      return seznam()[0] || null;
    }
    function nastavTabindex() {
      if (!platny(aktualni)) aktualni = vychoziStat();
      for (const a of svg.querySelectorAll('a[data-kod]')) a.setAttribute('tabindex', '-1');
      cilPro(aktualni)?.setAttribute('tabindex', '0');
    }
    function zamer(kod) {
      if (!platny(kod)) return;
      aktualni = kod;
      nastavTabindex();
      cilPro(kod).focus({preventScroll:true});
    }

    // ---------- Obrys fokusu (překryv nad státy, pod popisky) ----------
    const obrys = S.svg('g', {class:'mapa-pr-obrys', 'aria-hidden':'true'});
    platno.popis.parentNode.insertBefore(obrys, platno.popis);
    let obrysKod = null;
    function kresliObrys() {
      obrys.replaceChildren();
      if (!obrysKod) return;
      const cil = cilPro(obrysKod), z = prvky.get(obrysKod);
      if (!cil || !z) return;
      const kruh = cil.querySelector('circle');
      for (const vrstva of ['mapa-pr-lem', 'mapa-pr-cara']) {
        if (kruh) {
          obrys.append(S.svg('circle', {class:vrstva, cx:kruh.getAttribute('cx'), cy:kruh.getAttribute('cy'),
            r:(Number(kruh.getAttribute('r')) + 2.5).toFixed(1)}));
        } else if (z.f.path) {
          const t = platno.t;
          obrys.append(S.svg('path', {class:vrstva, d:z.f.path, 'fill-rule':'evenodd',
            transform:'matrix(' + [t.k, 0, 0, t.k, t.tx, t.ty].join(',') + ')'}));
        }
      }
    }
    uklid.push(api.on('umisteni', kresliObrys));

    posluchac(svg, 'focusin', (ev) => {
      const a = ev.target.closest('a[data-kod]');
      if (!a) return;
      const kod = a.dataset.kod;
      if (kod !== aktualni) { aktualni = kod; nastavTabindex(); }
      obrysKod = kod;
      kresliObrys();
    });
    let opusteny = null; // {kod, prvek}: stát, ze kterého fokus odešel (i odstraněním prvku)
    posluchac(svg, 'focusout', (ev) => {
      const a = ev.target.closest?.('a[data-kod]');
      opusteny = a ? {kod:a.dataset.kod, prvek:a} : null;
      if (ev.relatedTarget && svg.contains(ev.relatedTarget)) return;
      obrysKod = null;
      kresliObrys();
    });

    // ---------- Klávesnice ----------
    const napovedaId = 'mapa-pr-napoveda-' + cislo;
    function posun(kam) {
      const s = seznam();
      if (!s.length) return;
      let i = s.indexOf(aktualni);
      if (kam === 'prvni') i = 0;
      else if (kam === 'posledni') i = s.length - 1;
      else i = i < 0 ? 0 : Math.max(0, Math.min(s.length - 1, i + kam));
      zamer(s[i]);
    }
    posluchac(obal, 'keydown', (ev) => {
      if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
      const naRamu = ev.target === obal;
      const naStatu = !naRamu && ev.target.closest?.('a[data-kod]') && svg.contains(ev.target);
      if (!naRamu && !naStatu) return;
      const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
      if (k === '?') { prepniNapovedu(); ev.preventDefault(); return; }
      if (naRamu) {
        if (k === 'Enter' || k === 'j' || k === 'k') zamer(platny(aktualni) ? aktualni : vychoziStat());
        else if (k === 'Home') posun('prvni');
        else if (k === 'End') posun('posledni');
        else return;
        ev.preventDefault();
        return;
      }
      if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'j') posun(1);
      else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'k') posun(-1);
      else if (k === 'PageDown') posun(10);
      else if (k === 'PageUp') posun(-10);
      else if (k === 'Home') posun('prvni');
      else if (k === 'End') posun('posledni');
      else if (k === 'Escape') { obal.focus({preventScroll:true}); }
      else if (k === 'r') {
        sestup = sestup === 'nazev' ? 'hodnota' : 'nazev';
        uloz('mapa-pr-sestup', sestup);
        oznam(sestup === 'nazev' ? L('Procházení abecedně', 'Moving in alphabetical order') : L('Procházení podle hodnoty od nejvyšší', 'Moving by value from the highest'), 50);
      } else return;
      ev.preventDefault();
      ev.stopPropagation();
    });

    // Popis rámu: doplní ovládání státy a odkáže na nápovědu.
    const puvodniPopis = obal.getAttribute('aria-label');
    obal.setAttribute('aria-label', L('Mapa · šipky posouvají, + a − přibližují, Enter vstoupí na státy, ? nápověda', 'Map · arrow keys move, + and − zoom, Enter moves to the countries, ? help'));
    obal.setAttribute('aria-describedby', napovedaId);
    uklid.push(() => { if (puvodniPopis) obal.setAttribute('aria-label', puvodniPopis); obal.removeAttribute('aria-describedby'); });

    // ---------- Nápověda a přepínač tabulky v liště ----------
    const napoveda = el('div', 'mapa-pr-napoveda');
    napoveda.id = napovedaId;
    napoveda.hidden = true;
    const dl = el('dl');
    for (const [klavesa, popis] of KLAVESY) dl.append(el('dt', '', klavesa), el('dd', '', popis));
    napoveda.append(el('strong', '', L('Ovládání mapy klávesnicí', 'Keyboard controls for the map')), dl);

    const tlacitkoNapovedy = el('button', 'mapa-pr-tlacitko mapa-pr-otaznik', '?');
    tlacitkoNapovedy.type = 'button';
    tlacitkoNapovedy.title = L('Ovládání mapy klávesnicí', 'Keyboard controls for the map');
    tlacitkoNapovedy.setAttribute('aria-label', L('Ovládání mapy klávesnicí', 'Keyboard controls for the map'));
    tlacitkoNapovedy.setAttribute('aria-expanded', 'false');
    tlacitkoNapovedy.setAttribute('aria-controls', napovedaId);
    function prepniNapovedu(zapnout = napoveda.hidden) {
      napoveda.hidden = !zapnout;
      tlacitkoNapovedy.setAttribute('aria-expanded', String(zapnout));
    }
    tlacitkoNapovedy.onclick = () => prepniNapovedu();
    posluchac(napoveda, 'keydown', (ev) => { if (ev.key === 'Escape') { prepniNapovedu(false); tlacitkoNapovedy.focus(); } });

    const tlacitkoTabulky = el('button', 'mapa-pr-tlacitko mapa-pr-prepinac');
    tlacitkoTabulky.type = 'button';
    const obalTabulky = el('div', 'mapa-pr-tabulka');
    obalTabulky.id = 'mapa-pr-tabulka-' + cislo;
    tlacitkoTabulky.setAttribute('aria-controls', obalTabulky.id);

    const ovladaniPristupnosti = el('div', 'mapa-pr-lista');
    ovladaniPristupnosti.append(tlacitkoTabulky, tlacitkoNapovedy);
    api.pridejDoListy(ovladaniPristupnosti);

    // ---------- Shrnutí pod mapou ----------
    const souhrn = el('p', 'mapa-pr-souhrn');
    souhrn.id = 'mapa-pr-souhrn-' + cislo;
    plocha.after(souhrn, zivy, napoveda, obalTabulky);
    plocha.parentNode.insertBefore(napoveda, plocha);
    svg.setAttribute('aria-describedby', souhrn.id);
    uklid.push(() => { souhrn.remove(); zivy.remove(); napoveda.remove(); obalTabulky.remove(); ovladaniPristupnosti.remove(); obrys.remove(); });

    function textSouhrnu() {
      const st = api.stav();
      const v = st.viditelne;
      if (!v.length) return L('Rok ' + st.rok + ': ve výběru nejsou státy s údajem.', st.rok + ': there are no countries with data in the selection.');
      const casti = [L('nejvyšší ', 'highest ') + v[0].country.name + ' ' + hodnota(v[0])];
      if (v.length > 1) casti.push(L('nejnižší ', 'lowest ') + v.at(-1).country.name + ' ' + hodnota(v.at(-1)));
      for (const kod of [ctx.primary?.country?.code, ctx.peer?.code]) {
        const e = kod && st.podleKodu.get(kod);
        if (!e || !ctx.visible.has(kod) || e === v[0] || e === v.at(-1)) continue;
        const p = st.poradi.get(kod);
        casti.push(e.country.name + ' ' + hodnota(e) + (p ? ' (' + p + L('. z ', ' of ') + st.pocet + ')' : ''));
      }
      return L('Rok ', '') + st.rok + ': ' + casti.join(', ');
    }
    function obnovSouhrn(oznamit) {
      const text = textSouhrnu();
      souhrn.textContent = text;
      const hlaseni = item.name + '. ' + text;
      if (oznamit && hlaseni !== posledniSouhrn) oznam(hlaseni);
      posledniSouhrn = hlaseni;
    }

    // ---------- Tabulka ----------
    const SLOUPCE = [['stat', L('Stát', 'Country')], ['hodnota', L('Hodnota', 'Value')], ['poradi', L('Pořadí', 'Rank')], ['trida', L('Třída', 'Class')]];
    function radkyTabulky() {
      const st = api.stav();
      const radky = st.radky.filter((e) => ctx.visible.has(e.country.code) && prvky.get(e.country.code)?.vybrany).map((e) => {
        const z = prvky.get(e.country.code);
        return {e, kod:e.country.code, poradi:st.poradi.get(e.country.code) ?? null, trida:z?.trida ?? null,
          ma:Number.isFinite(e.value)};
      });
      const {sloupec, smer} = razeni;
      const klic = {
        stat:(a, b) => kolator.compare(a.e.country.name, b.e.country.name),
        hodnota:(a, b) => (b.ma - a.ma) || (a.ma ? (a.e.value - b.e.value) * smer : 0),
        poradi:(a, b) => (b.ma - a.ma) || (a.ma ? (a.poradi - b.poradi) * smer : 0),
        trida:(a, b) => ((b.trida != null) - (a.trida != null)) || ((a.trida ?? 0) - (b.trida ?? 0)) * smer || (a.e.value - b.e.value) * smer
      }[sloupec];
      return radky.sort((a, b) => (sloupec === 'stat' ? klic(a, b) * smer : klic(a, b)) || kolator.compare(a.e.country.name, b.e.country.name));
    }
    function popisTridy(r) {
      const skala = api.stav().skala;
      if (r.trida == null || !skala?.tridy) return null;
      const t = skala.tridy[r.trida], f = (v) => deps.number(Number(v.toPrecision(3)));
      return (r.trida + 1) + ' (' + f(t.od) + '–' + f(t.do) + ')';
    }
    function kresliTabulku() {
      // v pohledu #mapa je tlačítko v řádku nástrojů: krátký popis, stav nese aria-expanded
      tlacitkoTabulky.textContent = api.rezim === 'pohled' ? L('Tabulka', 'Table') : tabulkaZapnuta ? L('Skrýt tabulku', 'Hide table') : L('Zobrazit jako tabulku', 'Show as table');
      if (api.rezim === 'pohled') tlacitkoTabulky.title = tabulkaZapnuta ? L('Skrýt tabulku pod mapou', 'Hide the table below the map') : L('Zobrazit údaje mapy jako tabulku', 'Show the map data as a table');
      tlacitkoTabulky.setAttribute('aria-expanded', String(tabulkaZapnuta));
      obalTabulky.hidden = !tabulkaZapnuta;
      if (!tabulkaZapnuta) { obalTabulky.replaceChildren(); return; }
      const st = api.stav();
      const fokusovanySloupec = obalTabulky.contains(document.activeElement) ? document.activeElement.dataset.sloupec : null;
      const radky = radkyTabulky();
      const tab = el('table', 'mapa-pr-tab');
      const titulek = el('caption', '', item.name + ' · ' + (item.unit || '%') + L(' · rok ', ' · ') + st.rok + L(' · států ', ' · countries: ') + radky.length);
      const hlava = el('thead'), tr = el('tr');
      for (const [id, nazev] of SLOUPCE) {
        const th = el('th');
        th.scope = 'col';
        if (id !== 'stat') th.className = 'je-cislo';
        const b = el('button', 'mapa-pr-razeni', nazev);
        b.type = 'button';
        b.dataset.sloupec = id;
        if (razeni.sloupec === id) {
          th.setAttribute('aria-sort', razeni.smer > 0 ? 'ascending' : 'descending');
          b.append(el('span', 'mapa-pr-sipka', razeni.smer > 0 ? ' ▲' : ' ▼'));
          b.lastChild.setAttribute('aria-hidden', 'true');
        }
        b.onclick = () => {
          razeni = razeni.sloupec === id ? {sloupec:id, smer:-razeni.smer} : {sloupec:id, smer:1};
          kresliTabulku();
        };
        th.append(b);
        tr.append(th);
      }
      hlava.append(tr);
      const telo = el('tbody');
      for (const r of radky) {
        const radek = el('tr');
        radek.dataset.kod = r.kod;
        const z = prvky.get(r.kod);
        if (r.kod === ctx.primary?.country?.code) radek.classList.add('je-prvni');
        if (r.kod === ctx.peer?.code) radek.classList.add('je-druhy');
        if (z?.odkaz?.classList.contains('mapa-ztlumeny')) radek.classList.add('je-ztlumeny');
        const th = el('th');
        th.scope = 'row';
        const a = document.createElement('a');
        a.href = cilPro(r.kod)?.getAttribute('href') || '#';
        a.textContent = r.e.country.name;
        a.dataset.kod = r.kod;
        th.append(a);
        const tdH = el('td', 'je-cislo', hodnota(r.e));
        const tdP = el('td', 'je-cislo', r.poradi ? r.poradi + L('.', '') : '—');
        const tdT = el('td', 'je-cislo');
        const vzor = el('i', 'mapa-pr-vzor');
        vzor.setAttribute('aria-hidden', 'true');
        const barva = z?.tvar?.getAttribute('fill');
        if (barva && !barva.startsWith('url(')) vzor.style.background = barva; else vzor.classList.add('je-bez');
        tdT.append(vzor, document.createTextNode(popisTridy(r) || '—'));
        radek.append(th, tdH, tdP, tdT);
        telo.append(radek);
      }
      tab.append(titulek, hlava, telo);
      const svitek = el('div', 'mapa-pr-svitek');
      svitek.tabIndex = 0;
      svitek.setAttribute('role', 'region');
      svitek.setAttribute('aria-label', L('Tabulka mapy · ', 'Map table · ') + item.name + ' · ' + st.rok);
      svitek.append(tab);
      obalTabulky.replaceChildren(svitek);
      if (fokusovanySloupec) obalTabulky.querySelector('[data-sloupec="' + fokusovanySloupec + '"]')?.focus();
    }
    tlacitkoTabulky.onclick = () => {
      tabulkaZapnuta = !tabulkaZapnuta;
      uloz('mapa-pr-tabulka', tabulkaZapnuta ? '1' : '0');
      kresliTabulku();
    };
    // Výběr z tabulky jde přes stát na mapě: posluchači 'klik' (ostatní rozšíření) platí i tady.
    posluchac(obalTabulky, 'click', (ev) => {
      const a = ev.target.closest('a[data-kod]');
      if (!a || ev.button || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return;
      const cil = cilPro(a.dataset.kod);
      if (!cil) return;
      ev.preventDefault();
      cil.dispatchEvent(new MouseEvent('click', {bubbles:true, cancelable:true, view:window}));
    });
    // Najetí nebo fokus na řádek zvýrazní stát na mapě.
    let zvyrazneny = null;
    const zvyrazni = (kod) => {
      if (zvyrazneny) svg.querySelectorAll('.mapa-pr-z-tabulky').forEach((a) => a.classList.remove('mapa-pr-z-tabulky'));
      zvyrazneny = kod;
      if (kod) svg.querySelectorAll('a[data-kod="' + kod + '"]').forEach((a) => a.classList.add('mapa-pr-z-tabulky'));
    };
    const zRadku = (ev) => zvyrazni(ev.target.closest?.('tr[data-kod]')?.dataset.kod || null);
    posluchac(obalTabulky, 'pointerover', zRadku);
    posluchac(obalTabulky, 'focusin', zRadku);
    posluchac(obalTabulky, 'pointerleave', () => zvyrazni(null));
    posluchac(obalTabulky, 'focusout', () => zvyrazni(null));

    // ---------- Napojení na mapu ----------
    let prvni = true;
    function poObarveni() {
      // Tečky a kruhy vznikají při každém obarvení znovu: obnov tabindex a ztracený fokus.
      const ztracen = opusteny && !opusteny.prvek.isConnected &&
        (document.activeElement === document.body || !document.activeElement) ? opusteny.kod : null;
      nastavTabindex();
      if (ztracen && platny(ztracen)) { aktualni = ztracen; nastavTabindex(); cilPro(ztracen).focus({preventScroll:true}); }
      else kresliObrys();
      obnovSouhrn(!prvni || posledniSouhrn !== null);
      prvni = false;
      kresliTabulku();
      if (zvyrazneny) zvyrazni(zvyrazneny);
    }
    uklid.push(api.on('obarveno', poObarveni));
    poObarveni();
    // ctx.focusedGeo zaměří mapa až po rozšířeních: tabindex se srovná ve focusin.

    // Kontrast legendy řeší CSS; tady jen pojistka, že klíč legendy nese popisek.
    legenda.setAttribute('aria-label', L('Legenda mapy', 'Map legend'));
    legenda.setAttribute('role', 'group');

    return () => { for (const u of uklid.reverse()) { try { u(); } catch {} } };
  }});
})();
