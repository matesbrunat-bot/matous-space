'use strict';

// Časová osa mapy hodnot (rozšíření StatGrafy.mapa, kořen .mapa-cas pod mapou):
// posuvník se značkou a popiskem každého roku, drobný sloupek pokrytí u značky,
// tlačítko ▶/❚❚ s rychlostí 1×/2×, výběr roku a velký rok jako vodoznak v rohu mapy.
//
// Roky, kde má údaj méně než polovina států nejlépe pokrytého roku, přehrávání
// přeskočí a nezvolí se ani jako výchozí; posuvník je nabízí ztlumené s poznámkou.
//
// Změna roku nepřekresluje mapu: adresu přepíše history.replaceState (stejný tvar
// jako href({rok})), sladí výběr #compare-year a jednou překreslí zbytek stránky
// (pořadí, pokrytí, odkazy) přes StatGrafy.prekresli(). Mapa se při tom nekreslí
// znovu: M.cas.prevezmi() vrátí do panelu původní živé prvky (viz začátek kresli
// v grafy/mapa.js), takže zůstane přiblížení, přehrávání i zaměření posuvníku.
(() => {
  const S = StatGrafy, M = StatGrafy.mapa;
  const {L, mnozne} = StatJazyk;
  const el = S.html;
  const KROK_MS = 900, PRAH_POKRYTI = .5, RYCHLE_MS = 260, ODLOZENY_ZAPIS_MS = 500;
  const malyPohyb = matchMedia('(prefers-reduced-motion: reduce)');
  let rychlost = 1; // platí napříč překreslením

  // Jednorázové převzetí: panel, rok a adresa, kterou zápis roku nastavil.
  let prevzeti = null;
  M.cas = {
    prevezmi(panel, ctx) {
      const p = prevzeti;
      prevzeti = null;
      if (!p || p.panel !== panel || ctx.type !== 'mapa' || String(ctx.year) !== p.rok ||
        location.hash !== p.hash || performance.now() > p.platnost) return false;
      panel.replaceChildren(...p.uzly);
      if (p.fokus?.isConnected && document.activeElement !== p.fokus) p.fokus.focus({preventScroll:true});
      // Prázdný panel během kreslení stránky zkrátí dokument a prohlížeč posune okno: vrátit.
      const vrat = () => { if (scrollX !== p.posun[0] || scrollY !== p.posun[1]) scrollTo(p.posun[0], p.posun[1]); };
      vrat();
      requestAnimationFrame(vrat);
      return true;
    }
  };

  // Odkazy v panelu tvoří href() při prvním kreslení, takže nesou tehdejší rok (nebo žádný).
  // Po zápisu roku bez nového kreslení jim rok přepíše: odkazy, jejichž rok odpovídá staré adrese,
  // ho zdědily a dostanou nový; odkazy s vlastním rokem (stát, jiný rok) zůstanou.
  function prepisOdkazy(koren, stary, novy) {
    for (const a of koren.querySelectorAll('a[href^="#zobrazeni="]')) {
      const q = new URLSearchParams(a.getAttribute('href').slice(1));
      if (q.get('rok') !== stary) continue;
      q.set('rok', novy);
      a.setAttribute('href', '#' + q);
    }
  }
  M.cas.prepisOdkazy = prepisOdkazy;

  const statu = (n) => mnozne(n, ['stát', 'státy', 'států'], ['country', 'countries']);

  M.rozsir({id:'cas', poradi:5, init(api) {
    const {ctx, roky, svg, obal, panel} = api;
    const koren = api.casova;
    const uklid = [];
    let zapsany = String(ctx.year);

    // --- Pokrytí roků ---
    const pocetRoku = (r) => (String(r) === String(ctx.year) ? ctx.available : ctx.series?.get(r)?.available)?.length ?? 0;
    const pokryti = new Map(roky.map((r) => [r, pocetRoku(r)]));
    const nejvic = Math.max(1, ...pokryti.values());
    const slaby = (r) => pokryti.get(r) < nejvic * PRAH_POKRYTI;
    const dobreRoky = roky.filter((r) => !slaby(r));
    const poznamka = (r) => slaby(r) ? L('jen ', 'only ') + pokryti.get(r) + ' ' + statu(pokryti.get(r)) : '';

    // --- Vodoznak roku ---
    const vodoznak = el('div', 'mapa-cas-vodoznak', String(api.rok()));
    vodoznak.setAttribute('aria-hidden', 'true');
    obal.append(vodoznak);
    uklid.push(() => vodoznak.remove());

    // --- Zápis roku do adresy bez nového kreslení mapy ---
    let odlozeny = null;
    function zapis() {
      clearTimeout(odlozeny); odlozeny = null;
      const r = String(api.rok());
      if (r === zapsany || !svg.isConnected) return;
      zapsany = r;
      const hash = api.href({rok:r});
      const fokus = panel.contains(document.activeElement) ? document.activeElement : null;
      prevzeti = {panel, rok:r, hash, uzly:[...panel.childNodes], fokus, posun:[scrollX, scrollY], platnost:performance.now() + 8000};
      const stary = new URLSearchParams(location.hash.slice(1)).get('rok');
      history.replaceState(history.state, '', hash);
      prepisOdkazy(panel, stary, r);
      const vyber = document.getElementById('compare-year');
      if (vyber && [...vyber.options].some((o) => o.value === r)) vyber.value = r;
      S.prekresli();
    }
    const zapisPozdeji = () => { clearTimeout(odlozeny); odlozeny = setTimeout(zapis, ODLOZENY_ZAPIS_MS); };
    uklid.push(() => clearTimeout(odlozeny));

    // --- Plynulé přechody: barvy obrysů řeší CSS, kruhy a tečky se tvoří znovu ---
    let posledniZmena = 0, casovacRychle = null;
    const predchozi = new Map(); // kód → {r, fill} kruhu nebo tečky
    const kruhyMapy = () => svg.querySelectorAll('.mapa-body a[data-kod] > circle');
    function prechod() {
      const ted = performance.now();
      const rychle = ted - posledniZmena < RYCHLE_MS;
      posledniZmena = ted;
      if (rychle) {
        svg.classList.add('mapa-bez-prechodu');
        clearTimeout(casovacRychle);
        casovacRychle = setTimeout(() => svg.classList.remove('mapa-bez-prechodu'), RYCHLE_MS + 40);
      }
      const animovat = !rychle && !malyPohyb.matches && !svg.classList.contains('mapa-bez-prechodu');
      const nove = [];
      for (const c of kruhyMapy()) {
        const kod = c.parentNode.dataset.kod, cil = {r:c.getAttribute('r'), fill:c.getAttribute('fill')};
        const byl = predchozi.get(kod);
        if (animovat && byl && (byl.r !== cil.r || byl.fill !== cil.fill)) {
          c.setAttribute('r', byl.r);
          if (cil.fill) c.setAttribute('fill', byl.fill || cil.fill);
          nove.push([c, cil]);
        }
      }
      if (nove.length) {
        getComputedStyle(nove[0][0]).getPropertyValue('r'); // vynutí výchozí stav přechodu
        for (const [c, cil] of nove) { c.setAttribute('r', cil.r); if (cil.fill) c.setAttribute('fill', cil.fill); }
      }
      predchozi.clear();
      for (const c of kruhyMapy()) predchozi.set(c.parentNode.dataset.kod, {r:c.getAttribute('r'), fill:c.getAttribute('fill')});
    }
    uklid.push(() => clearTimeout(casovacRychle));

    // Jen jeden rok: zbývá vodoznak.
    if (!koren) {
      uklid.push(api.on('obarveno', (r) => { vodoznak.textContent = String(r); prechod(); }));
      prechod();
      return () => { for (const u of uklid) u(); };
    }

    // --- Ovládání ---
    koren.classList.add('mapa-cas-osa-roku');
    koren.setAttribute('role', 'group');
    koren.setAttribute('aria-label', L('Časová osa mapy', 'Map timeline'));
    const tlacitko = (trida, text, popisek) => {
      const b = el('button', trida, text);
      b.type = 'button'; b.title = popisek; b.setAttribute('aria-label', popisek);
      return b;
    };
    const prehrat = tlacitko('mapa-cas-prehrat', '', L('Přehrát roky', 'Play years'));
    const ikona = el('span', 'mapa-cas-ikona'); ikona.setAttribute('aria-hidden', 'true');
    prehrat.append(ikona);
    const rychle = tlacitko('mapa-cas-rychlost', '', '');
    const prepisRychlost = () => {
      rychle.textContent = rychlost + '×';
      rychle.title = L('Rychlost přehrávání ' + rychlost + '× · přepnout na ' + (rychlost === 1 ? 2 : 1) + '×',
        'Playback speed ' + rychlost + '× · switch to ' + (rychlost === 1 ? 2 : 1) + '×');
      rychle.setAttribute('aria-label', L('Rychlost přehrávání ', 'Playback speed ') + rychlost + '×');
      rychle.setAttribute('aria-pressed', String(rychlost === 2));
    };
    prepisRychlost();

    const osa = el('div', 'mapa-cas-osa');
    const drazka = el('div', 'mapa-cas-drazka');
    const vypln = el('div', 'mapa-cas-vypln');
    const jezdec = el('div', 'mapa-cas-jezdec');
    jezdec.tabIndex = 0;
    jezdec.setAttribute('role', 'slider');
    jezdec.setAttribute('aria-label', L('Rok mapy', 'Map year'));
    jezdec.setAttribute('aria-valuemin', roky[0]);
    jezdec.setAttribute('aria-valuemax', roky.at(-1));
    jezdec.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight Home End PageUp PageDown');
    const poloha = (i) => roky.length > 1 ? i / (roky.length - 1) * 100 : 50;
    const znacky = roky.map((r, i) => {
      const z = el('span', 'mapa-cas-znacka' + (slaby(r) ? ' je-slaby' : ''));
      z.style.left = poloha(i) + '%';
      z.dataset.rok = r;
      z.title = r + L(' · údaje za ', ' · data for ') + pokryti.get(r) + ' ' + statu(pokryti.get(r)) + (slaby(r) ? L(' · přehrávání rok přeskočí', ' · playback skips this year') : '');
      const sloupek = el('i', 'mapa-cas-pokryti');
      sloupek.style.setProperty('--pokryti', (pokryti.get(r) / nejvic).toFixed(3));
      const popisek = el('b', 'mapa-cas-popisek', String(r));
      popisek.dataset.kratky = '’' + String(r).slice(-2);
      z.append(sloupek, popisek);
      z.setAttribute('aria-hidden', 'true');
      return z;
    });
    drazka.append(vypln, ...znacky, jezdec);
    osa.append(drazka);

    const vyberObal = el('label', 'mapa-cas-vyber');
    const vyberText = el('span', 'mapa-cas-vyber-text', L('Rok', 'Year'));
    const vyber = document.createElement('select');
    vyber.setAttribute('aria-label', L('Zvolit rok mapy', 'Choose the map year'));
    for (const r of [...roky].reverse()) vyber.append(new Option(r + (slaby(r) ? ' · ' + poznamka(r) : ''), r));
    vyberObal.append(vyberText, vyber);

    koren.replaceChildren(prehrat, rychle, osa, vyberObal);

    // --- Popisky podle šířky: při nedostatku místa jen každý n-tý rok ---
    const rozmistiPopisky = () => {
      const sirka = drazka.clientWidth;
      if (!sirka) return;
      const naRok = sirka / Math.max(1, roky.length - 1);
      const kratke = naRok < 40, krok = naRok >= 26 ? 1 : Math.ceil(26 / naRok), posledni = roky.length - 1;
      koren.classList.toggle('ma-kratke-popisky', kratke);
      znacky.forEach((z, i) => z.classList.toggle('bez-popisku',
        i !== 0 && i !== posledni && (i % krok !== 0 || posledni - i < krok)));
    };
    const sledovac = new ResizeObserver(rozmistiPopisky);
    sledovac.observe(drazka);
    uklid.push(() => sledovac.disconnect());

    // --- Promítnutí roku do ovládání ---
    function ukaz(r) {
      const i = roky.indexOf(String(r));
      const p = poloha(Math.max(0, i));
      jezdec.style.left = p + '%';
      vypln.style.width = p + '%';
      jezdec.setAttribute('aria-valuenow', r);
      jezdec.setAttribute('aria-valuetext', String(r) + ' · ' + (slaby(r) ? poznamka(r) + L(', přehrávání rok přeskočí', ', playback skips this year') :
        L('údaje za ', 'data for ') + pokryti.get(r) + ' ' + statu(pokryti.get(r))));
      znacky.forEach((z) => z.classList.toggle('je-aktivni', z.dataset.rok === String(r)));
      vyber.value = String(r);
      vyber.title = slaby(r) ? poznamka(r) + L(' · přehrávání rok přeskočí', ' · playback skips this year') : '';
      koren.classList.toggle('je-slaby-rok', slaby(r));
      vodoznak.textContent = String(r);
      vodoznak.classList.toggle('je-slaby', slaby(r));
    }
    uklid.push(api.on('obarveno', (r) => { ukaz(r); prechod(); }));

    const nastav = (r) => { if (String(r) !== String(api.rok())) api.obarvi(String(r)); };

    // --- Přehrávání ---
    let casovac = null;
    const hraje = () => casovac !== null;
    function prepisTlacitko() {
      const h = hraje();
      prehrat.classList.toggle('je-pauza', h);
      prehrat.title = h ? L('Zastavit přehrávání', 'Stop playback') : L('Přehrát roky', 'Play years');
      prehrat.setAttribute('aria-label', prehrat.title);
      prehrat.setAttribute('aria-pressed', String(h));
      koren.classList.toggle('je-prehravani', h);
    }
    function zastav(zapsat) {
      if (!hraje()) return;
      clearTimeout(casovac); casovac = null;
      prepisTlacitko();
      if (zapsat) zapis();
    }
    function dalsi() {
      const i = dobreRoky.findIndex((r) => Number(r) > Number(api.rok()));
      if (i < 0 || !svg.isConnected) { casovac = null; prepisTlacitko(); zapis(); return; }
      nastav(dobreRoky[i]);
      casovac = i === dobreRoky.length - 1 ? setTimeout(() => { casovac = null; prepisTlacitko(); zapis(); }, 60) :
        setTimeout(dalsi, KROK_MS / rychlost);
    }
    function spust() {
      if (!dobreRoky.length) return;
      clearTimeout(odlozeny);
      const posledni = dobreRoky.at(-1);
      if (Number(api.rok()) >= Number(posledni) || slaby(String(api.rok())) && !dobreRoky.some((r) => Number(r) > Number(api.rok()))) nastav(dobreRoky[0]);
      else if (slaby(String(api.rok()))) nastav(dobreRoky.find((r) => Number(r) > Number(api.rok())));
      casovac = setTimeout(dalsi, KROK_MS / rychlost);
      prepisTlacitko();
    }
    prehrat.addEventListener('click', () => { if (hraje()) zastav(true); else spust(); });
    rychle.addEventListener('click', () => {
      rychlost = rychlost === 1 ? 2 : 1;
      prepisRychlost();
      if (hraje()) { clearTimeout(casovac); casovac = setTimeout(dalsi, KROK_MS / rychlost); }
    });
    uklid.push(() => { clearTimeout(casovac); casovac = null; });

    // --- Posouvání ukazatelem ---
    const rokZBodu = (x) => {
      const bx = drazka.getBoundingClientRect();
      const p = Math.max(0, Math.min(1, (x - bx.left) / (bx.width || 1)));
      return roky[Math.round(p * (roky.length - 1))];
    };
    let tazeni = null;
    drazka.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      ev.preventDefault();
      zastav(false);
      tazeni = ev.pointerId;
      try { drazka.setPointerCapture(ev.pointerId); } catch {}
      koren.classList.add('je-tazen');
      jezdec.focus({preventScroll:true});
      nastav(rokZBodu(ev.clientX));
    });
    drazka.addEventListener('pointermove', (ev) => { if (tazeni === ev.pointerId) nastav(rokZBodu(ev.clientX)); });
    const konec = (ev) => {
      if (tazeni !== ev.pointerId) return;
      tazeni = null;
      koren.classList.remove('je-tazen');
      zapis();
    };
    drazka.addEventListener('pointerup', konec);
    drazka.addEventListener('pointercancel', konec);

    // --- Klávesnice ---
    jezdec.addEventListener('keydown', (ev) => {
      const i = roky.indexOf(String(api.rok()));
      const cil = {ArrowLeft:i - 1, ArrowDown:i - 1, ArrowRight:i + 1, ArrowUp:i + 1, PageDown:i - 3, PageUp:i + 3,
        Home:0, End:roky.length - 1}[ev.key];
      if (cil === undefined) {
        if (ev.key === ' ' || ev.key === 'Enter') { ev.preventDefault(); prehrat.click(); }
        return;
      }
      ev.preventDefault();
      zastav(false);
      nastav(roky[Math.max(0, Math.min(roky.length - 1, cil))]);
      zapisPozdeji();
    });
    jezdec.addEventListener('blur', () => { if (odlozeny) zapis(); });

    // --- Výběr roku ---
    vyber.addEventListener('change', () => { zastav(false); nastav(vyber.value); zapis(); });

    // --- Výchozí rok: bez roku v adrese nezačínat rokem se slabým pokrytím ---
    ukaz(api.rok());
    prechod();
    const rokTed = String(api.rok());
    if (!api.params.has('rok') && slaby(rokTed) && dobreRoky.length) {
      const drivejsi = dobreRoky.filter((r) => Number(r) < Number(rokTed));
      nastav(drivejsi.at(-1) || dobreRoky[0]);
      queueMicrotask(zapis);
    }

    return () => { for (const u of uklid) u(); };
  }});
})();
