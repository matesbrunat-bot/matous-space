'use strict';

// Přístupnost grafů a tabulek ve financích:
// - přepínače v „Nastavení grafu“ jdou zapnout i mezerníkem (role="button"),
// - po překreslení grafu se fokus vrátí na ovládací prvek, kterým čtenář graf změnil,
// - dlouhý graf států je jedna zastávka klávesy Tab, po státech se chodí šipkami,
//   nad grafem je odkaz „Přeskočit graf“,
// - široké tabulky na úzkém displeji ukážou pokyn „Posuň do strany →“ a u přehledu
//   států lze zvolit jediný sloupec.
(() => {
  const dotyk = matchMedia('(pointer: coarse)');
  const uzky = matchMedia('(max-width: 40rem)');
  const viditelny = (e) => Boolean(e?.isConnected && e.getClientRects().length);

  // ---------- Přepínač jako tlačítko: mezerník ----------
  document.addEventListener('keydown', (e) => {
    if (e.key !== ' ' || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const a = e.target.closest?.('a[role="button"][href]');
    if (!a) return;
    e.preventDefault();
    a.click();
  });

  // ---------- Fokus po překreslení ----------
  // Graf se po volbě překreslí a původní prvek zmizí. Zapamatujeme si skupinu a popisek prvku
  // a po překreslení na stejný prvek fokus vrátíme (jen když fokus spadl na <body>).
  let cil = null, hlidani = 0;
  const popisek = (p) => (p.getAttribute('aria-label') || p.textContent || '').trim();
  function najdi() {
    const koren = (cil.kontejner && document.getElementById(cil.kontejner)) || document;
    const skupiny = [...koren.querySelectorAll(cil.nastroje ? '.graf-nastroje' : '.graf-prepinac')]
      .filter((s) => viditelny(s) && (cil.nastroje || s.getAttribute('aria-label') === cil.skupina));
    for (const s of skupiny) {
      const prvky = [...s.querySelectorAll('a, button')].filter((p) => viditelny(p) && !p.disabled);
      const stejny = prvky.find((p) => popisek(p) === cil.text);
      if (stejny) return stejny;
      // Tlačítko „Vyšší graf“ na nejvyšší výšce je vypnuté: fokus přejde na sousední tlačítko.
      const nahrada = cil.nastroje ? prvky.find((p) => /graf$/.test(popisek(p))) : s.querySelector('[aria-current], [aria-pressed="true"]');
      if (nahrada && viditelny(nahrada)) return nahrada;
    }
    return null;
  }
  function hlidej() {
    cancelAnimationFrame(hlidani);
    const krok = () => {
      if (!cil || performance.now() > cil.do) { cil = null; return; }
      const a = document.activeElement;
      const ztraceno = !a || a === document.body || a === document.documentElement || !a.isConnected;
      if (!ztraceno && a !== cil.puvodni) { cil = null; return; }
      if (ztraceno) {
        const novy = najdi();
        if (novy) { novy.focus({preventScroll:true}); cil = null; return; }
      }
      hlidani = requestAnimationFrame(krok);
    };
    hlidani = requestAnimationFrame(krok);
  }
  document.addEventListener('click', (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button) return;
    const p = e.target.closest?.('.graf-prepinac a[href], .graf-nastroje button');
    if (!p) return;
    const skupina = p.closest('.graf-prepinac, .graf-nastroje');
    cil = {puvodni:p, kontejner:skupina.parentElement?.closest('[id]')?.id, skupina:skupina.getAttribute('aria-label'),
      text:popisek(p), nastroje:skupina.classList.contains('graf-nastroje'), do:performance.now() + 2500};
    hlidej();
  }, true);

  // ---------- Graf jako jedna zastávka Tab ----------
  const POPIS_KLAVES = 'Graf je jedna zastávka klávesy Tab. Šipkami nahoru a dolů přejdeš na další stát, Home a End na první a poslední, Enter stát vybere.';
  function poradiPolozek(polozky) {
    const s = polozky.map((a) => { const r = a.getBoundingClientRect(); return {a, x:r.left + r.width / 2, y:r.top + r.height / 2}; });
    const rozpeti = (k) => Math.max(...s.map((p) => p[k])) - Math.min(...s.map((p) => p[k]));
    const k = rozpeti('y') >= rozpeti('x') ? 'y' : 'x';
    return s.sort((p, q) => p[k] - q[k]).map((p) => p.a);
  }
  function zastavka(svg) {
    const polozky = [...svg.querySelectorAll('a[data-zastavka]')];
    if (polozky.length < 2) return;
    const aktivni = polozky.find((a) => a === document.activeElement) || polozky.find((a) => a.getAttribute('tabindex') === '0') ||
      svg.querySelector('a[data-zastavka]:is(.je-prvni, .prvni, [aria-current])') || poradiPolozek(polozky)[0];
    for (const a of polozky) a.setAttribute('tabindex', a === aktivni ? '0' : '-1');
  }
  function pripravGraf(svg, panel) {
    if (svg.dataset.jednaZastavka) return;
    const odkazy = [...svg.querySelectorAll('a[href]')].filter((a) => a.getAttribute('tabindex') !== '-1');
    if (odkazy.length < 8) return;
    svg.dataset.jednaZastavka = '1';
    for (const a of odkazy) a.dataset.zastavka = '';
    zastavka(svg);
    if (!svg.hasAttribute('aria-describedby')) {
      const id = 'klavesy-' + (panel.id || 'graf');
      let popis = document.getElementById(id);
      if (!popis) { popis = document.createElement('p'); popis.id = id; popis.className = 'jen-pro-ctecky'; popis.textContent = POPIS_KLAVES; panel.append(popis); }
      svg.setAttribute('aria-describedby', id);
    }
    svg.addEventListener('focusin', (e) => {
      const a = e.target.closest('a[data-zastavka]');
      if (!a) return;
      for (const b of svg.querySelectorAll('a[data-zastavka]')) b.setAttribute('tabindex', b === a ? '0' : '-1');
    });
    svg.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const a = e.target.closest('a[data-zastavka]');
      const posun = {ArrowDown:1, ArrowRight:1, ArrowUp:-1, ArrowLeft:-1, PageDown:10, PageUp:-10}[e.key];
      if (!a || (posun == null && e.key !== 'Home' && e.key !== 'End')) return;
      const rada = poradiPolozek([...svg.querySelectorAll('a[data-zastavka]')]);
      const i = rada.indexOf(a);
      const j = e.key === 'Home' ? 0 : e.key === 'End' ? rada.length - 1 : Math.max(0, Math.min(rada.length - 1, i + posun));
      e.preventDefault();
      rada[j].focus();
    });
  }
  function preskoceni(panel) {
    if (panel.querySelector(':scope > .preskocit-graf')) return;
    const odkaz = document.createElement('a');
    odkaz.className = 'preskocit-graf';
    odkaz.href = '#year-ranking';
    odkaz.textContent = 'Přeskočit graf na tabulku hodnot';
    odkaz.addEventListener('click', (e) => {
      const tabulka = ['trend-table', 'year-ranking'].map((id) => document.getElementById(id)).find(viditelny);
      e.preventDefault();
      if (!tabulka) return;
      tabulka.open = true;
      const souhrn = tabulka.querySelector('summary');
      souhrn.focus({preventScroll:true});
      souhrn.scrollIntoView({block:'start'});
    });
    panel.prepend(odkaz);
  }
  function zpracujPanel(panel) {
    if (panel.hidden || StatGrafy.typ(panel.dataset.type)?.rodina === 'mapa') return;
    const grafy = [...panel.querySelectorAll('svg.graf-hlavni')].filter((s) => !s.closest('.mapa-obal'));
    for (const s of grafy) pripravGraf(s, panel);
    if (grafy.some((s) => s.dataset.jednaZastavka)) preskoceni(panel);
  }

  // ---------- Široké tabulky ----------
  function nazevSloupce(th) {
    const t = th.querySelector('.column-sort') || th;
    return [...t.childNodes].filter((n) => n.nodeType === 3 || !n.matches?.('.column-unit, .term-mark, [aria-hidden="true"]'))
      .map((n) => n.textContent).join('').replace(/\s+/g, ' ').replace(/\(.*\)/, '').trim();
  }
  const napovedy = new WeakMap();
  function napovedaPosunu(ram) {
    let napoveda = napovedy.get(ram);
    if (napoveda && !napoveda.isConnected) napoveda = null;
    const tabulka = ram.querySelector('table');
    const preteka = tabulka && viditelny(ram) && ram.scrollWidth > ram.clientWidth + 4;
    if (!preteka || ram.dataset.posunuto || ram.scrollLeft > 8) { napoveda?.remove(); napovedy.delete(ram); return; }
    const okraj = ram.getBoundingClientRect().right;
    const radek = [...tabulka.querySelectorAll('thead tr')].at(-1);
    const skryte = radek ? [...radek.children].filter((th) => th.getBoundingClientRect().right > okraj + 8).map(nazevSloupce).filter(Boolean) : [];
    const text = (dotyk.matches ? 'Posuň tabulku prstem do strany →' : 'Tabulka pokračuje vpravo, posuň ji do strany →') +
      (skryte.length ? ' ' + skryte.slice(0, 3).join(', ') + (skryte.length > 3 ? ' a další' : '') : '');
    if (!napoveda) {
      napoveda = document.createElement('p');
      napoveda.className = 'posun-napoveda';
      napoveda.setAttribute('aria-hidden', 'true');
      ram.before(napoveda);
      napovedy.set(ram, napoveda);
    }
    if (napoveda.textContent !== text) napoveda.textContent = text;
    if (!ram.dataset.hlidaPosun) {
      ram.dataset.hlidaPosun = '1';
      ram.addEventListener('scroll', () => {
        if (ram.scrollLeft > 8) { ram.dataset.posunuto = '1'; napovedaPosunu(ram); }
      }, {passive:true});
    }
  }

  // Přehled všech států (Datové tabulky): na telefonu volba jediného sloupce, aby se stát a hodnota vešly bez posouvání.
  let zvolenySloupec = 0;
  function volbaSloupce() {
    const hlava = document.getElementById('summary-head');
    const tabulka = hlava?.closest('table'), ram = tabulka?.closest('.scroll');
    if (!ram) return;
    let volba = ram.parentElement.querySelector(':scope > .sloupec-volba');
    const radek = [...hlava.querySelectorAll('tr')].at(-1);
    const nazvy = radek ? [...radek.children].slice(1).map(nazevSloupce) : [];
    if (!uzky.matches || !viditelny(ram) || nazvy.length < 2 || nazvy.length > 5) {
      volba?.remove();
      delete tabulka.dataset.jen;
      return;
    }
    if (zvolenySloupec > nazvy.length) zvolenySloupec = 0;
    if (zvolenySloupec) tabulka.dataset.jen = String(zvolenySloupec + 1); else delete tabulka.dataset.jen;
    const podpis = nazvy.join('|') + '#' + zvolenySloupec;
    if (volba?.dataset.podpis === podpis) return;
    if (!volba) {
      volba = document.createElement('div');
      volba.className = 'sloupec-volba graf-prepinac';
      volba.setAttribute('role', 'group');
      volba.setAttribute('aria-label', 'Zobrazit sloupec');
      ram.before(volba);
    }
    volba.dataset.podpis = podpis;
    const nazev = document.createElement('span');
    nazev.className = 'graf-prepinac-nazev';
    nazev.textContent = 'Zobrazit sloupec';
    nazev.setAttribute('aria-hidden', 'true');
    const tlacitka = ['Vše', ...nazvy].map((n, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = n;
      b.setAttribute('aria-pressed', String(i === zvolenySloupec));
      b.addEventListener('click', () => {
        zvolenySloupec = i;
        volbaSloupce();
        volba.querySelectorAll('button')[i]?.focus();
        napovedaPosunu(ram);
      });
      return b;
    });
    volba.replaceChildren(nazev, ...tlacitka);
  }

  // ---------- Spouštění ----------
  let naplanovano = 0;
  function projdi() {
    naplanovano = 0;
    const panel = document.getElementById('annual-visual');
    if (panel && window.StatGrafy) zpracujPanel(panel);
    for (const s of document.querySelectorAll('svg.graf-hlavni[data-jedna-zastavka]')) zastavka(s);
    volbaSloupce();
    for (const ram of document.querySelectorAll('.scroll')) napovedaPosunu(ram);
  }
  const naplanuj = () => { if (!naplanovano) naplanovano = setTimeout(() => requestAnimationFrame(projdi), 120); };
  const start = () => {
    new MutationObserver((zmeny) => {
      // Vlastní změny (nápověda, volba sloupce) nový průchod nespouštějí.
      // Překreslení bubliny nebo zvýraznění uvnitř grafu také ne.
      const vlastni = (n) => n.nodeType === 1 && n.matches('.posun-napoveda, .sloupec-volba, .sloupec-volba *, .jen-pro-ctecky');
      const uvnitrGrafu = (z) => z.target instanceof SVGElement || z.target.closest?.('.graf-bublina, [role="status"], [aria-live]');
      if (zmeny.every((z) => uvnitrGrafu(z) || [...z.addedNodes, ...z.removedNodes].every(vlastni))) return;
      naplanuj();
    }).observe(document.body, {childList:true, subtree:true});
    addEventListener('resize', naplanuj);
    document.addEventListener('toggle', naplanuj, true);
    uzky.addEventListener('change', naplanuj);
    naplanuj();
  };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
