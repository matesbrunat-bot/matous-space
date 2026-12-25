'use strict';

// Líné načítání modulů grafů (grafy/*.js a jejich styly).
// Seznam modulů je v index.html (JSON v prvku s id grafy-moduly).
// Každý modul uvádí skripty, styly a typy grafů, které přihlásí přes StatGrafy.registruj().
// Druh typu: "rok" = zobrazení Jeden rok, "rada" = Vývoj v čase, "mapa" = rodina map
// (nabízí se v Jednom roce i v pohledu Mapa). Skripty modulu se stáhnou až ve chvíli,
// kdy se má nakreslit některý z jeho grafů. Ostatní moduly zobrazení se stáhnou na pozadí
// po vykreslení, aby nabídka „Další grafy“ byla úplná.
// Přenosná verze (import_finance.py --portable) má moduly vložené ve stránce ("vlozeno":true).
(() => {
  const {L} = StatJazyk;
  const S = StatGrafy;
  // Cesty v seznamu platí vůči složce finance/, i na anglické stránce.
  const financni = new URL('finance/', StatJazyk.koren);
  let seznam;
  // Čte se až při prvním použití: v přenosné verzi stojí seznam ve stránce za tímto skriptem.
  function moduly() {
    if (seznam) return seznam;
    const zdroj = document.getElementById('grafy-moduly');
    if (!zdroj) return {vse:[], podleTypu:new Map()};
    const data = JSON.parse(zdroj.textContent);
    const vse = data.moduly.map((m, i) => ({skripty:[], styly:[], typy:{}, ...m, i,
      stav:data.vlozeno ? Promise.resolve(false) : null, odkazy:[]}));
    seznam = {vse, podleTypu:new Map(vse.flatMap((m) => Object.keys(m.typy).map((t) => [t, m])))};
    return seznam;
  }

  const nacteni = (prvek) => new Promise((hotovo, chyba) => {
    prvek.onload = () => hotovo();
    prvek.onerror = () => chyba(new Error(L('Nepodařilo se načíst ', 'Could not load ') + (prvek.src || prvek.href)));
  });

  // Styly modulů v pořadí ze seznamu, před značkou meta s názvem grafy-styly (kaskáda jako dřív).
  function styl(m, href) {
    const odkaz = document.createElement('link');
    odkaz.rel = 'stylesheet';
    odkaz.href = new URL(href, financni);
    const dalsi = moduly().vse.find((x) => x.i > m.i && x.odkazy.length)?.odkazy[0] ||
      document.querySelector('meta[name="grafy-styly"]');
    if (dalsi) dalsi.before(odkaz); else document.head.append(odkaz);
    m.odkazy.push(odkaz);
    return nacteni(odkaz);
  }

  // async=false: vložené skripty se spustí v pořadí vložení (mapa-zaklad.js před mapou atd.).
  function skript(src) {
    const s = document.createElement('script');
    s.src = new URL(src, financni);
    s.async = false;
    const cekani = nacteni(s);
    document.body.append(s);
    return cekani;
  }

  // Vrací slib: true = modul se právě stáhl, false = byl už načtený.
  function nactiModul(m) {
    if (!m.stav) {
      m.stav = Promise.all([...m.styly.map((h) => styl(m, h)), ...m.skripty.map(skript)]).then(() => true, (e) => {
        console.warn(e.message);
        m.stav = null;
        return false;
      });
    }
    return m.stav;
  }

  // Načte moduly zadaných typů grafů; neznámé a vestavěné typy (osa, body, cara…) přeskočí.
  const nacti = (typy) => Promise.all([...new Set(typy)].map((t) => moduly().podleTypu.get(t)).filter(Boolean).map(nactiModul))
    .then((r) => r.some(Boolean));
  const druh = (typ) => moduly().podleTypu.get(typ)?.typy[typ];
  // Typ je připravený ke kreslení, když se přihlásil, nebo když ho žádný modul nenabízí.
  const pripraveno = (typ) => Boolean(S.typ(typ)) || !moduly().podleTypu.has(typ);

  // Moduly, které tvoří nabídku grafů v zobrazení (srovnani, vyvoj, mapa).
  const patri = (zobrazeni, d) => zobrazeni === 'vyvoj' ? d === 'rada' : zobrazeni === 'mapa' ? d === 'mapa' : d !== 'rada';
  const skupina = (zobrazeni) => moduly().vse.filter((m) => Object.values(m.typy).some((d) => patri(zobrazeni, d)));

  // Grafy, které pohled potřebuje hned: typ z adresy, v pohledu Mapa vždy mapa.
  function proPohled(zobrazeni, params) {
    if (zobrazeni === 'mapa') return nacti([params.get('typ'), 'mapa']);
    if (zobrazeni === 'vyvoj') return nacti([params.get('rada')]);
    if (zobrazeni === 'srovnani') return nacti([params.get('typ')]);
    return Promise.resolve(false);
  }

  // Doplní ostatní moduly zobrazení, až má prohlížeč volno (nebo když uživatel sáhne na nabídku grafů).
  const doplneni = new Map();
  function doplnSkupinu(zobrazeni) {
    if (!['srovnani', 'vyvoj', 'mapa'].includes(zobrazeni)) return Promise.resolve(false);
    if (!doplneni.has(zobrazeni)) doplneni.set(zobrazeni, new Promise((hotovo) => {
      let spusteno = false;
      const nabidka = document.getElementById('chart-types');
      const spust = () => {
        if (spusteno) return;
        spusteno = true;
        for (const u of ['pointerover', 'focusin', 'touchstart']) nabidka?.removeEventListener(u, spust);
        Promise.all(skupina(zobrazeni).map(nactiModul)).then((r) => hotovo(r.some(Boolean)));
      };
      for (const u of ['pointerover', 'focusin', 'touchstart']) nabidka?.addEventListener(u, spust, {passive:true});
      if (window.requestIdleCallback) requestIdleCallback(spust, {timeout:2500}); else setTimeout(spust, 400);
    }));
    return doplneni.get(zobrazeni);
  }

  S.moduly = {nacti, druh, pripraveno, proPohled, doplnSkupinu, skupina};

  // Graf z adresy se začne stahovat hned, souběžně se skripty a daty stránky (finance.js
  // pak dostane stejný slib). Stačí hrubé čtení adresy, přesnou cestu určí route() ve finance.js.
  const fragment = location.hash.slice(1);
  const params = new URLSearchParams(fragment.includes('=') ? fragment : '');
  const zobrazeni = ['srovnani', 'vyvoj', 'mapa'].includes(fragment) ? fragment : params.get('zobrazeni');
  if (zobrazeni) proPohled(zobrazeni, params);
})();
