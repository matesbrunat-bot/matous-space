'use strict';

// Rozvržení samostatného pohledu Mapa (#mapa, rezim 'pohled'). Spouští se jako poslední rozšíření
// (poradi 95), takže uspořádá prvky, které na mapu přidala ostatní rozšíření:
//
// - Lišta nad mapou vlevo nahoře (.mapa-ovladani, vkládá ji grafy/mapa.js) má jeden řádek:
//   výřez (segmenty, při nedostatku místa rozbalovací nabídka), skupina států (nabídka místo řady
//   čipů z grafy/mapa-skupiny.js), znázornění a ⚙ Nastavení mapy (vrstva, doplnění, stupnice,
//   střed, popisky) jako vyskakovací panel.
// - Akce (příběhy, tabulka, odkaz na pohled, nápověda klávesnice) jdou do řádku nástrojů panelu
//   vedle Celé obrazovky / PNG / SVG / CSV (.mapa-akce).
// - Vpravo nahoře hledání a přiblížení, vlevo nahoře pod lištou vložka Evropy, vlevo dole legenda,
//   vpravo dole karta příběhu, vpravo detail státu. Když se prvky přes mapu překrývají (nízké či
//   úzké okno, otevřený detail), rozmisti() zúží lištu, sbalí hledání do ikony, posune kartu nebo
//   legendu a nakonec skryje méně důležitý prvek (vložku, kartu).
// - Na úzkém displeji zůstane nad mapou jen tlačítko Nastavení (spodní list <dialog> s lištou
//   i akcemi), ikona hledání a přiblížení; legenda je sbalená do pilulky.
// - Při výrazné změně výšky okna se mapa překreslí (výška mapy se řídí oknem).
// Styly jsou v mapa-pohled.css.
(() => {
  const S = StatGrafy;
  if (!S?.mapa?.rozsir) return;
  const uzky = window.matchMedia('(max-width: 60rem)');
  // Stav vyskakovacích voleb přežije překreslení (klik na volbu mění adresu a mapa se kreslí znovu).
  let volbyOtevrene = false;

  const obdelnik = (e) => {
    if (!e?.isConnected || e.hidden || !e.getClientRects().length) return null;
    const r = e.getBoundingClientRect();
    return r.width && r.height ? r : null;
  };
  const prekryv = (a, b, mezera = 6) => Boolean(a && b && a.left < b.right + mezera && a.right + mezera > b.left &&
    a.top < b.bottom + mezera && a.bottom + mezera > b.top);

  // Rozbalovací nabídka z přepínače (nav.graf-prepinac s odkazy v adrese).
  function nabidkaZPrepinace(nav, nazev, trida) {
    const el = S.html;
    const d = el('details', 'mapa-menu ' + trida);
    const s = el('summary', 'mapa-menu-tlacitko');
    const aktualni = nav.querySelector('a[aria-current]');
    s.append(el('span', 'mapa-menu-nazev', nazev), el('span', 'mapa-menu-hodnota', aktualni?.textContent || '—'));
    s.setAttribute('aria-label', nazev + ': ' + (aktualni?.textContent || '—'));
    const seznam = el('div', 'mapa-menu-seznam');
    for (const a of nav.querySelectorAll('a[href]')) {
      const kopie = a.cloneNode(true);
      seznam.append(kopie);
    }
    d.append(s, seznam);
    return d;
  }

  S.mapa.rozsir({id:'rozvrzeni', poradi:95, init(api) {
    if (api.rezim !== 'pohled') return;
    const ovladani = api.obal.querySelector('.mapa-ovladani');
    if (!ovladani) return;
    const el = S.html, uklid = [], {panel, obal, platno} = api;
    const posluchac = (cil, udalost, fn, volby) => { cil.addEventListener(udalost, fn, volby); uklid.push(() => cil.removeEventListener(udalost, fn, volby)); };
    const lista = ovladani.querySelector('.mapa-lista') || ovladani;
    const volby = ovladani.querySelector('.mapa-volby');

    // --- Lišta nad mapou: výřez, skupina, znázornění, ⚙ ---
    const vyrezNav = lista.querySelector('.graf-prepinac[aria-label="Výřez"]');
    if (vyrezNav) {
      vyrezNav.classList.add('mapa-vyrez');
      vyrezNav.after(nabidkaZPrepinace(vyrezNav, 'Výřez', 'mapa-menu-vyrez'));
    }
    const skupiny = obal.querySelector('.mapa-skupiny');
    if (skupiny) {
      const menu = nabidkaZPrepinace(skupiny, 'Skupina', 'mapa-menu-skupina');
      const za = lista.querySelector('.mapa-menu-vyrez') || vyrezNav;
      if (za) za.after(menu, skupiny); else lista.prepend(menu, skupiny);
    }
    if (volby) {
      const souhrn = volby.querySelector('summary');
      souhrn.replaceChildren(el('span', 'mapa-volby-ikona', '⚙'), el('span', 'mapa-volby-text', 'Nastavení'));
      souhrn.firstChild.setAttribute('aria-hidden', 'true');
      souhrn.title = 'Nastavení mapy: vrstva, stupnice, střed a popisky';
      souhrn.setAttribute('aria-label', 'Nastavení mapy');
      volby.open = volbyOtevrene && !uzky.matches;
      posluchac(volby, 'toggle', () => { if (!list.open) volbyOtevrene = volby.open; });
    }
    // Nabídky a ⚙ se zavřou klepnutím mimo ně nebo klávesou Esc.
    const nabidky = () => [...ovladani.querySelectorAll('details.mapa-menu, details.mapa-volby')];
    posluchac(document, 'pointerdown', (ev) => {
      if (list.open) return;
      for (const d of nabidky()) if (d.open && !d.contains(ev.target)) d.open = false;
    });
    posluchac(document, 'keydown', (ev) => {
      if (ev.key !== 'Escape' || list.open) return;
      const d = nabidky().find((x) => x.open && x.contains(document.activeElement));
      if (!d) return;
      d.open = false;
      d.querySelector('summary')?.focus();
    });
    // otevřením jedné nabídky se ostatní zavřou
    for (const d of nabidky()) posluchac(d, 'toggle', () => { if (d.open && !list.open) for (const x of nabidky()) if (x !== d) x.open = false; });

    // --- Akce v řádku nástrojů panelu ---
    const akce = el('div', 'mapa-akce');
    akce.setAttribute('role', 'group');
    akce.setAttribute('aria-label', 'Další možnosti mapy');
    const pribehy = obal.querySelector('.mapa-pribehy');
    const pristupnost = panel.querySelector('.mapa-pr-lista');
    const napoveda = panel.querySelector('.mapa-pr-napoveda');
    const hledani = obal.querySelector('.mapa-hledani');
    const odkaz = hledani?.querySelector('.mapa-hledani-odkaz');
    const hlaseni = hledani?.querySelector('.mapa-hledani-stav');
    const tlacitkoTabulky = pristupnost?.querySelector('.mapa-pr-prepinac');
    if (pribehy) akce.append(pribehy);
    const prave = el('div', 'mapa-akce-prave');
    if (tlacitkoTabulky) prave.append(tlacitkoTabulky);
    if (odkaz) { odkaz.classList.add('mapa-akce-odkaz'); prave.append(odkaz); }
    const otaznik = pristupnost?.querySelector('.mapa-pr-otaznik');
    if (otaznik) prave.append(otaznik);
    if (hlaseni) prave.append(hlaseni);
    if (napoveda) prave.append(napoveda);
    akce.append(prave);
    pristupnost?.remove();
    panel.append(akce);
    uklid.push(() => akce.remove());
    // Tabulka leží pod mapou: po zapnutí ji ukaž.
    if (tlacitkoTabulky) posluchac(tlacitkoTabulky, 'click', () => {
      if (tlacitkoTabulky.getAttribute('aria-expanded') !== 'true') return;
      requestAnimationFrame(() => panel.querySelector('.mapa-pr-tabulka')?.scrollIntoView({block:'start', behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'}));
    });

    // --- Hledání: na úzkém místě ikona, která se rozbalí do pole ---
    let rozbalit = null;
    if (hledani) {
      const vstup = hledani.querySelector('input[type=search]');
      rozbalit = el('button', 'mapa-hledani-rozbalit');
      rozbalit.type = 'button';
      rozbalit.title = 'Najít stát';
      rozbalit.setAttribute('aria-label', 'Najít stát');
      hledani.prepend(rozbalit);
      rozbalit.onclick = () => { hledani.classList.add('je-rozbalene'); vstup?.focus(); };
      posluchac(hledani, 'focusout', (ev) => {
        if (ev.relatedTarget && hledani.contains(ev.relatedTarget)) return;
        setTimeout(() => {
          if (hledani.contains(document.activeElement) || vstup?.value) return;
          hledani.classList.remove('je-rozbalene');
        }, 150);
      });
      posluchac(hledani, 'keydown', (ev) => {
        if (ev.key === 'Escape' && hledani.classList.contains('je-sbalene') && !vstup?.value) {
          hledani.classList.remove('je-rozbalene'); rozbalit.focus();
        }
      });
    }

    // --- Tlačítko Nastavení a spodní list (úzký displej) ---
    const tlacitko = el('button', 'mapa-nastaveni-tlacitko');
    tlacitko.type = 'button';
    tlacitko.setAttribute('aria-haspopup', 'dialog');
    tlacitko.append(el('span', 'mapa-volby-ikona', '⚙'), el('span', '', 'Nastavení'));
    tlacitko.firstChild.setAttribute('aria-hidden', 'true');

    const list = el('dialog', 'mapa-list');
    list.setAttribute('aria-labelledby', 'mapa-list-nadpis');
    const hlava = el('div', 'mapa-list-hlava');
    const nadpis = el('h2', '', 'Nastavení mapy');
    nadpis.id = 'mapa-list-nadpis';
    const zavrit = el('button', 'mapa-list-zavrit', 'Hotovo');
    zavrit.type = 'button';
    zavrit.onclick = () => list.close();
    hlava.append(nadpis, zavrit);
    const telo = el('div', 'mapa-list-telo');
    list.append(hlava, telo);
    panel.append(list);

    // Obsah lišty a akce se při otevření přesunou do listu a při zavření vrátí na své místo.
    let presunute = [];
    tlacitko.onclick = () => {
      presunute = [...[...ovladani.children].filter((e) => e !== tlacitko), akce].map((e) => [e, e.parentNode, e.nextSibling]);
      telo.append(...presunute.map(([e]) => e));
      for (const d of nabidky()) if (d.classList.contains('mapa-menu')) d.open = false;
      if (volby) volby.open = true;
      list.showModal();
    };
    posluchac(list, 'close', () => {
      for (const [e, rodic, dalsi] of presunute) rodic.insertBefore(e, dalsi?.parentNode === rodic ? dalsi : null);
      presunute = [];
      if (volby) volby.open = false;
      if (tlacitko.isConnected) tlacitko.focus({preventScroll:true});
      naplanuj();
    });
    // klepnutí na podklad listu ho zavře
    posluchac(list, 'click', (ev) => { if (ev.target === list) list.close(); });
    // volba v listu mění adresu: list zavři hned, ať je výsledek vidět
    posluchac(telo, 'click', (ev) => { if (ev.target.closest('a[href]')) list.close(); });
    ovladani.prepend(tlacitko);
    // po rozšíření okna se list zavře a ovládání se vrátí nad mapu
    posluchac(uzky, 'change', () => { if (!uzky.matches && list.open) list.close(); naplanuj(); });
    uklid.push(() => { if (list.open) list.close(); list.remove(); });

    // --- Vložka Evropy (vlevo nahoře pod lištou); vodoznak roku pod všechny prvky přes mapu ---
    const vlozka = obal.querySelector('.mapa-vlozka');
    const vodoznak = obal.querySelector('.mapa-cas-vodoznak');
    if (vodoznak) api.svg.after(vodoznak);

    // --- Rozmístění prvků přes mapu bez překryvů ---
    const rohy = platno.rohy;
    const legenda = api.legenda;
    function rozmisti() {
      if (!obal.isConnected || list.open) return;
      const karta = obal.querySelector('.mapa-pribeh-karta');
      const detail = panel.querySelector('.mapa-detail:not([hidden])');
      // výchozí stav
      ovladani.classList.remove('je-kompaktni');
      vlozka?.classList.remove('je-v-ceste');
      karta?.classList.remove('je-v-ceste');
      rohy['vpravo-dole'].style.bottom = rohy['vlevo-dole'].style.bottom = '';
      if (hledani) hledani.classList.toggle('je-sbalene', uzky.matches);

      if (!uzky.matches) {
        // 1. lišta vlevo nahoře vs. hledání a přiblížení vpravo nahoře
        if (prekryv(obdelnik(ovladani), obdelnik(rohy['vpravo-nahore']), 10)) ovladani.classList.add('je-kompaktni');
        if (hledani && prekryv(obdelnik(ovladani), obdelnik(rohy['vpravo-nahore']), 10)) hledani.classList.add('je-sbalene');
      }
      // 2. karta příběhu vs. legenda: menší z nich se posune nad druhou, jinak karta ustoupí
      const rl = obdelnik(legenda), rk = obdelnik(karta);
      if (prekryv(rl, rk)) {
        const vyskaMapy = obal.clientHeight;
        if (rl.height * rl.width <= rk.height * rk.width) {
          rohy['vlevo-dole'].style.bottom = 'calc(' + Math.ceil(rk.height) + 'px + .9rem)';
          if (prekryv(obdelnik(legenda), obdelnik(ovladani)) || rk.height + rl.height + 30 > vyskaMapy) rohy['vlevo-dole'].style.bottom = '';
        } else {
          rohy['vpravo-dole'].style.bottom = 'calc(' + Math.ceil(rl.height) + 'px + .9rem)';
        }
        if (prekryv(obdelnik(legenda), obdelnik(karta)) || prekryv(obdelnik(karta), obdelnik(rohy['vpravo-nahore']))) {
          rohy['vpravo-dole'].style.bottom = rohy['vlevo-dole'].style.bottom = '';
          karta.classList.add('je-v-ceste');
        }
      }
      // s otevřeným detailem na užší mapě by karta zakryla střed mapy (často i vybraný stát)
      if (karta && detail && !uzky.matches && obal.clientWidth < 1000) karta.classList.add('je-v-ceste');
      if (karta && prekryv(obdelnik(karta), obdelnik(detail))) karta.classList.add('je-v-ceste');
      // 3. vložka ustoupí všemu ostatnímu
      if (vlozka) {
        const rv = obdelnik(vlozka);
        if ([legenda, karta, detail, rohy['vpravo-nahore']].some((e) => prekryv(rv, obdelnik(e)))) vlozka.classList.add('je-v-ceste');
      }
    }
    let snimek = 0;
    function naplanuj() { cancelAnimationFrame(snimek); snimek = requestAnimationFrame(rozmisti); }
    uklid.push(() => cancelAnimationFrame(snimek));
    const sledovac = new ResizeObserver(naplanuj);
    for (const e of [obal, ovladani, legenda, rohy['vpravo-nahore'], rohy['vpravo-dole']]) if (e) sledovac.observe(e);
    const zmeny = new MutationObserver(naplanuj);
    zmeny.observe(obal, {attributes:true, attributeFilter:['class']});
    for (const roh of Object.values(rohy)) zmeny.observe(roh, {childList:true});
    if (legenda) zmeny.observe(legenda, {attributes:true, attributeFilter:['class']});
    const detail = panel.querySelector('.mapa-detail');
    if (detail) zmeny.observe(detail, {attributes:true, attributeFilter:['hidden']});
    uklid.push(() => { sledovac.disconnect(); zmeny.disconnect(); });
    rozmisti();

    // --- Výška okna: mapa vyplňuje okno, po výrazné změně výšky se překreslí (jen široký displej,
    // na mobilu se výška mění se zasouvací lištou prohlížeče) ---
    let vyska = innerHeight, casovac = 0;
    posluchac(window, 'resize', () => {
      clearTimeout(casovac);
      casovac = setTimeout(() => {
        if (uzky.matches || Math.abs(innerHeight - vyska) < 60 || !api.svg.isConnected) return;
        vyska = innerHeight;
        S.prekresli();
      }, 250);
    });
    uklid.push(() => clearTimeout(casovac));

    return () => { for (const u of uklid) u(); };
  }});
})();
